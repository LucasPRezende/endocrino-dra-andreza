"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  ExternalLink,
  FileCheck2,
  FileText,
  FlaskConical,
  History,
  Loader2,
  Paperclip,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  X,
} from "lucide-react";
import type {
  ClinicalHistorySummaryDTO,
  TimelineEventDTO,
  TimelineEventType,
} from "@/lib/api-types";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export interface HistoryTimelineTabProps {
  petId: string;
  petName: string;
  refreshKey?: number;
  onNavigateTab?: (
    tab: "soap" | "documents" | "exams" | "charts" | "attachments",
  ) => void;
}

type TimelineFilter = "all" | TimelineEventType;

const FILTER_OPTIONS: ReadonlyArray<{
  value: TimelineFilter;
  label: string;
}> = [
  { value: "all", label: "Tudo" },
  { value: "appointment", label: "Consultas" },
  { value: "document", label: "Documentos" },
  { value: "lab_report", label: "Exames" },
  { value: "weight", label: "Pesos" },
  { value: "attachment", label: "Anexos" },
];

const EVENT_TAB_LABELS: Record<TimelineEventDTO["linkTab"], string> = {
  soap: "Consultas",
  documents: "Documentos",
  exams: "Exames",
  charts: "Gráficos",
  attachments: "Anexos",
};

function getYearKey(occurredAt: string): string {
  const match = /^(\d{4})/.exec(occurredAt);
  if (match) return match[1];
  const parsed = new Date(occurredAt);
  if (!Number.isNaN(parsed.getTime())) {
    return String(parsed.getFullYear());
  }
  return "Outros";
}

