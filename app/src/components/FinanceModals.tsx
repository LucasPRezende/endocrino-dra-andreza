"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Loader2,
  Receipt,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import type {
  ClinicSettlementDTO,
  ClinicSettlementPreviewDTO,
  DocumentDTO,
  FinanceCategory,
  FinanceDirection,
  FinanceStatus,
  FinancialEntryDTO,
  PartnerClinicDTO,
  PetListItemDTO,
} from "@/lib/api-types";
import {
  getBrasiliaDateYmd,
  getCurrentBrasiliaYm,
} from "@/lib/finance-rules";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";
import {
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export const PAYMENT_METHODS = [
  "Pix",
  "Cartão",
  "Dinheiro",
  "Transferência",
  "Boleto",
] as const;

export const FINANCE_CATEGORY_LABELS: Record<FinanceCategory, string> = {
  consult: "Consulta / Atendimento",
  travel_fee: "Taxa de deslocamento",
  package: "Pacote / Acompanhamento",
  room_fee: "Taxa de sala",
  fuel: "Combustível",
  supply: "Insumos clínicos",
  card_fee: "Taxa de cartão",
  tax: "Impostos / Tributos",
  other: "Outros",
};

export const FINANCE_STATUS_LABELS: Record<FinanceStatus, string> = {
  paid: "Pago",
  pending: "Pendente",
  waived: "Isento",
};

export const INCOME_CATEGORIES: ReadonlyArray<{
  value: FinanceCategory;
  label: string;
}> = [
  { value: "consult", label: "Consulta / Atendimento" },
  { value: "travel_fee", label: "Taxa de deslocamento" },
  { value: "package", label: "Pacote / Acompanhamento" },
  { value: "other", label: "Outras receitas" },
];

export const EXPENSE_CATEGORIES: ReadonlyArray<{
  value: FinanceCategory;
  label: string;
}> = [
  { value: "fuel", label: "Combustível" },
  { value: "supply", label: "Insumos clínicos" },
  { value: "room_fee", label: "Taxa de sala" },
  { value: "card_fee", label: "Taxa de maquininha / cartão" },
  { value: "tax", label: "Impostos / Tributos" },
  { value: "other", label: "Outras despesas" },
];

function getDefaultCompetenceDate(periodYm: string): string {
  const currentYm = getCurrentBrasiliaYm();
  if (periodYm === currentYm) {
    return getBrasiliaDateYmd();
  }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(periodYm)) {
    return `${periodYm}-01`;
  }
  return getBrasiliaDateYmd();
}

function formatPeriodYmBr(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm.trim());
  if (!match) return periodYm;
  return `${match[2]}/${match[1]}`;
}

interface NewFinancialEntryModalProps {
  open: boolean;
  onClose: () => void;
  clinics: PartnerClinicDTO[];
  defaultMonth: string;
  onCreated: (entry: FinancialEntryDTO) => void;
}

/**
 * Modal para criação de lançamento financeiro manual (receita ou despesa).
 */
