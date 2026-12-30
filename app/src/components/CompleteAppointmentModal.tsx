"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Home,
  Loader2,
  X,
} from "lucide-react";
import type { AppointmentDTO, VisitType } from "@/lib/api-types";
import {
  calculateNextReturnDate,
  getBrasiliaDateYmd,
} from "@/lib/finance-rules";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";
import { SPECIES_LABELS, apiFetch } from "@/components/ui-helpers";

interface CompleteAppointmentModalProps {
  appointment: AppointmentDTO | null;
  onClose: () => void;
  onCompleted: () => void;
}

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  first_consult: "1ª Consulta",
  return_free: "Retorno Gratuito",
  return_paid: "Retorno Pago",
  glycemic_curve: "Curva Glicêmica",
  test_procedure: "Teste / Procedimento",
};

const PAYMENT_METHODS = ["Pix", "Cartão", "Dinheiro", "Transferência"] as const;
const RETURN_DAY_PRESETS = [15, 30, 60, 90, 180] as const;

function formatAppointmentDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function parseOptionalBrlInput(raw: string, fieldLabel: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  let cents: number;
  try {
    cents = parseBrlToCents(trimmed);
  } catch {
    throw new Error(`Informe um valor válido em R$ para ${fieldLabel}.`);
  }
  if (cents < 0) {
    throw new Error(`${fieldLabel} não pode ser negativo.`);
  }
  return cents;
}

