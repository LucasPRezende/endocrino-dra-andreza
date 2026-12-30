"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Pencil,
  Save,
  Stethoscope,
  Tag,
} from "lucide-react";
import type {
  AnamnesisChecklistDTO,
  AppointmentDTO,
  ClinicalNoteDTO,
  McsStatus,
  VisitType,
} from "@/lib/api-types";
import {
  CARDINAL_SIGNS,
  DIAGNOSIS_TAG_OPTIONS,
  type CardinalSignKey,
} from "@/lib/clinical-domain";
import { ApiError, apiFetch, unwrapItem, unwrapList } from "@/components/ui-helpers";

export interface SoapNotesTabProps {
  petId: string;
  initialAppointmentId?: string;
  onSaved?: () => void;
}

interface SoapFormState {
  weightKg: string;
  bcs1To9: string;
  mcs: McsStatus | "";
  systolicBp: string;
  anamnesis: Record<CardinalSignKey, boolean>;
  anamnesisNotes: string;
  physicalExamText: string;
  diagnosisTags: string[];
  assessmentText: string;
  planText: string;
}

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  first_consult: "1ª Consulta",
  return_free: "Retorno Gratuito",
  return_paid: "Retorno Pago",
  glycemic_curve: "Curva Glicêmica",
  test_procedure: "Teste / Procedimento",
};

const MCS_LABELS: Record<McsStatus, string> = {
  normal: "Normal (sem perda)",
  mild_loss: "Perda muscular leve",
  moderate_loss: "Perda muscular moderada",
  severe_loss: "Perda muscular grave",
};

const BCS_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: "1 — Caquexia extrema" },
  { value: 2, label: "2 — Muito magro" },
  { value: 3, label: "3 — Magro" },
  { value: 4, label: "4 — Abaixo do ideal" },
  { value: 5, label: "5 — Escore corporal ideal" },
  { value: 6, label: "6 — Leve sobrepeso" },
  { value: 7, label: "7 — Sobrepeso" },
  { value: 8, label: "8 — Obeso" },
  { value: 9, label: "9 — Obesidade grave" },
];

function createEmptyAnamnesis(): Record<CardinalSignKey, boolean> {
  return {
    polyuria: false,
    polydipsia: false,
    polyphagia: false,
    hyporexia: false,
    lethargy: false,
    heatIntolerance: false,
    restlessness: false,
    weightChange: false,
    alopeciaOrSkin: false,
    vomitingOrDiarrhea: false,
  };
}

function createEmptySoapForm(): SoapFormState {
  return {
    weightKg: "",
    bcs1To9: "",
    mcs: "",
    systolicBp: "",
    anamnesis: createEmptyAnamnesis(),
    anamnesisNotes: "",
    physicalExamText: "",
    diagnosisTags: [],
    assessmentText: "",
    planText: "",
  };
}

function formFromClinicalNote(note: ClinicalNoteDTO): SoapFormState {
  const baseAnamnesis = createEmptyAnamnesis();
  if (note.anamnesisJson) {
    for (const sign of CARDINAL_SIGNS) {
      baseAnamnesis[sign.key] = Boolean(note.anamnesisJson[sign.key]);
    }
  }

  return {
    weightKg: note.weightKg !== null ? String(note.weightKg) : "",
    bcs1To9: note.bcs1To9 !== null ? String(note.bcs1To9) : "",
    mcs: note.mcs ?? "",
    systolicBp: note.systolicBp !== null ? String(note.systolicBp) : "",
    anamnesis: baseAnamnesis,
    anamnesisNotes: note.anamnesisJson?.notes ?? "",
    physicalExamText: note.physicalExamText ?? "",
    diagnosisTags: [...note.diagnosisTags],
    assessmentText: note.assessmentText ?? "",
    planText: note.planText ?? "",
  };
}