function formatDateTimePtBr(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return formatDateBr(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function formatEventDate(occurredAt: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(occurredAt)) {
    return formatDateBr(occurredAt);
  }
  const parsed = new Date(occurredAt);
  if (Number.isNaN(parsed.getTime())) return occurredAt;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function isControlledBadgeText(label: string): boolean {
  const lower = label.toLowerCase();
  return (
    lower.includes("controle especial") ||
    lower.includes("controlada") ||
    lower.includes("controlado")
  );
}

function eventVisualMeta(event: TimelineEventDTO): {
  circleClass: string;
  cardBorderClass: string;
  typeLabel: string;
  icon: React.ComponentType<{ className?: string }>;
} {
  switch (event.type) {
    case "appointment":
      return {
        circleClass:
          "bg-[#512462] text-white ring-4 ring-[#F3ECF6] shadow-xs",
        cardBorderClass: "border-slate-200 hover:border-[#512462]/30",
        typeLabel: "Consulta",
        icon: Stethoscope,
      };
    case "document":
      if (event.isControlledRx) {
        return {
          circleClass:
            "bg-amber-100 text-amber-800 ring-4 ring-amber-50 border border-amber-300",
          cardBorderClass:
            "border-amber-300 bg-amber-50/30 hover:border-amber-400",
          typeLabel: "Documento • Controle Especial",
          icon: FileText,
        };
      }
      return {
        circleClass:
          "bg-[#F3ECF6] text-[#512462] ring-4 ring-[#F3ECF6]/50 border border-[#512462]/20",
        cardBorderClass: "border-slate-200 hover:border-[#512462]/30",
        typeLabel: "Documento",
        icon: FileText,
      };
    case "lab_report":
      return {
        circleClass:
          "bg-sky-50 text-sky-700 ring-4 ring-sky-50/70 border border-sky-200",
        cardBorderClass: "border-slate-200 hover:border-sky-300",
        typeLabel: "Exame",
        icon: FlaskConical,
      };
    case "weight":
      return {
        circleClass:
          "bg-emerald-50 text-emerald-700 ring-4 ring-emerald-50/70 border border-emerald-200",
        cardBorderClass: "border-slate-200 hover:border-emerald-300",
        typeLabel: "Peso",
        icon: Scale,
      };
    case "attachment":
      return {
        circleClass:
          "bg-teal-50 text-teal-700 ring-4 ring-teal-50/70 border border-teal-200",
        cardBorderClass: "border-slate-200 hover:border-teal-300",
        typeLabel: "Anexo",
        icon: Paperclip,
      };
  }
}

export function HistoryTimelineTab({
  petId,
  petName,
  refreshKey = 0,
  onNavigateTab,
}: HistoryTimelineTabProps) {
  const router = useRouter();

  const [events, setEvents] = useState<TimelineEventDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeFilter, setActiveFilter] = useState<TimelineFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // AI Clinical Summary state
  const [summary, setSummary] = useState<ClinicalHistorySummaryDTO | null>(
    null,
  );
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryUnavailable, setSummaryUnavailable] = useState(false);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${petId}/timeline`);
      const list = unwrapList<TimelineEventDTO>(raw, ["events", "timeline"]);
      list.sort((a, b) => {
        const ta = new Date(a.occurredAt).getTime();
        const tb = new Date(b.occurredAt).getTime();
        if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
        if (Number.isNaN(ta)) return 1;
        if (Number.isNaN(tb)) return -1;
        return tb - ta;
      });
      setEvents(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar a linha do tempo clínica.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId, router]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline, refreshKey]);

  async function handleGenerateSummary() {
    if (summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    setSummaryUnavailable(false);
    try {
      const raw = await apiFetch<unknown>(
        `/api/pets/${petId}/clinical-summary`,
        {
          method: "POST",
        },
      );
      const result = unwrapItem<ClinicalHistorySummaryDTO>(raw, ["summary"]);
      setSummary(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (err instanceof ApiError && err.status === 503) {
        setSummaryUnavailable(true);
        setSummaryError(
          err.message ||
            "A geração de resumo por IA não está configurada neste ambiente no momento. Você ainda pode consultar todo o histórico completo na linha do tempo abaixo.",
        );
        return;
      }
      setSummaryError(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar o resumo clínico com IA. Tente novamente em instantes.",
      );
    } finally {
      setSummaryLoading(false);
    }
  }

  const countsByType = useMemo(() => {
    const counts: Record<TimelineFilter, number> = {
      all: events.length,
      appointment: 0,
      document: 0,
      lab_report: 0,
      weight: 0,
      attachment: 0,
    };
    for (const ev of events) {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
    }
    return counts;
  }, [events]);

  const filteredEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (activeFilter !== "all" && ev.type !== activeFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        ev.title,
        ev.subtitle ?? "",
        ev.valueLabel ?? "",
        ...ev.badges,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [events, activeFilter, searchQuery]);

  const groupedByYear = useMemo(() => {
    const groups: Array<{ year: string; items: TimelineEventDTO[] }> = [];
    const indexByYear = new Map<string, number>();

    for (const ev of filteredEvents) {
      const year = getYearKey(ev.occurredAt);
      const existingIdx = indexByYear.get(year);
      if (existingIdx !== undefined) {
        groups[existingIdx].items.push(ev);
      } else {
        indexByYear.set(year, groups.length);
        groups.push({ year, items: [ev] });
      }
    }

    groups.sort((a, b) => {
      const na = Number.parseInt(a.year, 10);
      const nb = Number.parseInt(b.year, 10);
      if (Number.isNaN(na) && Number.isNaN(nb)) return 0;
      if (Number.isNaN(na)) return 1;
      if (Number.isNaN(nb)) return -1;
      return nb - na;
    });

    return groups;
  }, [filteredEvents]);

  return (
    <div className="space-y-6">
      {/* AI Clinical Summary Card */}
      <section className="rounded-2xl border border-[#512462]/15 bg-gradient-to-br from-[#F3ECF6]/80 via-white to-[#FAFAFA] p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#512462] text-white shadow-xs">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-bold text-[#1E293B] sm:text-lg">
                Linha do Tempo & Resumo Clínico
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Gere um panorama cronológico assistido por IA para{" "}
              <span className="font-semibold text-[#1E293B]">{petName}</span>{" "}
              usando apenas dados clínicos anonimizados (sem dados pessoais do
              Responsável Legal).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {summary && !summaryLoading && (
              <>
                <button
                  type="button"
                  onClick={() => void handleGenerateSummary()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3 py-2 text-xs font-semibold text-[#512462] transition hover:bg-[#F3ECF6] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Atualizar
                </button>
                <button
                  type="button"
                  onClick={() => setSummary(null)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                  aria-label="Fechar resumo clínico"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Fechar
                </button>
              </>
            )}

            {(!summary || summaryLoading) && (
              <button
                type="button"
                onClick={() => void handleGenerateSummary()}
                disabled={summaryLoading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3f1c4d] disabled:cursor-not-allowed disabled:opacity-75 sm:w-auto cursor-pointer"
              >
                {summaryLoading ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Analisando histórico anonimizado...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Resumir histórico clínico (IA)
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Summary Error / 503 Unavailable */}
        {summaryError && (
          <div
            role="alert"
            className={`mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
              summaryUnavailable
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {summaryUnavailable ? (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{summaryError}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSummaryError(null);
                setSummaryUnavailable(false);
              }}
              className="rounded-lg p-1 opacity-70 transition hover:opacity-100 cursor-pointer"
              aria-label="Dispensar aviso"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* AI Summary Result Card */}
        {summary && (
          <div className="mt-5 space-y-4 rounded-2xl border border-[#512462]/20 bg-white p-4 shadow-xs sm:p-5">
            {/* Mandatory Human-Review Badge */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900 shadow-xs">
                <ShieldAlert
                  className="h-3.5 w-3.5 text-amber-700"
                  aria-hidden="true"
                />
                Apoio por IA — Revisão humana obrigatória
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Gerado em {formatDateTimePtBr(summary.generatedAt)}
              </span>
            </div>

            {/* Visão Geral */}
            <div className="rounded-xl bg-[#F3ECF6]/60 p-3.5 sm:p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#512462]">
                Visão Geral
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#1E293B]">
                {summary.overview}
              </p>
            </div>

            {/* 3 Structured Sections */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Principais Achados */}
              <div className="rounded-xl border border-slate-200/80 bg-[#FAFAFA] p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-800">
                  <FlaskConical
                    className="h-3.5 w-3.5 text-sky-600"
                    aria-hidden="true"
                  />
                  Principais Achados
                </h3>
                {summary.keyFindings.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {summary.keyFindings.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Nenhum achado específico destacado.
                  </p>
                )}
              </div>

              {/* Terapias em Uso */}
              <div className="rounded-xl border border-slate-200/80 bg-[#FAFAFA] p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <FileCheck2
                    className="h-3.5 w-3.5 text-[#10B981]"
                    aria-hidden="true"
                  />
                  Terapias em Uso
                </h3>
                {summary.activeTherapies.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {summary.activeTherapies.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Nenhuma terapia ativa registrada nos documentos recentes.
                  </p>
                )}
              </div>

              {/* Alertas & Acompanhamento */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
                  <AlertTriangle
                    className="h-3.5 w-3.5 text-amber-600"
                    aria-hidden="true"
                  />
                  Alertas & Acompanhamento
                </h3>
                {summary.alertsAndFollowUp.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                    {summary.alertsAndFollowUp.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Sem alertas críticos identificados.
                  </p>
                )}
              </div>
            </div>

            {/* Subtle Footer */}
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
              <p className="leading-snug">{summary.disclaimer}</p>
              <p className="shrink-0 font-medium text-slate-600">
                {pluralize(
                  summary.sourceStats.appointmentsCount,
                  "consulta",
                  "consultas",
                )}{" "}
                ·{" "}
                {pluralize(
                  summary.sourceStats.documentsCount,
                  "documento",
                  "documentos",
                )}{" "}
                ·{" "}
                {pluralize(
                  summary.sourceStats.verifiedLabReportsCount,
                  "exame",
                  "exames",
                )}{" "}
                ·{" "}
                {pluralize(
                  summary.sourceStats.weightRecordsCount,
                  "pesagem",
                  "pesagens",
                )}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Filters & Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Filtrar eventos da linha do tempo"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isSelected = activeFilter === opt.value;
            const count = countsByType[opt.value];
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveFilter(opt.value)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  isSelected
                    ? "bg-[#512462] text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar no histórico..."
            className="w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pl-9 pr-8 text-xs text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#512462]/15 sm:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              aria-label="Limpar busca"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
          aria-busy="true"
          aria-label="Carregando linha do tempo"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[#512462]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Carregando histórico unificado...
          </div>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="flex animate-pulse items-start gap-4 pl-2"
            >
              <div className="h-9 w-9 shrink-0 rounded-full bg-slate-200" />
              <div className="flex-1 space-y-2 rounded-xl border border-slate-100 p-4">
                <div className="h-3 w-24 rounded bg-slate-200" />
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Erro ao carregar a linha do tempo
              </p>
              <p className="mt-0.5 text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadTimeline()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100/60 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && groupedByYear.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3ECF6] text-[#512462]">
            <History className="h-6 w-6" aria-hidden="true" />
          </span>
          <h3 className="mt-3 text-sm font-bold text-[#1E293B]">
            {events.length === 0
              ? "Nenhum evento clínico registrado ainda"
              : "Nenhum evento encontrado para este filtro"}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm">
            {events.length === 0
              ? "Consultas, documentos emitidos, exames verificados, pesagens e anexos aparecerão aqui em ordem cronológica."
              : "Tente selecionar outra categoria ou limpar o termo de busca."}
          </p>
          {events.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveFilter("all");
                setSearchQuery("");
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] transition hover:bg-[#e8dbf0] cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}

      {/* Chronological Timeline Grouped by Year */}
      {!loading && !error && groupedByYear.length > 0 && (
        <div className="space-y-8">
          {groupedByYear.map((group) => (
            <section key={group.year} aria-label={`Ano ${group.year}`}>
              <div className="mb-4 flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#512462] px-3.5 py-1 text-xs font-bold tracking-wide text-white shadow-xs">
                  {group.year}
                </span>
                <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-500">
                  {pluralize(group.items.length, "evento", "eventos")}
                </span>
              </div>

              <ol className="relative space-y-4 pl-1 sm:pl-2">
                {/* Continuous vertical line */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-4 left-[21px] top-4 w-0.5 bg-gradient-to-b from-[#512462]/30 via-slate-200 to-slate-200 sm:left-[25px]"
                />

                {group.items.map((event) => {
                  const meta = eventVisualMeta(event);
                  const Icon = meta.icon;
                  const hasControlledInBadges = event.badges.some((b) =>
                    isControlledBadgeText(b),
                  );

                  return (
                    <li
                      key={`${event.type}-${event.id}`}
                      className="relative flex items-start gap-3.5 sm:gap-4"
                    >
                      {/* Colored Icon Circle */}
                      <span
                        className={`relative z-10 mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.circleClass}`}
                        title={meta.typeLabel}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>

                      {/* Event Card */}
                      <article
                        className={`min-w-0 flex-1 rounded-2xl border bg-white p-4 shadow-xs transition ${meta.cardBorderClass}`}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <time
                                dateTime={event.occurredAt}
                                className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums"
                              >
                                {formatEventDate(event.occurredAt)}
                              </time>
                              <span className="text-[11px] font-medium text-slate-400">
                                {meta.typeLabel}
                              </span>
                            </div>

                            <h3 className="text-sm font-bold leading-snug text-[#1E293B] sm:text-[15px]">
                              {event.title}
                            </h3>

                            {event.subtitle && (
                              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                                {event.subtitle}
                              </p>
                            )}
                          </div>

                          {event.valueLabel && (
                            <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 tabular-nums">
                              <Scale
                                className="h-3 w-3 text-[#10B981]"
                                aria-hidden="true"
                              />
                              {event.valueLabel}
                            </span>
                          )}
                        </div>

                        {/* Badges */}
                        {(event.isControlledRx || event.badges.length > 0) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {event.isControlledRx && !hasControlledInBadges && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                <AlertTriangle
                                  className="h-3 w-3 text-amber-700"
                                  aria-hidden="true"
                                />
                                Controle Especial
                              </span>
                            )}

                            {event.badges.map((badge, idx) => {
                              const controlled = isControlledBadgeText(badge);
                              return (
                                <span
                                  key={`${badge}-${idx}`}
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    controlled
                                      ? "border border-amber-300 bg-amber-100 font-bold text-amber-900"
                                      : "border border-slate-200 bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  {controlled && (
                                    <AlertTriangle
                                      className="h-3 w-3 text-amber-700"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {badge}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {/* Action Links */}
                        {(onNavigateTab ||
                          (event.type === "document" &&
                            event.documentId &&
                            (event.hasSignedPdf || event.hasPdf)) ||
                          (event.type === "attachment" &&
                            event.attachmentId)) && (
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                            {event.type === "document" &&
                              event.documentId &&
                              event.hasSignedPdf && (
                                <a
                                  href={`/api/documents/${event.documentId}/signed-pdf`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                                >
                                  <FileCheck2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Abrir Assinado
                                  <ExternalLink
                                    className="h-3 w-3 opacity-70"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}

                            {event.type === "document" &&
                              event.documentId &&
                              !event.hasSignedPdf &&
                              event.hasPdf && (
                                <a
                                  href={`/api/documents/${event.documentId}/pdf`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#512462]/20 bg-[#F3ECF6] px-2.5 py-1.5 text-xs font-semibold text-[#512462] transition hover:bg-[#e7daf0]"
                                >
                                  <FileText
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Abrir PDF
                                  <ExternalLink
                                    className="h-3 w-3 opacity-70"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}

                            {event.type === "attachment" &&
                              event.attachmentId && (
                                <a
                                  href={`/api/attachments/${event.attachmentId}/file`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
                                >
                                  <Paperclip
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Abrir Anexo
                                  <ExternalLink
                                    className="h-3 w-3 opacity-70"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}

                            {onNavigateTab && (
                              <button
                                type="button"
                                onClick={() => onNavigateTab(event.linkTab)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-[#512462] cursor-pointer"
                              >
                                Ver na aba{" "}
                                <span className="font-semibold">
                                  {EVENT_TAB_LABELS[event.linkTab]}
                                </span>
                                <ArrowUpRight
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