export function CompleteAppointmentModal({
  appointment,
  onClose,
  onCompleted,
}: CompleteAppointmentModalProps) {
  const [consultAmountInput, setConsultAmountInput] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<"paid" | "pending">("paid");
  const [paymentMethod, setPaymentMethod] = useState<string>("Pix");

  const [roomFeeInput, setRoomFeeInput] = useState("R$ 0,00");
  const [waiveRoomFee, setWaiveRoomFee] = useState(false);

  const [travelFeeInput, setTravelFeeInput] = useState("0,00");
  const [fuelInput, setFuelInput] = useState("0,00");
  const [supplyInput, setSupplyInput] = useState("0,00");

  const [returnIntervalDays, setReturnIntervalDays] = useState<number | null>(
    null,
  );
  const [nextReturnDate, setNextReturnDate] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!appointment) return;

    setConsultAmountInput(
      appointment.visitType === "return_free" ? "0,00" : "",
    );
    setPaymentStatus("paid");
    setPaymentMethod("Pix");
    setRoomFeeInput(
      formatCentsToBrl(appointment.clinicDefaultRoomFeeCents ?? 0),
    );
    setWaiveRoomFee(false);
    setTravelFeeInput("0,00");
    setFuelInput("0,00");
    setSupplyInput("0,00");
    setReturnIntervalDays(appointment.returnIntervalDays ?? null);
    setNextReturnDate(appointment.nextReturnDate ?? "");
    setNotes(appointment.notes ?? "");
    setError(null);
    setSuccessMessage(null);
    setSubmitting(false);
  }, [appointment]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [successMessage, onClose]);

  if (!appointment) {
    return null;
  }

  const baseCompetenceYmd = getBrasiliaDateYmd(new Date(appointment.scheduledAt));
  const isClinic =
    appointment.locationType === "clinic" && Boolean(appointment.clinicId);
  const isHome = appointment.locationType === "home";

  function handleSelectReturnPreset(days: number | null) {
    if (days === null) {
      setReturnIntervalDays(null);
      setNextReturnDate("");
      return;
    }
    setReturnIntervalDays(days);
    setNextReturnDate(calculateNextReturnDate(baseCompetenceYmd, days));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!appointment || submitting || successMessage) return;

    setError(null);

    let consultAmountCents: number;
    try {
      if (!consultAmountInput.trim()) {
        throw new Error(
          "Informe o valor cobrado do responsável legal (use 0,00 se gratuito).",
        );
      }
      consultAmountCents = parseOptionalBrlInput(
        consultAmountInput,
        "Valor cobrado do responsável legal",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Valor inválido.");
      return;
    }

    let roomFeeCents: number | undefined;
    let travelFeeCents = 0;
    let fuelCents = 0;
    let supplyCents = 0;

    try {
      if (isClinic) {
        roomFeeCents = waiveRoomFee
          ? 0
          : parseOptionalBrlInput(roomFeeInput, "Taxa de sala da clínica");
      }
      if (isHome) {
        travelFeeCents = parseOptionalBrlInput(
          travelFeeInput,
          "Taxa de deslocamento",
        );
        fuelCents = parseOptionalBrlInput(fuelInput, "Combustível/Pedágio");
        supplyCents = parseOptionalBrlInput(supplyInput, "Insumos");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Valor financeiro inválido.");
      return;
    }

    const trimmedReturnDate = nextReturnDate.trim();
    const payload = {
      consultAmountCents,
      paymentStatus,
      paymentMethod: paymentStatus === "paid" ? paymentMethod : null,
      ...(isClinic ? { roomFeeCents, waiveRoomFee } : { waiveRoomFee: false }),
      ...(isHome
        ? { travelFeeCents, fuelCents, supplyCents }
        : { travelFeeCents: 0, fuelCents: 0, supplyCents: 0 }),
      returnIntervalDays: trimmedReturnDate ? returnIntervalDays : null,
      nextReturnDate: trimmedReturnDate ? trimmedReturnDate : null,
      notes: notes.trim() ? notes.trim() : null,
    };

    setSubmitting(true);
    try {
      await apiFetch<unknown>(`/api/appointments/${appointment.id}/complete`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setSuccessMessage(
        "Atendimento concluído e lançamentos financeiros registrados com sucesso.",
      );
      onCompleted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível concluir o atendimento.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-appointment-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-[#512462]/15 bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#512462]/10 bg-white/95 px-5 py-4 backdrop-blur-xs sm:px-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#512462]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              Conclusão & Financeiro
            </span>
            <h2
              id="complete-appointment-title"
              className="font-heading mt-1 text-lg font-bold text-[#1E293B]"
            >
              Concluir Atendimento
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Fechar modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
          {/* Appointment Summary */}
          <div className="rounded-2xl border border-[#512462]/12 bg-[#FAFAFA] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-heading text-base font-bold text-[#1E293B]">
                {appointment.petName}{" "}
                <span className="text-xs font-medium text-slate-500">
                  ({SPECIES_LABELS[appointment.petSpecies]})
                </span>
              </p>
              <span className="rounded-full bg-[#F3ECF6] px-2.5 py-0.5 text-xs font-semibold text-[#512462]">
                {VISIT_TYPE_LABELS[appointment.visitType]}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Resp. Legal:{" "}
              <strong className="font-semibold">{appointment.tutorName}</strong>{" "}
              · {formatAppointmentDateTime(appointment.scheduledAt)}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#512462]">
              {isClinic ? (
                <>
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {appointment.clinicName ?? "Clínica Parceira"} ·{" "}
                    {appointment.city}
                  </span>
                </>
              ) : (
                <>
                  <Home className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Domicílio · {appointment.city}
                    {appointment.addressOverride || appointment.tutorAddress
                      ? ` (${appointment.addressOverride ?? appointment.tutorAddress})`
                      : ""}
                  </span>
                </>
              )}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Billing to Tutor */}
          <div className="space-y-4">
            <h3 className="font-heading text-sm font-bold text-[#1E293B]">
              Honorários & Recebimento
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="consult-amount"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Valor cobrado do responsável legal (R$) *
                </label>
                <input
                  id="consult-amount"
                  type="text"
                  inputMode="decimal"
                  value={consultAmountInput}
                  onChange={(e) => setConsultAmountInput(e.target.value)}
                  placeholder={
                    appointment.visitType === "return_free"
                      ? "0,00"
                      : "Ex.: 350,00"
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] outline-none transition-colors focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15"
                />
                {appointment.visitType === "return_free" && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Retorno gratuito iniciado com R$ 0,00 (editável se houver cobrança extra).
                  </p>
                )}
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Status do pagamento *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentStatus("paid")}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      paymentStatus === "paid"
                        ? "border-[#10B981] bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Pago agora
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentStatus("pending")}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      paymentStatus === "pending"
                        ? "border-amber-500 bg-amber-50 text-amber-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Pendente / A receber
                  </button>
                </div>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Forma de pagamento
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PAYMENT_METHODS.map((method) => {
                  const selected = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      disabled={paymentStatus === "pending"}
                      onClick={() => setPaymentMethod(method)}
                      className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        selected && paymentStatus === "paid"
                          ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {method}
                    </button>
                  );
                })}
              </div>
              {paymentStatus === "pending" && (
                <p className="mt-1 text-[11px] text-amber-700">
                  O lançamento ficará como pendente no financeiro até a confirmação do recebimento.
                </p>
              )}
            </div>
          </div>

          {/* Clinic Room Fee */}
          {isClinic && (
            <div className="space-y-3 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/55 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-sm font-bold text-[#512462]">
                  Taxa de Sala da Clínica Parceira
                </h3>
                <span className="text-[11px] font-semibold text-[#512462]">
                  {appointment.clinicName}
                </span>
              </div>

              <div>
                <label
                  htmlFor="room-fee-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Taxa de sala da clínica (R$)
                </label>
                <input
                  id="room-fee-input"
                  type="text"
                  inputMode="decimal"
                  disabled={waiveRoomFee}
                  value={waiveRoomFee ? "R$ 0,00" : roomFeeInput}
                  onChange={(e) => setRoomFeeInput(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#512462]/20 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1E293B] outline-none transition-colors focus:border-[#512462] disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#512462]/15 bg-white p-3">
                <input
                  type="checkbox"
                  checked={waiveRoomFee}
                  onChange={(e) => setWaiveRoomFee(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                />
                <span className="text-xs leading-relaxed text-slate-700">
                  <strong className="block font-semibold text-[#1E293B]">
                    Isentar taxa de sala neste atendimento
                  </strong>
                  Em retornos gratuitos ou atendimentos sem cobrança ao responsável
                  legal, a taxa de sala continua sendo lançada para o fechamento da
                  clínica, salvo se marcada esta isenção.
                </span>
              </label>
            </div>
          )}

          {/* Home Visit Extras */}
          {isHome && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
              <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                Deslocamento & Custos Domiciliares (Opcional)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="travel-fee-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Taxa de deslocamento (R$)
                  </label>
                  <input
                    id="travel-fee-input"
                    type="text"
                    inputMode="decimal"
                    value={travelFeeInput}
                    onChange={(e) => setTravelFeeInput(e.target.value)}
                    placeholder="0,00"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fuel-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Combustível/Pedágio (R$)
                  </label>
                  <input
                    id="fuel-input"
                    type="text"
                    inputMode="decimal"
                    value={fuelInput}
                    onChange={(e) => setFuelInput(e.target.value)}
                    placeholder="0,00"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="supply-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Insumos (fitas/seringas) (R$)
                  </label>
                  <input
                    id="supply-input"
                    type="text"
                    inputMode="decimal"
                    value={supplyInput}
                    onChange={(e) => setSupplyInput(e.target.value)}
                    placeholder="0,00"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Next Return Section */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2">
              <CalendarPlus className="h-4 w-4 text-[#512462]" />
              <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                Próximo Retorno
              </h3>
            </div>

            <div className="flex flex-wrap gap-2">
              {RETURN_DAY_PRESETS.map((days) => {
                const active = returnIntervalDays === days && Boolean(nextReturnDate);
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => handleSelectReturnPreset(days)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#512462] bg-[#512462] text-white"
                        : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:border-[#512462]/40 hover:text-[#512462]"
                    }`}
                  >
                    {days} dias
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleSelectReturnPreset(null)}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  !nextReturnDate && returnIntervalDays === null
                    ? "border-slate-700 bg-slate-700 text-white"
                    : "border-slate-200 bg-[#FAFAFA] text-slate-600 hover:bg-slate-100"
                }`}
              >
                Sem retorno
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="next-return-date"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Data prevista do retorno
                </label>
                <input
                  id="next-return-date"
                  type="date"
                  value={nextReturnDate}
                  onChange={(e) => {
                    setNextReturnDate(e.target.value);
                    setReturnIntervalDays(null);
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
              <div>
                <label
                  htmlFor="complete-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Observações do atendimento
                </label>
                <input
                  id="complete-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Ajuste de levotiroxina / repetir T4 em 30d"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || Boolean(successMessage)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0ea271] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Concluindo...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar Conclusão
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
