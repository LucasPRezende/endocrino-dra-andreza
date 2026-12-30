"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  PawPrint,
  Pencil,
  UserPlus,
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
  SUL_FLUMINENSE_CITIES,
  apiFetch,
  unwrapItem,
} from "@/components/ui-helpers";

const PET_SIZE_OPTIONS = ["Mini", "Pequeno", "Médio", "Grande", "Gigante"] as const;

interface NewTutorModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (tutor: TutorDTO) => void;
}

export function NewTutorModal({ open, onClose, onCreated }: NewTutorModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [rg, setRg] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("Volta Redonda");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Informe o nome completo do responsável legal.");
      return;
    }
    if (!phone.trim()) {
      setError("Informe o WhatsApp ou telefone do responsável legal.");
      return;
    }

    setSaving(true);
    try {
      const raw = await apiFetch<unknown>("/api/tutors", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          cpf: cpf.trim() || null,
          rg: rg.trim() || null,
          birthDate: birthDate || null,
          email: email.trim() || null,
          city: city.trim() || null,
          address: address.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const created = unwrapItem<TutorDTO>(raw, ["tutor"]);
      setName("");
      setPhone("");
      setCpf("");
      setRg("");
      setBirthDate("");
      setEmail("");
      setCity("Volta Redonda");
      setAddress("");
      setNotes("");
      onCreated(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao cadastrar responsável legal.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-tutor-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
              <UserPlus className="h-4 w-4" />
            </span>
            <h2
              id="new-tutor-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Novo Responsável Legal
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
          <div>
            <label
              htmlFor="tutor-name"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Nome completo *
            </label>
            <input
              id="tutor-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Maria Clara Silva"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tutor-phone"
                className="block text-sm font-medium text-[#1E293B]"
              >
                WhatsApp / Telefone *
              </label>
              <input
                id="tutor-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(24) 99999-0000"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="tutor-cpf"
                className="block text-sm font-medium text-[#1E293B]"
              >
                CPF (opcional)
              </label>
              <input
                id="tutor-cpf"
                type="text"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tutor-rg"
                className="block text-sm font-medium text-[#1E293B]"
              >
                RG (opcional)
              </label>
              <input
                id="tutor-rg"
                type="text"
                maxLength={30}
                value={rg}
                onChange={(e) => setRg(e.target.value)}
                placeholder="00.000.000-0"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="tutor-birth-date"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Data de Nascimento (opcional)
              </label>
              <input
                id="tutor-birth-date"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="tutor-city"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Cidade
              </label>
              <input
                id="tutor-city"
                type="text"
                list="tutor-cities-list"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
              <datalist id="tutor-cities-list">
                {SUL_FLUMINENSE_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="tutor-email"
                className="block text-sm font-medium text-[#1E293B]"
              >
                E-mail (opcional)
              </label>
              <input
                id="tutor-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="responsavel@email.com"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="tutor-address"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Endereço (atendimento domiciliar)
            </label>
            <input
              id="tutor-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua, número, bairro, ponto de referência"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="tutor-notes"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Observações
            </label>
            <textarea
              id="tutor-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferência de horário, informações importantes..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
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
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Cadastrar Responsável Legal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface NewPetModalProps {
  open: boolean;
  tutors: TutorDTO[];
  clinics: PartnerClinicDTO[];
  initialTutorId?: string;
  onClose: () => void;
  onCreated: (pet: PetDetailDTO, newTutor?: TutorDTO) => void;
}

export function NewPetModal({
  open,
  tutors,
  clinics,
  initialTutorId,
  onClose,
  onCreated,
}: NewPetModalProps) {
  const [tutorMode, setTutorMode] = useState<"existing" | "quick">(
    tutors.length === 0 ? "quick" : "existing",
  );
  const [tutorId, setTutorId] = useState(
    initialTutorId ?? tutors[0]?.id ?? "",
  );
  const [quickTutorName, setQuickTutorName] = useState("");
  const [quickTutorPhone, setQuickTutorPhone] = useState("");
  const [quickTutorCity, setQuickTutorCity] = useState("Volta Redonda");

  const [name, setName] = useState("");
  const [species, setSpecies] = useState<PetSpecies>("dog");
  const [breed, setBreed] = useState("");
  const [sex, setSex] = useState<PetSex>("female");
  const [neutered, setNeutered] = useState(true);
  const [birthDate, setBirthDate] = useState("");
  const [referringClinicId, setReferringClinicId] = useState("");
  const [referringVetName, setReferringVetName] = useState("");
  const [referringVetPhone, setReferringVetPhone] = useState("");
  const [allergies, setAllergies] = useState("");
  const [dietNotes, setDietNotes] = useState("");
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [size, setSize] = useState("");
  const [temperament, setTemperament] = useState("");
  const [chronicConditions, setChronicConditions] = useState("");
  const [healthPlanName, setHealthPlanName] = useState("");
  const [healthPlanNumber, setHealthPlanNumber] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (open) {
      if (initialTutorId) {
        setTutorMode("existing");
        setTutorId(initialTutorId);
      } else if (tutors.length === 0) {
        setTutorMode("quick");
      } else if (!tutorId && tutors[0]) {
        setTutorId(tutors[0].id);
      }
    }
  }, [open, initialTutorId, tutors, tutorId]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Informe o nome do pet.");
      return;
    }

    let resolvedTutorId = tutorId;
    let createdTutor: TutorDTO | undefined;

    if (tutorMode === "quick") {
      if (!quickTutorName.trim() || !quickTutorPhone.trim()) {
        setError("Informe o nome e WhatsApp do novo responsável legal.");
        return;
      }
    } else if (!resolvedTutorId) {
      setError("Selecione um responsável legal existente ou cadastre um novo.");
      return;
    }

    setSaving(true);
    try {
      if (tutorMode === "quick") {
        const rawTutor = await apiFetch<unknown>("/api/tutors", {
          method: "POST",
          body: JSON.stringify({
            name: quickTutorName.trim(),
            phone: quickTutorPhone.trim(),
            city: quickTutorCity.trim() || null,
          }),
        });
        createdTutor = unwrapItem<TutorDTO>(rawTutor, ["tutor"]);
        resolvedTutorId = createdTutor.id;
      }

      const rawPet = await apiFetch<unknown>("/api/pets", {
        method: "POST",
        body: JSON.stringify({
          tutorId: resolvedTutorId,
          name: name.trim(),
          species,
          breed: breed.trim() || null,
          sex,
          neutered,
          birthDate: birthDate || null,
          referringClinicId: referringClinicId || null,
          referringVetName: referringVetName.trim() || null,
          referringVetPhone: referringVetPhone.trim() || null,
          allergies: allergies.trim() || null,
          dietNotes: dietNotes.trim() || null,
          size: size.trim() || null,
          temperament: temperament.trim() || null,
          chronicConditions: chronicConditions.trim() || null,
          healthPlanName: healthPlanName.trim() || null,
          healthPlanNumber: healthPlanNumber.trim() || null,
          internalNotes: internalNotes.trim() || null,
        }),
      });

      const createdPet = unwrapItem<PetDetailDTO>(rawPet, ["pet"]);
      setName("");
      setBreed("");
      setBirthDate("");
      setReferringClinicId("");
      setReferringVetName("");
      setReferringVetPhone("");
      setAllergies("");
      setDietNotes("");
      setSize("");
      setTemperament("");
      setChronicConditions("");
      setHealthPlanName("");
      setHealthPlanNumber("");
      setInternalNotes("");
      setShowExtraFields(false);
      setQuickTutorName("");
      setQuickTutorPhone("");
      onCreated(createdPet, createdTutor);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao cadastrar o paciente.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-pet-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-xl sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
              <PawPrint className="h-4 w-4" />
            </span>
            <h2
              id="new-pet-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Novo Paciente (Pet)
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
          {/* Tutor Selector or Quick Create */}
          <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wide text-[#512462] uppercase">
                Responsável Legal
              </span>
              <div className="inline-flex rounded-xl bg-white p-0.5 ring-1 ring-[#512462]/15">
                <button
                  type="button"
                  onClick={() => setTutorMode("existing")}
                  disabled={tutors.length === 0}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    tutorMode === "existing"
                      ? "bg-[#512462] text-white"
                      : "text-slate-600 disabled:opacity-40"
                  }`}
                >
                  Existente
                </button>
                <button
                  type="button"
                  onClick={() => setTutorMode("quick")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    tutorMode === "quick"
                      ? "bg-[#512462] text-white"
                      : "text-slate-600"
                  }`}
                >
                  + Criar Rápido
                </button>
              </div>
            </div>

            {tutorMode === "existing" ? (
              <select
                value={tutorId}
                onChange={(e) => setTutorId(e.target.value)}
                aria-label="Selecionar responsável legal"
                className="mt-2.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
              >
                <option value="">Selecione um responsável legal...</option>
                {tutors.map((tutor) => (
                  <option key={tutor.id} value={tutor.id}>
                    {tutor.name} ({tutor.phone})
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={quickTutorName}
                  onChange={(e) => setQuickTutorName(e.target.value)}
                  placeholder="Nome do responsável legal *"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
                <input
                  type="tel"
                  value={quickTutorPhone}
                  onChange={(e) => setQuickTutorPhone(e.target.value)}
                  placeholder="WhatsApp *"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
                <input
                  type="text"
                  value={quickTutorCity}
                  onChange={(e) => setQuickTutorCity(e.target.value)}
                  placeholder="Cidade"
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pet-name"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Nome do Pet *
              </label>
              <input
                id="pet-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Thor, Mel, Mingau"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-[#1E293B]">
                Espécie *
              </span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSpecies("dog")}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    species === "dog"
                      ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  Cão
                </button>
                <button
                  type="button"
                  onClick={() => setSpecies("cat")}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    species === "cat"
                      ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  Gato
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="pet-breed"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Raça
              </label>
              <input
                id="pet-breed"
                type="text"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="SRD, Poodle, Siamês..."
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="pet-sex"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Sexo
              </label>
              <select
                id="pet-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as PetSex)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
              >
                <option value="female">Fêmea</option>
                <option value="male">Macho</option>
                <option value="unknown">Não informado</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pet-birth"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Nascimento
              </label>
              <input
                id="pet-birth"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#1E293B] select-none">
              <input
                type="checkbox"
                checked={neutered}
                onChange={(e) => setNeutered(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>Paciente castrado(a)</span>
            </label>
          </div>

          {/* Referring Clinic & Vet */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-3.5">
            <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              Encaminhamento (Opcional)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={referringClinicId}
                onChange={(e) => setReferringClinicId(e.target.value)}
                aria-label="Clínica encaminhadora"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              >
                <option value="">Sem clínica parceira</option>
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.name} ({clinic.city})
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={referringVetName}
                onChange={(e) => setReferringVetName(e.target.value)}
                placeholder="Vet. encaminhador"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />

              <input
                type="tel"
                value={referringVetPhone}
                onChange={(e) => setReferringVetPhone(e.target.value)}
                placeholder="WhatsApp do colega"
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pet-allergies"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Alergias / Comorbidades
              </label>
              <input
                id="pet-allergies"
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="Ex.: Dipirona, atopia..."
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="pet-diet"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Dieta habitual
              </label>
              <input
                id="pet-diet"
                type="text"
                value={dietNotes}
                onChange={(e) => setDietNotes(e.target.value)}
                placeholder="Ex.: Ração Diabetic 2x/dia"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
          </div>

          {/* Collapsible Extra Patient Fields */}
          <div className="rounded-2xl border border-slate-200 bg-[#FAFAFA]">
            <button
              type="button"
              onClick={() => setShowExtraFields((prev) => !prev)}
              aria-expanded={showExtraFields}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold tracking-wide text-[#512462] uppercase transition-colors hover:bg-[#F3ECF6]/50"
            >
              <span>Dados complementares (opcional)</span>
              {showExtraFields ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>

            {showExtraFields && (
              <div className="space-y-3 border-t border-slate-200/80 p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="pet-size"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Porte
                    </label>
                    <select
                      id="pet-size"
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    >
                      <option value="">Não informado</option>
                      {PET_SIZE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pet-temperament"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Temperamento
                    </label>
                    <input
                      id="pet-temperament"
                      type="text"
                      maxLength={80}
                      value={temperament}
                      onChange={(e) => setTemperament(e.target.value)}
                      placeholder="Ex.: Dócil, medroso, reativo..."
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pet-chronic-conditions"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Doenças Crônicas
                  </label>
                  <textarea
                    id="pet-chronic-conditions"
                    rows={2}
                    maxLength={2000}
                    value={chronicConditions}
                    onChange={(e) => setChronicConditions(e.target.value)}
                    placeholder="Ex.: Doença renal crônica, hipotireoidismo, cardiopatia..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="pet-health-plan-name"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Plano de Saúde
                    </label>
                    <input
                      id="pet-health-plan-name"
                      type="text"
                      maxLength={120}
                      value={healthPlanName}
                      onChange={(e) => setHealthPlanName(e.target.value)}
                      placeholder="Ex.: Petlove, Health for Pet..."
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pet-health-plan-number"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Nº da Carteirinha
                    </label>
                    <input
                      id="pet-health-plan-number"
                      type="text"
                      maxLength={80}
                      value={healthPlanNumber}
                      onChange={(e) => setHealthPlanNumber(e.target.value)}
                      placeholder="Ex.: 00123456"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="pet-internal-notes"
                      className="block text-sm font-medium text-[#1E293B]"
                    >
                      Observações Internas
                    </label>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                      <Lock className="h-3 w-3 shrink-0" />
                      Uso interno
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-amber-800">
                    Uso interno — nunca aparece em receitas ou PDFs.
                  </p>
                  <textarea
                    id="pet-internal-notes"
                    rows={2}
                    maxLength={4000}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Anotações administrativas ou de manejo para uso exclusivo da equipe..."
                    className="mt-1.5 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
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
              {saving ? "Salvando..." : "Cadastrar Pet"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditTutorQuickModalProps {
  open: boolean;
  tutor: TutorDTO | null;
  onClose: () => void;
  onUpdated: (tutor: TutorDTO) => void;
}

export function EditTutorQuickModal({
  open,
  tutor,
  onClose,
  onUpdated,
}: EditTutorQuickModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [rg, setRg] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [waOptOut, setWaOptOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !tutor) return;
    setName(tutor.name ?? "");
    const rawPhone = tutor.phone ?? "";
    const isPlaceholder = /n[aã]o informado|sem telefone|pendente/i.test(rawPhone);
    setPhone(isPlaceholder ? "" : rawPhone);
    setCpf(tutor.cpf ?? "");
    setRg(tutor.rg ?? "");
    setBirthDate(tutor.birthDate ? tutor.birthDate.slice(0, 10) : "");
    setEmail(tutor.email ?? "");
    setCity(tutor.city ?? "");
    setAddress(tutor.address ?? "");
    setWaOptOut(Boolean(tutor.waOptOut));
    setError(null);
    setSaving(false);
  }, [open, tutor]);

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

  if (!open || !tutor) return null;

  const currentMissing = getTutorMissingFields({ phone, cpf });

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tutor) return;
    setError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError("Informe o nome completo do responsável legal (mínimo 2 caracteres).");
      return;
    }

    const trimmedPhone = phone.trim();
    if (trimmedPhone.length < 8) {
      setError("Informe um WhatsApp ou telefone válido (mínimo 8 caracteres).");
      return;
    }

    setSaving(true);
    try {
      const raw = await apiFetch<unknown>(`/api/tutors/${tutor.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone,
          cpf: cpf.trim() || null,
          rg: rg.trim() || null,
          birthDate: birthDate || null,
          email: email.trim() || null,
          city: city.trim() || null,
          address: address.trim() || null,
          waOptOut,
        }),
      });
      const updated = unwrapItem<TutorDTO>(raw, ["tutor"]);
      onUpdated(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Sessão expirada. Faça login novamente para salvar.");
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao atualizar responsável legal.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-tutor-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
              <Pencil className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="edit-tutor-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                Completar Cadastro
              </h2>
              <p className="text-xs text-slate-500">Responsável Legal</p>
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

        {currentMissing.hasMissing && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {currentMissing.missingPhone && currentMissing.missingCpf
                ? "Faltam WhatsApp válido e CPF (recomendado para recibos e termos CFMV)."
                : currentMissing.missingPhone
                  ? "Informe um número de WhatsApp válido com DDD para habilitar contato rápido."
                  : "CPF pendente ou incompleto — recomendado para recibos e termos CFMV."}
            </span>
          </div>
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="edit-tutor-name"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Nome completo *
            </label>
            <input
              id="edit-tutor-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Maria Clara Silva"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-tutor-phone"
                className="flex items-center justify-between text-sm font-medium text-[#1E293B]"
              >
                <span>WhatsApp / Telefone *</span>
                {currentMissing.missingPhone && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    Falta WhatsApp
                  </span>
                )}
              </label>
              <input
                id="edit-tutor-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(24) 99999-0000"
                className={`mt-1 min-h-[44px] w-full rounded-xl border px-3.5 py-2 text-base text-[#1E293B] focus:outline-none sm:text-sm ${
                  currentMissing.missingPhone
                    ? "border-amber-300 bg-amber-50/40 focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                    : "border-slate-200 focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="edit-tutor-cpf"
                className="flex items-center justify-between text-sm font-medium text-[#1E293B]"
              >
                <span>CPF</span>
                {currentMissing.missingCpf && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    Falta CPF
                  </span>
                )}
              </label>
              <input
                id="edit-tutor-cpf"
                type="text"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className={`mt-1 min-h-[44px] w-full rounded-xl border px-3.5 py-2 text-base text-[#1E293B] focus:outline-none sm:text-sm ${
                  currentMissing.missingCpf
                    ? "border-amber-300 bg-amber-50/40 focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                    : "border-slate-200 focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15"
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-tutor-rg"
                className="block text-sm font-medium text-[#1E293B]"
              >
                RG (opcional)
              </label>
              <input
                id="edit-tutor-rg"
                type="text"
                maxLength={30}
                value={rg}
                onChange={(e) => setRg(e.target.value)}
                placeholder="00.000.000-0"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="edit-tutor-birth-date"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Data de Nascimento (opcional)
              </label>
              <input
                id="edit-tutor-birth-date"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-tutor-city"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Cidade
              </label>
              <input
                id="edit-tutor-city"
                type="text"
                list="edit-tutor-cities-list"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Volta Redonda"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
              <datalist id="edit-tutor-cities-list">
                {SUL_FLUMINENSE_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="edit-tutor-email"
                className="block text-sm font-medium text-[#1E293B]"
              >
                E-mail
              </label>
              <input
                id="edit-tutor-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="responsavel@email.com"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-tutor-address"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Endereço (atendimento domiciliar / termos)
            </label>
            <input
              id="edit-tutor-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua, número, bairro, ponto de referência"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#FAFAFA] px-3 py-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={waOptOut}
              onChange={(e) => setWaOptOut(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
            />
            <span>
              <strong className="block font-semibold text-[#1E293B]">
                Pausar lembretes automáticos via WhatsApp
              </strong>
              Não inclui este Responsável Legal nos disparos automáticos de
              consulta e retorno (envios manuais em 1 clique continuam
              liberados).
            </span>
          </label>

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
              {saving ? "Salvando..." : "Salvar Cadastro"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditPetReferralQuickModalProps {
  open: boolean;
  pet: PetDetailDTO | null;
  clinics: PartnerClinicDTO[];
  onClose: () => void;
  onUpdated: (updated: PetDetailDTO, updatedAppointmentsCount: number) => void;
}

export function EditPetReferralQuickModal({
  open,
  pet,
  clinics,
  onClose,
  onUpdated,
}: EditPetReferralQuickModalProps) {
  const [referringClinicId, setReferringClinicId] = useState("");
  const [referringVetName, setReferringVetName] = useState("");
  const [referringVetPhone, setReferringVetPhone] = useState("");
  const [syncPastAppointments, setSyncPastAppointments] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !pet) return;
    setReferringClinicId(pet.referringClinicId ?? "");
    setReferringVetName(pet.referringVetName ?? "");
    setReferringVetPhone(pet.referringVetPhone ?? "");
    setSyncPastAppointments(false);
    setError(null);
  }, [open, pet]);

  if (!open || !pet) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pet) return;
    setError(null);
    setSaving(true);
    try {
      const raw = await apiFetch<{
        pet: PetDetailDTO;
        updatedAppointmentsCount?: number;
      }>(`/api/pets/${pet.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          referringClinicId: referringClinicId || null,
          referringVetName: referringVetName.trim() || null,
          referringVetPhone: referringVetPhone.trim() || null,
          syncPastUnassignedAppointments:
            Boolean(referringClinicId) && syncPastAppointments,
        }),
      });
      onUpdated(raw.pet, Number(raw.updatedAppointmentsCount ?? 0));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o vínculo de clínica.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-referral-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#F3ECF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#512462]">
              Clínica Parceira & Encaminhamento
            </span>
            <h2
              id="edit-referral-title"
              className="font-heading mt-1.5 text-lg font-bold text-[#1E293B]"
            >
              Vincular clínica — {pet.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="quick-ref-clinic"
              className="block text-sm font-medium text-[#1E293B]"
            >
              Clínica Parceira / Encaminhadora
            </label>
            <select
              id="quick-ref-clinic"
              value={referringClinicId}
              onChange={(e) => setReferringClinicId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            >
              <option value="">Atendimento direto / Sem clínica vinculada</option>
              {clinics.map((clinic) => (
                <option key={clinic.id} value={clinic.id}>
                  {clinic.name} ({clinic.city})
                  {clinic.isActive ? "" : " — Inativa"}
                </option>
              ))}
            </select>
            {clinics.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Nenhuma clínica parceira cadastrada ainda. Cadastre em Clínicas para vincular.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="quick-ref-vet-name"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Veterinário(a) Encaminhador(a)
              </label>
              <input
                id="quick-ref-vet-name"
                type="text"
                maxLength={160}
                value={referringVetName}
                onChange={(e) => setReferringVetName(e.target.value)}
                placeholder="Ex.: M. V. João Silva"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="quick-ref-vet-phone"
                className="block text-sm font-medium text-[#1E293B]"
              >
                WhatsApp do Colega
              </label>
              <input
                id="quick-ref-vet-phone"
                type="tel"
                maxLength={40}
                value={referringVetPhone}
                onChange={(e) => setReferringVetPhone(e.target.value)}
                placeholder="(24) 99999-9999"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {referringClinicId && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/45 p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={syncPastAppointments}
                onChange={(e) => setSyncPastAppointments(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>
                Vincular também aos atendimentos passados sem clínica deste paciente
                <span className="block text-[11px] text-slate-500">
                  Apenas histórico — não gera taxa de sala retroativa no financeiro.
                </span>
              </span>
            </label>
          )}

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
              {saving ? "Salvando..." : "Salvar Vínculo"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
