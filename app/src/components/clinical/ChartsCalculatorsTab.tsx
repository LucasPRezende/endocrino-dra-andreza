"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Calculator,
  CheckCircle2,
  Droplets,
  LineChart,
  Loader2,
  Plus,
  Scale,
  Syringe,
  Trash2,
  X,
} from "lucide-react";
import type {
  GlycemicCurveSessionDTO,
  LabMarkerDTO,
  MarkerCategory,
  MarkerCode,
  PetSpecies,
} from "@/lib/api-types";
import {
  MARKER_DEFINITIONS,
  MARKER_DEFINITION_BY_CODE,
  calculateInsulinDose,
  calculateMedicationDose,
  calculateObesityNutrition,
  type NutritionGoal,
} from "@/lib/clinical-domain";
import { getBrasiliaDateYmd } from "@/lib/finance-rules";
import {
  GlycemicCurveChartSvg,
  MarkerTrendChartSvg,
} from "@/components/clinical/ClinicalChartsSvg";
import { ApiError, apiFetch, formatDateBr } from "@/components/ui-helpers";

export interface ChartsCalculatorsTabProps {
  petId: string;
  petSpecies: PetSpecies;
  refreshKey?: number;
}

interface CurvePointDraft {
  localId: string;
  timeLabel: string;
  valueMgDl: string;
}

const DEFAULT_CURVE_TIMES = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"];

const CATEGORY_FILTERS: Array<{
  id: "all" | MarkerCategory;
  label: string;
}> = [
  { id: "all", label: "Todos" },
  { id: "metabolic", label: "Diabetes" },
  { id: "thyroid", label: "Tireoide" },
  { id: "adrenal", label: "Adrenal / Cushing" },
  { id: "target_organ", label: "Peso & Órgãos-alvo" },
];

function makeLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialCurvePoints(): CurvePointDraft[] {
  return DEFAULT_CURVE_TIMES.map((time) => ({
    localId: makeLocalId(),
    timeLabel: time,
    valueMgDl: "",
  }));
}

