"use client";

import React, { useMemo, useState } from "react";
import type {
  GlycemicCurveSessionDTO,
  LabMarkerDTO,
} from "@/lib/api-types";
import type { MarkerDefinition } from "@/lib/clinical-domain";

export interface GlycemicCurveChartSvgProps {
  session: GlycemicCurveSessionDTO;
}

export interface MarkerTrendChartSvgProps {
  markers: LabMarkerDTO[];
  definition: MarkerDefinition;
}

function parseMinutesOfDay(timeLabel: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeLabel.trim());
  if (!match) return null;
  const hh = Number.parseInt(match[1], 10);
  const mm = Number.parseInt(match[2], 10);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function formatDateShortBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  }).format(d);
}

function formatDateTimeFullBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function formatMarkerSourceLabel(marker: LabMarkerDTO): string {
  const meta =
    marker.metaJson && typeof marker.metaJson === "object"
      ? (marker.metaJson as Record<string, unknown>)
      : null;
  const source = meta?.source;
  if (source === "soap") return "Consulta SOAP";
  if (source === "glycemic_curve") return "Curva Glicêmica";
  if (source === "lab_report" || marker.labReportId) return "Laudo Verificado";
  return "Lançamento Manual";
}

export function GlycemicCurveChartSvg({
  session,
}: GlycemicCurveChartSvgProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const chart = useMemo(() => {
    const width = 720;
    const height = 290;
    const padLeft = 56;
    const padRight = 28;
    const padTop = 26;
    const padBottom = 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const points = session.points;
    const peakVal = session.peak?.value ?? 250;
    const rawMax = Math.max(300, session.targetMaxMgDl + 40, peakVal + 30);
    const yMax = Math.ceil(rawMax / 50) * 50;
    const yMin = 0;

    const toY = (val: number) =>
      padTop + plotH - ((val - yMin) / (yMax - yMin)) * plotH;

    const parsedMins = points.map((p) => parseMinutesOfDay(p.timeLabel));
    const allValidMins = parsedMins.every((m): m is number => m !== null);
    const minTime = allValidMins
      ? Math.min(...(parsedMins as number[]))
      : 0;
    const maxTime = allValidMins
      ? Math.max(...(parsedMins as number[]))
      : 0;
    const useTimeScale = allValidMins && points.length > 1 && maxTime > minTime;

    const coords = points.map((pt, idx) => {
      let x = padLeft + plotW / 2;
      if (points.length > 1) {
        if (useTimeScale && parsedMins[idx] !== null) {
          x =
            padLeft +
            (((parsedMins[idx] as number) - minTime) / (maxTime - minTime)) *
              plotW;
        } else {
          x = padLeft + (idx / (points.length - 1)) * plotW;
        }
      }
      const y = toY(pt.valueMgDl);
      return {
        ...pt,
        x,
        y,
        isNadir:
          session.nadir !== null &&
          pt.valueMgDl === session.nadir.value &&
          pt.timeLabel === session.nadir.timeLabel,
        isPeak:
          session.peak !== null &&
          pt.valueMgDl === session.peak.value &&
          pt.timeLabel === session.peak.timeLabel &&
          pt.valueMgDl !== session.nadir?.value,
      };
    });

    const yTicks: number[] = [];
    const tickStep = yMax <= 350 ? 50 : 100;
    for (let v = 0; v <= yMax; v += tickStep) {
      yTicks.push(v);
    }

    const targetTopY = toY(session.targetMaxMgDl);
    const targetBottomY = toY(session.targetMinMgDl);
    const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      yMax,
      yTicks,
      targetTopY,
      targetBottomY,
      coords,
      polylinePoints,
      toY,
    };
  }, [session]);

  const activePoint =
    selectedIndex !== null ? chart.coords[selectedIndex] ?? null : null;

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-3">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          className="h-auto w-full min-w-[460px]"
          role="img"
          aria-label={`Gráfico da curva glicêmica de ${session.sessionDate}`}
        >
          <title>Curva glicêmica — {session.sessionDate}</title>
          <desc>
            Glicemia em mg/dL ao longo do dia com faixa-alvo entre{" "}
            {session.targetMinMgDl} e {session.targetMaxMgDl} mg/dL.
          </desc>

          {/* Target Range Band */}
          <rect
            x={chart.padLeft}
            y={chart.targetTopY}
            width={chart.plotW}
            height={Math.max(2, chart.targetBottomY - chart.targetTopY)}
            fill="#10B981"
            fillOpacity={0.12}
          />
          <line
            x1={chart.padLeft}
            y1={chart.targetTopY}
            x2={chart.padLeft + chart.plotW}
            y2={chart.targetTopY}
            stroke="#10B981"
            strokeOpacity={0.55}
            strokeDasharray="4 4"
            strokeWidth={1.2}
          />
          <line
            x1={chart.padLeft}
            y1={chart.targetBottomY}
            x2={chart.padLeft + chart.plotW}
            y2={chart.targetBottomY}
            stroke="#10B981"
            strokeOpacity={0.55}
            strokeDasharray="4 4"
            strokeWidth={1.2}
          />
          <text
            x={chart.padLeft + 8}
            y={chart.targetBottomY - 6}
            textAnchor="start"
            fontSize="10"
            fontWeight="600"
            fill="#047857"
          >
            Faixa-alvo {session.targetMinMgDl}–{session.targetMaxMgDl} mg/dL
          </text>

          {/* Horizontal Grid & Y Labels */}
          {chart.yTicks.map((tick) => {
            const y = chart.toY(tick);
            return (
              <g key={tick}>
                <line
                  x1={chart.padLeft}
                  y1={y}
                  x2={chart.padLeft + chart.plotW}
                  y2={y}
                  stroke="#CBD5E1"
                  strokeOpacity={0.55}
                  strokeWidth={1}
                />
                <text
                  x={chart.padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748B"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Y axis unit */}
          <text
            x={14}
            y={chart.padTop - 8}
            fontSize="10"
            fontWeight="600"
            fill="#64748B"
          >
            mg/dL
          </text>

          {/* Curve Line */}
          {chart.coords.length > 1 && (
            <polyline
              fill="none"
              stroke="#512462"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={chart.polylinePoints}
            />
          )}

          {/* Points */}
          {chart.coords.map((pt, idx) => {
            const fill = pt.isNadir
              ? "#10B981"
              : pt.isPeak
                ? "#D97706"
                : "#512462";
            const radius = pt.isNadir || pt.isPeak ? 6.5 : 5;
            const isSelected = selectedIndex === idx;
            const isFirstPoint = chart.coords.length > 1 && idx === 0;
            const isLastPoint =
              chart.coords.length > 1 && idx === chart.coords.length - 1;
            const labelAnchor = isFirstPoint
              ? "start"
              : isLastPoint
                ? "end"
                : "middle";
            const labelX = isFirstPoint
              ? pt.x + 8
              : isLastPoint
                ? pt.x - 8
                : pt.x;

            return (
              <g
                key={pt.markerId}
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`${pt.timeLabel}: ${pt.valueMgDl} mg/dL`}
                onClick={() =>
                  setSelectedIndex((prev) => (prev === idx ? null : idx))
                }
                onMouseEnter={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedIndex(idx);
                  }
                }}
              >
                {/* Vertical guide on hover */}
                {isSelected && (
                  <line
                    x1={pt.x}
                    y1={chart.padTop}
                    x2={pt.x}
                    y2={chart.padTop + chart.plotH}
                    stroke="#512462"
                    strokeOpacity={0.25}
                    strokeDasharray="3 3"
                  />
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? radius + 3 : radius}
                  fill="#FFFFFF"
                  stroke={fill}
                  strokeWidth={3}
                />

                {/* Value label */}
                <text
                  x={labelX}
                  y={pt.y < chart.padTop + 26 ? pt.y + 18 : pt.y - 11}
                  textAnchor={labelAnchor}
                  fontSize="11"
                  fontWeight="700"
                  fill={pt.isNadir ? "#047857" : pt.isPeak ? "#B45309" : "#1E293B"}
                >
                  {pt.valueMgDl}
                  {pt.isNadir ? " (Nadir)" : pt.isPeak ? " (Pico)" : ""}
                </text>

                {/* Time label on X axis */}
                <text
                  x={pt.x}
                  y={chart.padTop + chart.plotH + 20}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#475569"
                >
                  {pt.timeLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Tooltip / Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
            Nadir:{" "}
            <strong className="text-[#1E293B]">
              {session.nadir
                ? `${session.nadir.value} mg/dL (${session.nadir.timeLabel})`
                : "—"}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-[#512462]" />
            Média: <strong className="text-[#1E293B]">{session.meanMgDl} mg/dL</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Pico:{" "}
            <strong className="text-[#1E293B]">
              {session.peak
                ? `${session.peak.value} mg/dL (${session.peak.timeLabel})`
                : "—"}
            </strong>
          </span>
          {(session.insulinType || session.insulinDoseUi !== null) && (
            <span className="font-medium text-slate-600">
              Insulina:{" "}
              <strong className="text-[#512462]">
                {session.insulinType ?? "Não informada"}
                {session.insulinDoseUi !== null
                  ? ` · ${session.insulinDoseUi} UI`
                  : ""}
              </strong>
            </span>
          )}
          {session.feedingTime && (
            <span className="font-medium text-slate-600">
              Refeição:{" "}
              <strong className="text-[#1E293B]">{session.feedingTime}</strong>
            </span>
          )}
        </div>

        {activePoint && (
          <span className="rounded-lg bg-[#F3ECF6] px-2.5 py-1 font-semibold text-[#512462]">
            Ponto selecionado: {activePoint.timeLabel} → {activePoint.valueMgDl}{" "}
            mg/dL
          </span>
        )}
      </div>
    </div>
  );
}

export function MarkerTrendChartSvg({
  markers,
  definition,
}: MarkerTrendChartSvgProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const sorted = useMemo(
    () =>
      [...markers].sort(
        (a, b) =>
          new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
      ),
    [markers],
  );

  const chart = useMemo(() => {
    const width = 720;
    const height = 255;
    const padLeft = 60;
    const padRight = 28;
    const padTop = 24;
    const padBottom = 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    if (sorted.length === 0) {
      return null;
    }

    const values = sorted.map((m) => m.valueNumeric);
    let minVal = Math.min(...values);
    let maxVal = Math.max(...values);

    if (definition.code === "SYSTOLIC_BP") {
      maxVal = Math.max(maxVal, 170);
      minVal = Math.min(minVal, 100);
    }

    if (maxVal === minVal) {
      const margin = maxVal === 0 ? 1 : Math.max(0.5, maxVal * 0.15);
      minVal = Math.max(0, minVal - margin);
      maxVal = maxVal + margin;
    } else {
      const span = maxVal - minVal;
      minVal = Math.max(0, minVal - span * 0.15);
      maxVal = maxVal + span * 0.15;
    }

    const toY = (val: number) =>
      padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

    const coords = sorted.map((m, idx) => {
      const x =
        sorted.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (sorted.length - 1)) * plotW;
      const y = toY(m.valueNumeric);
      return {
        marker: m,
        x,
        y,
        dateLabel: formatDateShortBr(m.measuredAt),
      };
    });

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const raw = minVal + (maxVal - minVal) * t;
      return Math.round(raw * 100) / 100;
    });

    const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const areaPoints =
      coords.length > 1
        ? `${coords[0].x},${padTop + plotH} ${polylinePoints} ${coords[coords.length - 1].x},${padTop + plotH}`
        : null;

    const bpThresholdY =
      definition.code === "SYSTOLIC_BP" && 160 >= minVal && 160 <= maxVal
        ? toY(160)
        : null;

    return {
      width,
      height,
      padLeft,
      padTop,
      plotW,
      plotH,
      yTicks,
      coords,
      polylinePoints,
      areaPoints,
      bpThresholdY,
      toY,
    };
  }, [sorted, definition.code]);

  if (!chart) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center text-xs text-slate-500">
        Nenhuma medição oficial registrada para{" "}
        <strong>{definition.label}</strong> ainda.
      </div>
    );
  }

  const active =
    selectedIndex !== null ? chart.coords[selectedIndex] ?? null : null;
  const labelStride = Math.max(1, Math.ceil(chart.coords.length / 8));

  return (
    <div className="space-y-2.5">
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-3">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          className="h-auto w-full min-w-[460px]"
          role="img"
          aria-label={`Evolução de ${definition.label}`}
        >
          <title>Evolução de {definition.label}</title>
          <desc>
            Série histórica em {definition.unit} com {sorted.length} medições.
          </desc>

          {/* Horizontal Grid */}
          {chart.yTicks.map((tick, idx) => {
            const y = chart.toY(tick);
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={chart.padLeft}
                  y1={y}
                  x2={chart.padLeft + chart.plotW}
                  y2={y}
                  stroke="#CBD5E1"
                  strokeOpacity={0.55}
                  strokeWidth={1}
                />
                <text
                  x={chart.padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748B"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <text
            x={12}
            y={chart.padTop - 8}
            fontSize="10"
            fontWeight="600"
            fill="#64748B"
          >
            {definition.unit}
          </text>

          {/* Optional ACVIM 160 mmHg threshold */}
          {chart.bpThresholdY !== null && (
            <g>
              <line
                x1={chart.padLeft}
                y1={chart.bpThresholdY}
                x2={chart.padLeft + chart.plotW}
                y2={chart.bpThresholdY}
                stroke="#D97706"
                strokeDasharray="4 4"
                strokeWidth={1.4}
              />
              <text
                x={chart.padLeft + chart.plotW - 4}
                y={chart.bpThresholdY - 5}
                textAnchor="end"
                fontSize="10"
                fontWeight="600"
                fill="#B45309"
              >
                Limiar 160 mmHg (ACVIM)
              </text>
            </g>
          )}

          {/* Area fill */}
          {chart.areaPoints && (
            <polygon
              points={chart.areaPoints}
              fill="#512462"
              fillOpacity={0.08}
            />
          )}

          {/* Trend Line */}
          {chart.coords.length > 1 && (
            <polyline
              fill="none"
              stroke="#512462"
              strokeWidth={2.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={chart.polylinePoints}
            />
          )}

          {/* Data points */}
          {chart.coords.map((pt, idx) => {
            const isLatest = idx === chart.coords.length - 1;
            const isSelected = selectedIndex === idx;
            const showDate =
              idx % labelStride === 0 || idx === chart.coords.length - 1;

            return (
              <g
                key={pt.marker.id}
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`${pt.dateLabel}: ${pt.marker.valueNumeric} ${pt.marker.unit}`}
                onClick={() =>
                  setSelectedIndex((prev) => (prev === idx ? null : idx))
                }
                onMouseEnter={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedIndex(idx);
                  }
                }}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 7.5 : isLatest ? 6 : 4.5}
                  fill={isLatest ? "#10B981" : "#FFFFFF"}
                  stroke={isLatest ? "#047857" : "#512462"}
                  strokeWidth={2.5}
                />

                {(chart.coords.length <= 12 || isSelected || isLatest) && (
                  <text
                    x={pt.x}
                    y={pt.y < chart.padTop + 24 ? pt.y + 17 : pt.y - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="#1E293B"
                  >
                    {pt.marker.valueNumeric}
                  </text>
                )}

                {showDate && (
                  <text
                    x={pt.x}
                    y={chart.padTop + chart.plotH + 20}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="#475569"
                  >
                    {pt.dateLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#512462]/15 bg-[#F3ECF6]/60 px-3.5 py-2 text-xs text-[#1E293B]">
          <span>
            <strong>{formatDateTimeFullBr(active.marker.measuredAt)}</strong>:{" "}
            <strong className="text-[#512462]">
              {active.marker.valueNumeric} {active.marker.unit}
            </strong>
          </span>
          <span className="text-slate-600">
            Origem: {formatMarkerSourceLabel(active.marker)}
          </span>
        </div>
      )}
    </div>
  );
}