function formatDateTimeBr(iso: string): string {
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

export function SoapNotesTab({
  petId,
  initialAppointmentId,
  onSaved,
}: SoapNotesTabProps) {
  const [notes, setNotes] = useState<ClinicalNoteDTO[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDTO[]>([]);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string>("");
  const [form, setForm] = useState<SoapFormState>(createEmptySoapForm);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [notesRaw, apptsRaw] = await Promise.all([
        apiFetch<unknown>(`/api/pets/${petId}/clinical-notes`),
        apiFetch<unknown>(`/api/appointments?petId=${petId}`),
      ]);
      const loadedNotes = unwrapList<ClinicalNoteDTO>(notesRaw, ["clinicalNotes"]);
      const loadedAppts = unwrapList<AppointmentDTO>(apptsRaw, ["appointments"]);

      loadedAppts.sort(
        (a, b) =>
          new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime(),
      );

      setNotes(loadedNotes);
      setAppointments(loadedAppts);

      setSelectedAppointmentId((currentSelected) => {
        if (
          initialAppointmentId &&
          loadedAppts.some((a) => a.id === initialAppointmentId)
        ) {
          return initialAppointmentId;
        }
        if (
          currentSelected &&
          loadedAppts.some((a) => a.id === currentSelected)
        ) {
          return currentSelected;
        }
        const preferred =
          loadedAppts.find((a) => a.status !== "cancelled") ?? loadedAppts[0];
        return preferred?.id ?? "";
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar as consultas SOAP.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId, initialAppointmentId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (
      initialAppointmentId &&
      appointments.some((a) => a.id === initialAppointmentId)
    ) {
      setSelectedAppointmentId(initialAppointmentId);
    }
  }, [initialAppointmentId, appointments]);

  const notesByAppointmentId = useMemo(() => {
    const map = new Map<string, ClinicalNoteDTO>();
    for (const note of notes) {
      map.set(note.appointmentId, note);
    }
    return map;
  }, [notes]);

  const selectableAppointments = useMemo(() => {
    return appointments.filter(
      (a) => a.status !== "cancelled" || a.id === initialAppointmentId,
    );
  }, [appointments, initialAppointmentId]);

  const currentExistingNote = useMemo(() => {
    if (!selectedAppointmentId) return undefined;
    return notesByAppointmentId.get(selectedAppointmentId);
  }, [notesByAppointmentId, selectedAppointmentId]);

  useEffect(() => {
    if (!selectedAppointmentId) {
      setForm(createEmptySoapForm());
      return;
    }
    const existing = notesByAppointmentId.get(selectedAppointmentId);
    setForm(existing ? formFromClinicalNote(existing) : createEmptySoapForm());
    setFormError(null);
  }, [selectedAppointmentId, notesByAppointmentId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function toggleCardinalSign(key: CardinalSignKey) {
    setForm((prev) => ({
      ...prev,
      anamnesis: {
        ...prev.anamnesis,
        [key]: !prev.anamnesis[key],
      },
    }));
  }

  function toggleDiagnosisTag(tag: string) {
    setForm((prev) => {
      const exists = prev.diagnosisTags.includes(tag);
      return {
        ...prev,
        diagnosisTags: exists
          ? prev.diagnosisTags.filter((t) => t !== tag)
          : [...prev.diagnosisTags, tag],
      };
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!selectedAppointmentId) {
      setFormError("Selecione um atendimento para registrar a consulta SOAP.");
      return;
    }

    let parsedWeight: number | null = null;
    if (form.weightKg.trim()) {
      const val = Number.parseFloat(form.weightKg.replace(",", "."));
      if (!Number.isFinite(val) || val <= 0 || val > 250) {
        setFormError("Peso deve ser um número positivo até 250 kg.");
        return;
      }
      parsedWeight = val;
    }

    let parsedBcs: number | null = null;
    if (form.bcs1To9.trim()) {
      const val = Number.parseInt(form.bcs1To9, 10);
      if (!Number.isInteger(val) || val < 1 || val > 9) {
        setFormError("ECC deve ser um número inteiro de 1 a 9.");
        return;
      }
      parsedBcs = val;
    }

    let parsedBp: number | null = null;
    if (form.systolicBp.trim()) {
      const val = Number.parseInt(form.systolicBp, 10);
      if (!Number.isInteger(val) || val < 20 || val > 350) {
        setFormError("PAS deve ser um valor inteiro entre 20 e 350 mmHg.");
        return;
      }
      parsedBp = val;
    }

    const anamnesisPayload: AnamnesisChecklistDTO = {
      ...form.anamnesis,
      notes: form.anamnesisNotes.trim() || undefined,
    };

    setSaving(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${petId}/clinical-notes`, {
        method: "POST",
        body: JSON.stringify({
          appointmentId: selectedAppointmentId,
          weightKg: parsedWeight,
          bcs1To9: parsedBcs,
          mcs: form.mcs || null,
          systolicBp: parsedBp,
          anamnesisJson: anamnesisPayload,
          physicalExamText: form.physicalExamText.trim() || null,
          diagnosisTags: form.diagnosisTags,
          assessmentText: form.assessmentText.trim() || null,
          planText: form.planText.trim() || null,
        }),
      });

      const savedNote = unwrapItem<ClinicalNoteDTO>(raw, ["clinicalNote"]);
      setNotes((prev) => {
        const filtered = prev.filter((n) => n.id !== savedNote.id);
        return [savedNote, ...filtered].sort(
          (a, b) =>
            new Date(b.scheduledAt).getTime() -
            new Date(a.scheduledAt).getTime(),
        );
      });
      setToast("Consulta SOAP salva com sucesso.");
      onSaved?.();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a consulta SOAP.",
      );
    } finally {
      setSaving(false);
    }
  }

  const activeSignsCount = CARDINAL_SIGNS.filter(
    (s) => form.anamnesis[s.key],
  ).length;
  const systolicBpNumber = Number.parseInt(form.systolicBp, 10);
  const highBpWarning =
    Number.isFinite(systolicBpNumber) && systolicBpNumber >= 160;

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-3xl bg-white" />
        <div className="h-64 animate-pulse rounded-3xl bg-white" />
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

      {/* SOAP Form Card */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                Registro Clínico (SOAP)
              </h2>
              {currentExistingNote && (
                <span className="rounded-full bg-[#F3ECF6] px-2.5 py-0.5 text-xs font-semibold text-[#512462]">
                  Editando registro existente
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Anamnese endocrinológica, biometria evolutiva, hipóteses e conduta
              para o Responsável Legal.
            </p>
          </div>

          <Link
            href={`/agenda?novo=1&petId=${petId}`}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
          >
            <CalendarPlus className="h-4 w-4" />
            Agendar consulta para este pet
          </Link>
        </div>

        {selectableAppointments.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-[#512462]/25 bg-[#FAFAFA] p-6 text-center">
            <Stethoscope className="mx-auto h-8 w-8 text-[#512462]/60" />
            <h3 className="font-heading mt-3 text-base font-bold text-[#1E293B]">
              Nenhum atendimento agendado para este paciente
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
              Cada consulta SOAP é vinculada a um atendimento da agenda para manter
              a linha do tempo clínica e financeira sincronizada.
            </p>
            <Link
              href={`/agenda?novo=1&petId=${petId}`}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
            >
              <CalendarPlus className="h-4 w-4" />
              + Agendar consulta para este pet
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-6">
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* Appointment Selector */}
            <div className="rounded-2xl bg-[#FAFAFA] p-4 ring-1 ring-slate-200/80">
              <label
                htmlFor="soap-appointment-select"
                className="block text-xs font-semibold tracking-wide text-[#512462] uppercase"
              >
                Atendimento Vinculado *
              </label>
              <select
                id="soap-appointment-select"
                value={selectedAppointmentId}
                onChange={(e) => setSelectedAppointmentId(e.target.value)}
                className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-[#1E293B] outline-none focus:border-[#512462]"
              >
                {selectableAppointments.map((appt) => {
                  const hasSoap = notesByAppointmentId.has(appt.id);
                  const place =
                    appt.locationType === "clinic"
                      ? appt.clinicName ?? appt.city
                      : `Domicílio (${appt.city})`;
                  return (
                    <option key={appt.id} value={appt.id}>
                      {formatDateTimeBr(appt.scheduledAt)} ·{" "}
                      {VISIT_TYPE_LABELS[appt.visitType]} · {place}
                      {hasSoap ? " [SOAP salvo]" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* S — Subjetivo */}
            <fieldset className="space-y-3 rounded-2xl border border-slate-200/80 p-4">
              <legend className="px-2 font-heading text-sm font-bold text-[#512462]">
                S · Subjetivo — Sinais Cardinais ({activeSignsCount}/10)
              </legend>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {CARDINAL_SIGNS.map((sign) => {
                  const checked = form.anamnesis[sign.key];
                  return (
                    <button
                      key={sign.key}
                      type="button"
                      onClick={() => toggleCardinalSign(sign.key)}
                      aria-pressed={checked}
                      className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        checked
                          ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{sign.label}</span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                          checked
                            ? "bg-[#512462] text-white"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {checked ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="soap-anamnesis-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Queixa principal e observações da anamnese
                </label>
                <textarea
                  id="soap-anamnesis-notes"
                  rows={3}
                  maxLength={2000}
                  value={form.anamnesisNotes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      anamnesisNotes: e.target.value,
                    }))
                  }
                  placeholder="Ingestão hídrica, apetite, padrão urinário, horários de aplicação e alimentação..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </fieldset>

            {/* O — Objetivo */}
            <fieldset className="space-y-4 rounded-2xl border border-slate-200/80 p-4">
              <legend className="px-2 font-heading text-sm font-bold text-[#512462]">
                O · Objetivo — Biometria & Exame Físico
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="soap-weight"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Peso (kg)
                  </label>
                  <input
                    id="soap-weight"
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="250"
                    value={form.weightKg}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, weightKg: e.target.value }))
                    }
                    placeholder="Ex.: 8.45"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="soap-bcs"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    ECC (1–9)
                  </label>
                  <select
                    id="soap-bcs"
                    value={form.bcs1To9}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, bcs1To9: e.target.value }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  >
                    <option value="">Não avaliado</option>
                    {BCS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="soap-mcs"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    EMM (Massa Muscular)
                  </label>
                  <select
                    id="soap-mcs"
                    value={form.mcs}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        mcs: e.target.value as McsStatus | "",
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  >
                    <option value="">Não avaliado</option>
                    {(Object.keys(MCS_LABELS) as McsStatus[]).map((key) => (
                      <option key={key} value={key}>
                        {MCS_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="soap-bp"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    PAS (mmHg)
                  </label>
                  <input
                    id="soap-bp"
                    type="number"
                    step="1"
                    min="20"
                    max="350"
                    value={form.systolicBp}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        systolicBp: e.target.value,
                      }))
                    }
                    placeholder="Ex.: 140"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                  />
                </div>
              </div>

              {highBpWarning && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    PAS &ge; 160 mmHg: avaliar risco de lesão em órgão-alvo (ACVIM)
                    e repetir aferições em ambiente calmo.
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="soap-physical-exam"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Exame físico detalhado
                </label>
                <textarea
                  id="soap-physical-exam"
                  rows={3}
                  maxLength={5000}
                  value={form.physicalExamText}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      physicalExamText: e.target.value,
                    }))
                  }
                  placeholder="Mucosas, ausculta cardiopulmonar, palpação abdominal/tireoidiana, pele, abdômen pendular..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Peso e PAS salvos neste formulário são sincronizados
                automaticamente na aba <strong>Gráficos &amp; Curva</strong>.
              </p>
            </fieldset>

            {/* A — Avaliação */}
            <fieldset className="space-y-3 rounded-2xl border border-slate-200/80 p-4">
              <legend className="px-2 font-heading text-sm font-bold text-[#512462]">
                A · Avaliação — Diagnósticos & Suspeitas
              </legend>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Tags Endócrinas / Metabólicas
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DIAGNOSIS_TAG_OPTIONS.map((tag) => {
                    const active = form.diagnosisTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleDiagnosisTag(tag)}
                        aria-pressed={active}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[#512462] bg-[#512462] text-white"
                            : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6] hover:text-[#512462]"
                        }`}
                      >
                        <Tag className="h-3 w-3" />
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="soap-assessment"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Avaliação clínica e diagnósticos diferenciais
                </label>
                <textarea
                  id="soap-assessment"
                  rows={3}
                  maxLength={5000}
                  value={form.assessmentText}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      assessmentText: e.target.value,
                    }))
                  }
                  placeholder="Interpretação integrada do quadro clínico, controle glicêmico/hormonal e comorbidades..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </fieldset>

            {/* P — Plano */}
            <fieldset className="space-y-3 rounded-2xl border border-slate-200/80 p-4">
              <legend className="px-2 font-heading text-sm font-bold text-[#512462]">
                P · Plano — Conduta Terapêutica & Ajustes
              </legend>

              <div>
                <label
                  htmlFor="soap-plan"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Prescrição, ajuste de doses, exames solicitados e orientações
                </label>
                <textarea
                  id="soap-plan"
                  rows={4}
                  maxLength={5000}
                  value={form.planText}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, planText: e.target.value }))
                  }
                  placeholder="Ajuste de insulina/trilostano/levotiroxina, dieta, exames de retorno e orientações ao Responsável Legal..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </fieldset>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d] disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving
                  ? "Salvando Consulta..."
                  : currentExistingNote
                    ? "Atualizar Consulta SOAP"
                    : "Salvar Consulta SOAP"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Chronological History */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              Histórico de Consultas SOAP ({notes.length})
            </h2>
            <p className="text-xs text-slate-500">
              Linha do tempo clínica ordenada da consulta mais recente para a mais
              antiga.
            </p>
          </div>
        </div>

        {notes.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
            <ClipboardCheck className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              Nenhuma evolução SOAP registrada até o momento.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {notes.map((note) => {
              const activeSigns = CARDINAL_SIGNS.filter(
                (sign) => note.anamnesisJson?.[sign.key],
              );
              const isSelected = note.appointmentId === selectedAppointmentId;

              return (
                <article
                  key={note.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isSelected
                      ? "border-[#512462]/40 bg-[#F3ECF6]/30"
                      : "border-slate-200/90 bg-[#FAFAFA]"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1E293B] ring-1 ring-slate-200">
                          {formatDateTimeBr(note.scheduledAt)}
                        </span>
                        <span className="rounded-full bg-[#F3ECF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#512462]">
                          {VISIT_TYPE_LABELS[note.visitType]}
                        </span>
                        <span className="text-xs text-slate-500">
                          {note.clinicName
                            ? `${note.clinicName} (${note.city})`
                            : `Domicílio (${note.city})`}
                        </span>
                      </div>

                      {note.diagnosisTags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {note.diagnosisTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[#512462] px-2.5 py-0.5 text-[11px] font-semibold text-white"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAppointmentId(note.appointmentId);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {isSelected ? "Em edição" : "Carregar para editar"}
                    </button>
                  </div>

                  {/* Biometry Strip */}
                  {(note.weightKg !== null ||
                    note.bcs1To9 !== null ||
                    note.mcs !== null ||
                    note.systolicBp !== null) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {note.weightKg !== null && (
                        <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-semibold text-[#1E293B] ring-1 ring-slate-200">
                          Peso: {note.weightKg} kg
                        </span>
                      )}
                      {note.bcs1To9 !== null && (
                        <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-semibold text-[#1E293B] ring-1 ring-slate-200">
                          ECC: {note.bcs1To9}/9
                        </span>
                      )}
                      {note.mcs !== null && (
                        <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-semibold text-[#1E293B] ring-1 ring-slate-200">
                          EMM: {MCS_LABELS[note.mcs]}
                        </span>
                      )}
                      {note.systolicBp !== null && (
                        <span
                          className={`rounded-xl px-2.5 py-1 text-xs font-semibold ring-1 ${
                            note.systolicBp >= 160
                              ? "bg-amber-50 text-amber-900 ring-amber-200"
                              : "bg-white text-[#1E293B] ring-slate-200"
                          }`}
                        >
                          PAS: {note.systolicBp} mmHg
                        </span>
                      )}
                    </div>
                  )}

                  {/* SOAP Content */}
                  <div className="mt-3 grid grid-cols-1 gap-3 text-xs text-slate-700 md:grid-cols-2">
                    {(activeSigns.length > 0 || note.anamnesisJson?.notes) && (
                      <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                        <p className="font-bold text-[#512462] uppercase">
                          S · Subjetivo
                        </p>
                        {activeSigns.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {activeSigns.map((s) => (
                              <span
                                key={s.key}
                                className="rounded-md bg-[#F3ECF6] px-2 py-0.5 text-[11px] font-medium text-[#512462]"
                              >
                                {s.label}
                              </span>
                            ))}
                          </div>
                        )}
                        {note.anamnesisJson?.notes && (
                          <p className="mt-1.5 whitespace-pre-line">
                            {note.anamnesisJson.notes}
                          </p>
                        )}
                      </div>
                    )}

                    {note.physicalExamText && (
                      <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                        <p className="font-bold text-[#512462] uppercase">
                          O · Exame Físico
                        </p>
                        <p className="mt-1.5 whitespace-pre-line">
                          {note.physicalExamText}
                        </p>
                      </div>
                    )}

                    {note.assessmentText && (
                      <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                        <p className="font-bold text-[#512462] uppercase">
                          A · Avaliação
                        </p>
                        <p className="mt-1.5 whitespace-pre-line">
                          {note.assessmentText}
                        </p>
                      </div>
                    )}

                    {note.planText && (
                      <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
                        <p className="font-bold text-[#10B981] uppercase">
                          P · Plano Terapêutico
                        </p>
                        <p className="mt-1.5 whitespace-pre-line">
                          {note.planText}
                        </p>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
