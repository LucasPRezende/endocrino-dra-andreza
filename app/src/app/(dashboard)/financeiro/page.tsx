"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Landmark,
  MessageCircle,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import type {
  ClinicSettlementDTO,
  ClinicSettlementPreviewDTO,
  DocumentDTO,
  DreSummaryDTO,
  FinanceDirection,
  FinanceStatus,
  FinancialEntryDTO,
  PartnerClinicDTO,
  SettlementStatus,
} from "@/lib/api-types";
import { getCurrentBrasiliaYm } from "@/lib/finance-rules";
import { formatCentsToBrl } from "@/lib/money";
import {
  buildClinicSettlementMessage,
  buildPaymentReceiptMessage,
  buildWhatsAppLink,
} from "@/lib/whatsapp-templates";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";
import {
  ConfirmDeleteEntryModal,
  ConfirmPaymentModal,
  ConfirmSettlementPaidModal,
  EmitReceiptModal,
  FINANCE_CATEGORY_LABELS,
  FINANCE_STATUS_LABELS,
  NewFinancialEntryModal,
} from "@/components/FinanceModals";

export const dynamic = "force-dynamic";

type ActiveTab = "settlements" | "entries";

const SETTLEMENT_STATUS_META: Record<
  SettlementStatus | "unclosed",
  { label: string; badgeClass: string }
> = {
  unclosed: {
    label: "Ainda não fechado",
    badgeClass: "bg-slate-100 text-slate-700",
  },
  open: {
    label: "Em aberto",
    badgeClass: "bg-[#F3ECF6] text-[#512462]",
  },
  sent: {
    label: "Enviado",
    badgeClass: "bg-sky-50 text-sky-700",
  },
  paid: {
    label: "Pago",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
};

const ENTRY_STATUS_BADGE: Record<FinanceStatus, string> = {
  paid: "bg-emerald-50 text-emerald-700",
  pending: "bg-amber-50 text-amber-800",
  waived: "bg-slate-100 text-slate-600",
};

function formatPeriodYmBr(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm.trim());
  if (!match) return periodYm;
  return `${match[2]}/${match[1]}`;
}

function hasPendingSettlementChanges(
  preview: ClinicSettlementPreviewDTO,
): boolean {
  if (!preview.settlement || preview.settlement.status === "paid") {
    return false;
  }
  const settlementId = preview.settlement.id;
  const hasUnlinkedBillable = preview.entries.some(
    (entry) => entry.status !== "waived" && entry.settlementId !== settlementId,
  );
  return (
    hasUnlinkedBillable ||
    preview.consultsCount !== preview.settlement.totalConsultsCount ||
    preview.totalAmountCents !== preview.settlement.totalAmountCents
  );
}

interface EntriesApiResponse {
  periodYm: string;
  entries: FinancialEntryDTO[];
  dre: DreSummaryDTO;
}

interface SettlementsApiResponse {
  periodYm: string;
  previews: ClinicSettlementPreviewDTO[];
}

