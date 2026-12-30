"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Cat,
  Check,
  CheckCircle2,
  Dog,
  Loader2,
  MapPin,
  MessageCircle,
  PawPrint,
  Pencil,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  PartnerClinicDTO,
  PetDetailDTO,
  PetListItemDTO,
  PetSpecies,
  TutorDTO,
} from "@/lib/api-types";
import { getTutorMissingFields } from "@/lib/documents-domain";
import {
  EditTutorQuickModal,
  NewPetModal,
  NewTutorModal,
} from "@/components/PatientModals";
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

export const dynamic = "force-dynamic";

type ActiveTab = "pets" | "tutors";
type PetStatusFilter = "active" | "deceased" | "all";

const STATUS_FILTER_OPTIONS: Array<{ value: PetStatusFilter; label: string }> = [
  { value: "active", label: "Ativos" },
  { value: "deceased", label: "Óbito" },
  { value: "all", label: "Todos" },
];

function PatientsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialUrlSearch = searchParams.get("search") ?? "";
  const lastUrlSearchRef = useRef<string>(initialUrlSearch);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    searchParams.get("tab") === "tutors" ? "tutors" : "pets",
  );
  const [search, setSearch] = useState(initialUrlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialUrlSearch.trim());
  const [speciesFilter, setSpeciesFilter] = useState<"" | PetSpecies>("");
  const [statusFilter, setStatusFilter] = useState<PetStatusFilter>("active");
  const [clinicFilter, setClinicFilter] = useState<string>("");

  const [pets, setPets] = useState<PetListItemDTO[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [tutors, setTutors] = useState<TutorDTO[]>([]);
  const [clinics, setClinics] = useState<PartnerClinicDTO[]>([]);

  const [bulkClinicMode, setBulkClinicMode] = useState(false);
  const [selectedPetIds, setSelectedPetIds] = useState<Set<string>>(new Set());
  const [bulkTargetClinicId, setBulkTargetClinicId] = useState("");
  const [syncPastAppointments, setSyncPastAppointments] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [inlineSavingPetId, setInlineSavingPetId] = useState<string | null>(null);
  const [inlineSavedPetId, setInlineSavedPetId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [tutorModalOpen, setTutorModalOpen] = useState(false);
  const [editingTutor, setEditingTutor] = useState<TutorDTO | null>(null);
  const [petModalOpen, setPetModalOpen] = useState(false);
  const [preselectedTutorId, setPreselectedTutorId] = useState<string | undefined>(
    undefined,
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const novo = searchParams.get("novo");
    const tab = searchParams.get("tab");
    const urlSearch = searchParams.get("search") ?? "";
    if (tab === "tutors") {
      setActiveTab("tutors");
    } else if (tab === "pets") {
      setActiveTab("pets");
    }
    if (urlSearch && urlSearch !== lastUrlSearchRef.current) {
      lastUrlSearchRef.current = urlSearch;
      setSearch(urlSearch);
      setDebouncedSearch(urlSearch.trim());
    }
    if (novo === "pet") {
      setPreselectedTutorId(undefined);
      setPetModalOpen(true);
    } else if (novo === "tutor") {
      setTutorModalOpen(true);
    }
  }, [searchParams]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const petParams = new URLSearchParams();
      petParams.set("status", statusFilter);
      if (debouncedSearch) petParams.set("search", debouncedSearch);
      if (speciesFilter) petParams.set("species", speciesFilter);
      if (clinicFilter) petParams.set("clinicId", clinicFilter);

      const tutorParams = new URLSearchParams();
      if (debouncedSearch) tutorParams.set("search", debouncedSearch);

      const [rawPets, rawTutors, rawClinics] = await Promise.all([
        apiFetch<unknown>(`/api/pets?${petParams.toString()}`),
        apiFetch<unknown>(`/api/tutors?${tutorParams.toString()}`),
        apiFetch<unknown>("/api/clinics"),
      ]);

      setPets(unwrapList<PetListItemDTO>(rawPets, ["pets"]));
      const countFromApi =
        rawPets &&
        typeof rawPets === "object" &&
        "unassignedCount" in rawPets &&
        typeof (rawPets as { unassignedCount?: unknown }).unassignedCount === "number"
          ? (rawPets as { unassignedCount: number }).unassignedCount
          : 0;
      setUnassignedCount(countFromApi);
      setTutors(unwrapList<TutorDTO>(rawTutors, ["tutors"]));
      setClinics(unwrapList<PartnerClinicDTO>(rawClinics, ["clinics"]));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar responsáveis legais e pacientes.",
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, speciesFilter, statusFilter, clinicFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const petsByTutor = useMemo(() => {
    const map = new Map<string, PetListItemDTO[]>();
    for (const pet of pets) {
      const list = map.get(pet.tutorId) ?? [];
      list.push(pet);
      map.set(pet.tutorId, list);
    }
    return map;
  }, [pets]);

  const tutorsById = useMemo(() => {
    const map = new Map<string, TutorDTO>();
    for (const tutor of tutors) {
      map.set(tutor.id, tutor);
    }
    return map;
  }, [tutors]);

  async function openEditTutorFromPet(pet: PetListItemDTO) {
    const existing = tutorsById.get(pet.tutorId);
    if (existing) {
      setEditingTutor(existing);
      return;
    }
    try {
      const raw = await apiFetch<unknown>(`/api/tutors/${pet.tutorId}`);
      const loaded = unwrapItem<TutorDTO>(raw, ["tutor"]);
      setEditingTutor(loaded);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os dados do responsável legal.",
      );
    }
  }

  function handleTutorUpdated(updated: TutorDTO) {
    setTutors((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    setEditingTutor(null);
    setToast(`Cadastro de "${updated.name}" atualizado com sucesso.`);
    void loadData();
  }

  function clearUrlNovoParam() {
    if (searchParams.get("novo")) {
      router.replace(activeTab === "tutors" ? "/pacientes?tab=tutors" : "/pacientes");
    }
  }

  function handleTutorCreated(created: TutorDTO) {
    setTutors((prev) => [created, ...prev]);
    setTutorModalOpen(false);
    setToast(`Responsável legal "${created.name}" cadastrado com sucesso.`);
    clearUrlNovoParam();
  }

  function handlePetCreated(created: PetDetailDTO, newTutor?: TutorDTO) {
    if (newTutor) {
      setTutors((prev) => [newTutor, ...prev]);
    }
    setPetModalOpen(false);
    setPreselectedTutorId(undefined);
    setToast(`Paciente "${created.name}" cadastrado com sucesso.`);
    clearUrlNovoParam();
    void loadData();
  }

  function togglePetSelection(petId: string) {
    setSelectedPetIds((prev) => {
      const next = new Set(prev);
      if (next.has(petId)) {
        next.delete(petId);
      } else {
        next.add(petId);
      }
      return next;
    });
  }

  function toggleSelectAllVisiblePets() {
    if (pets.length === 0) return;
    const allSelected = pets.every((p) => selectedPetIds.has(p.id));
    if (allSelected) {
      setSelectedPetIds(new Set());
    } else {
      setSelectedPetIds(new Set(pets.map((p) => p.id)));
    }
  }

  async function handleBulkApplyClinic() {
    if (selectedPetIds.size === 0 || !bulkTargetClinicId || bulkSaving) return;
    setBulkSaving(true);
    setError(null);
    const referringClinicId =
      bulkTargetClinicId === "__clear__" ? null : bulkTargetClinicId;
    try {
      const res = await apiFetch<{
        updatedPetsCount: number;
        updatedAppointmentsCount: number;
        referringClinicId: string | null;
        referringClinicName: string | null;
      }>("/api/pets/bulk-clinic", {
        method: "POST",
        body: JSON.stringify({
          petIds: Array.from(selectedPetIds),
          referringClinicId,
          syncPastUnassignedAppointments:
            referringClinicId !== null && syncPastAppointments,
        }),
      });
      setSelectedPetIds(new Set());
      const apptsSuffix =
        res.updatedAppointmentsCount > 0
          ? ` e ${res.updatedAppointmentsCount} atendimento(s) passado(s) sem clínica`
          : "";
      setToast(
        res.referringClinicName
          ? `${res.updatedPetsCount} paciente(s)${apptsSuffix} vinculados à clínica "${res.referringClinicName}".`
          : `Vínculo de clínica removido de ${res.updatedPetsCount} paciente(s).`,
      );
      await loadData();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o vínculo em lote.",
      );
    } finally {
      setBulkSaving(false);
    }
  }

  async function handleInlineAssignClinic(pet: PetListItemDTO, nextValue: string) {
    const targetClinicId = nextValue || null;
    if (targetClinicId === pet.referringClinicId || inlineSavingPetId) return;
    setInlineSavingPetId(pet.id);
    setError(null);
    try {
      const res = await apiFetch<{
        updatedPetsCount: number;
        updatedAppointmentsCount: number;
        referringClinicId: string | null;
        referringClinicName: string | null;
      }>("/api/pets/bulk-clinic", {
        method: "POST",
        body: JSON.stringify({
          petIds: [pet.id],
          referringClinicId: targetClinicId,
          syncPastUnassignedAppointments:
            targetClinicId !== null && syncPastAppointments,
        }),
      });
      setPets((prev) =>
        prev.map((item) =>
          item.id === pet.id
            ? {
                ...item,
                referringClinicId: res.referringClinicId,
                referringClinicName: res.referringClinicName,
              }
            : item,
        ),
      );
      const wasUnassigned = pet.referringClinicId === null;
      const isNowUnassigned = res.referringClinicId === null;
      if (wasUnassigned && !isNowUnassigned) {
        setUnassignedCount((prev) => Math.max(0, prev - 1));
      } else if (!wasUnassigned && isNowUnassigned) {
        setUnassignedCount((prev) => prev + 1);
      }
      if (clinicFilter === "unassigned" && !isNowUnassigned) {
        setPets((prev) => prev.filter((item) => item.id !== pet.id));
        setSelectedPetIds((prev) => {
          const next = new Set(prev);
          next.delete(pet.id);
          return next;
        });
      }
      setInlineSavedPetId(pet.id);
      window.setTimeout(() => {
        setInlineSavedPetId((current) => (current === pet.id ? null : current));
      }, 1800);
      if (res.updatedAppointmentsCount > 0 && res.referringClinicName) {
        setToast(
          `${pet.name} vinculado a "${res.referringClinicName}" (${res.updatedAppointmentsCount} atendimento(s) passado(s) atualizado(s)).`,
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o vínculo da clínica.",
      );
    } finally {
      setInlineSavingPetId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-4 rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
            <PawPrint className="h-3.5 w-3.5" />
            Cadastro Clínico
          </span>
          <h1 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#1E293B]">
            Responsáveis & Pets
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Consulte fichas cadastrais, vínculos de encaminhamento e contato rápido via WhatsApp.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => setTutorModalOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-4 py-2 text-sm font-semibold text-[#512462] transition-colors hover:bg-[#e9dcf0]"
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            Novo Responsável Legal
          </button>
          <button
            type="button"
            onClick={() => {
              setPreselectedTutorId(undefined);
              setPetModalOpen(true);
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Novo Pet
          </button>
        </div>
      </section>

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

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs + Search + Species Filter */}
      <section className="rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Toggle Tabs */}
          <div
            role="tablist"
            aria-label="Alternar visualização"
            className="inline-flex w-full rounded-xl bg-[#FAFAFA] p-1 ring-1 ring-slate-200 lg:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pets"}
              onClick={() => setActiveTab("pets")}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors lg:flex-initial ${
                activeTab === "pets"
                  ? "bg-[#512462] text-white shadow-2xs"
                  : "text-slate-600 hover:text-[#512462]"
              }`}
            >
              <PawPrint className="h-4 w-4" />
              Pets ({pets.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tutors"}
              onClick={() => setActiveTab("tutors")}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors lg:flex-initial ${
                activeTab === "tutors"
                  ? "bg-[#512462] text-white shadow-2xs"
                  : "text-slate-600 hover:text-[#512462]"
              }`}
            >
              <Users className="h-4 w-4" />
              Responsáveis ({tutors.length})
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-3 sm:flex-row lg:max-w-2xl">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === "pets"
                    ? "Buscar por nome do pet, raça ou responsável legal..."
                    : "Buscar responsável legal por nome, telefone ou cidade..."
                }
                aria-label="Buscar pacientes ou responsáveis legais"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pr-3.5 pl-10 text-base text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            {activeTab === "pets" && (
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <div
                  role="group"
                  aria-label="Filtrar por status do paciente"
                  className="inline-flex min-h-[44px] w-full items-center rounded-xl border border-slate-200 bg-[#FAFAFA] p-1 sm:w-auto"
                >
                  {STATUS_FILTER_OPTIONS.map((opt) => {
                    const selected = statusFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setStatusFilter(opt.value)}
                        className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:flex-initial ${
                          selected
                            ? opt.value === "deceased"
                              ? "bg-slate-600 text-white shadow-2xs"
                              : "bg-[#512462] text-white shadow-2xs"
                            : "text-slate-600 hover:text-[#512462]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={speciesFilter}
                  onChange={(e) =>
                    setSpeciesFilter(e.target.value as "" | PetSpecies)
                  }
                  aria-label="Filtrar por espécie"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none sm:w-36 sm:text-sm"
                >
                  <option value="">Todas espécies</option>
                  <option value="dog">Cães</option>
                  <option value="cat">Gatos</option>
                </select>

                <select
                  value={clinicFilter}
                  onChange={(e) => {
                    setClinicFilter(e.target.value);
                    setSelectedPetIds(new Set());
                  }}
                  aria-label="Filtrar por clínica parceira"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none sm:w-48 sm:text-sm"
                >
                  <option value="">Todas clínicas</option>
                  <option value="unassigned">
                    Sem clínica{unassignedCount > 0 ? ` (${unassignedCount})` : ""}
                  </option>
                  {clinics.map((clinic) => (
                    <option key={clinic.id} value={clinic.id}>
                      {clinic.name} ({clinic.city})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {activeTab === "pets" && (unassignedCount > 0 || clinics.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            {clinics.length === 0 ? (
              <div className="flex flex-1 flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Há <strong>{unassignedCount}</strong> paciente(s) sem clínica vinculada. Cadastre suas clínicas parceiras primeiro para organizá-los.
                  </span>
                </div>
                <Link
                  href="/clinicas"
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-[#512462] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                >
                  Cadastrar Clínicas →
                </Link>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={bulkClinicMode}
                    onClick={() => {
                      setBulkClinicMode((prev) => !prev);
                      setSelectedPetIds(new Set());
                    }}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      bulkClinicMode
                        ? "border-[#512462] bg-[#512462] text-white"
                        : "border-[#512462]/20 bg-[#F3ECF6] text-[#512462] hover:bg-[#e9dcf0]"
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{bulkClinicMode ? "Sair de Vincular Clínicas" : "Vincular Clínicas"}</span>
                    {unassignedCount > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          bulkClinicMode
                            ? "bg-white/20 text-white"
                            : "bg-amber-200 text-amber-900"
                        }`}
                      >
                        {unassignedCount}
                      </span>
                    )}
                  </button>

                  {unassignedCount > 0 && clinicFilter !== "unassigned" && (
                    <button
                      type="button"
                      onClick={() => {
                        setClinicFilter("unassigned");
                        setSelectedPetIds(new Set());
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Ver {unassignedCount} sem clínica
                    </button>
                  )}

                  {clinicFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setClinicFilter("");
                        setSelectedPetIds(new Set());
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Limpar clínica
                    </button>
                  )}
                </div>

                {bulkClinicMode && (
                  <p className="text-[11px] text-slate-500">
                    Marque vários pacientes para aplicar em lote ou escolha direto no card para salvar na hora.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* Bulk Clinic Toolbar */}
      {activeTab === "pets" && bulkClinicMode && clinics.length > 0 && (
        <section className="sticky top-2 z-20 rounded-2xl border border-[#512462]/25 bg-white p-4 shadow-md">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllVisiblePets}
                disabled={pets.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-semibold text-[#1E293B] hover:bg-slate-100 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5 text-[#512462]" />
                {pets.length > 0 && pets.every((p) => selectedPetIds.has(p.id))
                  ? "Desmarcar todos"
                  : `Selecionar todos (${pets.length})`}
              </button>
              <span className="rounded-full bg-[#F3ECF6] px-2.5 py-1 text-xs font-semibold text-[#512462]">
                {selectedPetIds.size} selecionado(s)
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={bulkTargetClinicId}
                onChange={(e) => setBulkTargetClinicId(e.target.value)}
                aria-label="Clínica de destino para o lote"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none sm:w-60"
              >
                <option value="">Escolha a clínica...</option>
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.name} ({clinic.city})
                  </option>
                ))}
                <option value="__clear__">Remover vínculo (sem clínica)</option>
              </select>

              <button
                type="button"
                onClick={() => void handleBulkApplyClinic()}
                disabled={
                  selectedPetIds.size === 0 || !bulkTargetClinicId || bulkSaving
                }
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#3f1b4d] disabled:opacity-50"
              >
                {bulkSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Aplicar aos selecionados
              </button>
            </div>
          </div>

          <label className="mt-3 flex cursor-pointer items-start gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={syncPastAppointments}
              onChange={(e) => setSyncPastAppointments(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
            />
            <span>
              Também vincular nos atendimentos passados sem clínica{" "}
              <span className="text-slate-500">
                (sem gerar taxa de sala no financeiro)
              </span>
            </span>
          </label>
        </section>
      )}

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : activeTab === "pets" ? (
        pets.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
            <PawPrint className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="font-heading mt-3 text-lg font-bold text-[#1E293B]">
              Nenhum pet encontrado
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {debouncedSearch || speciesFilter || statusFilter !== "active" || clinicFilter
                ? "Tente alterar os termos da busca ou os filtros de status, espécie e clínica."
                : "Cadastre o primeiro paciente para iniciar o prontuário endocrinológico."}
            </p>
            <button
              type="button"
              onClick={() => {
                setPreselectedTutorId(undefined);
                setPetModalOpen(true);
              }}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
            >
              <Plus className="h-4 w-4" />
              Cadastrar Pet
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {pets.map((pet) => {
              const SpeciesIcon = pet.species === "cat" ? Cat : Dog;
              const knownTutor = tutorsById.get(pet.tutorId);
              const resolvedTutorCpf =
                pet.tutorCpf !== undefined ? pet.tutorCpf : knownTutor?.cpf;
              const tutorMissing = getTutorMissingFields({
                phone: pet.tutorPhone,
                cpf: resolvedTutorCpf,
              });
              const showMissingCpf =
                tutorMissing.missingCpf && resolvedTutorCpf !== undefined;
              const waUrl = tutorMissing.missingPhone
                ? null
                : buildWhatsAppUrl(
                    pet.tutorPhone,
                    `Olá ${pet.tutorName}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária) sobre o(a) ${pet.name}.`,
                  );

              const isSelected = selectedPetIds.has(pet.id);
              const isInlineSaving = inlineSavingPetId === pet.id;
              const isInlineSaved = inlineSavedPetId === pet.id;
              const displayCity = pet.tutorCity || knownTutor?.city || null;

              return (
                <article
                  key={pet.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-2xs transition-colors ${
                    bulkClinicMode && isSelected
                      ? "border-[#512462] bg-[#FAF7FC] ring-1 ring-[#512462]/20"
                      : pet.deceasedAt
                        ? "border-slate-200 bg-slate-50/60 hover:border-slate-300"
                        : "border-[#512462]/12 bg-white hover:border-[#512462]/25"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        {bulkClinicMode && clinics.length > 0 && (
                          <label className="mt-2.5 flex shrink-0 cursor-pointer items-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => togglePetSelection(pet.id)}
                              aria-label={`Selecionar ${pet.name}`}
                              className="h-5 w-5 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                            />
                          </label>
                        )}
                        <Link
                          href={`/pacientes/${pet.id}`}
                          className="flex min-w-0 items-start gap-3"
                        >
                          <span
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                              pet.deceasedAt
                                ? "bg-slate-200/70 text-slate-500"
                                : "bg-[#F3ECF6] text-[#512462]"
                            }`}
                          >
                            <SpeciesIcon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-heading truncate text-lg font-bold text-[#1E293B] hover:text-[#512462]">
                                {pet.name}
                              </h2>
                              {pet.deceasedAt && (
                                <span className="inline-flex shrink-0 items-center rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                  Óbito · {formatDateBr(pet.deceasedAt)}
                                </span>
                              )}
                              {displayCity && bulkClinicMode && (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F3ECF6] px-2 py-0.5 text-[11px] font-medium text-[#512462]">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  {displayCity}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600">
                              {SPECIES_LABELS[pet.species]}
                              {pet.breed ? ` · ${pet.breed}` : ""} ·{" "}
                              {SEX_LABELS[pet.sex]}
                              {pet.neutered ? " · Castrado(a)" : ""}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {calculatePetAge(pet.birthDate)}
                            </p>
                          </div>
                        </Link>
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                      <p>
                        <span className="font-semibold text-slate-700">Resp. Legal:</span>{" "}
                        {pet.tutorName}
                        {!tutorMissing.missingPhone && (
                          <> · {formatPhoneDisplay(pet.tutorPhone)}</>
                        )}
                        {displayCity && !bulkClinicMode && (
                          <> · {displayCity}</>
                        )}
                      </p>
                      {(tutorMissing.missingPhone || showMissingCpf) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {tutorMissing.missingPhone && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Falta WhatsApp
                            </span>
                          )}
                          {showMissingCpf && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Falta CPF
                            </span>
                          )}
                        </div>
                      )}
                      {pet.referringClinicName ? (
                        <p className="flex items-center gap-1 text-[#512462]">
                          <Building2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Encaminhado por: {pet.referringClinicName}</span>
                        </p>
                      ) : (
                        !bulkClinicMode && (
                          <p className="flex items-center gap-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              <Building2 className="h-3 w-3 shrink-0" />
                              Sem clínica vinculada
                            </span>
                          </p>
                        )
                      )}
                    </div>
                  </div>

                  {bulkClinicMode && clinics.length > 0 ? (
                    <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                      <select
                        value={pet.referringClinicId ?? ""}
                        disabled={isInlineSaving}
                        aria-label={`Clínica parceira de ${pet.name}`}
                        onChange={(e) =>
                          void handleInlineAssignClinic(pet, e.target.value)
                        }
                        className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] focus:border-[#512462] focus:outline-none disabled:opacity-60"
                      >
                        <option value="">Sem clínica vinculada</option>
                        {clinics.map((clinic) => (
                          <option key={clinic.id} value={clinic.id}>
                            {clinic.name} ({clinic.city})
                          </option>
                        ))}
                      </select>
                      {isInlineSaving ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#512462]" />
                      ) : isInlineSaved ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                      ) : null}
                      <Link
                        href={`/pacientes/${pet.id}`}
                        className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
                      >
                        Ficha →
                      </Link>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center gap-2 pt-2">
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0ea271]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void openEditTutorFromPet(pet)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Completar cadastro
                        </button>
                      )}
                      <Link
                        href={`/pacientes/${pet.id}`}
                        className="ml-auto inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
                      >
                        Abrir Prontuário →
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : tutors.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="font-heading mt-3 text-lg font-bold text-[#1E293B]">
            Nenhum responsável legal encontrado
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {debouncedSearch
              ? "Nenhum responsável legal corresponde à sua busca."
              : "Cadastre o primeiro responsável legal para associar pacientes."}
          </p>
          <button
            type="button"
            onClick={() => setTutorModalOpen(true)}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
          >
            <UserPlus className="h-4 w-4" />
            Cadastrar Responsável Legal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tutors.map((tutor) => {
            const tutorPets = petsByTutor.get(tutor.id) ?? [];
            const missing = getTutorMissingFields({
              phone: tutor.phone,
              cpf: tutor.cpf,
            });
            const waUrl = missing.missingPhone
              ? null
              : buildWhatsAppUrl(
                  tutor.phone,
                  `Olá ${tutor.name}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária).`,
                );

            return (
              <article
                key={tutor.id}
                className="flex flex-col justify-between rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-heading truncate text-lg font-bold text-[#1E293B]">
                        {tutor.name}
                      </h2>
                      <p className="mt-0.5 text-sm font-medium text-[#512462]">
                        {missing.missingPhone
                          ? "WhatsApp não informado"
                          : formatPhoneDisplay(tutor.phone)}
                      </p>
                    </div>
                    {tutor.city && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F3ECF6] px-2.5 py-1 text-[11px] font-semibold text-[#512462]">
                        <MapPin className="h-3 w-3" />
                        {tutor.city}
                      </span>
                    )}
                  </div>

                  {missing.hasMissing && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {missing.missingPhone && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          Falta WhatsApp
                        </span>
                      )}
                      {missing.missingCpf && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          Falta CPF
                        </span>
                      )}
                    </div>
                  )}

                  <dl className="mt-3 space-y-1 text-xs text-slate-600">
                    {tutor.email && (
                      <div>
                        <dt className="inline font-semibold">E-mail: </dt>
                        <dd className="inline">{tutor.email}</dd>
                      </div>
                    )}
                    {tutor.cpf && (
                      <div>
                        <dt className="inline font-semibold">CPF: </dt>
                        <dd className="inline">{tutor.cpf}</dd>
                      </div>
                    )}
                    {tutor.address && (
                      <div>
                        <dt className="inline font-semibold">Endereço: </dt>
                        <dd className="inline">{tutor.address}</dd>
                      </div>
                    )}
                  </dl>

                  {tutorPets.length > 0 && (
                    <div className="mt-3 border-t border-slate-100 pt-3">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        Pets vinculados
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {tutorPets.map((p) => (
                          <Link
                            key={p.id}
                            href={`/pacientes/${p.id}`}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
                              p.deceasedAt
                                ? "bg-slate-100 text-slate-600 ring-slate-200 hover:bg-slate-200/70"
                                : "bg-[#FAFAFA] text-[#512462] ring-[#512462]/15 hover:bg-[#F3ECF6]"
                            }`}
                          >
                            <PawPrint className="h-3 w-3" />
                            <span>{p.name}</span>
                            {p.deceasedAt && (
                              <span className="text-[10px] text-slate-500">
                                (Óbito)
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0ea271]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingTutor(tutor)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Completar cadastro
                    </button>
                  )}
                  {waUrl && missing.hasMissing && (
                    <button
                      type="button"
                      onClick={() => setEditingTutor(tutor)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Completar cadastro
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPreselectedTutorId(tutor.id);
                      setPetModalOpen(true);
                    }}
                    className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Pet
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <NewTutorModal
        open={tutorModalOpen}
        onClose={() => {
          setTutorModalOpen(false);
          clearUrlNovoParam();
        }}
        onCreated={handleTutorCreated}
      />

      <EditTutorQuickModal
        open={Boolean(editingTutor)}
        tutor={editingTutor}
        onClose={() => setEditingTutor(null)}
        onUpdated={handleTutorUpdated}
      />

      <NewPetModal
        open={petModalOpen}
        tutors={tutors}
        clinics={clinics}
        initialTutorId={preselectedTutorId}
        onClose={() => {
          setPetModalOpen(false);
          setPreselectedTutorId(undefined);
          clearUrlNovoParam();
        }}
        onCreated={handlePetCreated}
      />
    </div>
  );
}

export default function PatientsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-3xl bg-white" />
          <div className="h-48 animate-pulse rounded-2xl bg-white" />
        </div>
      }
    >
      <PatientsContent />
    </Suspense>
  );
}