export function NewFinancialEntryModal({
  open,
  onClose,
  clinics,
  defaultMonth,
  onCreated,
}: NewFinancialEntryModalProps) {
  const [direction, setDirection] = useState<FinanceDirection>("income");
  const [category, setCategory] = useState<FinanceCategory>("consult");
  const [clinicId, setClinicId] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [competenceDate, setCompetenceDate] = useState(() =>
    getDefaultCompetenceDate(defaultMonth),
  );
  const [status, setStatus] = useState<"paid" | "pending">("paid");
  const [paymentMethod, setPaymentMethod] = useState<string>("Pix");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDirection("income");
    setCategory("consult");
    setClinicId("");
    setDescription("");
    setAmountInput("");
    setCompetenceDate(getDefaultCompetenceDate(defaultMonth));
    setStatus("paid");
    setPaymentMethod("Pix");
    setError(null);
  }, [open, defaultMonth]);

  const categoryOptions = useMemo(
    () => (direction === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES),
    [direction],
  );

  const amountPreview = useMemo(() => {
    if (!amountInput.trim()) return null;
    try {
      const cents = parseBrlToCents(amountInput);
      if (cents <= 0) return null;
      return formatCentsToBrl(cents);
    } catch {
      return null;
    }
  }, [amountInput]);

  if (!open) return null;

  function handleDirectionChange(nextDirection: FinanceDirection) {
    setDirection(nextDirection);
    const validList =
      nextDirection === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!validList.some((item) => item.value === category)) {
      setCategory(validList[0].value);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 2) {
      setError("Informe uma descrição com pelo menos 2 caracteres.");
      return;
    }

    let amountCents = 0;
    try {
      amountCents = parseBrlToCents(amountInput);
      if (amountCents <= 0) {
        setError("Informe um valor maior que R$ 0,00.");
        return;
      }
    } catch {
      setError("Valor inválido. Use o formato em reais, como 250,00 ou 85,50.");
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(competenceDate)) {
      setError("Informe uma data de competência válida.");
      return;
    }

    const payload = {
      clinicId: clinicId || null,
      direction,
      category,
      description: trimmedDesc,
      amountCents,
      status,
      competenceDate,
      paymentMethod: paymentMethod.trim() || null,
    };

    setSaving(true);
    try {
      const raw = await apiFetch<unknown>("/api/finance/entries", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const created = unwrapItem<FinancialEntryDTO>(raw, ["entry"]);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o lançamento.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-finance-entry-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
              <Wallet className="h-4 w-4" />
            </span>
            <h2
              id="new-finance-entry-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Novo Lançamento Manual
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Direção */}
          <div>
            <span className="block text-sm font-medium text-[#1E293B]">
              Tipo de Lançamento *
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleDirectionChange("income")}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  direction === "income"
                    ? "border-[#10B981] bg-emerald-50 text-emerald-800 ring-2 ring-[#10B981]/20"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <ArrowUpCircle
                  className={`h-4 w-4 ${
                    direction === "income" ? "text-[#10B981]" : "text-slate-400"
                  }`}
                />
                Entrada (Receita)
              </button>
              <button
                type="button"
                onClick={() => handleDirectionChange("expense")}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  direction === "expense"
                    ? "border-rose-500 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <ArrowDownCircle
                  className={`h-4 w-4 ${
                    direction === "expense" ? "text-rose-600" : "text-slate-400"
                  }`}
                />
                Saída (Despesa)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="finance-category"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Categoria *
              </label>
              <select
                id="finance-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FinanceCategory)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              >
                {categoryOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="finance-clinic"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Clínica vinculada (opcional)
              </label>
              <select
                id="finance-clinic"
                value={clinicId}
                onChange={(e) => setClinicId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              >
                <option value="">Nenhuma (geral / domiciliar)</option>
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.name} — {clinic.city}
                    {clinic.isActive ? "" : " (inativa)"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="finance-description"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Descrição *
            </label>
            <input
              id="finance-description"
              type="text"
              required
              minLength={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                direction === "income"
                  ? "Ex.: Pacote de acompanhamento — Thor"
                  : "Ex.: Abastecimento rota Barra Mansa / Resende"
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="finance-amount"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Valor (R$) *
              </label>
              <input
                id="finance-amount"
                type="text"
                inputMode="decimal"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Ex.: 150,00"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {amountPreview
                  ? `Valor convertido: ${amountPreview}`
                  : "Digite o valor em reais (ex.: 150,00)"}
              </p>
            </div>

            <div>
              <label
                htmlFor="finance-date"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Data de competência *
              </label>
              <input
                id="finance-date"
                type="date"
                required
                value={competenceDate}
                onChange={(e) => setCompetenceDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="finance-status"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Status *
              </label>
              <select
                id="finance-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "paid" | "pending")
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              >
                <option value="paid">Pago</option>
                <option value="pending">Pendente</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="finance-method"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Forma de pagamento
              </label>
              <select
                id="finance-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              >
                <option value="">Não informado</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Salvar Lançamento"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmPaymentModalProps {
  entry: FinancialEntryDTO | null;
  onClose: () => void;
  onUpdated: (entry: FinancialEntryDTO) => void;
}

/**
 * Diálogo rápido para dar baixa em lançamento financeiro pendente.
 */
export function ConfirmPaymentModal({
  entry,
  onClose,
  onUpdated,
}: ConfirmPaymentModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<string>("Pix");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!entry) return;
    const matched = PAYMENT_METHODS.find((m) => m === entry.paymentMethod);
    setPaymentMethod(matched ?? "Pix");
    setError(null);
  }, [entry]);

  if (!entry) return null;
  const activeEntry = entry;

  async function handleConfirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const raw = await apiFetch<unknown>(
        `/api/finance/entries/${activeEntry.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: "paid",
            paymentMethod,
          }),
        },
      );
      const updated = unwrapItem<FinancialEntryDTO>(raw, ["entry"]);
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível confirmar o pagamento.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-payment-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-emerald-50 p-2 text-[#10B981]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <h2
              id="confirm-payment-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Confirmar Pagamento
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-slate-100 bg-[#FAFAFA] p-3.5 text-sm">
          <p className="font-semibold text-[#1E293B]">
            {activeEntry.description}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Competência: {formatDateBr(activeEntry.competenceDate)}
              {activeEntry.clinicName ? ` · ${activeEntry.clinicName}` : ""}
            </span>
            <span className="font-heading text-sm font-bold text-[#512462]">
              {formatCentsToBrl(activeEntry.amountCents)}
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleConfirm} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="confirm-payment-method"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Forma de pagamento *
            </label>
            <select
              id="confirm-payment-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
            >
              {saving ? "Confirmando..." : "Dar Baixa como Pago"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmDeleteEntryModalProps {
  entry: FinancialEntryDTO | null;
  onClose: () => void;
  onDeleted: (entryId: string) => void;
}

/**
 * Diálogo de confirmação para exclusão de lançamento financeiro, com tratamento de conflitos (409).
 */
export function ConfirmDeleteEntryModal({
  entry,
  onClose,
  onDeleted,
}: ConfirmDeleteEntryModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setError(null);
  }, [entry]);

  if (!entry) return null;
  const activeEntry = entry;

  async function handleDelete() {
    setError(null);
    setDeleting(true);
    try {
      await apiFetch<unknown>(`/api/finance/entries/${activeEntry.id}`, {
        method: "DELETE",
      });
      onDeleted(activeEntry.id);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o lançamento.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-entry-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-rose-50 p-2 text-rose-600">
              <Trash2 className="h-4 w-4" />
            </span>
            <h2
              id="delete-entry-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Excluir Lançamento
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-4 text-sm text-slate-600">
          Tem certeza que deseja excluir este lançamento? Esta ação remove o
          registro do mês e recalcula a DRE.
        </p>

        <div className="mt-3 rounded-2xl border border-slate-100 bg-[#FAFAFA] p-3.5 text-sm">
          <p className="font-semibold text-[#1E293B]">
            {activeEntry.description}
          </p>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
            <span>{formatDateBr(activeEntry.competenceDate)}</span>
            <span className="font-semibold text-[#1E293B]">
              {formatCentsToBrl(activeEntry.amountCents)}
            </span>
          </div>
        </div>

        {activeEntry.settlementId && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Este lançamento está vinculado a um fechamento mensal. Caso o
            repasse já esteja pago, a exclusão será bloqueada.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="min-h-[44px] rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? "Excluindo..." : "Confirmar Exclusão"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmSettlementPaidModalProps {
  preview: ClinicSettlementPreviewDTO | null;
  onClose: () => void;
  onConfirmed: (settlement: ClinicSettlementDTO) => void;
}

/**
 * Diálogo de confirmação para marcar repasse de clínica como pago,
 * alertando sobre a baixa automática das taxas de sala vinculadas.
 */
export function ConfirmSettlementPaidModal({
  preview,
  onClose,
  onConfirmed,
}: ConfirmSettlementPaidModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setError(null);
  }, [preview]);

  if (!preview || !preview.settlement) return null;
  const activeSettlement = preview.settlement;

  async function handleConfirm() {
    setError(null);
    setSaving(true);
    try {
      const raw = await apiFetch<unknown>(
        `/api/finance/settlements/${activeSettlement.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "paid" }),
        },
      );
      const updated = unwrapItem<ClinicSettlementDTO>(raw, ["settlement"]);
      onConfirmed(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível marcar o repasse como pago.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-settlement-paid-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-emerald-50 p-2 text-[#10B981]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <h2
              id="confirm-settlement-paid-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Marcar Repasse como Pago
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/60 p-4">
          <p className="font-heading text-base font-bold text-[#512462]">
            {preview.clinicName}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Período {formatPeriodYmBr(preview.periodYm)} ·{" "}
            {activeSettlement.totalConsultsCount}{" "}
            {activeSettlement.totalConsultsCount === 1
              ? "atendimento"
              : "atendimentos"}
          </p>
          <p className="font-heading mt-2 text-xl font-bold text-[#1E293B]">
            {formatCentsToBrl(activeSettlement.totalAmountCents)}
          </p>
        </div>

        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
          Ao confirmar, este repasse será marcado como <strong>Pago</strong> e
          todas as taxas de sala vinculadas neste fechamento receberão baixa
          automática no financeiro.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
          >
            {saving ? "Confirmando..." : "Confirmar Pagamento do Repasse"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const RECEIPT_PAYMENT_METHODS = [
  "Pix",
  "Cartão de Crédito",
  "Cartão de Débito",
  "Dinheiro",
  "Transferência",
] as const;

interface EmitReceiptModalProps {
  open?: boolean;
  entry: FinancialEntryDTO | null;
  onClose: () => void;
  onIssued: (doc: DocumentDTO, tutorPhone?: string | null) => void;
}

/**
 * Modal para emissão de Recibo de Pagamento em PDF (A4) a partir de um lançamento pago.
 */
export function EmitReceiptModal({
  open = true,
  entry,
  onClose,
  onIssued,
}: EmitReceiptModalProps) {
  const [pets, setPets] = useState<PetListItemDTO[]>([]);
  const [loadingPets, setLoadingPets] = useState(false);
  const [petSearch, setPetSearch] = useState("");
  const [selectedPetId, setSelectedPetId] = useState("");

  const [payerName, setPayerName] = useState("");
  const [payerCpf, setPayerCpf] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>("Pix");
  const [consolidateAppointment, setConsolidateAppointment] = useState(true);
  const [notes, setNotes] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);

  useEffect(() => {
    if (!open || !entry) return;
    setError(null);
    setPetSearch("");
    setSelectedPetId("");
    setPayerName("");
    setPayerCpf("");
    setNotes("");
    setConsolidateAppointment(true);

    const matchedMethod = RECEIPT_PAYMENT_METHODS.find(
      (m) => m.toLowerCase() === (entry.paymentMethod ?? "").toLowerCase(),
    );
    setPaymentMethod(
      matchedMethod ?? (entry.paymentMethod === "Cartão" ? "Cartão de Crédito" : "Pix"),
    );

    if (!entry.appointmentId) {
      let cancelled = false;
      setLoadingPets(true);
      apiFetch<unknown>("/api/pets")
        .then((raw) => {
          if (cancelled) return;
          setPets(unwrapList<PetListItemDTO>(raw, ["pets"]));
        })
        .catch(() => {
          if (!cancelled) setPets([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingPets(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [open, entry]);

  const filteredPets = useMemo(() => {
    const q = petSearch.trim().toLowerCase();
    if (!q) return pets;
    return pets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.tutorName.toLowerCase().includes(q),
    );
  }, [pets, petSearch]);

  const selectedPet = useMemo(
    () => pets.find((p) => p.id === selectedPetId) ?? null,
    [pets, selectedPetId],
  );

  if (!open || !entry) return null;
  const activeEntry = entry;
  const needsPetSelection = !activeEntry.appointmentId;

  function handleSelectPet(nextPetId: string) {
    setSelectedPetId(nextPetId);
    const found = pets.find((p) => p.id === nextPetId);
    if (found && !payerName.trim()) {
      setPayerName(found.tutorName);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (needsPetSelection && !selectedPetId) {
      setError(
        "Selecione o paciente e o Responsável Legal para vincular o recibo.",
      );
      return;
    }

    setIssuing(true);
    try {
      const body: Record<string, unknown> = {
        paymentMethod: paymentMethod.trim() || "Pix",
      };

      if (needsPetSelection) {
        body.petId = selectedPetId;
      } else {
        body.consolidateAppointment = consolidateAppointment;
      }

      if (payerName.trim()) {
        body.payerName = payerName.trim();
      }
      if (payerCpf.trim()) {
        body.payerCpf = payerCpf.trim();
      }
      if (notes.trim()) {
        body.notes = notes.trim();
      }

      const raw = await apiFetch<unknown>(
        `/api/finance/entries/${activeEntry.id}/receipt`,
        {
          method: "POST",
          body: JSON.stringify(body),
        },
      );
      const doc = unwrapItem<DocumentDTO>(raw, ["document"]);
      onIssued(doc, selectedPet?.tutorPhone ?? null);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir o recibo de pagamento.",
      );
    } finally {
      setIssuing(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="emit-receipt-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
              <Receipt className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="emit-receipt-modal-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                Emitir Recibo de Pagamento (PDF)
              </h2>
              <p className="text-xs text-slate-500">
                Documento timbrado A4 · CRMV-RJ Nº 17386
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/60 p-3.5 text-sm">
          <p className="font-semibold text-[#1E293B]">
            {activeEntry.description}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Competência: {formatDateBr(activeEntry.competenceDate)}
              {activeEntry.clinicName ? ` · ${activeEntry.clinicName}` : ""}
            </span>
            <span className="font-heading text-base font-bold text-[#512462]">
              {formatCentsToBrl(activeEntry.amountCents)}
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {needsPetSelection ? (
            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-3.5">
              <p className="text-xs font-semibold text-[#512462]">
                Vincular Paciente & Responsável Legal *
              </p>
              <input
                type="search"
                value={petSearch}
                onChange={(e) => setPetSearch(e.target.value)}
                placeholder="Filtrar por nome do pet ou Responsável Legal..."
                aria-label="Filtrar paciente ou Responsável Legal"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
              <select
                id="receipt-pet-select"
                required
                value={selectedPetId}
                onChange={(e) => handleSelectPet(e.target.value)}
                disabled={loadingPets}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              >
                <option value="">
                  {loadingPets
                    ? "Carregando pacientes..."
                    : "Selecione o Pet / Responsável Legal..."}
                </option>
                {filteredPets.map((pet) => (
                  <option key={pet.id} value={pet.id}>
                    {pet.name} — Resp. Legal: {pet.tutorName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={consolidateAppointment}
                onChange={(e) => setConsolidateAppointment(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>
                <strong>Consolidar atendimento completo</strong> — incluir no
                mesmo recibo outros itens pagos deste atendimento (ex.: taxa de
                deslocamento).
              </span>
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="receipt-payer-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Responsável Legal pagador (opcional)
              </label>
              <input
                id="receipt-payer-name"
                type="text"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="Usar nome do cadastro"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="receipt-payer-cpf"
                className="block text-xs font-semibold text-slate-700"
              >
                CPF do Responsável Legal (opcional)
              </label>
              <input
                id="receipt-payer-cpf"
                type="text"
                value={payerCpf}
                onChange={(e) => setPayerCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="receipt-payment-method"
              className="block text-xs font-semibold text-slate-700"
            >
              Forma de pagamento *
            </label>
            <select
              id="receipt-payment-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
            >
              {RECEIPT_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="receipt-notes"
              className="block text-xs font-semibold text-slate-700"
            >
              Observações no recibo (opcional)
            </label>
            <input
              id="receipt-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Referente ao atendimento endocrinológico..."
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={issuing}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
            >
              {issuing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Receipt className="h-4 w-4" />
              )}
              {issuing ? "Emitindo PDF..." : "Emitir Recibo PDF"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
