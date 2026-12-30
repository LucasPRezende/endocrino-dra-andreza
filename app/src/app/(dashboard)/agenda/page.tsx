"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Home,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Trash2,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import type {
  AppointmentDTO,
  AppointmentStatus,
  LocationType,
  PartnerClinicDTO,
  PetListItemDTO,
  ScheduleBlockDTO,
  TutorWithPetsDTO,
  VisitType,
} from "@/lib/api-types";
import {
  calculateNextReturnDate,
  getBrasiliaDateYmd,
} from "@/lib/finance-rules";
import {
  buildAppointmentConfirmationMessage,
  buildGoogleMapsSearchUrl,
  buildWhatsAppLink,
} from "@/lib/whatsapp-templates";
import { CompleteAppointmentModal } from "@/components/CompleteAppointmentModal";
import {
  ApiError,
  SPECIES_LABELS,
  SUL_FLUMINENSE_CITIES,
  apiFetch,
  formatDateBr,
  formatPhoneDisplay,
  unwrapList,
} from "@/components/ui-helpers";

export const dynamic = "force-dynamic";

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

function formatDayShortBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return ymd;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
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

function buildLocationLabel(appt: AppointmentDTO): string {
  if (appt.locationType === "clinic") {
    return appt.clinicName
      ? `${appt.clinicName} (${appt.city})`
      : `Clínica Parceira (${appt.city})`;
  }
  const addr = appt.addressOverride || appt.tutorAddress;
  return addr
    ? `Atendimento domiciliar — ${addr}, ${appt.city}`
    : `Atendimento domiciliar (${appt.city})`;
}

