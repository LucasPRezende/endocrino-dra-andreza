"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Cat,
  CheckCircle2,
  ClipboardList,
  Dog,
  FileText,
  FlaskConical,
  History,
  Lock,
  MessageCircle,
  Paperclip,
  Pencil,
  Save,
  Scale,
  Stethoscope,
  Trash2,
  User,
  X,
} from "lucide-react";
import type {
  PartnerClinicDTO,
  PetDetailDTO,
  PetSex,
  PetSpecies,
  TutorDTO,
} from "@/lib/api-types";
import { getTutorMissingFields } from "@/lib/documents-domain";
import {
  ApiError,
  SEX_LABELS,
  SPECIES_LABELS,
  apiFetch,
  buildWhatsAppUrl,
  calculatePetAge,
  formatDateBr,
  formatPhoneDisplay,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";
import {
  EditPetReferralQuickModal,
  EditTutorQuickModal,
} from "@/components/PatientModals";
import { AttachmentsTab } from "@/components/clinical/AttachmentsTab";
import { ChartsCalculatorsTab } from "@/components/clinical/ChartsCalculatorsTab";
import { DocumentsTab } from "@/components/clinical/DocumentsTab";
import { ExamsAiTab } from "@/components/clinical/ExamsAiTab";
import { HistoryTimelineTab } from "@/components/clinical/HistoryTimelineTab";
import { QuickWeightModal } from "@/components/clinical/QuickWeightModal";
import { SoapNotesTab } from "@/components/clinical/SoapNotesTab";

export const dynamic = "force-dynamic";

const PET_SIZE_OPTIONS = ["Mini", "Pequeno", "Médio", "Grande", "Gigante"] as const;

type RecordTabId =
  | "overview"
  | "history"
  | "soap"
  | "exams"
  | "charts"
  | "documents"
  | "attachments";

interface PetEditForm {
  name: string;
  species: PetSpecies;
  breed: string;
  sex: PetSex;
  neutered: boolean;
  birthDate: string;
  deceasedAt: string;
  microchip: string;
  coatColor: string;
  size: string;
  temperament: string;
  healthPlanName: string;
  healthPlanNumber: string;
  referringClinicId: string;
  referringVetName: string;
  referringVetPhone: string;
  dietNotes: string;
  allergies: string;
  chronicConditions: string;
  internalNotes: string;
}

const RECORD_TABS: Array<{
  id: RecordTabId;
  label: string;
  sprintBadge?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Resumo & Cadastro", icon: ClipboardList },
  { id: "history", label: "Histórico", icon: History },
  { id: "soap", label: "Consultas (SOAP)", icon: Stethoscope },
  { id: "exams", label: "Exames & IA", icon: FlaskConical },
  { id: "charts", label: "Gráficos & Curva", icon: Activity },
  { id: "documents", label: "Documentos", icon: FileText },
  { id: "attachments", label: "Anexos", icon: Paperclip },
];

const VALID_TAB_IDS = new Set<RecordTabId>([
  "overview",
  "history",
  "soap",
  "exams",
  "charts",
  "documents",
  "attachments",
]);

function parseTabParam(raw: string | null): RecordTabId | null {
  if (!raw) return null;
  return VALID_TAB_IDS.has(raw as RecordTabId) ? (raw as RecordTabId) : null;
}

function toEditForm(pet: PetDetailDTO): PetEditForm {
  return {
    name: pet.name,
    species: pet.species,
    breed: pet.breed ?? "",
    sex: pet.sex,
    neutered: pet.neutered,
    birthDate: pet.birthDate ? pet.birthDate.slice(0, 10) : "",
    deceasedAt: pet.deceasedAt ? pet.deceasedAt.slice(0, 10) : "",
    microchip: pet.microchip ?? "",
    coatColor: pet.coatColor ?? "",
    size: pet.size ?? "",
    temperament: pet.temperament ?? "",
    healthPlanName: pet.healthPlanName ?? "",
    healthPlanNumber: pet.healthPlanNumber ?? "",
    referringClinicId: pet.referringClinicId ?? "",
    referringVetName: pet.referringVetName ?? "",
    referringVetPhone: pet.referringVetPhone ?? "",
    dietNotes: pet.dietNotes ?? "",
    allergies: pet.allergies ?? "",
    chronicConditions: pet.chronicConditions ?? "",
    internalNotes: pet.internalNotes ?? "",
  };
}

function PatientDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const petId = params?.id;

  const urlTab = parseTabParam(searchParams.get("tab"));
  const initialAppointmentId = searchParams.get("appointmentId") ?? undefined;

  const [pet, setPet] = useState<PetDetailDTO | null>(null);
  const [clinics, setClinics] = useState<PartnerClinicDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<RecordTabId>(urlTab ?? "overview");
  const [chartsRefreshKey, setChartsRefreshKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PetEditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [editTutorOpen, setEditTutorOpen] = useState(false);
  const [editReferralOpen, setEditReferralOpen] = useState(false);

  const loadPetAndClinics = useCallback(async () => {
    if (!petId) return;
    setLoading(true);
    setError(null);
    try {
      const [rawPet, rawClinics] = await Promise.all([
        apiFetch<unknown>(`/api/pets/${petId}`),
        apiFetch<unknown>("/api/clinics?includeInactive=true"),
      ]);
      const loadedPet = unwrapItem<PetDetailDTO>(rawPet, ["pet"]);
      setPet(loadedPet);
      setForm(toEditForm(loadedPet));
      setClinics(unwrapList<PartnerClinicDTO>(rawClinics, ["clinics"]));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar o prontuário do paciente.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId]);

  useEffect(() => {
    void loadPetAndClinics();
  }, [loadPetAndClinics]);

  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pet || !form) return;
    setFormError(null);

    if (!form.name.trim()) {
      setFormError("O nome do paciente é obrigatório.");
      return;
    }

    setSaving(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name.trim(),
          species: form.species,
          breed: form.breed.trim() || null,
          sex: form.sex,
          neutered: form.neutered,
          birthDate: form.birthDate || null,
          deceasedAt: form.deceasedAt.trim() || null,
          microchip: form.microchip.trim() || null,
          coatColor: form.coatColor.trim() || null,
          size: form.size.trim() || null,
          temperament: form.temperament.trim() || null,
          healthPlanName: form.healthPlanName.trim() || null,
          healthPlanNumber: form.healthPlanNumber.trim() || null,
          referringClinicId: form.referringClinicId || null,
          referringVetName: form.referringVetName.trim() || null,
          referringVetPhone: form.referringVetPhone.trim() || null,
          dietNotes: form.dietNotes.trim() || null,
          allergies: form.allergies.trim() || null,
          chronicConditions: form.chronicConditions.trim() || null,
          internalNotes: form.internalNotes.trim() || null,
        }),
      });
      const updated = unwrapItem<PetDetailDTO>(raw, ["pet"]);
      setPet(updated);
      setForm(toEditForm(updated));
      setEditing(false);
      setToast("Dados do paciente atualizados com sucesso.");
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Erro ao salvar as alterações do paciente.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePet() {
    if (!pet) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/pets/${pet.id}`, {
        method: "DELETE",
      });
      router.replace("/pacientes");
      router.refresh();
    } catch (err) {
      setDeleteConfirmOpen(false);
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o paciente.",
      );
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-40 animate-pulse rounded-xl bg-white" />
        <div className="h-44 animate-pulse rounded-3xl bg-white" />
        <div className="h-64 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  if (error || !pet) {
    return (
      <div className="space-y-4">
        <Link
          href="/pacientes"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#512462] hover:bg-[#F3ECF6]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Pacientes
        </Link>
        <div
          role="alert"
          className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <h1 className="font-heading text-lg font-bold">
                Prontuário indisponível
              </h1>
              <p className="mt-1 text-sm">
                {error ?? "Paciente não encontrado."}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const SpeciesIcon = pet.species === "cat" ? Cat : Dog;
  const tutorMissing = getTutorMissingFields(pet.tutor);
  const tutorWaUrl = tutorMissing.missingPhone
    ? null
    : buildWhatsAppUrl(
        pet.tutor.phone,
        `Olá ${pet.tutor.name}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária) sobre o(a) ${pet.name}.`,
      );
  const vetWaUrl = buildWhatsAppUrl(
    pet.referringVetPhone,
    `Olá colega${pet.referringVetName ? ` ${pet.referringVetName}` : ""}, aqui é a M. V. Andreza Moreira sobre o paciente ${pet.name}.`,
  );

  function handleWeightSaved(weightKg: number) {
    const weightStr = weightKg.toLocaleString("pt-BR", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    setToast(`Peso registrado (${weightStr} kg) e gráfico atualizado.`);
    setChartsRefreshKey((k) => k + 1);
  }

  function handleTutorUpdated(updatedTutor: TutorDTO) {
    setPet((prev) => (prev ? { ...prev, tutor: updatedTutor } : prev));
    setEditTutorOpen(false);
    setToast(`Cadastro de "${updatedTutor.name}" atualizado com sucesso.`);
  }

  function handleReferralUpdated(
    updatedPet: PetDetailDTO,
    updatedAppointmentsCount: number,
  ) {
    setPet(updatedPet);
    setForm(toEditForm(updatedPet));
    setEditReferralOpen(false);
    const apptsNote =
      updatedAppointmentsCount > 0
        ? ` (${updatedAppointmentsCount} atendimento(s) passado(s) vinculado(s))`
        : "";
    setToast(
      updatedPet.referringClinic
        ? `Clínica vinculada: ${updatedPet.referringClinic.name}${apptsNote}.`
        : "Vínculo de clínica removido.",
    );
  }

  return (
    <div className="space-y-6">
      {/* Back navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/pacientes"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para Responsáveis & Pets
        </Link>
      </div>

      {/* Toast */}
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

      {/* Patient Header Card */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ring-1 ${
                pet.deceasedAt
                  ? "bg-slate-100 text-slate-500 ring-slate-200"
                  : "bg-[#F3ECF6] text-[#512462] ring-[#512462]/15"
              }`}
            >
              <SpeciesIcon className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-2xl font-bold tracking-tight text-[#1E293B] sm:text-3xl">
                  {pet.name}
                </h1>
                <span className="rounded-full bg-[#F3ECF6] px-3 py-0.5 text-xs font-semibold text-[#512462]">
                  {SPECIES_LABELS[pet.species]}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-medium text-slate-700">
                  {pet.neutered ? "Castrado(a)" : "Não castrado(a)"}
                </span>
                {pet.deceasedAt && (
                  <span className="rounded-full bg-slate-200/80 px-3 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300/70">
                    Óbito · {formatDateBr(pet.deceasedAt)}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {pet.breed ?? "Raça não informada"} · {SEX_LABELS[pet.sex]} ·{" "}
                <strong className="font-medium text-[#1E293B]">
                  {calculatePetAge(pet.birthDate)}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWeightModalOpen(true)}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#10B981]/35 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 shadow-2xs transition-colors hover:bg-emerald-100"
            >
              <Scale className="h-4 w-4 shrink-0 text-[#10B981]" />
              + Registrar Peso
            </button>
            {tutorWaUrl && (
              <a
                href={tutorWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#0ea271]"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                WhatsApp Resp. Legal
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveTab("overview");
                setForm(toEditForm(pet));
                setEditing((prev) => !prev);
              }}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              {editing ? "Fechar Edição" : "Editar Cadastro"}
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              Excluir
            </button>
          </div>
        </div>

        {/* Deceased Notice Banner */}
        {pet.deceasedAt && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <p>
              Paciente marcado como óbito ({formatDateBr(pet.deceasedAt)}) —
              lembretes automáticos de retorno estão pausados.
            </p>
          </div>
        )}

        {/* Allergy Alert Banner */}
        {pet.allergies && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold">Alergias / Comorbidades: </span>
              <span>{pet.allergies}</span>
            </div>
          </div>
        )}

        {/* Tutor & Referral Summary Strip */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
            <div className="flex min-w-0 items-start gap-3">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-[#512462]" />
              <div className="min-w-0 text-xs text-slate-600">
                <p className="font-semibold text-[#1E293B]">
                  Responsável Legal: {pet.tutor.name}
                </p>
                <p className="mt-0.5">
                  WhatsApp:{" "}
                  {tutorMissing.missingPhone
                    ? "Não informado"
                    : formatPhoneDisplay(pet.tutor.phone)}
                  {pet.tutor.city ? ` · ${pet.tutor.city}` : ""}
                </p>
                {(pet.tutor.rg || pet.tutor.birthDate) && (
                  <p className="mt-0.5 text-slate-500">
                    {pet.tutor.rg ? `RG: ${pet.tutor.rg}` : ""}
                    {pet.tutor.rg && pet.tutor.birthDate ? " · " : ""}
                    {pet.tutor.birthDate
                      ? `Nasc.: ${formatDateBr(pet.tutor.birthDate)}`
                      : ""}
                  </p>
                )}
                {pet.tutor.address && (
                  <p className="mt-0.5 truncate text-slate-500">
                    {pet.tutor.address}
                  </p>
                )}
                {tutorMissing.hasMissing && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {tutorMissing.missingPhone && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Falta WhatsApp
                      </span>
                    )}
                    {tutorMissing.missingCpf && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Falta CPF
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            {tutorMissing.hasMissing && (
              <button
                type="button"
                onClick={() => setEditTutorOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                <Pencil className="h-3 w-3" />
                Completar cadastro
              </button>
            )}
          </div>

          <div className="flex items-start justify-between gap-3 rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
            <div className="flex min-w-0 items-start gap-3">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#512462]" />
              <div className="min-w-0 text-xs text-slate-600">
                <p className="font-semibold text-[#1E293B]">
                  Encaminhamento:{" "}
                  {pet.referringClinic
                    ? `${pet.referringClinic.name} (${pet.referringClinic.city})`
                    : "Atendimento direto / Sem clínica vinculada"}
                </p>
                {pet.referringVetName && (
                  <p className="mt-0.5">
                    Colega: {pet.referringVetName}
                    {pet.referringVetPhone
                      ? ` · ${formatPhoneDisplay(pet.referringVetPhone)}`
                      : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditReferralOpen(true)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  pet.referringClinic
                    ? "border-[#512462]/15 bg-white text-[#512462] hover:bg-[#F3ECF6]"
                    : "border-[#512462]/20 bg-[#F3ECF6] text-[#512462] hover:bg-[#e9dcf0]"
                }`}
              >
                <Pencil className="h-3 w-3" />
                {pet.referringClinic ? "Alterar" : "Vincular clínica"}
              </button>
              {vetWaUrl && (
                <a
                  href={vetWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3 w-3" />
                  Colega
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Medical Record Tabs */}
      <nav
        aria-label="Seções do prontuário"
        className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
      >
        {RECORD_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? "border-[#512462] bg-[#512462] text-white shadow-2xs"
                  : "border-[#512462]/12 bg-white text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.sprintBadge && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {tab.sprintBadge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Tab Content */}
      {activeTab === "overview" ? (
        <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
          {editing && form ? (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Editar Cadastro do Paciente
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setForm(toEditForm(pet));
                    setFormError(null);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-[#1E293B]"
                >
                  Cancelar
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="edit-name"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Nome *
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm({ ...form, name: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-species"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Espécie
                  </label>
                  <select
                    id="edit-species"
                    value={form.species}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        species: e.target.value as PetSpecies,
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="dog">Cão</option>
                    <option value="cat">Gato</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-breed"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Raça
                  </label>
                  <input
                    id="edit-breed"
                    type="text"
                    value={form.breed}
                    onChange={(e) =>
                      setForm({ ...form, breed: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-sex"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Sexo
                  </label>
                  <select
                    id="edit-sex"
                    value={form.sex}
                    onChange={(e) =>
                      setForm({ ...form, sex: e.target.value as PetSex })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="female">Fêmea</option>
                    <option value="male">Macho</option>
                    <option value="unknown">Não informado</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-birth"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Data de Nascimento
                  </label>
                  <input
                    id="edit-birth"
                    type="date"
                    value={form.birthDate}
                    onChange={(e) =>
                      setForm({ ...form, birthDate: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#1E293B]">
                    <input
                      type="checkbox"
                      checked={form.neutered}
                      onChange={(e) =>
                        setForm({ ...form, neutered: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                    />
                    <span>Paciente castrado(a)</span>
                  </label>
                </div>

                <div>
                  <label
                    htmlFor="edit-coat"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Pelagem / Cor
                  </label>
                  <input
                    id="edit-coat"
                    type="text"
                    value={form.coatColor}
                    onChange={(e) =>
                      setForm({ ...form, coatColor: e.target.value })
                    }
                    placeholder="Ex.: Caramelo, branco e preto"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-microchip"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Microchip
                  </label>
                  <input
                    id="edit-microchip"
                    type="text"
                    value={form.microchip}
                    onChange={(e) =>
                      setForm({ ...form, microchip: e.target.value })
                    }
                    placeholder="Número do microchip"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="edit-deceased"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Data do óbito
                    </label>
                    {form.deceasedAt && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, deceasedAt: "" })}
                        className="text-xs font-semibold text-[#512462] hover:underline"
                      >
                        Limpar data
                      </button>
                    )}
                  </div>
                  <input
                    id="edit-deceased"
                    type="date"
                    value={form.deceasedAt}
                    onChange={(e) =>
                      setForm({ ...form, deceasedAt: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Opcional. Pausa lembretes automáticos de retorno.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="edit-size"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Porte
                  </label>
                  <select
                    id="edit-size"
                    value={form.size}
                    onChange={(e) =>
                      setForm({ ...form, size: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="">Não informado</option>
                    {PET_SIZE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    {form.size &&
                      !(PET_SIZE_OPTIONS as readonly string[]).includes(
                        form.size,
                      ) && <option value={form.size}>{form.size}</option>}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-temperament"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Temperamento
                  </label>
                  <input
                    id="edit-temperament"
                    type="text"
                    maxLength={80}
                    value={form.temperament}
                    onChange={(e) =>
                      setForm({ ...form, temperament: e.target.value })
                    }
                    placeholder="Ex.: Dócil, medroso, reativo..."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-health-plan-name"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Plano de Saúde
                  </label>
                  <input
                    id="edit-health-plan-name"
                    type="text"
                    maxLength={120}
                    value={form.healthPlanName}
                    onChange={(e) =>
                      setForm({ ...form, healthPlanName: e.target.value })
                    }
                    placeholder="Ex.: Petlove, Health for Pet..."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-health-plan-number"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Nº da Carteirinha
                  </label>
                  <input
                    id="edit-health-plan-number"
                    type="text"
                    maxLength={80}
                    value={form.healthPlanNumber}
                    onChange={(e) =>
                      setForm({ ...form, healthPlanNumber: e.target.value })
                    }
                    placeholder="Ex.: 00123456"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="edit-ref-clinic"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Clínica Encaminhadora
                  </label>
                  <select
                    id="edit-ref-clinic"
                    value={form.referringClinicId}
                    onChange={(e) =>
                      setForm({ ...form, referringClinicId: e.target.value })
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="">Sem clínica vinculada</option>
                    {clinics.map((clinic) => (
                      <option key={clinic.id} value={clinic.id}>
                        {clinic.name} ({clinic.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-ref-vet"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Veterinário(a) Encaminhador(a)
                  </label>
                  <input
                    id="edit-ref-vet"
                    type="text"
                    value={form.referringVetName}
                    onChange={(e) =>
                      setForm({ ...form, referringVetName: e.target.value })
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-ref-phone"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    WhatsApp do Colega
                  </label>
                  <input
                    id="edit-ref-phone"
                    type="tel"
                    value={form.referringVetPhone}
                    onChange={(e) =>
                      setForm({ ...form, referringVetPhone: e.target.value })
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="edit-allergies"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Alergias / Restrições
                  </label>
                  <textarea
                    id="edit-allergies"
                    rows={3}
                    maxLength={2000}
                    value={form.allergies}
                    onChange={(e) =>
                      setForm({ ...form, allergies: e.target.value })
                    }
                    placeholder="Medicamentos contraindicados, restrições..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-chronic-conditions"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Doenças Crônicas
                  </label>
                  <textarea
                    id="edit-chronic-conditions"
                    rows={3}
                    maxLength={2000}
                    value={form.chronicConditions}
                    onChange={(e) =>
                      setForm({ ...form, chronicConditions: e.target.value })
                    }
                    placeholder="Ex.: Doença renal crônica, hipotireoidismo..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2 lg:col-span-1">
                  <label
                    htmlFor="edit-diet"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Dieta Habitual
                  </label>
                  <textarea
                    id="edit-diet"
                    rows={3}
                    maxLength={2000}
                    value={form.dietNotes}
                    onChange={(e) =>
                      setForm({ ...form, dietNotes: e.target.value })
                    }
                    placeholder="Tipo de ração, gramas por refeição, horários, petiscos..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/45 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="edit-internal-notes"
                    className="block text-sm font-semibold text-[#1E293B]"
                  >
                    Observações Internas
                  </label>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    <Lock className="h-3 w-3 shrink-0" />
                    Uso interno — nunca aparece em receitas ou PDFs
                  </span>
                </div>
                <textarea
                  id="edit-internal-notes"
                  rows={3}
                  maxLength={4000}
                  value={form.internalNotes}
                  onChange={(e) =>
                    setForm({ ...form, internalNotes: e.target.value })
                  }
                  placeholder="Anotações administrativas ou de manejo para uso exclusivo da equipe..."
                  className="mt-2 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setForm(toEditForm(pet));
                    setFormError(null);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Salvando..." : "Salvar Alterações"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                  Resumo Cadastral e Manejo
                </h2>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#512462] hover:underline"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar informações
                </button>
              </div>

              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Data de Nascimento
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {formatDateBr(pet.birthDate)}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Pelagem / Cor
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {pet.coatColor ?? "Não informada"}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Microchip
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-[#1E293B]">
                    {pet.microchip ?? "Não informado"}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Cadastrado em
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {formatDateBr(pet.createdAt)}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Porte
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {pet.size || "—"}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Temperamento
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {pet.temperament || "—"}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Plano de Saúde
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-[#1E293B]">
                    {pet.healthPlanName || "—"}
                  </dd>
                </div>

                <div className="rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/70">
                  <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                    Nº da Carteirinha
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-[#1E293B]">
                    {pet.healthPlanNumber || "—"}
                  </dd>
                </div>

                {pet.deceasedAt && (
                  <div className="rounded-2xl bg-slate-100/90 p-3.5 ring-1 ring-slate-200">
                    <dt className="text-[11px] font-semibold text-slate-500 uppercase">
                      Data do Óbito
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-700">
                      {formatDateBr(pet.deceasedAt)}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4">
                  <h3 className="text-xs font-semibold tracking-wide text-[#512462] uppercase">
                    Dieta Habitual
                  </h3>
                  <p className="mt-2 text-sm whitespace-pre-line text-slate-700">
                    {pet.dietNotes || "Nenhuma informação alimentar registrada."}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4">
                  <h3 className="text-xs font-semibold tracking-wide text-[#512462] uppercase">
                    Alergias / Restrições
                  </h3>
                  <p className="mt-2 text-sm whitespace-pre-line text-slate-700">
                    {pet.allergies || "Nenhuma alergia ou restrição registrada."}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/30 p-4 md:col-span-2 lg:col-span-1">
                  <h3 className="text-xs font-semibold tracking-wide text-[#512462] uppercase">
                    Doenças Crônicas
                  </h3>
                  <p className="mt-2 text-sm whitespace-pre-line text-slate-700">
                    {pet.chronicConditions || "Nenhuma doença crônica registrada."}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200/90 bg-amber-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                    Observações Internas
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300/60">
                    <Lock className="h-3 w-3 shrink-0" />
                    Uso interno — nunca aparece em receitas ou PDFs
                  </span>
                </div>
                <p className="mt-2 text-sm whitespace-pre-line text-slate-700">
                  {pet.internalNotes || "Nenhuma observação interna registrada."}
                </p>
              </div>
            </div>
          )}
        </section>
      ) : activeTab === "history" ? (
        <HistoryTimelineTab
          petId={pet.id}
          petName={pet.name}
          refreshKey={chartsRefreshKey}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      ) : activeTab === "soap" ? (
        <SoapNotesTab
          petId={pet.id}
          initialAppointmentId={initialAppointmentId}
          onSaved={() => setChartsRefreshKey((k) => k + 1)}
        />
      ) : activeTab === "exams" ? (
        <ExamsAiTab
          petId={pet.id}
          onMarkersUpdated={() => setChartsRefreshKey((k) => k + 1)}
        />
      ) : activeTab === "charts" ? (
        <ChartsCalculatorsTab
          petId={pet.id}
          petSpecies={pet.species}
          refreshKey={chartsRefreshKey}
        />
      ) : activeTab === "documents" ? (
        <DocumentsTab pet={pet} />
      ) : (
        <AttachmentsTab petId={pet.id} petName={pet.name} />
      )}

      {/* Quick Weight Modal */}
      <QuickWeightModal
        open={weightModalOpen}
        petId={pet.id}
        petName={pet.name}
        onClose={() => setWeightModalOpen(false)}
        onSaved={handleWeightSaved}
      />

      {/* Quick Edit Tutor Modal */}
      <EditTutorQuickModal
        open={editTutorOpen}
        tutor={pet.tutor}
        onClose={() => setEditTutorOpen(false)}
        onUpdated={handleTutorUpdated}
      />

      <EditPetReferralQuickModal
        open={editReferralOpen}
        pet={pet}
        clinics={clinics}
        onClose={() => setEditReferralOpen(false)}
        onUpdated={handleReferralUpdated}
      />

      {/* Delete Confirmation Modal */}
      {deleteConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-pet-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-rose-100 p-2.5 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="delete-pet-title"
                  className="font-heading text-lg font-bold text-[#1E293B]"
                >
                  Excluir paciente {pet.name}?
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Esta ação removerá o cadastro de <strong>{pet.name}</strong> do
                  sistema. Confirme apenas se for um cadastro duplicado ou de teste.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                disabled={deleting}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeletePet()}
                disabled={deleting}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Excluindo..." : "Confirmar Exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PatientDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-10 w-40 animate-pulse rounded-xl bg-white" />
          <div className="h-44 animate-pulse rounded-3xl bg-white" />
          <div className="h-64 animate-pulse rounded-3xl bg-white" />
        </div>
      }
    >
      <PatientDetailContent />
    </Suspense>
  );
}