export default function FinanceiroPage() {
  const [month, setMonth] = useState<string>(() => getCurrentBrasiliaYm());
  const [activeTab, setActiveTab] = useState<ActiveTab>("settlements");

  const [clinics, setClinics] = useState<PartnerClinicDTO[]>([]);
  const [dre, setDre] = useState<DreSummaryDTO | null>(null);
  const [entries, setEntries] = useState<FinancialEntryDTO[]>([]);
  const [settlements, setSettlements] = useState<ClinicSettlementPreviewDTO[]>(
    [],
  );

  // Filtros da aba Lançamentos do Mês
  const [directionFilter, setDirectionFilter] = useState<"" | FinanceDirection>(
    "",
  );
  const [statusFilter, setStatusFilter] = useState<"" | FinanceStatus>("");
  const [clinicFilter, setClinicFilter] = useState<string>("");

  const [loadingEntries, setLoadingEntries] = useState(true);
  const [loadingSettlements, setLoadingSettlements] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [issuedReceiptBanner, setIssuedReceiptBanner] = useState<{
    doc: DocumentDTO;
    whatsappUrl: string | null;
  } | null>(null);

  // Controle de cards expandidos na aba Fechamento por Clínica
  const [collapsedClinics, setCollapsedClinics] = useState<
    Record<string, boolean>
  >({});
  const [processingClinicId, setProcessingClinicId] = useState<string | null>(
    null,
  );
  const [markingSentId, setMarkingSentId] = useState<string | null>(null);
  const [whatsappPromptSettlementId, setWhatsappPromptSettlementId] = useState<
    string | null
  >(null);
  const [waConnected, setWaConnected] = useState(false);
  const [waSendingReceipt, setWaSendingReceipt] = useState(false);
  const [waSendingSettlementId, setWaSendingSettlementId] = useState<
    string | null
  >(null);

  // Modais
  const [newEntryModalOpen, setNewEntryModalOpen] = useState(false);
  const [payingEntry, setPayingEntry] = useState<FinancialEntryDTO | null>(
    null,
  );
  const [deletingEntry, setDeletingEntry] = useState<FinancialEntryDTO | null>(
    null,
  );
  const [payingSettlementPreview, setPayingSettlementPreview] =
    useState<ClinicSettlementPreviewDTO | null>(null);
  const [receiptEntry, setReceiptEntry] = useState<FinancialEntryDTO | null>(
    null,
  );

  const loadClinics = useCallback(async () => {
    try {
      const raw = await apiFetch<unknown>("/api/clinics?includeInactive=true");
      setClinics(unwrapList<PartnerClinicDTO>(raw, ["clinics"]));
    } catch {
      // Silencioso: a lista de clínicas é auxiliar para filtro/modal
    }
    try {
      const statusRes = await apiFetch<{ status: { connected: boolean } }>(
        "/api/whatsapp/status",
      );
      setWaConnected(Boolean(statusRes.status?.connected));
    } catch {
      setWaConnected(false);
    }
  }, []);

  async function handleSendReceiptPdfViaWa(doc: DocumentDTO) {
    if (waSendingReceipt) return;
    setWaSendingReceipt(true);
    setError(null);
    try {
      await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          type: "payment_receipt_pdf",
          documentId: doc.id,
        }),
      });
      setToast(`Recibo PDF ${doc.docCode} enviado no WhatsApp!`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar o recibo PDF pelo WhatsApp.",
      );
    } finally {
      setWaSendingReceipt(false);
    }
  }

  async function handleSendSettlementPdfViaWa(
    settlementId: string,
    clinicName: string,
  ) {
    if (waSendingSettlementId) return;
    setWaSendingSettlementId(settlementId);
    setError(null);
    try {
      await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          type: "clinic_settlement_pdf",
          settlementId,
        }),
      });
      setToast(`Extrato PDF enviado no WhatsApp de ${clinicName}!`);
      await loadSettlements();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar o extrato PDF pelo WhatsApp.",
      );
    } finally {
      setWaSendingSettlementId(null);
    }
  }

  const loadEntriesAndDre = useCallback(async () => {
    setLoadingEntries(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("month", month);
      if (directionFilter) params.set("direction", directionFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (clinicFilter) params.set("clinicId", clinicFilter);

      if (clinicFilter) {
        const [filteredRes, monthDreRes] = await Promise.all([
          apiFetch<EntriesApiResponse>(
            `/api/finance/entries?${params.toString()}`,
          ),
          apiFetch<EntriesApiResponse>(
            `/api/finance/entries?month=${encodeURIComponent(month)}`,
          ),
        ]);
        setEntries(filteredRes.entries ?? []);
        setDre(monthDreRes.dre ?? null);
      } else {
        const res = await apiFetch<EntriesApiResponse>(
          `/api/finance/entries?${params.toString()}`,
        );
        setEntries(res.entries ?? []);
        setDre(res.dre ?? null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os lançamentos financeiros.",
      );
    } finally {
      setLoadingEntries(false);
    }
  }, [month, directionFilter, statusFilter, clinicFilter]);

  const loadSettlements = useCallback(async () => {
    setLoadingSettlements(true);
    setError(null);
    try {
      const res = await apiFetch<SettlementsApiResponse>(
        `/api/finance/settlements?month=${encodeURIComponent(month)}`,
      );
      setSettlements(res.previews ?? []);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os fechamentos das clínicas.",
      );
    } finally {
      setLoadingSettlements(false);
    }
  }, [month]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadEntriesAndDre(), loadSettlements()]);
  }, [loadEntriesAndDre, loadSettlements]);

  useEffect(() => {
    void loadClinics();
  }, [loadClinics]);

  useEffect(() => {
    void loadEntriesAndDre();
  }, [loadEntriesAndDre]);

  useEffect(() => {
    void loadSettlements();
  }, [loadSettlements]);

  async function handleGenerateOrUpdateSettlement(
    preview: ClinicSettlementPreviewDTO,
  ) {
    setProcessingClinicId(preview.clinicId);
    setError(null);
    try {
      const raw = await apiFetch<unknown>("/api/finance/settlements", {
        method: "POST",
        body: JSON.stringify({
          clinicId: preview.clinicId,
          periodYm: preview.periodYm,
        }),
      });
      const settlement = unwrapItem<ClinicSettlementDTO>(raw, ["settlement"]);
      setToast(
        preview.settlement
          ? `Fechamento de ${preview.clinicName} atualizado (${formatCentsToBrl(settlement.totalAmountCents)}).`
          : `Mês fechado para ${preview.clinicName} (${formatCentsToBrl(settlement.totalAmountCents)}).`,
      );
      await refreshAll();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar o fechamento mensal da clínica.",
      );
    } finally {
      setProcessingClinicId(null);
    }
  }

  async function handleMarkSettlementSent(
    settlement: ClinicSettlementDTO,
    clinicName: string,
  ) {
    setMarkingSentId(settlement.id);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/finance/settlements/${settlement.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "sent" }),
      });
      setWhatsappPromptSettlementId(null);
      setToast(`Repasse de ${clinicName} marcado como Enviado.`);
      await loadSettlements();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o status do repasse.",
      );
    } finally {
      setMarkingSentId(null);
    }
  }

  function toggleClinicExpanded(clinicId: string) {
    setCollapsedClinics((prev) => ({
      ...prev,
      [clinicId]: !prev[clinicId],
    }));
  }

  const netPositive = (dre?.netProfitCents ?? 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Header + Seletor de Mês */}
      <section className="flex flex-col gap-4 rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs lg:flex-row lg:items-center lg:justify-between lg:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
            <Wallet className="h-3.5 w-3.5" />
            Gestão Financeira Volante
          </span>
          <h1 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#1E293B]">
            Financeiro & Repasses
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Acompanhe receitas, custos de deslocamento, lucro líquido e o
            fechamento mensal de salas com clínicas parceiras.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-1.5">
            <Calendar className="h-4 w-4 shrink-0 text-[#512462]" />
            <label htmlFor="finance-month-picker" className="sr-only">
              Competência (mês e ano)
            </label>
            <input
              id="finance-month-picker"
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              className="min-h-[36px] bg-transparent text-base font-semibold text-[#1E293B] focus:outline-none sm:text-sm"
            />
          </div>

          <button
            type="button"
            onClick={() => setNewEntryModalOpen(true)}
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Novo Lançamento
          </button>
        </div>
      </section>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fechar aviso"
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Toast Recibo Emitido com Atalhos */}
      {issuedReceiptBanner && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 sm:items-center">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981] sm:mt-0" />
            <span>
              Recibo <strong>{issuedReceiptBanner.doc.docCode}</strong>{" "}
              emitido com sucesso!
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/documents/${issuedReceiptBanner.doc.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#512462] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
            >
              <Eye className="h-3.5 w-3.5" />
              Abrir Recibo PDF
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>
            {waConnected && (
              <button
                type="button"
                disabled={waSendingReceipt}
                onClick={() =>
                  void handleSendReceiptPdfViaWa(issuedReceiptBanner.doc)
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waSendingReceipt
                  ? "Enviando PDF..."
                  : "Enviar Recibo PDF no WhatsApp"}
              </button>
            )}
            {issuedReceiptBanner.whatsappUrl && (
              <a
                href={issuedReceiptBanner.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  waConnected
                    ? "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100/60"
                    : "bg-[#10B981] text-white hover:bg-[#0ea271]"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waConnected ? "wa.me" : "Enviar via WhatsApp"}
              </a>
            )}
            <Link
              href={`/pacientes/${issuedReceiptBanner.doc.petId}?tab=documents`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
            >
              <FileText className="h-3.5 w-3.5" />
              Documentos do Paciente
            </Link>
            <button
              type="button"
              onClick={() => setIssuedReceiptBanner(null)}
              aria-label="Fechar aviso de recibo"
              className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Fechar erro"
            className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cards da DRE Simples do Mês */}
      <section aria-label={`Resumo DRE de ${formatPeriodYmBr(month)}`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Receita Bruta */}
          <article className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Receita Bruta
              </span>
              <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <p className="font-heading mt-3 text-2xl font-bold text-[#1E293B]">
              {dre ? formatCentsToBrl(dre.grossRevenueCents) : "—"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>
                Recebido:{" "}
                <strong className="text-emerald-700">
                  {dre ? formatCentsToBrl(dre.receivedRevenueCents) : "—"}
                </strong>
              </span>
              <span>
                A receber:{" "}
                <strong className="text-amber-700">
                  {dre ? formatCentsToBrl(dre.pendingRevenueCents) : "—"}
                </strong>
              </span>
            </div>
          </article>

          {/* Aluguel de Salas */}
          <article className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Aluguel de Salas
              </span>
              <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                <Building2 className="h-4 w-4" />
              </span>
            </div>
            <p className="font-heading mt-3 text-2xl font-bold text-[#1E293B]">
              {dre ? formatCentsToBrl(dre.roomFeesCents) : "—"}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Taxas de sala em clínicas parceiras (competência{" "}
              {formatPeriodYmBr(month)})
            </p>
          </article>

          {/* Custos Operacionais */}
          <article className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Custos Operacionais
              </span>
              <span className="rounded-xl bg-rose-50 p-2 text-rose-600">
                <ArrowDownRight className="h-4 w-4" />
              </span>
            </div>
            <p className="font-heading mt-3 text-2xl font-bold text-[#1E293B]">
              {dre ? formatCentsToBrl(dre.operationalCostsCents) : "—"}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Combustível, insumos, taxas de cartão e impostos
            </p>
          </article>

          {/* Lucro Líquido Real */}
          <article
            className={`rounded-2xl border p-5 shadow-2xs ${
              netPositive
                ? "border-[#10B981]/30 bg-emerald-50/50"
                : "border-rose-200 bg-rose-50/50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Lucro Líquido Real
              </span>
              <span
                className={`rounded-xl p-2 ${
                  netPositive
                    ? "bg-emerald-100 text-[#10B981]"
                    : "bg-rose-100 text-rose-600"
                }`}
              >
                {netPositive ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <TrendingDown className="h-4 w-4" />
                )}
              </span>
            </div>
            <p
              className={`font-heading mt-3 text-2xl font-bold ${
                netPositive ? "text-[#10B981]" : "text-rose-600"
              }`}
            >
              {dre ? formatCentsToBrl(dre.netProfitCents) : "—"}
            </p>
            <p className="mt-2 text-xs text-slate-600">
              Em caixa:{" "}
              <strong
                className={
                  (dre?.cashNetProfitCents ?? 0) >= 0
                    ? "text-[#10B981]"
                    : "text-rose-600"
                }
              >
                {dre ? formatCentsToBrl(dre.cashNetProfitCents) : "—"}
              </strong>
            </p>
          </article>
        </div>
      </section>

      {/* Navegação por Abas */}
      <section className="space-y-4">
        <div
          role="tablist"
          aria-label="Visões financeiras do mês"
          className="flex flex-wrap gap-2 rounded-2xl border border-[#512462]/12 bg-white p-1.5 shadow-2xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settlements"}
            onClick={() => setActiveTab("settlements")}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial ${
              activeTab === "settlements"
                ? "bg-[#512462] text-white shadow-xs"
                : "text-slate-600 hover:bg-[#F3ECF6]/60 hover:text-[#512462]"
            }`}
          >
            <Landmark className="h-4 w-4" />
            <span>Fechamento por Clínica Parceira</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                activeTab === "settlements"
                  ? "bg-white/20 text-white"
                  : "bg-[#F3ECF6] text-[#512462]"
              }`}
            >
              {settlements.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "entries"}
            onClick={() => setActiveTab("entries")}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial ${
              activeTab === "entries"
                ? "bg-[#512462] text-white shadow-xs"
                : "text-slate-600 hover:bg-[#F3ECF6]/60 hover:text-[#512462]"
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Lançamentos do Mês</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                activeTab === "entries"
                  ? "bg-white/20 text-white"
                  : "bg-[#F3ECF6] text-[#512462]"
              }`}
            >
              {entries.length}
            </span>
          </button>
        </div>

        {/* ABA 1: FECHAMENTO POR CLÍNICA PARCEIRA */}
        {activeTab === "settlements" && (
          <div role="tabpanel" className="space-y-4">
            {loadingSettlements ? (
              <div className="space-y-4">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
            ) : settlements.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
                <Building2 className="mx-auto h-10 w-10 text-slate-300" />
                <h2 className="font-heading mt-3 text-lg font-bold text-[#1E293B]">
                  Nenhum repasse de clínica em {formatPeriodYmBr(month)}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Quando atendimentos forem concluídos em clínicas parceiras ou
                  taxas de sala forem lançadas neste mês, os cards de fechamento
                  aparecerão aqui.
                </p>
              </div>
            ) : (
              settlements.map((preview) => {
                const settlement = preview.settlement;
                const statusKey: SettlementStatus | "unclosed" = settlement
                  ? settlement.status
                  : "unclosed";
                const statusMeta = SETTLEMENT_STATUS_META[statusKey];
                const isExpanded = !collapsedClinics[preview.clinicId];
                const needsUpdate = hasPendingSettlementChanges(preview);
                const isBusy = processingClinicId === preview.clinicId;

                const consultsToShow = settlement
                  ? settlement.totalConsultsCount
                  : preview.consultsCount;
                const amountToShow = settlement
                  ? settlement.totalAmountCents
                  : preview.totalAmountCents;

                const waMessage = buildClinicSettlementMessage({
                  clinicName: preview.clinicName,
                  periodYm: preview.periodYm,
                  consultsCount: consultsToShow,
                  totalAmountCents: amountToShow,
                });
                const waUrl = buildWhatsAppLink(
                  preview.clinicWhatsapp,
                  waMessage,
                );

                return (
                  <article
                    key={preview.clinicId}
                    className="overflow-hidden rounded-2xl border border-[#512462]/12 bg-white shadow-2xs"
                  >
                    <div className="p-5">
                      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                              {preview.clinicName}
                            </h2>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {needsUpdate && (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                Novos itens em aberto
                              </span>
                            )}
                          </div>

                          <p className="text-sm text-slate-600">
                            {preview.clinicCity}
                            {preview.clinicFinanceContact
                              ? ` · Financeiro: ${preview.clinicFinanceContact}`
                              : ""}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-600">
                            <span>
                              <strong>{preview.consultsCount}</strong>{" "}
                              {preview.consultsCount === 1
                                ? "atendimento com taxa"
                                : "atendimentos com taxa"}
                            </span>
                            {preview.waivedCount > 0 && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                                {preview.waivedCount}{" "}
                                {preview.waivedCount === 1
                                  ? "isento"
                                  : "isentos"}
                              </span>
                            )}
                            {settlement?.paidAt && (
                              <span className="text-emerald-700">
                                Quitado em{" "}
                                {formatDateBr(settlement.paidAt.slice(0, 10))}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F3ECF6]/70 px-4 py-3 md:flex-col md:items-end md:justify-center">
                          <span className="text-[11px] font-semibold tracking-wide text-[#512462]/80 uppercase">
                            Total do Repasse
                          </span>
                          <span className="font-heading text-xl font-bold text-[#512462]">
                            {formatCentsToBrl(amountToShow)}
                          </span>
                        </div>
                      </div>

                      {needsUpdate && (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                          Há novos atendimentos ou alterações neste mês ainda
                          não consolidados neste fechamento (previsto atual:{" "}
                          <strong>
                            {formatCentsToBrl(preview.totalAmountCents)}
                          </strong>{" "}
                          em {preview.consultsCount}{" "}
                          {preview.consultsCount === 1 ? "item" : "itens"}).
                          Clique em <strong>Atualizar Fechamento</strong>.
                        </div>
                      )}

                      {/* Ações do Fechamento */}
                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                        {(!settlement || needsUpdate) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleGenerateOrUpdateSettlement(preview)
                            }
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                isBusy ? "animate-spin" : ""
                              }`}
                            />
                            {isBusy
                              ? "Processando..."
                              : settlement
                                ? "Atualizar Fechamento"
                                : "Fechar Mês"}
                          </button>
                        )}

                        {settlement && (
                          <>
                            <a
                              href={`/api/finance/settlements/${settlement.id}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#512462] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Extrato PDF (A4)
                              <ExternalLink className="h-3 w-3 opacity-80" />
                            </a>

                            <a
                              href={`/api/finance/settlements/${settlement.id}/statement`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Abrir Extrato (PDF / Imprimir)
                              <ExternalLink className="h-3 w-3 opacity-70" />
                            </a>

                            {waConnected && waUrl && (
                              <button
                                type="button"
                                disabled={
                                  waSendingSettlementId === settlement.id
                                }
                                onClick={() =>
                                  void handleSendSettlementPdfViaWa(
                                    settlement.id,
                                    preview.clinicName,
                                  )
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {waSendingSettlementId === settlement.id
                                  ? "Enviando PDF..."
                                  : "Enviar Extrato PDF"}
                              </button>
                            )}

                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => {
                                  if (settlement.status === "open") {
                                    setWhatsappPromptSettlementId(
                                      settlement.id,
                                    );
                                  }
                                }}
                                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                                  waConnected
                                    ? "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                                    : "bg-[#10B981] text-white hover:bg-[#0ea271]"
                                }`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                {waConnected ? "wa.me" : "Enviar no WhatsApp"}
                              </a>
                            ) : (
                              <span
                                title="Cadastre o WhatsApp na página de Clínicas Parceiras para enviar por aqui"
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-400"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WhatsApp não cadastrado
                              </span>
                            )}

                            {settlement.status === "open" && (
                              <button
                                type="button"
                                disabled={markingSentId === settlement.id}
                                onClick={() =>
                                  void handleMarkSettlementSent(
                                    settlement,
                                    preview.clinicName,
                                  )
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60"
                              >
                                <Send className="h-3.5 w-3.5" />
                                {markingSentId === settlement.id
                                  ? "Atualizando..."
                                  : "Marcar como Enviado"}
                              </button>
                            )}

                            {settlement.status !== "paid" && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPayingSettlementPreview(preview)
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Marcar Repasse como Pago
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleClinicExpanded(preview.clinicId)}
                          className="ml-auto inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          {isExpanded ? (
                            <>
                              Ocultar itens ({preview.entries.length})
                              <ChevronUp className="h-4 w-4" />
                            </>
                          ) : (
                            <>
                              Ver itens ({preview.entries.length})
                              <ChevronDown className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      </div>

                      {settlement &&
                        settlement.status === "open" &&
                        whatsappPromptSettlementId === settlement.id && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                            <span>
                              WhatsApp aberto para{" "}
                              <strong>{preview.clinicName}</strong>. Deseja
                              marcar este fechamento como{" "}
                              <strong>Enviado</strong>?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setWhatsappPromptSettlementId(null)
                                }
                                className="rounded-lg px-2.5 py-1 font-semibold text-sky-700 hover:bg-sky-100"
                              >
                                Manter Em aberto
                              </button>
                              <button
                                type="button"
                                disabled={markingSentId === settlement.id}
                                onClick={() =>
                                  void handleMarkSettlementSent(
                                    settlement,
                                    preview.clinicName,
                                  )
                                }
                                className="rounded-lg bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                              >
                                Sim, marcar como Enviado
                              </button>
                            </div>
                          </div>
                        )}
                    </div>

                    {/* Tabela resumida dos itens da clínica */}
                    {isExpanded && (
                      <div className="border-t border-slate-100 bg-[#FAFAFA] px-5 py-4">
                        {preview.entries.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Nenhuma taxa de sala registrada neste mês para esta
                            clínica.
                          </p>
                        ) : (
                          <>
                            {/* Mobile */}
                            <div className="space-y-2.5 md:hidden">
                              {preview.entries.map((entry) => (
                                <div
                                  key={entry.id}
                                  className="rounded-xl border border-slate-200/80 bg-white p-3 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-500">
                                      {formatDateBr(entry.competenceDate)}
                                    </span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                        ENTRY_STATUS_BADGE[entry.status]
                                      }`}
                                    >
                                      {FINANCE_STATUS_LABELS[entry.status]}
                                    </span>
                                  </div>
                                  <p className="mt-1 font-medium text-[#1E293B]">
                                    {entry.description}
                                  </p>
                                  <div className="mt-1.5 flex items-center justify-between text-slate-500">
                                    <span>
                                      {FINANCE_CATEGORY_LABELS[entry.category]}
                                    </span>
                                    <span className="font-semibold text-[#1E293B]">
                                      {formatCentsToBrl(entry.amountCents)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Desktop */}
                            <div className="hidden overflow-x-auto md:block">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-200 text-slate-500">
                                    <th className="py-2 pr-3 font-semibold">
                                      Data
                                    </th>
                                    <th className="py-2 pr-3 font-semibold">
                                      Descrição / Atendimento
                                    </th>
                                    <th className="py-2 pr-3 font-semibold">
                                      Categoria
                                    </th>
                                    <th className="py-2 pr-3 font-semibold">
                                      Status
                                    </th>
                                    <th className="py-2 text-right font-semibold">
                                      Valor
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200/70">
                                  {preview.entries.map((entry) => (
                                    <tr key={entry.id}>
                                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">
                                        {formatDateBr(entry.competenceDate)}
                                      </td>
                                      <td className="py-2.5 pr-3 font-medium text-[#1E293B]">
                                        {entry.description}
                                      </td>
                                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">
                                        {
                                          FINANCE_CATEGORY_LABELS[
                                            entry.category
                                          ]
                                        }
                                      </td>
                                      <td className="py-2.5 pr-3 whitespace-nowrap">
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                            ENTRY_STATUS_BADGE[entry.status]
                                          }`}
                                        >
                                          {FINANCE_STATUS_LABELS[entry.status]}
                                        </span>
                                      </td>
                                      <td className="py-2.5 text-right font-semibold whitespace-nowrap text-[#1E293B]">
                                        {formatCentsToBrl(entry.amountCents)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* ABA 2: LANÇAMENTOS DO MÊS */}
        {activeTab === "entries" && (
          <div role="tabpanel" className="space-y-4">
            {/* Filtros */}
            <section className="rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#512462] uppercase">
                <Filter className="h-3.5 w-3.5" />
                Filtros de Lançamentos
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="filter-direction"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Direção
                  </label>
                  <select
                    id="filter-direction"
                    value={directionFilter}
                    onChange={(e) =>
                      setDirectionFilter(
                        e.target.value as "" | FinanceDirection,
                      )
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  >
                    <option value="">Todas</option>
                    <option value="income">Entradas (Receitas)</option>
                    <option value="expense">Saídas (Despesas)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-status"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Status
                  </label>
                  <select
                    id="filter-status"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as "" | FinanceStatus)
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  >
                    <option value="">Todos</option>
                    <option value="paid">Pago</option>
                    <option value="pending">Pendente</option>
                    <option value="waived">Isento</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-clinic"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Clínica Parceira
                  </label>
                  <select
                    id="filter-clinic"
                    value={clinicFilter}
                    onChange={(e) => setClinicFilter(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  >
                    <option value="">Todas as clínicas</option>
                    {clinics.map((clinic) => (
                      <option key={clinic.id} value={clinic.id}>
                        {clinic.name} ({clinic.city})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Lista de Lançamentos */}
            {loadingEntries ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
                <Receipt className="mx-auto h-10 w-10 text-slate-300" />
                <h2 className="font-heading mt-3 text-lg font-bold text-[#1E293B]">
                  Nenhum lançamento encontrado
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {directionFilter || statusFilter || clinicFilter
                    ? "Tente ajustar os filtros selecionados."
                    : `Ainda não há lançamentos em ${formatPeriodYmBr(month)}.`}
                </p>
                <button
                  type="button"
                  onClick={() => setNewEntryModalOpen(true)}
                  className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
                >
                  <Plus className="h-4 w-4" />
                  Novo Lançamento
                </button>
              </div>
            ) : (
              <>
                {/* Cards no Mobile */}
                <div className="space-y-3 md:hidden">
                  {entries.map((entry) => {
                    const isIncome = entry.direction === "income";
                    const amountColor =
                      entry.status === "waived"
                        ? "text-slate-400"
                        : isIncome
                          ? "text-[#10B981]"
                          : "text-rose-600";
                    const prefix = isIncome ? "+" : "-";

                    return (
                      <article
                        key={entry.id}
                        className="rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-medium text-slate-500">
                              {formatDateBr(entry.competenceDate)} ·{" "}
                              {FINANCE_CATEGORY_LABELS[entry.category]}
                            </span>
                            <h3 className="mt-0.5 text-sm font-semibold text-[#1E293B]">
                              {entry.description}
                            </h3>
                            {(entry.clinicName || entry.paymentMethod) && (
                              <p className="mt-1 text-xs text-slate-500">
                                {[entry.clinicName, entry.paymentMethod]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                              ENTRY_STATUS_BADGE[entry.status]
                            }`}
                          >
                            {FINANCE_STATUS_LABELS[entry.status]}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                          <span
                            className={`font-heading text-base font-bold ${amountColor}`}
                          >
                            {prefix} {formatCentsToBrl(entry.amountCents)}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            {isIncome && entry.status === "paid" && (
                              <button
                                type="button"
                                onClick={() => setReceiptEntry(entry)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                Recibo PDF
                              </button>
                            )}
                            {entry.status === "pending" && (
                              <button
                                type="button"
                                onClick={() => setPayingEntry(entry)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0ea271]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Dar Baixa
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeletingEntry(entry)}
                              aria-label={`Excluir lançamento ${entry.description}`}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Excluir
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Tabela limpa no Desktop */}
                <div className="hidden overflow-hidden rounded-2xl border border-[#512462]/12 bg-white shadow-2xs md:block">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-[#FAFAFA] text-xs text-slate-500 uppercase">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Data</th>
                          <th className="px-4 py-3 font-semibold">
                            Descrição / Clínica
                          </th>
                          <th className="px-4 py-3 font-semibold">Categoria</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Valor
                          </th>
                          <th className="px-4 py-3 text-right font-semibold">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {entries.map((entry) => {
                          const isIncome = entry.direction === "income";
                          const amountColor =
                            entry.status === "waived"
                              ? "text-slate-400"
                              : isIncome
                                ? "text-[#10B981]"
                                : "text-rose-600";
                          const prefix = isIncome ? "+" : "-";

                          return (
                            <tr
                              key={entry.id}
                              className="transition-colors hover:bg-[#FAFAFA]"
                            >
                              <td className="px-4 py-3.5 text-xs whitespace-nowrap text-slate-600">
                                {formatDateBr(entry.competenceDate)}
                              </td>
                              <td className="px-4 py-3.5">
                                <p className="font-medium text-[#1E293B]">
                                  {entry.description}
                                </p>
                                {(entry.clinicName || entry.paymentMethod) && (
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    {[entry.clinicName, entry.paymentMethod]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-xs whitespace-nowrap text-slate-600">
                                {FINANCE_CATEGORY_LABELS[entry.category]}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                    ENTRY_STATUS_BADGE[entry.status]
                                  }`}
                                >
                                  {FINANCE_STATUS_LABELS[entry.status]}
                                </span>
                              </td>
                              <td
                                className={`font-heading px-4 py-3.5 text-right font-bold whitespace-nowrap ${amountColor}`}
                              >
                                {prefix} {formatCentsToBrl(entry.amountCents)}
                              </td>
                              <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
                                  {isIncome && entry.status === "paid" && (
                                    <button
                                      type="button"
                                      onClick={() => setReceiptEntry(entry)}
                                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#512462]/20 bg-[#F3ECF6] px-2.5 py-1 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                                    >
                                      <Receipt className="h-3.5 w-3.5" />
                                      Recibo PDF
                                    </button>
                                  )}
                                  {entry.status === "pending" && (
                                    <button
                                      type="button"
                                      onClick={() => setPayingEntry(entry)}
                                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#10B981] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0ea271]"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Dar Baixa
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDeletingEntry(entry)}
                                    aria-label={`Excluir lançamento ${entry.description}`}
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Excluir
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Modais Financeiros */}
      <NewFinancialEntryModal
        open={newEntryModalOpen}
        onClose={() => setNewEntryModalOpen(false)}
        clinics={clinics}
        defaultMonth={month}
        onCreated={(created) => {
          setToast(
            `Lançamento "${created.description}" (${formatCentsToBrl(created.amountCents)}) registrado.`,
          );
          void refreshAll();
        }}
      />

      <ConfirmPaymentModal
        entry={payingEntry}
        onClose={() => setPayingEntry(null)}
        onUpdated={(updated) => {
          setToast(
            `Baixa confirmada para "${updated.description}" (${updated.paymentMethod ?? "Pago"}).`,
          );
          void refreshAll();
        }}
      />

      <ConfirmDeleteEntryModal
        entry={deletingEntry}
        onClose={() => setDeletingEntry(null)}
        onDeleted={() => {
          setToast("Lançamento financeiro excluído com sucesso.");
          void refreshAll();
        }}
      />

      <ConfirmSettlementPaidModal
        preview={payingSettlementPreview}
        onClose={() => setPayingSettlementPreview(null)}
        onConfirmed={(settlement) => {
          setToast(
            `Repasse de ${settlement.clinicName} marcado como Pago e taxas de sala baixadas.`,
          );
          void refreshAll();
        }}
      />

      <EmitReceiptModal
        entry={receiptEntry}
        onClose={() => setReceiptEntry(null)}
        onIssued={(doc, tutorPhone) => {
          const payload =
            doc.payloadJson && typeof doc.payloadJson === "object"
              ? (doc.payloadJson as Record<string, unknown>)
              : {};
          const payerName =
            typeof payload.payerName === "string"
              ? payload.payerName
              : "Responsável Legal";
          const petName =
            typeof payload.petName === "string" ? payload.petName : "Paciente";
          const totalAmountCents =
            typeof payload.totalAmountCents === "number" &&
            Number.isSafeInteger(payload.totalAmountCents)
              ? Math.max(0, payload.totalAmountCents)
              : 0;
          const paymentMethod =
            typeof payload.paymentMethod === "string"
              ? payload.paymentMethod
              : "Confirmado";

          const whatsappUrl = tutorPhone
            ? buildWhatsAppLink(
                tutorPhone,
                buildPaymentReceiptMessage({
                  tutorName: payerName,
                  petName,
                  docCode: doc.docCode,
                  amountCents: totalAmountCents,
                  paymentMethod,
                }),
              )
            : null;

          setIssuedReceiptBanner({ doc, whatsappUrl });
        }}
      />
    </div>
  );
}