function AgendaContent() {
  const searchParams = useSearchParams();
  const todayYmd = useMemo(() => getBrasiliaDateYmd(), []);

  const [viewMode, setViewMode] = useState<"day" | "week">("week");
  const [startDate, setStartDate] = useState<string>(todayYmd);
  const [cityFilter, setCityFilter] = useState<string>("");
  const [clinicFilter, setClinicFilter] = useState<string>("");

  const [blocks, setBlocks] = useState<ScheduleBlockDTO[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDTO[]>([]);
  const [clinics, setClinics] = useState<PartnerClinicDTO[]>([]);
  const [pets, setPets] = useState<PetListItemDTO[]>([]);
  const [tutorsById, setTutorsById] = useState<Record<string, TutorWithPetsDTO>>(
    {},
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Schedule Block Modal
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockDate, setBlockDate] = useState(todayYmd);
  const [blockStartTime, setBlockStartTime] = useState("08:00");
  const [blockEndTime, setBlockEndTime] = useState("12:00");
  const [blockLocationType, setBlockLocationType] =
    useState<LocationType>("clinic");
  const [blockClinicId, setBlockClinicId] = useState("");
  const [blockCity, setBlockCity] = useState<string>("Volta Redonda");
  const [blockNotes, setBlockNotes] = useState("");
  const [blockSaving, setBlockSaving] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  // New Appointment Modal
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [petSearch, setPetSearch] = useState("");
  const [apptPetId, setApptPetId] = useState("");
  const [apptLocationType, setApptLocationType] =
    useState<LocationType>("clinic");
  const [apptClinicId, setApptClinicId] = useState("");
  const [apptCity, setApptCity] = useState<string>("Volta Redonda");
  const [apptAddressOverride, setApptAddressOverride] = useState("");
  const [apptDate, setApptDate] = useState(todayYmd);
  const [apptTime, setApptTime] = useState("09:00");
  const [apptDurationMin, setApptDurationMin] = useState(60);
  const [apptVisitType, setApptVisitType] =
    useState<VisitType>("first_consult");
  const [apptNotes, setApptNotes] = useState("");
  const [apptSendWaConfirm, setApptSendWaConfirm] = useState(false);
  const [waConnected, setWaConnected] = useState(false);
  const [waDefaultSendOnSchedule, setWaDefaultSendOnSchedule] = useState(true);
  const [waSendingApptId, setWaSendingApptId] = useState<string | null>(null);
  const [apptSaving, setApptSaving] = useState(false);
  const [apptError, setApptError] = useState<string | null>(null);
  const [clinicAutoFilledFromPet, setClinicAutoFilledFromPet] = useState(false);
  const deepLinkAppliedPetRef = useRef<string | null>(null);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(
    null,
  );
  const [editingPetFallbackLabel, setEditingPetFallbackLabel] = useState<
    string | null
  >(null);
  const skipInitialLocationSyncRef = useRef(false);

  // Complete Modal
  const [completingAppointment, setCompletingAppointment] =
    useState<AppointmentDTO | null>(null);

  const endDate = useMemo(
    () =>
      viewMode === "week" ? calculateNextReturnDate(startDate, 6) : startDate,
    [startDate, viewMode],
  );

  const loadReferenceData = useCallback(async () => {
    try {
      const [clinicsRaw, petsRaw, tutorsRaw] = await Promise.all([
        apiFetch<unknown>("/api/clinics"),
        apiFetch<unknown>("/api/pets"),
        apiFetch<unknown>("/api/tutors"),
      ]);
      const clinicList = unwrapList<PartnerClinicDTO>(clinicsRaw, ["clinics"]);
      const petList = unwrapList<PetListItemDTO>(petsRaw, ["pets"]);
      const tutorList = unwrapList<TutorWithPetsDTO>(tutorsRaw, ["tutors"]);

      const tutorMap: Record<string, TutorWithPetsDTO> = {};
      for (const tutor of tutorList) {
        tutorMap[tutor.id] = tutor;
      }

      setClinics(clinicList);
      setPets(petList);
      setTutorsById(tutorMap);

      if (clinicList.length > 0) {
        setBlockClinicId((prev) => prev || clinicList[0].id);
        setApptClinicId((prev) => prev || clinicList[0].id);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
    }
  }, []);

  const loadScheduleData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const blockParams = new URLSearchParams();
      const apptParams = new URLSearchParams();

      if (viewMode === "day") {
        blockParams.set("date", startDate);
        apptParams.set("date", startDate);
      } else {
        blockParams.set("from", startDate);
        blockParams.set("to", endDate);
        apptParams.set("from", startDate);
        apptParams.set("to", endDate);
      }

      if (cityFilter) {
        blockParams.set("city", cityFilter);
      }
      if (clinicFilter) {
        apptParams.set("clinicId", clinicFilter);
      }

      const [blocksRaw, apptsRaw] = await Promise.all([
        apiFetch<unknown>(`/api/schedule-blocks?${blockParams.toString()}`),
        apiFetch<unknown>(`/api/appointments?${apptParams.toString()}`),
      ]);

      setBlocks(
        unwrapList<ScheduleBlockDTO>(blocksRaw, ["scheduleBlocks", "blocks"]),
      );
      setAppointments(
        unwrapList<AppointmentDTO>(apptsRaw, ["appointments"]),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar a agenda.",
      );
    } finally {
      setLoading(false);
    }
  }, [viewMode, startDate, endDate, cityFilter, clinicFilter]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void loadScheduleData();
  }, [loadScheduleData]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ status: { connected: boolean } }>("/api/whatsapp/status").catch(
        () => ({ status: { connected: false } }),
      ),
      apiFetch<{
        settings?: { waAutomationJson?: { defaultSendOnSchedule?: boolean } };
      }>("/api/settings").catch(() => ({})),
    ]).then(([statusRes, settingsRes]) => {
      const connected = Boolean(statusRes?.status?.connected);
      const defaultSend =
        settingsRes && "settings" in settingsRes
          ? (settingsRes.settings?.waAutomationJson?.defaultSendOnSchedule ??
            true)
          : true;
      setWaConnected(connected);
      setWaDefaultSendOnSchedule(defaultSend);
      setApptSendWaConfirm(connected && defaultSend);
    });
  }, []);

  async function handleSendAppointmentWa(appt: AppointmentDTO) {
    if (waSendingApptId) return;
    setWaSendingApptId(appt.id);
    setError(null);
    try {
      await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          type: "appointment_confirm",
          appointmentId: appt.id,
        }),
      });
      setToast(`Confirmação enviada no WhatsApp de ${appt.tutorName}.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar via Evolution API. Use o link wa.me.",
      );
    } finally {
      setWaSendingApptId(null);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const applyPetDefaultClinic = useCallback(
    (petId: string) => {
      const pet = pets.find((p) => p.id === petId);
      const matchedClinic = pet?.referringClinicId
        ? clinics.find((c) => c.id === pet.referringClinicId)
        : undefined;
      if (matchedClinic) {
        setApptLocationType("clinic");
        setApptClinicId(matchedClinic.id);
        setApptCity(matchedClinic.city);
        setApptAddressOverride("");
        setClinicAutoFilledFromPet(true);
      } else {
        setClinicAutoFilledFromPet(false);
      }
    },
    [pets, clinics],
  );

  // Support deep links from Central do Dia: /agenda?novo=1&petId=...
  useEffect(() => {
    const novo = searchParams.get("novo");
    const paramPetId = searchParams.get("petId");
    if (novo === "1") {
      setEditingAppointmentId(null);
      setEditingPetFallbackLabel(null);
      skipInitialLocationSyncRef.current = false;
      setApptDate(startDate);
      if (paramPetId) {
        setApptPetId(paramPetId);
      }
      setApptError(null);
      setApptModalOpen(true);
    } else {
      deepLinkAppliedPetRef.current = null;
    }
  }, [searchParams, startDate]);

  useEffect(() => {
    if (!apptModalOpen || !apptPetId || pets.length === 0 || clinics.length === 0) {
      return;
    }
    const paramPetId = searchParams.get("petId");
    if (
      paramPetId &&
      paramPetId === apptPetId &&
      deepLinkAppliedPetRef.current !== paramPetId
    ) {
      deepLinkAppliedPetRef.current = paramPetId;
      applyPetDefaultClinic(paramPetId);
    }
  }, [apptModalOpen, apptPetId, pets.length, clinics.length, searchParams, applyPetDefaultClinic]);

  // Sync city/address when locationType, clinicId, or petId changes in New/Edit Appointment modal
  useEffect(() => {
    if (!apptModalOpen) return;
    if (skipInitialLocationSyncRef.current) {
      skipInitialLocationSyncRef.current = false;
      return;
    }
    if (apptLocationType === "clinic") {
      const selectedClinic = clinics.find((c) => c.id === apptClinicId);
      if (selectedClinic) {
        setApptCity(selectedClinic.city);
      }
      setApptAddressOverride("");
    } else if (apptPetId) {
      const pet = pets.find((p) => p.id === apptPetId);
      const tutor = pet ? tutorsById[pet.tutorId] : undefined;
      if (tutor) {
        if (tutor.city && tutor.city.trim()) {
          setApptCity(tutor.city.trim());
        }
        setApptAddressOverride(tutor.address ?? "");
      }
    }
  }, [apptModalOpen, apptLocationType, apptClinicId, apptPetId, clinics, pets, tutorsById]);

  const filteredBlocks = useMemo(() => {
    if (!clinicFilter) return blocks;
    return blocks.filter((b) => b.clinicId === clinicFilter);
  }, [blocks, clinicFilter]);

  const filteredAppointments = useMemo(() => {
    return appointments
      .filter((a) => {
        if (
          cityFilter &&
          a.city.trim().toLowerCase() !== cityFilter.trim().toLowerCase()
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
      );
  }, [appointments, cityFilter]);

  const filteredPetsForSelect = useMemo(() => {
    const q = petSearch.trim().toLowerCase();
    if (!q) return pets;
    return pets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.tutorName.toLowerCase().includes(q) ||
        p.tutorPhone.includes(q),
    );
  }, [pets, petSearch]);

  function openNewBlockModal() {
    setBlockDate(startDate);
    setBlockStartTime("08:00");
    setBlockEndTime("12:00");
    setBlockLocationType("clinic");
    const firstClinic = clinics[0];
    setBlockClinicId(firstClinic?.id ?? "");
    setBlockCity(firstClinic?.city ?? "Volta Redonda");
    setBlockNotes("");
    setBlockError(null);
    setBlockModalOpen(true);
  }

  function openNewAppointmentModal() {
    setEditingAppointmentId(null);
    setEditingPetFallbackLabel(null);
    skipInitialLocationSyncRef.current = false;
    setPetSearch("");
    const defaultPetId = pets[0]?.id ?? "";
    setApptPetId(defaultPetId);
    setApptLocationType("clinic");
    const firstPet = pets[0];
    const defaultPetClinic = firstPet?.referringClinicId
      ? clinics.find((c) => c.id === firstPet.referringClinicId)
      : undefined;
    const initialClinic = defaultPetClinic ?? clinics[0];
    setApptClinicId(initialClinic?.id ?? "");
    setApptCity(initialClinic?.city ?? "Volta Redonda");
    setClinicAutoFilledFromPet(Boolean(defaultPetClinic));
    setApptAddressOverride("");
    setApptDate(startDate);
    setApptTime("09:00");
    setApptDurationMin(60);
    setApptVisitType("first_consult");
    setApptNotes("");
    setApptError(null);
    deepLinkAppliedPetRef.current = null;
    setApptModalOpen(true);
  }

  function openEditAppointmentModal(appt: AppointmentDTO) {
    setEditingAppointmentId(appt.id);
    setEditingPetFallbackLabel(
      `${appt.petName} (${SPECIES_LABELS[appt.petSpecies]}) — Resp. Legal: ${appt.tutorName}`,
    );
    setPetSearch("");
    setApptPetId(appt.petId);
    setApptLocationType(appt.locationType);
    setApptClinicId(appt.clinicId ?? "");
    setApptCity(appt.city);
    setApptAddressOverride(appt.addressOverride ?? "");
    setApptDate(getBrasiliaDateYmd(new Date(appt.scheduledAt)));
    setApptTime(formatTimeBr(appt.scheduledAt));
    setApptDurationMin(appt.durationMin);
    setApptVisitType(appt.visitType);
    setApptNotes(appt.notes ?? "");
    setClinicAutoFilledFromPet(false);
    setApptError(null);
    deepLinkAppliedPetRef.current = null;
    skipInitialLocationSyncRef.current = true;
    setApptModalOpen(true);
  }

  function closeAppointmentModal() {
    setApptModalOpen(false);
    setEditingAppointmentId(null);
    setEditingPetFallbackLabel(null);
    setApptSendWaConfirm(waConnected && waDefaultSendOnSchedule);
    skipInitialLocationSyncRef.current = false;
  }

  function handleSelectApptPet(nextPetId: string) {
    setApptPetId(nextPetId);
    applyPetDefaultClinic(nextPetId);
  }

  async function handleCreateBlock(e: React.FormEvent) {
    e.preventDefault();
    if (blockSaving) return;
    setBlockError(null);

    if (blockLocationType === "clinic" && !blockClinicId) {
      setBlockError("Selecione a clínica parceira para bloco em clínica.");
      return;
    }

    setBlockSaving(true);
    try {
      await apiFetch<unknown>("/api/schedule-blocks", {
        method: "POST",
        body: JSON.stringify({
          blockDate,
          startTime: blockStartTime,
          endTime: blockEndTime,
          city: blockCity.trim(),
          locationType: blockLocationType,
          clinicId: blockLocationType === "clinic" ? blockClinicId : null,
          notes: blockNotes.trim() ? blockNotes.trim() : null,
        }),
      });
      setBlockModalOpen(false);
      setToast("Bloco regional adicionado à agenda.");
      await loadScheduleData();
    } catch (err) {
      setBlockError(
        err instanceof Error ? err.message : "Erro ao criar bloco regional.",
      );
    } finally {
      setBlockSaving(false);
    }
  }

  async function handleDeleteBlock(id: string) {
    if (actionBusyId) return;
    setActionBusyId(id);
    try {
      await apiFetch<unknown>(`/api/schedule-blocks/${id}`, {
        method: "DELETE",
      });
      setToast("Bloco regional removido.");
      await loadScheduleData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao remover bloco regional.",
      );
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleSaveAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (apptSaving) return;
    setApptError(null);

    if (!apptPetId) {
      setApptError("Selecione o pet paciente para o agendamento.");
      return;
    }
    if (apptLocationType === "clinic" && !apptClinicId) {
      setApptError("Selecione a clínica parceira.");
      return;
    }
    if (!apptDate || !apptTime) {
      setApptError("Informe a data e o horário do atendimento.");
      return;
    }

    const scheduledAt = `${apptDate}T${apptTime}:00-03:00`;
    const payload = {
      petId: apptPetId,
      locationType: apptLocationType,
      clinicId: apptLocationType === "clinic" ? apptClinicId : null,
      city: apptCity.trim(),
      addressOverride: apptAddressOverride.trim()
        ? apptAddressOverride.trim()
        : null,
      scheduledAt,
      durationMin: apptDurationMin,
      visitType: apptVisitType,
      notes: apptNotes.trim() ? apptNotes.trim() : null,
    };

    setApptSaving(true);
    try {
      if (editingAppointmentId) {
        await apiFetch<unknown>(`/api/appointments/${editingAppointmentId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setToast("Agendamento atualizado com sucesso.");
      } else {
        const res = await apiFetch<{
          whatsappDelivery?: { attempted: boolean; ok: boolean; error?: string };
        }>("/api/appointments", {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            sendWhatsAppConfirmation: waConnected && apptSendWaConfirm,
          }),
        });
        if (res.whatsappDelivery?.attempted) {
          setToast(
            res.whatsappDelivery.ok
              ? "Agendamento criado e confirmação enviada no WhatsApp!"
              : `Agendamento criado, mas o envio no WhatsApp falhou: ${res.whatsappDelivery.error ?? "verifique a conexão."}`,
          );
        } else {
          setToast("Agendamento criado com sucesso.");
        }
      }
      closeAppointmentModal();
      await loadScheduleData();
    } catch (err) {
      setApptError(
        err instanceof Error
          ? err.message
          : editingAppointmentId
            ? "Erro ao atualizar agendamento."
            : "Erro ao criar agendamento.",
      );
    } finally {
      setApptSaving(false);
    }
  }

  async function handleStatusChange(
    apptId: string,
    nextStatus: "confirmed" | "no_show" | "cancelled",
  ) {
    if (actionBusyId) return;
    setActionBusyId(apptId);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/appointments/${apptId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      const label =
        nextStatus === "confirmed"
          ? "Atendimento confirmado."
          : nextStatus === "no_show"
            ? "Atendimento marcado como falta."
            : "Atendimento cancelado.";
      setToast(label);
      await loadScheduleData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o status.",
      );
    } finally {
      setActionBusyId(null);
    }
  }

  const citySelectOptions = useMemo(() => {
    const list = [...SUL_FLUMINENSE_CITIES] as string[];
    if (apptCity && !list.includes(apptCity)) {
      list.push(apptCity);
    }
    return list;
  }, [apptCity]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-4 rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
            <CalendarDays className="h-3.5 w-3.5 text-[#512462]" />
            Agenda Regional · Sul Fluminense
          </span>
          <h1 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#1E293B] sm:text-3xl">
            Agenda & Roteiros
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize blocos por cidade/clínica e acompanhe confirmações e conclusões em campo.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={openNewBlockModal}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-4 py-2.5 text-sm font-semibold text-[#512462] transition-colors hover:bg-[#e9dcf0]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Novo Bloco
          </button>
          <button
            type="button"
            onClick={openNewAppointmentModal}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Novo Agendamento
          </button>
        </div>
      </section>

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

      {/* Error */}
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
            onClick={() => void loadScheduleData()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recarregar
          </button>
        </div>
      )}

      {/* Top Filters */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Date & Mode Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-[#FAFAFA] p-1">
              <button
                type="button"
                onClick={() => setViewMode("day")}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === "day"
                    ? "bg-[#512462] text-white"
                    : "text-slate-600 hover:text-[#512462]"
                }`}
              >
                Dia
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === "week"
                    ? "bg-[#512462] text-white"
                    : "text-slate-600 hover:text-[#512462]"
                }`}
              >
                Semana
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setStartDate((prev) =>
                    shiftYmd(prev, viewMode === "week" ? -7 : -1),
                  )
                }
                aria-label="Período anterior"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setStartDate(todayYmd)}
                className="min-h-[40px] rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() =>
                  setStartDate((prev) =>
                    shiftYmd(prev, viewMode === "week" ? 7 : 1),
                  )
                }
                aria-label="Próximo período"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <input
              type="date"
              aria-label="Data inicial"
              value={startDate}
              onChange={(e) => {
                if (e.target.value) setStartDate(e.target.value);
              }}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] outline-none focus:border-[#512462]"
            />

            <span className="text-xs font-medium text-slate-500">
              {viewMode === "week"
                ? `${formatDateBr(startDate)} a ${formatDateBr(endDate)}`
                : formatDateBr(startDate)}
            </span>
          </div>

          {/* City & Clinic Filters */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            <select
              aria-label="Filtrar por cidade"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#1E293B] outline-none focus:border-[#512462]"
            >
              <option value="">Todas as cidades</option>
              {SUL_FLUMINENSE_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por clínica"
              value={clinicFilter}
              onChange={(e) => setClinicFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#1E293B] outline-none focus:border-[#512462]"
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

      {/* Section 1 — Blocos Regionais de Atendimento */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              Blocos Regionais de Atendimento
            </h2>
            <p className="text-xs text-slate-500">
              Alocação por cidade e clínica parceira no período selecionado
            </p>
          </div>
          <button
            type="button"
            onClick={openNewBlockModal}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar Bloco
          </button>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl bg-slate-100"
                />
              ))}
            </div>
          ) : filteredBlocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-5 text-center">
              <p className="text-sm font-medium text-slate-600">
                Nenhum bloco regional cadastrado para este período.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crie blocos para organizar em qual cidade ou clínica estará em cada turno.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBlocks.map((block) => (
                <div
                  key={block.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/45 p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#512462]">
                      <span>{formatDateBr(block.blockDate).slice(0, 5)}</span>
                      <span>·</span>
                      <span>
                        {block.startTime}–{block.endTime}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 truncate text-sm font-semibold text-[#1E293B]">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#512462]" />
                      <span className="truncate">{block.city}</span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-600">
                      {block.locationType === "clinic" ? (
                        <>
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {block.clinicName ?? "Clínica parceira"}
                          </span>
                        </>
                      ) : (
                        <>
                          <Home className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>Rota Domiciliar</span>
                        </>
                      )}
                    </p>
                    {block.notes && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                        {block.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={actionBusyId === block.id}
                    onClick={() => void handleDeleteBlock(block.id)}
                    aria-label="Remover bloco regional"
                    title="Remover bloco"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 2 — Agendamentos */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              Agendamentos ({filteredAppointments.length})
            </h2>
            <p className="text-xs text-slate-500">
              Ordenados por horário · confirmação em 1 clique e conclusão com lançamento financeiro
            </p>
          </div>
          <button
            type="button"
            onClick={openNewAppointmentModal}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#512462] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo Agendamento
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl bg-slate-100"
              />
            ))
          ) : filteredAppointments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                Nenhum agendamento encontrado para os filtros atuais.
              </p>
              <button
                type="button"
                onClick={openNewAppointmentModal}
                className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
              >
                <Plus className="h-3.5 w-3.5" />
                Agendar Consulta
              </button>
            </div>
          ) : (
            filteredAppointments.map((appt) => {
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
              const canEdit =
                appt.status === "scheduled" ||
                appt.status === "confirmed" ||
                appt.status === "no_show";
              const canConfirm = appt.status === "scheduled";
              const canComplete =
                appt.status === "scheduled" ||
                appt.status === "confirmed" ||
                appt.status === "no_show";
              const canSecondaryCancel =
                appt.status === "scheduled" || appt.status === "confirmed";

              return (
                <article
                  key={appt.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200/90 bg-[#FAFAFA] p-4 transition-colors hover:border-[#512462]/25 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1E293B] ring-1 ring-slate-200">
                        <Clock className="h-3.5 w-3.5 text-[#512462]" />
                        {formatDayShortBr(appt.scheduledAt)} ·{" "}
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

                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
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
                        </strong>{" "}
                        · {formatPhoneDisplay(appt.tutorPhone)}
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

                    {appt.notes && (
                      <p className="text-xs text-slate-600">{appt.notes}</p>
                    )}

                    {appt.nextReturnDate && (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        Retorno previsto: {formatDateBr(appt.nextReturnDate)}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/pacientes/${appt.petId}?tab=soap&appointmentId=${appt.id}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/25 bg-white px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                    >
                      <Stethoscope className="h-3.5 w-3.5" />
                      Prontuário
                    </Link>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditAppointmentModal(appt)}
                        title="Editar agendamento"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#512462]" />
                        Editar
                      </button>
                    )}

                    {waConnected && waLink && (
                      <button
                        type="button"
                        disabled={waSendingApptId === appt.id}
                        onClick={() => void handleSendAppointmentWa(appt)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0ea271] disabled:opacity-60"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {waSendingApptId === appt.id
                          ? "Enviando..."
                          : "Enviar WhatsApp"}
                      </button>
                    )}

                    {waLink && (
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noopener noreferrer"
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
                        disabled={actionBusyId === appt.id}
                        onClick={() =>
                          void handleStatusChange(appt.id, "confirmed")
                        }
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

                    {canSecondaryCancel && (
                      <>
                        <button
                          type="button"
                          disabled={actionBusyId === appt.id}
                          onClick={() =>
                            void handleStatusChange(appt.id, "no_show")
                          }
                          title="Marcar falta"
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-amber-200 bg-white px-2.5 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Falta
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === appt.id}
                          onClick={() =>
                            void handleStatusChange(appt.id, "cancelled")
                          }
                          title="Cancelar agendamento"
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      {/* Modal: Novo Bloco Regional */}
      {blockModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-block-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#512462]/15 bg-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2
                id="new-block-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                Novo Bloco Regional
              </h2>
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBlock} className="space-y-4 p-5">
              {blockError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{blockError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="block-date"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Data *
                  </label>
                  <input
                    id="block-date"
                    type="date"
                    required
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="block-start"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Início *
                  </label>
                  <input
                    id="block-start"
                    type="time"
                    required
                    value={blockStartTime}
                    onChange={(e) => setBlockStartTime(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="block-end"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Fim *
                  </label>
                  <input
                    id="block-end"
                    type="time"
                    required
                    value={blockEndTime}
                    onChange={(e) => setBlockEndTime(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
              </div>

              <div>
                <span className="mb-1 block text-xs font-semibold text-slate-700">
                  Tipo de alocação *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBlockLocationType("clinic")}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                      blockLocationType === "clinic"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    Clínica Parceira
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlockLocationType("home")}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                      blockLocationType === "home"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    Rota Domiciliar
                  </button>
                </div>
              </div>

              {blockLocationType === "clinic" && (
                <div>
                  <label
                    htmlFor="block-clinic"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Clínica Parceira *
                  </label>
                  <select
                    id="block-clinic"
                    value={blockClinicId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setBlockClinicId(id);
                      const found = clinics.find((c) => c.id === id);
                      if (found) setBlockCity(found.city);
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  >
                    <option value="">Selecione a clínica...</option>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="block-city"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Cidade *
                </label>
                <select
                  id="block-city"
                  value={blockCity}
                  onChange={(e) => setBlockCity(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                >
                  {SUL_FLUMINENSE_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="block-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Observações
                </label>
                <input
                  id="block-notes"
                  type="text"
                  value={blockNotes}
                  onChange={(e) => setBlockNotes(e.target.value)}
                  placeholder="Ex.: Turno manhã — retornos e curvas"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBlockModalOpen(false)}
                  className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={blockSaving}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {blockSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Salvar Bloco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Novo Agendamento */}
      {apptModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-appt-title"
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-[#512462]/15 bg-white shadow-2xl sm:rounded-3xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
              <h2
                id="new-appt-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                {editingAppointmentId ? "Editar Agendamento" : "Novo Agendamento"}
              </h2>
              <button
                type="button"
                onClick={closeAppointmentModal}
                aria-label="Fechar"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAppointment} className="space-y-4 p-5">
              {apptError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{apptError}</span>
                </div>
              )}

              {/* Pet Search + Select */}
              <div className="space-y-2">
                <label
                  htmlFor="appt-pet-search"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Paciente (Pet) *
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="appt-pet-search"
                    type="search"
                    value={petSearch}
                    onChange={(e) => setPetSearch(e.target.value)}
                    placeholder="Buscar por nome do pet, responsável legal ou telefone..."
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] pr-3 pl-9 text-sm outline-none focus:border-[#512462] focus:bg-white"
                  />
                </div>
                <select
                  aria-label="Selecionar pet"
                  value={apptPetId}
                  onChange={(e) => handleSelectApptPet(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                >
                  <option value="">Selecione o paciente...</option>
                  {apptPetId &&
                    !filteredPetsForSelect.some((p) => p.id === apptPetId) &&
                    editingPetFallbackLabel && (
                      <option value={apptPetId}>{editingPetFallbackLabel}</option>
                    )}
                  {filteredPetsForSelect.map((pet) => (
                    <option key={pet.id} value={pet.id}>
                      {pet.name} ({SPECIES_LABELS[pet.species]}) — Resp. Legal:{" "}
                      {pet.tutorName}
                      {pet.referringClinicName ? ` · ${pet.referringClinicName}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Location Type */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Local do atendimento *
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setApptLocationType("clinic");
                      if (!apptClinicId && clinics.length > 0) {
                        const selectedPet = pets.find((p) => p.id === apptPetId);
                        const petClinic = selectedPet?.referringClinicId
                          ? clinics.find((c) => c.id === selectedPet.referringClinicId)
                          : undefined;
                        const target = petClinic ?? clinics[0];
                        setApptClinicId(target.id);
                        setApptCity(target.city);
                        setClinicAutoFilledFromPet(Boolean(petClinic));
                      }
                    }}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      apptLocationType === "clinic"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    <Building2 className="h-4 w-4" />
                    Clínica Parceira
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setApptLocationType("home");
                      setClinicAutoFilledFromPet(false);
                    }}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      apptLocationType === "home"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    <Home className="h-4 w-4" />
                    Domicílio
                  </button>
                </div>
              </div>

              {apptLocationType === "clinic" && (
                <div>
                  <label
                    htmlFor="appt-clinic"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Clínica Parceira *
                  </label>
                  <select
                    id="appt-clinic"
                    value={apptClinicId}
                    onChange={(e) => {
                      setApptClinicId(e.target.value);
                      setClinicAutoFilledFromPet(false);
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  >
                    <option value="">Selecione a clínica...</option>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.city})
                      </option>
                    ))}
                  </select>
                  {clinicAutoFilledFromPet && (
                    <p className="mt-1 text-[11px] font-medium text-[#512462]">
                      Clínica padrão do paciente selecionada automaticamente.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="appt-city"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Cidade *
                  </label>
                  <select
                    id="appt-city"
                    value={apptCity}
                    onChange={(e) => setApptCity(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  >
                    {citySelectOptions.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="appt-address"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    {apptLocationType === "home"
                      ? "Endereço (puxado do responsável legal)"
                      : "Complemento / sala (opcional)"}
                  </label>
                  <input
                    id="appt-address"
                    type="text"
                    value={apptAddressOverride}
                    onChange={(e) => setApptAddressOverride(e.target.value)}
                    placeholder={
                      apptLocationType === "home"
                        ? "Rua, número, bairro..."
                        : "Opcional"
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="appt-date"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Data *
                  </label>
                  <input
                    id="appt-date"
                    type="date"
                    required
                    value={apptDate}
                    onChange={(e) => setApptDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appt-time"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Horário *
                  </label>
                  <input
                    id="appt-time"
                    type="time"
                    required
                    value={apptTime}
                    onChange={(e) => setApptTime(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appt-duration"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Duração
                  </label>
                  <select
                    id="appt-duration"
                    value={apptDurationMin}
                    onChange={(e) =>
                      setApptDurationMin(Number.parseInt(e.target.value, 10))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                  >
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                    <option value={90}>90 min</option>
                    <option value={120}>120 min</option>
                    {![30, 45, 60, 90, 120].includes(apptDurationMin) && (
                      <option value={apptDurationMin}>{apptDurationMin} min</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="appt-visit-type"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Tipo de atendimento *
                </label>
                <select
                  id="appt-visit-type"
                  value={apptVisitType}
                  onChange={(e) =>
                    setApptVisitType(e.target.value as VisitType)
                  }
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#512462]"
                >
                  {(Object.keys(VISIT_TYPE_LABELS) as VisitType[]).map((vt) => (
                    <option key={vt} value={vt}>
                      {VISIT_TYPE_LABELS[vt]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="appt-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Observações
                </label>
                <textarea
                  id="appt-notes"
                  rows={2}
                  value={apptNotes}
                  onChange={(e) => setApptNotes(e.target.value)}
                  placeholder="Ex.: Jejum de 8h para dosagem de cortisol / trazer exames anteriores"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#512462]"
                />
              </div>

              {!editingAppointmentId && (
                <label
                  className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                    waConnected
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 cursor-pointer"
                      : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!waConnected}
                    checked={waConnected && apptSendWaConfirm}
                    onChange={(e) => setApptSendWaConfirm(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-emerald-300 text-[#10B981] focus:ring-[#10B981]"
                  />
                  <span>
                    <strong className="block font-semibold">
                      Enviar confirmação no WhatsApp do Responsável Legal ao
                      salvar
                    </strong>
                    {waConnected
                      ? "Desmarque caso esteja lançando um atendimento retroativo."
                      : "WhatsApp (Evolution API) desconectado. Conecte em Configurações para envio automático."}
                  </span>
                </label>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeAppointmentModal}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={apptSaving}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {apptSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingAppointmentId
                    ? "Salvar Alterações"
                    : "Confirmar Agendamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Concluir Atendimento */}
      <CompleteAppointmentModal
        appointment={completingAppointment}
        onClose={() => setCompletingAppointment(null)}
        onCompleted={() => {
          setToast("Atendimento concluído e financeiro atualizado.");
          void loadScheduleData();
        }}
      />
    </div>
  );
}

export default function AgendaPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-3xl bg-white" />
          <div className="h-40 animate-pulse rounded-3xl bg-white" />
        </div>
      }
    >
      <AgendaContent />
    </Suspense>
  );
}
