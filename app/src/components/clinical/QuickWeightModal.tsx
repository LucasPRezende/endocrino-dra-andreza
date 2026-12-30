"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Scale, X } from "lucide-react";
import { ApiError, apiFetch } from "@/components/ui-helpers";

interface QuickWeightModalProps {
  open: boolean;
  petId: string;
  petName: string;
  onClose: () => void;
  onSaved: (weightKg: number) => void;
}

const BCS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Não informado" },
  { value: "1", label: "1 / 9 — Muito magro (caquexia)" },
  { value: "2", label: "2 / 9 — Muito magro" },
  { value: "3", label: "3 / 9 — Abaixo do peso" },
  { value: "4", label: "4 / 9 — Peso ideal (esguio)" },
  { value: "5", label: "5 / 9 — Peso ideal" },
  { value: "6", label: "6 / 9 — Levemente acima do peso" },
  { value: "7", label: "7 / 9 — Sobrepeso" },
  { value: "8", label: "8 / 9 — Obesidade" },
  { value: "9", label: "9 / 9 — Obesidade severa" },
];

function getCurrentBrasiliaDateTimeLocal(): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date());
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? "";
    const hourRaw = get("hour");
    const hour = hourRaw === "24" ? "00" : hourRaw;
    return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
  } catch {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
}

function parseWeightInput(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

export function QuickWeightModal({
  open,
  petId,
  petName,
  onClose,
  onSaved,
}: QuickWeightModalProps) {
  const [weightInput, setWeightInput] = useState("");
  const [bcs, setBcs] = useState("");
  const [measuredAt, setMeasuredAt] = useState(getCurrentBrasiliaDateTimeLocal);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const weightInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setWeightInput("");
    setBcs("");
    setMeasuredAt(getCurrentBrasiliaDateTimeLocal());
    setNotes("");
    setError(null);
    setSaving(false);

    const timer = window.setTimeout(() => {
      weightInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [open, petId]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedWeight = parseWeightInput(weightInput);
    if (parsedWeight === null || parsedWeight < 0.1 || parsedWeight > 150) {
      setError("Informe um peso válido entre 0,1 e 150 kg (ex.: 12,4).");
      return;
    }

    if (!measuredAt.trim()) {
      setError("Informe a data e hora da pesagem.");
      return;
    }

    let bcsNumber: number | null = null;
    if (bcs) {
      const parsedBcs = Number.parseInt(bcs, 10);
      if (!Number.isInteger(parsedBcs) || parsedBcs < 1 || parsedBcs > 9) {
        setError("O ECC deve ser um número inteiro entre 1 e 9.");
        return;
      }
      bcsNumber = parsedBcs;
    }

    const metaJson: Record<string, unknown> = {
      source: "manual",
    };
    if (bcsNumber !== null) {
      metaJson.bcs1To9 = bcsNumber;
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes) {
      metaJson.notes = trimmedNotes;
    }

    setSaving(true);
    try {
      await apiFetch<unknown>(`/api/pets/${petId}/markers`, {
        method: "POST",
        body: JSON.stringify({
          markers: [
            {
              markerCode: "WEIGHT",
              valueNumeric: parsedWeight,
              unit: "kg",
              measuredAt: measuredAt.trim(),
              metaJson,
            },
          ],
        }),
      });
      onSaved(parsedWeight);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Sessão expirada. Faça login novamente para registrar o peso.");
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível registrar o peso.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-weight-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-emerald-50 p-2 text-[#10B981]">
              <Scale className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="quick-weight-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                Registrar Peso
              </h2>
              <p className="text-xs text-slate-500">Paciente: {petName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="quick-weight-kg"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Peso (kg) *
              </label>
              <input
                ref={weightInputRef}
                id="quick-weight-kg"
                type="text"
                inputMode="decimal"
                required
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder="Ex.: 12,4"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base font-semibold text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Aceita vírgula ou ponto (0,1 a 150 kg).
              </p>
            </div>

            <div>
              <label
                htmlFor="quick-weight-date"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Data e hora *
              </label>
              <input
                id="quick-weight-date"
                type="datetime-local"
                required
                value={measuredAt}
                onChange={(e) => setMeasuredAt(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="quick-weight-bcs"
              className="block text-sm font-medium text-[#1E293B]"
            >
              ECC (1–9, opcional)
            </label>
            <select
              id="quick-weight-bcs"
              value={bcs}
              onChange={(e) => setBcs(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            >
              {BCS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="quick-weight-notes"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Observação (opcional)
            </label>
            <textarea
              id="quick-weight-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Pesagem na clínica parceira, em jejum..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Salvar Peso"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