function getBrasiliaDateTimeLocalValue(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const y = parts.find((p) => p.type === "year")?.value ?? "2025";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  const hh = parts.find((p) => p.type === "hour")?.value ?? "09";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function formatDateTimeBr(iso: string): string {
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

function getMarkerSourceBadge(marker: LabMarkerDTO): string {
  const meta =
    marker.metaJson && typeof marker.metaJson === "object"
      ? (marker.metaJson as Record<string, unknown>)
      : null;
  const source = meta?.source;
  if (source === "soap") return "Consulta SOAP";
  if (source === "glycemic_curve") return "Curva Glicêmica";
  if (source === "lab_report" || marker.labReportId) return "Laudo Verificado";
  return "Manual";
}

function getMarkerNote(marker: LabMarkerDTO): string | null {
  const meta =
    marker.metaJson && typeof marker.metaJson === "object"
      ? (marker.metaJson as Record<string, unknown>)
      : null;
  const notes = meta?.notes;
  return typeof notes === "string" && notes.trim() ? notes.trim() : null;
}

export function ChartsCalculatorsTab({
  petId,
  petSpecies,
  refreshKey = 0,
}: ChartsCalculatorsTabProps) {
  const [markers, setMarkers] = useState<LabMarkerDTO[]>([]);
  const [curves, setCurves] = useState<GlycemicCurveSessionDTO[]>([]);
  const [latestByMarker, setLatestByMarker] = useState<
    Partial<Record<MarkerCode, LabMarkerDTO>>
  >({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Curve Section State
  const [selectedSessionDate, setSelectedSessionDate] = useState<string>("");
  const [curveFormOpen, setCurveFormOpen] = useState(false);
  const [curveDate, setCurveDate] = useState(() => getBrasiliaDateYmd());
  const [curveInsulinType, setCurveInsulinType] = useState("");
  const [curveInsulinDose, setCurveInsulinDose] = useState("");
  const [curveFeedingTime, setCurveFeedingTime] = useState("");
  const [curveNotes, setCurveNotes] = useState("");
  const [curvePoints, setCurvePoints] = useState<CurvePointDraft[]>(
    createInitialCurvePoints,
  );
  const [savingCurve, setSavingCurve] = useState(false);
  const [curveError, setCurveError] = useState<string | null>(null);

  // Marker Trend Section State
  const [categoryFilter, setCategoryFilter] = useState<"all" | MarkerCategory>(
    "all",
  );
  const [selectedMarkerCode, setSelectedMarkerCode] =
    useState<MarkerCode>("WEIGHT");
  const [manualOpen, setManualOpen] = useState(false);
  const [manualMarkerCode, setManualMarkerCode] =
    useState<MarkerCode>("WEIGHT");
  const [manualValue, setManualValue] = useState("");
  const [manualMeasuredAt, setManualMeasuredAt] = useState(
    getBrasiliaDateTimeLocalValue,
  );
  const [manualNotes, setManualNotes] = useState("");
  const [savingManual, setSavingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [deletingMarkerId, setDeletingMarkerId] = useState<string | null>(null);

  // Calculators State
  const [insulinWeight, setInsulinWeight] = useState("");
  const [insulinUiPerKg, setInsulinUiPerKg] = useState("0.25");

  const [medWeight, setMedWeight] = useState("");
  const [medMgPerKg, setMedMgPerKg] = useState("1");
  const [medFreqPerDay, setMedFreqPerDay] = useState("2");

  const [nutriIdealWeight, setNutriIdealWeight] = useState("");
  const [nutriSpecies, setNutriSpecies] = useState<PetSpecies>(petSpecies);
  const [nutriGoal, setNutriGoal] = useState<NutritionGoal>("weight_loss");
  const [nutriCustomFactor, setNutriCustomFactor] = useState("");
  const [nutriKcalPerKg, setNutriKcalPerKg] = useState("3500");

  const loadMarkers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        markers: LabMarkerDTO[];
        curves: GlycemicCurveSessionDTO[];
        latestByMarker: Partial<Record<MarkerCode, LabMarkerDTO>>;
      }>(`/api/pets/${petId}/markers`);

      setMarkers(data.markers ?? []);
      setCurves(data.curves ?? []);
      setLatestByMarker(data.latestByMarker ?? {});

      if (data.curves && data.curves.length > 0) {
        setSelectedSessionDate((prev) =>
          prev && data.curves.some((c) => c.sessionDate === prev)
            ? prev
            : data.curves[0].sessionDate,
        );
      } else {
        setSelectedSessionDate("");
      }

      const latestWeight = data.latestByMarker?.WEIGHT?.valueNumeric;
      if (latestWeight) {
        const wStr = String(latestWeight);
        setInsulinWeight((prev) => prev || wStr);
        setMedWeight((prev) => prev || wStr);
        setNutriIdealWeight((prev) => prev || wStr);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os marcadores clínicos.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId]);

  useEffect(() => {
    void loadMarkers();
  }, [loadMarkers, refreshKey]);

  useEffect(() => {
    setNutriSpecies(petSpecies);
  }, [petSpecies]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeCurve = useMemo(() => {
    if (curves.length === 0) return null;
    return (
      curves.find((c) => c.sessionDate === selectedSessionDate) ?? curves[0]
    );
  }, [curves, selectedSessionDate]);

  const markerCountsByCode = useMemo(() => {
    const counts: Partial<Record<MarkerCode, number>> = {};
    for (const m of markers) {
      counts[m.markerCode] = (counts[m.markerCode] ?? 0) + 1;
    }
    return counts;
  }, [markers]);

  const filteredMarkerDefs = useMemo(() => {
    if (categoryFilter === "all") return MARKER_DEFINITIONS;
    return MARKER_DEFINITIONS.filter((def) => def.category === categoryFilter);
  }, [categoryFilter]);

  useEffect(() => {
    if (
      !filteredMarkerDefs.some((def) => def.code === selectedMarkerCode) &&
      filteredMarkerDefs.length > 0
    ) {
      const withData = filteredMarkerDefs.find(
        (def) => (markerCountsByCode[def.code] ?? 0) > 0,
      );
      setSelectedMarkerCode((withData ?? filteredMarkerDefs[0]).code);
    }
  }, [filteredMarkerDefs, selectedMarkerCode, markerCountsByCode]);

  const selectedMarkerDefinition = MARKER_DEFINITION_BY_CODE[selectedMarkerCode];

  const selectedMarkerSeries = useMemo(() => {
    return markers
      .filter((m) => m.markerCode === selectedMarkerCode)
      .sort(
        (a, b) =>
          new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime(),
      );
  }, [markers, selectedMarkerCode]);

  // Calculator Results (safe)
  const insulinResult = useMemo(() => {
    const w = Number.parseFloat(insulinWeight.replace(",", "."));
    const uiKg = Number.parseFloat(insulinUiPerKg.replace(",", "."));
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(uiKg) || uiKg <= 0) {
      return null;
    }
    return calculateInsulinDose({ weightKg: w, uiPerKg: uiKg });
  }, [insulinWeight, insulinUiPerKg]);

  const medicationResult = useMemo(() => {
    const w = Number.parseFloat(medWeight.replace(",", "."));
    const mgKg = Number.parseFloat(medMgPerKg.replace(",", "."));
    const freq = Number.parseFloat(medFreqPerDay.replace(",", "."));
    if (
      !Number.isFinite(w) ||
      w <= 0 ||
      !Number.isFinite(mgKg) ||
      mgKg <= 0 ||
      !Number.isFinite(freq) ||
      freq <= 0
    ) {
      return null;
    }
    return calculateMedicationDose({
      weightKg: w,
      mgPerKg: mgKg,
      dosesPerDay: freq,
    });
  }, [medWeight, medMgPerKg, medFreqPerDay]);

  const nutritionResult = useMemo(() => {
    const w = Number.parseFloat(nutriIdealWeight.replace(",", "."));
    if (!Number.isFinite(w) || w <= 0) return null;

    const customF = nutriCustomFactor.trim()
      ? Number.parseFloat(nutriCustomFactor.replace(",", "."))
      : undefined;
    if (customF !== undefined && (!Number.isFinite(customF) || customF <= 0)) {
      return null;
    }

    const kcal = nutriKcalPerKg.trim()
      ? Number.parseFloat(nutriKcalPerKg.replace(",", "."))
      : undefined;
    if (kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0)) {
      return null;
    }

    return calculateObesityNutrition({
      idealWeightKg: w,
      species: nutriSpecies,
      goal: nutriGoal,
      customFactor: customF,
      kcalPerKgFood: kcal,
    });
  }, [
    nutriIdealWeight,
    nutriSpecies,
    nutriGoal,
    nutriCustomFactor,
    nutriKcalPerKg,
  ]);

  async function handleSaveCurve(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingCurve) return;
    setCurveError(null);

    if (!curveDate) {
      setCurveError("Informe a data da curva glicêmica.");
      return;
    }

    const filledPoints: Array<{
      markerCode: "GLUCOSE";
      valueNumeric: number;
      unit: string;
      measuredAt: string;
      metaJson: Record<string, unknown>;
    }> = [];

    for (const pt of curvePoints) {
      const rawVal = pt.valueMgDl.trim().replace(",", ".");
      if (!rawVal) continue;
      if (!/^\d{2}:\d{2}$/.test(pt.timeLabel.trim())) {
        setCurveError(`Horário inválido "${pt.timeLabel}". Use HH:mm.`);
        return;
      }
      const num = Number.parseFloat(rawVal);
      if (!Number.isFinite(num) || num < 0 || num > 2000) {
        setCurveError(
          `Valor de glicemia inválido no horário ${pt.timeLabel}.`,
        );
        return;
      }
      filledPoints.push({
        markerCode: "GLUCOSE",
        valueNumeric: num,
        unit: "mg/dL",
        measuredAt: `${curveDate}T${pt.timeLabel.trim()}`,
        metaJson: {
          timeLabel: pt.timeLabel.trim(),
          sessionDate: curveDate,
        },
      });
    }

    if (filledPoints.length === 0) {
      setCurveError("Preencha ao menos uma medição de glicemia.");
      return;
    }

    let doseNum: number | null = null;
    if (curveInsulinDose.trim()) {
      const parsed = Number.parseFloat(curveInsulinDose.replace(",", "."));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 200) {
        setCurveError("Dose de insulina inválida (0 a 200 UI).");
        return;
      }
      doseNum = parsed;
    }

    setSavingCurve(true);
    try {
      await apiFetch<unknown>(`/api/pets/${petId}/markers`, {
        method: "POST",
        body: JSON.stringify({
          markers: filledPoints,
          sessionMeta: {
            sessionDate: curveDate,
            insulinType: curveInsulinType.trim() || null,
            insulinDoseUi: doseNum,
            feedingTime: curveFeedingTime.trim() || null,
            notes: curveNotes.trim() || null,
          },
        }),
      });

      setCurveFormOpen(false);
      setCurvePoints(createInitialCurvePoints());
      setCurveInsulinType("");
      setCurveInsulinDose("");
      setCurveFeedingTime("");
      setCurveNotes("");
      setSelectedSessionDate(curveDate);
      setToast("Curva glicêmica registrada com sucesso.");
      await loadMarkers();
    } catch (err) {
      setCurveError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a curva glicêmica.",
      );
    } finally {
      setSavingCurve(false);
    }
  }

  async function handleSaveManualMarker(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (savingManual) return;
    setManualError(null);

    const parsedVal = Number.parseFloat(manualValue.trim().replace(",", "."));
    if (!Number.isFinite(parsedVal) || parsedVal < 0 || parsedVal > 100000) {
      setManualError("Informe um valor numérico válido.");
      return;
    }
    if (!manualMeasuredAt) {
      setManualError("Informe a data e horário da medição.");
      return;
    }

    const def = MARKER_DEFINITION_BY_CODE[manualMarkerCode];
    setSavingManual(true);
    try {
      await apiFetch<unknown>(`/api/pets/${petId}/markers`, {
        method: "POST",
        body: JSON.stringify({
          markers: [
            {
              markerCode: manualMarkerCode,
              valueNumeric: parsedVal,
              unit: def.unit,
              measuredAt: manualMeasuredAt,
              metaJson: manualNotes.trim()
                ? { source: "manual", notes: manualNotes.trim() }
                : { source: "manual" },
            },
          ],
        }),
      });

      setManualOpen(false);
      setManualValue("");
      setManualNotes("");
      setSelectedMarkerCode(manualMarkerCode);
      setToast(`Medição de ${def.label} registrada.`);
      await loadMarkers();
    } catch (err) {
      setManualError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a medição.",
      );
    } finally {
      setSavingManual(false);
    }
  }

  async function handleDeleteMarker(markerId: string) {
    if (deletingMarkerId) return;
    setDeletingMarkerId(markerId);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/markers/${markerId}`, {
        method: "DELETE",
      });
      setToast("Medição removida.");
      await loadMarkers();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível remover a medição.",
      );
    } finally {
      setDeletingMarkerId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-56 animate-pulse rounded-3xl bg-white" />
        <div className="h-56 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* SECTION 1: Curva Glicêmica */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading flex items-center gap-2 text-lg font-bold text-[#1E293B]">
              <Droplets className="h-5 w-5 text-[#512462]" />
              Curva Glicêmica
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cálculo automático de nadir, pico, média e tempo na faixa-alvo
              (100–250 mg/dL).
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setCurveError(null);
              setCurveFormOpen((prev) => !prev);
            }}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
          >
            <Plus className="h-4 w-4" />
            {curveFormOpen ? "Fechar Formulário" : "Nova Curva Glicêmica"}
          </button>
        </div>

        {/* New Glycemic Curve Form */}
        {curveFormOpen && (
          <form
            onSubmit={handleSaveCurve}
            className="mt-4 space-y-4 rounded-2xl border border-[#512462]/20 bg-[#FAFAFA] p-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-sm font-bold text-[#512462]">
                Registrar Sessão de Curva Glicêmica
              </h3>
              <button
                type="button"
                onClick={() => setCurveFormOpen(false)}
                aria-label="Fechar formulário de curva"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {curveError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{curveError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="curve-date"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Data da Sessão *
                </label>
                <input
                  id="curve-date"
                  type="date"
                  required
                  value={curveDate}
                  onChange={(e) => setCurveDate(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="curve-insulin-type"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Tipo de Insulina
                </label>
                <input
                  id="curve-insulin-type"
                  type="text"
                  maxLength={120}
                  value={curveInsulinType}
                  onChange={(e) => setCurveInsulinType(e.target.value)}
                  placeholder="Ex.: Glargina, NPH, Caninsulin"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="curve-insulin-dose"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Dose Aplicada (UI)
                </label>
                <input
                  id="curve-insulin-dose"
                  type="number"
                  step="0.5"
                  min="0"
                  max="200"
                  value={curveInsulinDose}
                  onChange={(e) => setCurveInsulinDose(e.target.value)}
                  placeholder="Ex.: 3.5"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="curve-feeding-time"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Horário da Refeição
                </label>
                <input
                  id="curve-feeding-time"
                  type="time"
                  value={curveFeedingTime}
                  onChange={(e) => setCurveFeedingTime(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>
            </div>

            {/* Dynamic Points */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Pontos da Curva (preencha os horários aferidos)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCurvePoints((prev) => [
                      ...prev,
                      { localId: makeLocalId(), timeLabel: "20:00", valueMgDl: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#F3ECF6] px-2.5 py-1 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Horário
                </button>
              </div>

              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {curvePoints.map((pt) => (
                  <div
                    key={pt.localId}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2"
                  >
                    <input
                      type="time"
                      aria-label="Horário da medição"
                      value={pt.timeLabel}
                      onChange={(e) =>
                        setCurvePoints((prev) =>
                          prev.map((item) =>
                            item.localId === pt.localId
                              ? { ...item, timeLabel: e.target.value }
                              : item,
                          ),
                        )
                      }
                      className="min-h-[38px] w-28 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-[#1E293B]"
                    />
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="2000"
                      aria-label="Glicemia em mg/dL"
                      placeholder="mg/dL"
                      value={pt.valueMgDl}
                      onChange={(e) =>
                        setCurvePoints((prev) =>
                          prev.map((item) =>
                            item.localId === pt.localId
                              ? { ...item, valueMgDl: e.target.value }
                              : item,
                          ),
                        )
                      }
                      className="min-h-[38px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-sm font-semibold text-[#1E293B] outline-none focus:border-[#512462]"
                    />
                    {curvePoints.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCurvePoints((prev) =>
                            prev.filter((item) => item.localId !== pt.localId),
                          )
                        }
                        aria-label="Remover horário"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="curve-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                Observações da sessão (opcional)
              </label>
              <input
                id="curve-notes"
                type="text"
                maxLength={1000}
                value={curveNotes}
                onChange={(e) => setCurveNotes(e.target.value)}
                placeholder="Ex.: Pet tranquilo em clínica, alimentado 15 min após aplicação..."
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-[#512462]"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setCurveFormOpen(false)}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingCurve}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-5 py-2 text-xs font-bold text-white hover:bg-[#0ea271] disabled:opacity-60"
              >
                {savingCurve && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Salvar Curva Glicêmica
              </button>
            </div>
          </form>
        )}

        {/* Active Curve View */}
        {!activeCurve ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
            <Activity className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              Nenhuma curva glicêmica registrada para este paciente.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Clique em <strong>+ Nova Curva Glicêmica</strong> ou confirme um
              laudo com glicemias para visualizar o gráfico.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Session selector */}
            {curves.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  Sessões ({curves.length}):
                </span>
                {curves.map((session) => {
                  const selected =
                    session.sessionDate === activeCurve.sessionDate;
                  return (
                    <button
                      key={session.sessionDate}
                      type="button"
                      onClick={() => setSelectedSessionDate(session.sessionDate)}
                      className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "border-[#512462] bg-[#512462] text-white"
                          : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6]"
                      }`}
                    >
                      {formatDateBr(session.sessionDate)} ({session.points.length}{" "}
                      pts)
                    </button>
                  );
                })}
              </div>
            )}

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-[11px] font-semibold text-emerald-800 uppercase">
                  Nadir
                </p>
                <p className="font-heading mt-0.5 text-lg font-bold text-emerald-950">
                  {activeCurve.nadir ? `${activeCurve.nadir.value} mg/dL` : "—"}
                </p>
                <p className="text-[11px] text-emerald-700">
                  {activeCurve.nadir ? `às ${activeCurve.nadir.timeLabel}` : ""}
                </p>
              </div>

              <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/60 p-3">
                <p className="text-[11px] font-semibold text-[#512462] uppercase">
                  Média
                </p>
                <p className="font-heading mt-0.5 text-lg font-bold text-[#1E293B]">
                  {activeCurve.meanMgDl} mg/dL
                </p>
                <p className="text-[11px] text-slate-500">
                  {activeCurve.points.length} aferições
                </p>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-[11px] font-semibold text-amber-800 uppercase">
                  Pico
                </p>
                <p className="font-heading mt-0.5 text-lg font-bold text-amber-950">
                  {activeCurve.peak ? `${activeCurve.peak.value} mg/dL` : "—"}
                </p>
                <p className="text-[11px] text-amber-700">
                  {activeCurve.peak ? `às ${activeCurve.peak.timeLabel}` : ""}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-semibold text-slate-600 uppercase">
                  Na Faixa-Alvo
                </p>
                <p className="font-heading mt-0.5 text-lg font-bold text-[#1E293B]">
                  {activeCurve.inRangeCount}/{activeCurve.points.length}
                </p>
                <p className="text-[11px] text-slate-500">
                  {activeCurve.belowRangeCount > 0
                    ? `${activeCurve.belowRangeCount} abaixo · `
                    : ""}
                  {activeCurve.aboveRangeCount} acima
                </p>
              </div>
            </div>

            <GlycemicCurveChartSvg session={activeCurve} />

            {/* Session Points Strip */}
            <div className="flex flex-wrap gap-2">
              {activeCurve.points.map((pt) => (
                <div
                  key={pt.markerId}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-slate-600">
                    {pt.timeLabel}
                  </span>
                  <strong className="text-[#512462]">
                    {pt.valueMgDl} mg/dL
                  </strong>
                  <button
                    type="button"
                    disabled={deletingMarkerId === pt.markerId}
                    onClick={() => void handleDeleteMarker(pt.markerId)}
                    aria-label={`Remover ponto ${pt.timeLabel}`}
                    className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: Gráficos Evolutivos de Marcadores */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading flex items-center gap-2 text-lg font-bold text-[#1E293B]">
              <LineChart className="h-5 w-5 text-[#512462]" />
              Gráficos Evolutivos de Marcadores
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Acompanhe peso, frutosamina, hormônios tireoidianos, cortisol e
              órgãos-alvo ao longo do tratamento.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setManualError(null);
              setManualMarkerCode(selectedMarkerCode);
              setManualMeasuredAt(getBrasiliaDateTimeLocalValue());
              setManualOpen((prev) => !prev);
            }}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
          >
            <Plus className="h-4 w-4" />
            {manualOpen ? "Fechar Medição" : "Lançar Medição Avulsa"}
          </button>
        </div>

        {/* Manual Single Measurement Form */}
        {manualOpen && (
          <form
            onSubmit={handleSaveManualMarker}
            className="mt-4 space-y-3 rounded-2xl border border-[#512462]/20 bg-[#FAFAFA] p-4"
          >
            <h3 className="font-heading text-sm font-bold text-[#512462]">
              Lançar Medição Avulsa (Peso, PAS ou Exame Pontual)
            </h3>

            {manualError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{manualError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="manual-marker-code"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Marcador *
                </label>
                <select
                  id="manual-marker-code"
                  value={manualMarkerCode}
                  onChange={(e) =>
                    setManualMarkerCode(e.target.value as MarkerCode)
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                >
                  {MARKER_DEFINITIONS.map((def) => (
                    <option key={def.code} value={def.code}>
                      {def.label} ({def.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="manual-marker-value"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Valor ({MARKER_DEFINITION_BY_CODE[manualMarkerCode].unit}) *
                </label>
                <input
                  id="manual-marker-value"
                  type="number"
                  step="any"
                  min="0"
                  max="100000"
                  required
                  value={manualValue}
                  onChange={(e) => setManualValue(e.target.value)}
                  placeholder="Ex.: 9.2"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-marker-date"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Data e Horário *
                </label>
                <input
                  id="manual-marker-date"
                  type="datetime-local"
                  required
                  value={manualMeasuredAt}
                  onChange={(e) => setManualMeasuredAt(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-marker-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Observação
                </label>
                <input
                  id="manual-marker-notes"
                  type="text"
                  maxLength={300}
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Ex.: Pesagem em casa"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
              >
                {savingManual && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Salvar Medição
              </button>
            </div>
          </form>
        )}

        {/* Group Filter Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORY_FILTERS.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[36px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#512462] bg-[#512462] text-white"
                    : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6] hover:text-[#512462]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Marker Chips */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {filteredMarkerDefs.map((def) => {
            const count = markerCountsByCode[def.code] ?? 0;
            const active = selectedMarkerCode === def.code;
            return (
              <button
                key={def.code}
                type="button"
                onClick={() => setSelectedMarkerCode(def.code)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                    : count > 0
                      ? "border-slate-200 bg-white text-[#1E293B] hover:bg-slate-50"
                      : "border-slate-200/70 bg-white text-slate-400 hover:text-slate-600"
                }`}
              >
                <span>{def.label}</span>
                {count > 0 && (
                  <span className="rounded-full bg-[#512462] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Marker Info + SVG */}
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FAFAFA] px-4 py-2.5 text-xs ring-1 ring-slate-200/70">
            <div>
              <strong className="text-sm text-[#1E293B]">
                {selectedMarkerDefinition.label} ({selectedMarkerDefinition.unit})
              </strong>
              <p className="text-slate-500">
                {selectedMarkerDefinition.referenceHint}
              </p>
            </div>
            {latestByMarker[selectedMarkerCode] && (
              <span className="rounded-xl bg-white px-3 py-1.5 font-semibold text-[#512462] ring-1 ring-[#512462]/15">
                Último: {latestByMarker[selectedMarkerCode]?.valueNumeric}{" "}
                {latestByMarker[selectedMarkerCode]?.unit}
              </span>
            )}
          </div>

          <MarkerTrendChartSvg
            markers={selectedMarkerSeries}
            definition={selectedMarkerDefinition}
          />

          {/* Measurements Table */}
          {selectedMarkerSeries.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5">Data / Hora</th>
                    <th className="px-3.5 py-2.5">Valor</th>
                    <th className="px-3.5 py-2.5">Origem</th>
                    <th className="px-3.5 py-2.5">Observação</th>
                    <th className="px-3.5 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {selectedMarkerSeries.map((m) => {
                    const note = getMarkerNote(m);
                    return (
                      <tr key={m.id}>
                        <td className="px-3.5 py-2.5 font-medium text-[#1E293B]">
                          {formatDateTimeBr(m.measuredAt)}
                        </td>
                        <td className="px-3.5 py-2.5 font-bold text-[#512462]">
                          {m.valueNumeric} {m.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600">
                          {getMarkerSourceBadge(m)}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-500">
                          {note ?? "—"}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {!m.labReportId ? (
                            <button
                              type="button"
                              disabled={deletingMarkerId === m.id}
                              onClick={() => void handleDeleteMarker(m.id)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Excluir
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Via laudo
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: Calculadoras Clínicas Instantâneas */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div>
          <h2 className="font-heading flex items-center gap-2 text-lg font-bold text-[#1E293B]">
            <Calculator className="h-5 w-5 text-[#512462]" />
            Calculadoras Clínicas Instantâneas
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Apoio rápido à prescrição em consultório (peso preenchido
            automaticamente quando houver histórico).
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Card 1: Insulina */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                  <Syringe className="h-4 w-4" />
                </span>
                <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                  Insulina (UI/kg)
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="calc-ins-weight"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Peso (kg)
                  </label>
                  <input
                    id="calc-ins-weight"
                    type="number"
                    step="0.1"
                    min="0"
                    value={insulinWeight}
                    onChange={(e) => setInsulinWeight(e.target.value)}
                    placeholder="Ex.: 8.5"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-ins-uikg"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Dose (UI/kg)
                  </label>
                  <input
                    id="calc-ins-uikg"
                    type="number"
                    step="0.05"
                    min="0"
                    value={insulinUiPerKg}
                    onChange={(e) => setInsulinUiPerKg(e.target.value)}
                    placeholder="0.25"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
              {insulinResult ? (
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Dose exata:</dt>
                    <dd className="font-bold text-[#512462]">
                      {insulinResult.exactUi} UI
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Seringa U-100 (0,5 UI):</dt>
                    <dd className="font-bold text-[#10B981]">
                      {insulinResult.rounded100UiHalfStep} UI
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">U-100 / Caneta (1 UI):</dt>
                    <dd className="font-semibold text-[#1E293B]">
                      {insulinResult.rounded100UiWhole} UI
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Seringa U-40 (1 UI):</dt>
                    <dd className="font-semibold text-[#1E293B]">
                      {insulinResult.rounded40Ui} UI
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-400">
                  Informe peso e UI/kg positivos para calcular.
                </p>
              )}
            </div>
          </div>

          {/* Card 2: Dose mg/kg */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                  <Calculator className="h-4 w-4" />
                </span>
                <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                  Dose por Peso (mg/kg)
                </h3>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="calc-med-weight"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Peso (kg)
                  </label>
                  <input
                    id="calc-med-weight"
                    type="number"
                    step="0.1"
                    min="0"
                    value={medWeight}
                    onChange={(e) => setMedWeight(e.target.value)}
                    placeholder="8.5"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-med-mgkg"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    mg/kg
                  </label>
                  <input
                    id="calc-med-mgkg"
                    type="number"
                    step="0.1"
                    min="0"
                    value={medMgPerKg}
                    onChange={(e) => setMedMgPerKg(e.target.value)}
                    placeholder="1.0"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-med-freq"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Tomadas/dia
                  </label>
                  <select
                    id="calc-med-freq"
                    value={medFreqPerDay}
                    onChange={(e) => setMedFreqPerDay(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold outline-none focus:border-[#512462]"
                  >
                    <option value="1">1x (SID)</option>
                    <option value="2">2x (BID)</option>
                    <option value="3">3x (TID)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
              {medicationResult ? (
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Dose por tomada:</dt>
                    <dd className="text-sm font-bold text-[#512462]">
                      {medicationResult.singleDoseMg} mg
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Dose total diária:</dt>
                    <dd className="font-bold text-[#10B981]">
                      {medicationResult.dailyDoseMg} mg/dia
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-400">
                  Informe peso e mg/kg positivos para calcular.
                </p>
              )}
            </div>
          </div>

          {/* Card 3: Nutrição & Obesidade */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                  <Scale className="h-4 w-4" />
                </span>
                <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                  Nutrição &amp; Obesidade (RER / MER)
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="calc-nutri-weight"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Peso ideal (kg)
                  </label>
                  <input
                    id="calc-nutri-weight"
                    type="number"
                    step="0.1"
                    min="0"
                    value={nutriIdealWeight}
                    onChange={(e) => setNutriIdealWeight(e.target.value)}
                    placeholder="7.5"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-nutri-species"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Espécie
                  </label>
                  <select
                    id="calc-nutri-species"
                    value={nutriSpecies}
                    onChange={(e) =>
                      setNutriSpecies(e.target.value as PetSpecies)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-[#512462]"
                  >
                    <option value="dog">Cão</option>
                    <option value="cat">Gato</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="calc-nutri-goal"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Objetivo
                  </label>
                  <select
                    id="calc-nutri-goal"
                    value={nutriGoal}
                    onChange={(e) =>
                      setNutriGoal(e.target.value as NutritionGoal)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold outline-none focus:border-[#512462]"
                  >
                    <option value="weight_loss">Perda de peso</option>
                    <option value="maintenance">Manutenção</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="calc-nutri-factor"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Fator (opcional)
                  </label>
                  <input
                    id="calc-nutri-factor"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={nutriCustomFactor}
                    onChange={(e) => setNutriCustomFactor(e.target.value)}
                    placeholder="Padrão"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>

                <div className="col-span-2">
                  <label
                    htmlFor="calc-nutri-kcal"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Energia metabolizável da ração (kcal/kg)
                  </label>
                  <input
                    id="calc-nutri-kcal"
                    type="number"
                    step="50"
                    min="0"
                    value={nutriKcalPerKg}
                    onChange={(e) => setNutriKcalPerKg(e.target.value)}
                    placeholder="Ex.: 3500"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
              {nutritionResult ? (
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">RER (70 × P^0,75):</dt>
                    <dd className="font-semibold text-[#1E293B]">
                      {nutritionResult.rerKcal} kcal/dia
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">
                      MER (fator {nutritionResult.factor}x):
                    </dt>
                    <dd className="font-bold text-[#512462]">
                      {nutritionResult.merKcal} kcal/dia
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5">
                    <dt className="text-slate-500">Ração diária:</dt>
                    <dd className="text-sm font-bold text-[#10B981]">
                      {nutritionResult.gramsPerDay !== null
                        ? `${nutritionResult.gramsPerDay} g/dia`
                        : "Informe kcal/kg"}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-400">
                  Informe o peso ideal positivo para calcular RER, MER e gramas.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
