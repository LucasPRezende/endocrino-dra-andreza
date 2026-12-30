"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  Cat,
  Check,
  CheckCircle2,
  Clock,
  Dog,
  Home,
  MapPin,
  MessageCircle,
  Navigation,
  PawPrint,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type {
  AppointmentDTO,
  AppointmentStatus,
  DashboardSummaryDTO,
  VisitType,
} from "@/lib/api-types";
import { formatCentsToBrl } from "@/lib/money";
import {
  buildAppointmentConfirmationMessage,
  buildGoogleMapsSearchUrl,
  buildReturnReminderMessage,
  buildWhatsAppLink,
} from "@/lib/whatsapp-templates";
import { CompleteAppointmentModal } from "@/components/CompleteAppointmentModal";
import { WhatsappReviewQueuePanel } from "@/components/WhatsappReviewQueuePanel";
import {
  ApiError,
  SPECIES_LABELS,
  apiFetch,
  buildWhatsAppUrl,
  formatDateBr,
  formatPhoneDisplay,
  unwrapItem,
} from "@/components/ui-helpers";

export const dynamic = "force-dynamic";

type DashboardTab = "today" | "returns" | "whatsapp" | "directory";

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  first_consult: "1ª Consulta",
  return_free: "Retorno Gratuito",
  return_paid: "Retorno Pago",
  glycemic_curve: "Curva Glicêmica",
  test_procedure: "Teste / Procedimento",
};

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; badgeClass: string }
> = {
  scheduled: {
    label: "Agendado",
    badgeClass: "bg-[#F3ECF6] text-[#512462] ring-1 ring-[#512462]/15",
  },
  confirmed: {
    label: "Confirmado",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
  completed: {
    label: "Concluído",
    badgeClass: "bg-[#10B981] text-white",
  },
  cancelled: {
    label: "Cancelado",
    badgeClass: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  },
  no_show: {
    label: "Falta",
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  },
};

function formatTimeBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function buildLocationLabel(appt: AppointmentDTO): string {
  if (appt.locationType === "clinic") {
    return appt.clinicName
      ? `${appt.clinicName} (${appt.city})`
      : `Clínica Parceira (${appt.city})`;
  }
  const addr = appt.addressOverride || appt.tutorAddress;
  return addr
    ? `Domicílio — ${addr}, ${appt.city}`
    : `Atendimento domiciliar (${appt.city})`;
}

function buildRouteQuery(appt: AppointmentDTO): string | null {
  if (appt.locationType === "clinic") {
    const parts = [appt.clinicName, appt.clinicAddress, appt.city].filter(
      (v): v is string => Boolean(v && v.trim()),
    );
    return parts.length > 0 ? parts.join(", ") : null;
  }
  const addr = appt.addressOverride || appt.tutorAddress;
  const parts = [addr, appt.city].filter((v): v is string =>
    Boolean(v && v.trim()),
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

export default function DashboardHomePage() {
  const [summary, setSummary] = useState<DashboardSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DashboardTab>("today");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [completingAppointment, setCompletingAppointment] =
    useState<AppointmentDTO | null>(null);
  const [waConnected, setWaConnected] = useState(false);
  const [waSendingKey, setWaSendingKey] = useState<string | null>(null);
  const [pendingWaReviewCount, setPendingWaReviewCount] = useState(0);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>("/api/dashboard/summary");
      const data = unwrapItem<DashboardSummaryDTO>(raw, ["summary"]);
      setSummary(data);
      setPendingWaReviewCount(data.pendingWhatsappReviewCount ?? 0);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar o resumo do dia.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    apiFetch<{ status: { connected: boolean } }>("/api/whatsapp/status")
      .then((res) => setWaConnected(Boolean(res.status?.connected)))
      .catch(() => setWaConnected(false));
  }, []);

  async function handleSendDirectWa(
    key: string,
    payload:
      | { type: "appointment_confirm"; appointmentId: string }
      | { type: "return_reminder"; appointmentId: string },
    successText: string,
  ) {
    if (waSendingKey) return;
    setWaSendingKey(key);
    setError(null);
    try {
      await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setToast(successText);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar via Evolution API. Use o botão wa.me ao lado.",
      );
    } finally {
      setWaSendingKey(null);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handleConfirmAppointment(apptId: string) {
    if (confirmingId) return;
    setConfirmingId(apptId);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/appointments/${apptId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "confirmed" }),
      });
      setToast("Atendimento confirmado.");
      await loadSummary();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível confirmar o atendimento.",
      );
    } finally {
      setConfirmingId(null);
    }
  }

  function renderAppointmentCard(appt: AppointmentDTO) {
    const statusMeta = STATUS_META[appt.status];
    const waMessage = buildAppointmentConfirmationMessage({
      tutorName: appt.tutorName,
      petName: appt.petName,
      scheduledAt: appt.scheduledAt,
      locationLabel: buildLocationLabel(appt),
      visitType: appt.visitType,
    });
    const waLink = buildWhatsAppLink(appt.tutorPhone, waMessage);
    const mapsUrl = buildGoogleMapsSearchUrl(buildRouteQuery(appt));
    const canConfirm = appt.status === "scheduled";
    const canComplete =
      appt.status === "scheduled" ||
      appt.status === "confirmed" ||
      appt.status === "no_show";

    return (
      <article
        key={appt.id}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-[#FAFAFA] p-4 transition-colors hover:border-[#512462]/25 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1E293B] ring-1 ring-slate-200">
              <Clock className="h-3.5 w-3.5 text-[#512462]" />
              {formatTimeBr(appt.scheduledAt)} ({appt.durationMin}m)
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200">
              {VISIT_TYPE_LABELS[appt.visitType]}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <Link
              href={`/pacientes/${appt.petId}`}
              className="font-heading text-base font-bold text-[#1E293B] hover:text-[#512462] hover:underline"
            >
              {appt.petName}
            </Link>
            <span className="text-xs text-slate-500">
              ({SPECIES_LABELS[appt.petSpecies]}) · Resp. Legal:{" "}
              <strong className="font-semibold text-slate-700">
                {appt.tutorName}
              </strong>
            </span>
          </div>

          <p className="flex items-center gap-1.5 text-xs font-medium text-[#512462]">
            {appt.locationType === "clinic" ? (
              <Building2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Home className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{buildLocationLabel(appt)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {waConnected && waLink && (
            <button
              type="button"
              disabled={waSendingKey === `appt-${appt.id}`}
              onClick={() =>
                void handleSendDirectWa(
                  `appt-${appt.id}`,
                  { type: "appointment_confirm", appointmentId: appt.id },
                  `Confirmação enviada no WhatsApp de ${appt.tutorName}.`,
                )
              }
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0ea271] disabled:opacity-60"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {waSendingKey === `appt-${appt.id}` ? "Enviando..." : "Enviar WhatsApp"}
            </button>
          )}
          {waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              title={waConnected ? "Abrir manualmente no wa.me" : "Enviar via WhatsApp"}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                waConnected
                  ? "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                  : "bg-[#10B981] text-white shadow-2xs hover:bg-[#0ea271]"
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {waConnected ? "wa.me" : "WhatsApp"}
            </a>
          )}
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] hover:bg-slate-50"
            >
              <Navigation className="h-3.5 w-3.5 text-[#512462]" />
              Rota
            </a>
          )}
          {canConfirm && (
            <button
              type="button"
              disabled={confirmingId === appt.id}
              onClick={() => void handleConfirmAppointment(appt.id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/25 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Confirmar
            </button>
          )}
          {canComplete && (
            <button
              type="button"
              onClick={() => setCompletingAppointment(appt)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#3f1b4d]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Concluir
            </button>
          )}
        </div>
      </article>
    );
  }

  const todayCount = summary?.todayAppointmentsCount ?? 0;
  const pendingReturnsCount = summary?.pendingReturnsCount ?? 0;
  const openSettlementsCount = summary?.openSettlementsCount ?? 0;

  return (
    <div className="space-y-6">
      {/* Page Header & Quick Actions */}
      <section className="flex flex-col gap-4 rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs lg:flex-row lg:items-center lg:justify-between lg:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            Central do Dia · Operação Volante
          </span>
          <h1 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#1E293B] sm:text-3xl">
            Olá, M. V. Andreza
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Atendimentos do dia, retornos pendentes e resultado financeiro do mês em um só lugar.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Link
            href="/agenda?novo=1"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#512462] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Agendar
          </Link>
          <Link
            href="/clinicas?nova=1"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3.5 py-2.5 text-xs font-semibold text-[#512462] transition-colors hover:bg-[#e9dcf0] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Nova Clínica
          </Link>
          <Link
            href="/pacientes?novo=pet"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#1E293B] transition-colors hover:bg-slate-50 sm:text-sm"
          >
            <Plus className="h-4 w-4 text-[#512462]" />
            Novo Resp. Legal / Pet
          </Link>
          <Link
            href="/financeiro"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 sm:text-sm"
          >
            <Receipt className="h-4 w-4 text-[#10B981]" />
            Fechar Mês
          </Link>
        </div>
      </section>

      {/* Open Settlements Banner */}
      {!loading && openSettlementsCount > 0 && (
        <Link
          href="/financeiro"
          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100"
        >
          <div className="flex items-center gap-2.5">
            <Receipt className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>{openSettlementsCount}</strong>{" "}
              {openSettlementsCount === 1
                ? "fechamento de clínica parceira em aberto"
                : "fechamentos de clínicas parceiras em aberto"}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-800">
            Ver Financeiro
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
        </div>
      )}

      {/* 4 Top KPI Summary Cards */}
      <section aria-label="Resumo operacional e financeiro">
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab("today")}
              className="group rounded-2xl border border-[#512462]/12 bg-white p-4 text-left shadow-2xs transition-all hover:border-[#512462]/30 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Atendimentos Hoje
                </span>
                <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                  <CalendarClock className="h-4 w-4" />
                </span>
              </div>
              <p className="font-heading mt-3 text-2xl font-bold text-[#1E293B] sm:text-3xl">
                {todayCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 group-hover:text-[#512462]">
                {todayCount === 0
                  ? "Agenda livre hoje"
                  : `${todayCount} atendimento(s) ativo(s)`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("returns")}
              className="group rounded-2xl border border-[#512462]/12 bg-white p-4 text-left shadow-2xs transition-all hover:border-[#512462]/30 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Retornos Vencendo
                </span>
                <span className="rounded-xl bg-amber-50 p-2 text-amber-600">
                  <CalendarPlus className="h-4 w-4" />
                </span>
              </div>
              <p className="font-heading mt-3 text-2xl font-bold text-[#1E293B] sm:text-3xl">
                {pendingReturnsCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 group-hover:text-[#512462]">
                {pendingReturnsCount === 0
                  ? "Nenhum retorno próximo"
                  : "Ver lista para convidar →"}
              </p>
            </button>

            <Link
              href="/financeiro"
              className="group rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs transition-all hover:border-[#512462]/30 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Receita do Mês
                </span>
                <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <p className="font-heading mt-3 truncate text-xl font-bold text-[#1E293B] sm:text-2xl">
                {formatCentsToBrl(summary?.monthGrossRevenueCents ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500 group-hover:text-[#512462]">
                Faturamento bruto →
              </p>
            </Link>

            <Link
              href="/financeiro"
              className="group rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs transition-all hover:border-[#512462]/30 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Lucro Líquido do Mês
                </span>
                <span className="rounded-xl bg-emerald-50 p-2 text-[#10B981]">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <p
                className={`font-heading mt-3 truncate text-xl font-bold sm:text-2xl ${
                  (summary?.monthNetProfitCents ?? 0) < 0
                    ? "text-rose-600"
                    : "text-[#10B981]"
                }`}
              >
                {formatCentsToBrl(summary?.monthNetProfitCents ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500 group-hover:text-[#512462]">
                Após taxas de sala e custos →
              </p>
            </Link>
          </div>
        )}
      </section>

      {/* Practical Mobile-First Tabs */}
      <div
        role="tablist"
        aria-label="Visões da Central do Dia"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#512462]/12 bg-white p-1.5 shadow-2xs sm:grid-cols-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "today"}
          onClick={() => setActiveTab("today")}
          className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === "today"
              ? "bg-[#512462] text-white shadow-2xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          Hoje & Amanhã
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "returns"}
          onClick={() => setActiveTab("returns")}
          className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === "returns"
              ? "bg-[#512462] text-white shadow-2xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          Retornos ({pendingReturnsCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "whatsapp"}
          onClick={() => setActiveTab("whatsapp")}
          className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === "whatsapp"
              ? "bg-[#512462] text-white shadow-2xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          WhatsApp{pendingWaReviewCount > 0 ? ` (${pendingWaReviewCount})` : ""}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "directory"}
          onClick={() => setActiveTab("directory")}
          className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === "directory"
              ? "bg-[#512462] text-white shadow-2xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          Pacientes & Clínicas
        </button>
      </div>

      {/* Tab 1: Hoje & Amanhã */}
      {activeTab === "today" && (
        <div className="space-y-6">
          {/* Hoje */}
          <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Atendimentos de Hoje ({summary?.todayAppointments.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Confirme por WhatsApp, abra a rota no mapa ou conclua com lançamento financeiro
                </p>
              </div>
              <Link
                href="/agenda"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#512462] hover:underline"
              >
                Abrir Agenda
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading ? (
                Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-24 animate-pulse rounded-2xl bg-slate-100"
                  />
                ))
              ) : !summary || summary.todayAppointments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
                  <CalendarClock className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">
                    Nenhum atendimento agendado para hoje.
                  </p>
                  <Link
                    href="/agenda?novo=1"
                    className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agendar Atendimento
                  </Link>
                </div>
              ) : (
                summary.todayAppointments.map(renderAppointmentCard)
              )}
            </div>
          </section>

          {/* Amanhã */}
          <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Atendimentos de Amanhã ({summary?.tomorrowAppointments.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Envie lembretes e confirmações antecipadas aos responsáveis legais
                </p>
              </div>
              <Link
                href="/agenda"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#512462] hover:underline"
              >
                Ver Semana
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading ? (
                <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              ) : !summary || summary.tomorrowAppointments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-5 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    Nenhum atendimento previsto para amanhã.
                  </p>
                </div>
              ) : (
                summary.tomorrowAppointments.map(renderAppointmentCard)
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Retornos Vencendo */}
      {activeTab === "returns" && (
        <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                Retornos Vencendo & Atrasados
              </h2>
              <p className="text-xs text-slate-500">
                Pacientes com retorno previsto até os próximos 14 dias sem novo agendamento
              </p>
            </div>
            <Link
              href="/agenda?novo=1"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#512462] hover:underline"
            >
              Novo Agendamento
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {loading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl bg-slate-100"
                />
              ))
            ) : !summary || summary.dueReturns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
                <p className="mt-2 text-sm font-medium text-slate-600">
                  Nenhum retorno vencendo nos próximos 14 dias.
                </p>
              </div>
            ) : (
              summary.dueReturns.map((ret) => {
                const waUrl = buildWhatsAppLink(
                  ret.tutorPhone,
                  buildReturnReminderMessage({
                    tutorName: ret.tutorName,
                    petName: ret.petName,
                    nextReturnDate: ret.nextReturnDate,
                  }),
                );

                const dueBadgeText = ret.isOverdue
                  ? `Venceu há ${Math.abs(ret.daysRemaining)} dia(s)`
                  : ret.daysRemaining === 0
                    ? "Vence hoje"
                    : `Em ${ret.daysRemaining} dia(s)`;

                const dueBadgeClass = ret.isOverdue
                  ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                  : ret.daysRemaining <= 3
                    ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    : "bg-[#F3ECF6] text-[#512462] ring-1 ring-[#512462]/15";

                return (
                  <article
                    key={ret.appointmentId}
                    className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-[#FAFAFA] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${dueBadgeClass}`}
                        >
                          {dueBadgeText} · {formatDateBr(ret.nextReturnDate)}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                          {VISIT_TYPE_LABELS[ret.visitType]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <Link
                          href={`/pacientes/${ret.petId}`}
                          className="font-heading text-base font-bold text-[#1E293B] hover:text-[#512462] hover:underline"
                        >
                          {ret.petName}
                        </Link>
                        <span className="text-xs text-slate-500">
                          ({SPECIES_LABELS[ret.petSpecies]}) · Resp. Legal:{" "}
                          <strong className="font-semibold text-slate-700">
                            {ret.tutorName}
                          </strong>{" "}
                          · {formatPhoneDisplay(ret.tutorPhone)}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500">
                        Último atendimento em {formatDateBr(ret.lastVisitAt)} ·{" "}
                        {ret.clinicName ? `${ret.clinicName} (${ret.city})` : ret.city}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {waConnected && waUrl && (
                        <button
                          type="button"
                          disabled={waSendingKey === `ret-${ret.appointmentId}`}
                          onClick={() =>
                            void handleSendDirectWa(
                              `ret-${ret.appointmentId}`,
                              {
                                type: "return_reminder",
                                appointmentId: ret.appointmentId,
                              },
                              `Convite de retorno enviado para ${ret.tutorName}.`,
                            )
                          }
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0ea271] disabled:opacity-60"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          {waSendingKey === `ret-${ret.appointmentId}`
                            ? "Enviando..."
                            : "Enviar Retorno"}
                        </button>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                            waConnected
                              ? "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                              : "bg-[#10B981] text-white shadow-2xs hover:bg-[#0ea271]"
                          }`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          {waConnected ? "wa.me" : "Convidar Retorno"}
                        </a>
                      )}
                      <Link
                        href={`/agenda?novo=1&petId=${ret.petId}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Agendar
                      </Link>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Tab 3: WhatsApp (Fila de Revisão & Histórico) */}
      {activeTab === "whatsapp" && (
        <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
          <WhatsappReviewQueuePanel
            onCountChange={(count) => setPendingWaReviewCount(count)}
            onToast={(msg) => setToast(msg)}
          />
        </section>
      )}

      {/* Tab 4: Pacientes & Clínicas */}
      {activeTab === "directory" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Recent Pets */}
          <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Pets Recentes ({summary?.petsCount ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Acesso rápido ao prontuário e contato com o responsável legal ({summary?.tutorsCount ?? 0} responsáveis)
                </p>
              </div>
              <Link
                href="/pacientes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#512462] hover:underline"
              >
                Ver todos
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-20 animate-pulse rounded-2xl bg-slate-100"
                  />
                ))
              ) : !summary || summary.recentPets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
                  <PawPrint className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">
                    Nenhum pet cadastrado ainda.
                  </p>
                  <Link
                    href="/pacientes?novo=pet"
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Cadastrar Pet
                  </Link>
                </div>
              ) : (
                summary.recentPets.map((pet) => {
                  const waUrl = buildWhatsAppUrl(
                    pet.tutorPhone,
                    `Olá ${pet.tutorName}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária) sobre o(a) ${pet.name}.`,
                  );
                  const SpeciesIcon = pet.species === "cat" ? Cat : Dog;
                  return (
                    <div
                      key={pet.id}
                      className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-3.5 transition-colors hover:border-[#512462]/25 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <Link
                        href={`/pacientes/${pet.id}`}
                        className="flex min-w-0 flex-1 items-start gap-3"
                      >
                        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                          <SpeciesIcon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-semibold text-[#1E293B]">
                              {pet.name}
                            </span>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#512462] ring-1 ring-[#512462]/15">
                              {SPECIES_LABELS[pet.species]}
                              {pet.breed ? ` · ${pet.breed}` : ""}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-600">
                            Resp. Legal:{" "}
                            <strong className="font-medium">
                              {pet.tutorName}
                            </strong>{" "}
                            · {formatPhoneDisplay(pet.tutorPhone)}
                          </p>
                          {pet.referringClinicName && (
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              Encaminhado por: {pet.referringClinicName}
                            </p>
                          )}
                        </div>
                      </Link>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0ea271]"
                            title="Enviar mensagem no WhatsApp do responsável legal"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        )}
                        <Link
                          href={`/pacientes/${pet.id}`}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                        >
                          Prontuário
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Active Partner Clinics */}
          <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Clínicas Parceiras ({summary?.activeClinicsCount ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Taxas de sala configuradas para atendimento volante
                </p>
              </div>
              <Link
                href="/clinicas"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#512462] hover:underline"
              >
                Gerenciar
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-20 animate-pulse rounded-2xl bg-slate-100"
                  />
                ))
              ) : !summary || summary.activeClinics.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
                  <Building2 className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">
                    Nenhuma clínica parceira cadastrada.
                  </p>
                  <Link
                    href="/clinicas?nova=1"
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Cadastrar Clínica
                  </Link>
                </div>
              ) : (
                summary.activeClinics.map((clinic) => {
                  const waUrl = buildWhatsAppUrl(
                    clinic.whatsapp,
                    `Olá equipe ${clinic.name}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária).`,
                  );
                  return (
                    <div
                      key={clinic.id}
                      className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold text-[#1E293B]">
                            {clinic.name}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Sala: {formatCentsToBrl(clinic.defaultRoomFeeCents)}
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#512462]" />
                          <span className="truncate">
                            {clinic.city}
                            {clinic.address ? ` · ${clinic.address}` : ""}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0ea271]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        )}
                        <Link
                          href="/clinicas"
                          className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                        >
                          Detalhes
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* Modal: Concluir Atendimento */}
      <CompleteAppointmentModal
        appointment={completingAppointment}
        onClose={() => setCompletingAppointment(null)}
        onCompleted={() => {
          setToast("Atendimento concluído e resumo atualizado.");
          void loadSummary();
        }}
      />
    </div>
  );
}
