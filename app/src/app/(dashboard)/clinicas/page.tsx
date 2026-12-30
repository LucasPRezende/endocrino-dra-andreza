"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Power,
  Search,
  Wallet,
  X,
} from "lucide-react";
import type { PartnerClinicDTO } from "@/lib/api-types";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";
import {
  ApiError,
  SUL_FLUMINENSE_CITIES,
  apiFetch,
  buildWhatsAppUrl,
  formatPhoneDisplay,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export const dynamic = "force-dynamic";

interface ClinicFormState {
  name: string;
  city: string;
  address: string;
  whatsapp: string;
  financeContact: string;
  roomFeeInput: string;
  notes: string;
}

const EMPTY_FORM: ClinicFormState = {
  name: "",
  city: "Volta Redonda",
  address: "",
  whatsapp: "",
  financeContact: "",
  roomFeeInput: "60,00",
  notes: "",
};

function centsToPlainBrlInput(cents: number): string {
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, "0");
  return `${reais},${centavos}`;
}

function ClinicsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [clinics, setClinics] = useState<PartnerClinicDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [showInactive, setShowInactive] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClinic, setEditingClinic] = useState<PartnerClinicDTO | null>(
    null,
  );
  const [form, setForm] = useState<ClinicFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (searchParams.get("nova") === "1") {
      setEditingClinic(null);
      setForm(EMPTY_FORM);
      setFormError(null);
      setModalOpen(true);
    }
  }, [searchParams]);

  const loadClinics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("includeInactive", "true");
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (cityFilter) params.set("city", cityFilter);

      const raw = await apiFetch<unknown>(`/api/clinics?${params.toString()}`);
      const list = unwrapList<PartnerClinicDTO>(raw, ["clinics"]);
      setClinics(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar as clínicas parceiras.",
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, cityFilter]);

  useEffect(() => {
    void loadClinics();
  }, [loadClinics]);

  const visibleClinics = useMemo(() => {
    if (showInactive) return clinics;
    return clinics.filter((c) => c.isActive);
  }, [clinics, showInactive]);

  const availableCities = useMemo(() => {
    const citySet = new Set<string>(SUL_FLUMINENSE_CITIES);
    for (const c of clinics) {
      if (c.city.trim()) citySet.add(c.city.trim());
    }
    return Array.from(citySet);
  }, [clinics]);

  function openCreateModal() {
    setEditingClinic(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(clinic: PartnerClinicDTO) {
    setEditingClinic(clinic);
    setForm({
      name: clinic.name,
      city: clinic.city,
      address: clinic.address ?? "",
      whatsapp: clinic.whatsapp ?? "",
      financeContact: clinic.financeContact ?? "",
      roomFeeInput: centsToPlainBrlInput(clinic.defaultRoomFeeCents),
      notes: clinic.notes ?? "",
    });
    setFormError(null);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingClinic(null);
    setFormError(null);
    if (searchParams.get("nova") === "1") {
      router.replace("/clinicas");
    }
  }

  const parsedFeePreview = useMemo(() => {
    try {
      const cents = parseBrlToCents(form.roomFeeInput || "0");
      if (cents < 0) return null;
      return formatCentsToBrl(cents);
    } catch {
      return null;
    }
  }, [form.roomFeeInput]);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const name = form.name.trim();
    const city = form.city.trim();

    if (!name) {
      setFormError("Informe o nome da clínica parceira.");
      return;
    }
    if (!city) {
      setFormError("Informe a cidade da clínica.");
      return;
    }

    let defaultRoomFeeCents = 0;
    try {
      defaultRoomFeeCents = parseBrlToCents(form.roomFeeInput || "0");
      if (defaultRoomFeeCents < 0) {
        setFormError("A taxa de sala não pode ser negativa.");
        return;
      }
    } catch {
      setFormError(
        "Taxa de sala inválida. Use um valor em reais como 60,00 ou 85,50.",
      );
      return;
    }

    const payload = {
      name,
      city,
      address: form.address.trim() || null,
      whatsapp: form.whatsapp.trim() || null,
      financeContact: form.financeContact.trim() || null,
      defaultRoomFeeCents,
      notes: form.notes.trim() || null,
    };

    setSaving(true);
    try {
      if (editingClinic) {
        const raw = await apiFetch<unknown>(`/api/clinics/${editingClinic.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        const updated = unwrapItem<PartnerClinicDTO>(raw, ["clinic"]);
        setClinics((prev) =>
          prev.map((item) => (item.id === editingClinic.id ? updated : item)),
        );
        setToast(`Clínica "${updated.name}" atualizada com sucesso.`);
      } else {
        const raw = await apiFetch<unknown>("/api/clinics", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const created = unwrapItem<PartnerClinicDTO>(raw, ["clinic"]);
        setClinics((prev) => [created, ...prev]);
        setToast(`Clínica "${created.name}" cadastrada com sucesso.`);
      }
      closeModal();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Erro ao salvar os dados da clínica.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(clinic: PartnerClinicDTO) {
    setTogglingId(clinic.id);
    setError(null);
    try {
      const nextState = !clinic.isActive;
      const raw = await apiFetch<unknown>(`/api/clinics/${clinic.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: nextState }),
      });
      const updated = unwrapItem<PartnerClinicDTO>(raw, ["clinic"]);
      setClinics((prev) =>
        prev.map((item) => (item.id === clinic.id ? updated : item)),
      );
      setToast(
        nextState
          ? `Clínica "${clinic.name}" reativada.`
          : `Clínica "${clinic.name}" marcada como inativa.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível alterar o status da clínica.",
      );
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-4 rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
            <Building2 className="h-3.5 w-3.5" />
            Rede Volante · Sul Fluminense
          </span>
          <h1 className="font-heading mt-2 text-2xl font-bold tracking-tight text-[#1E293B]">
            Clínicas Parceiras
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cadastre clínicas, contatos de recepção/financeiro e taxas padrão de sala.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d]"
        >
          <Plus className="h-4 w-4" />
          Nova Clínica
        </button>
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

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filters */}
      <section className="rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar clínica por nome..."
              aria-label="Buscar clínica por nome"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pr-3.5 pl-10 text-base text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              aria-label="Filtrar por cidade"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:bg-white focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
            >
              <option value="">Todas as cidades (Sul Fluminense)</option>
              {availableCities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between md:col-span-3 md:justify-end">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>Mostrar inativas</span>
            </label>
          </div>
        </div>
      </section>

      {/* Clinics List */}
      <section aria-label="Lista de clínicas parceiras">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : visibleClinics.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
            <Building2 className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="font-heading mt-3 text-lg font-bold text-[#1E293B]">
              Nenhuma clínica encontrada
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {debouncedSearch || cityFilter
                ? "Tente ajustar os filtros de busca ou cidade."
                : "Cadastre sua primeira clínica parceira para começar."}
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
            >
              <Plus className="h-4 w-4" />
              Cadastrar Clínica
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleClinics.map((clinic) => {
              const waUrl = buildWhatsAppUrl(
                clinic.whatsapp,
                `Olá equipe ${clinic.name}, aqui é a M. V. Andreza Moreira (Endocrinologia Veterinária).`,
              );

              return (
                <article
                  key={clinic.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs transition-colors ${
                    clinic.isActive
                      ? "border-[#512462]/12"
                      : "border-slate-200 bg-slate-50/70 opacity-80"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-heading truncate text-lg font-bold text-[#1E293B]">
                            {clinic.name}
                          </h2>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              clinic.isActive
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {clinic.isActive ? "Ativa" : "Inativa"}
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                          <MapPin className="h-4 w-4 shrink-0 text-[#512462]" />
                          <span>{clinic.city}</span>
                        </p>
                      </div>

                      <div className="shrink-0 rounded-xl bg-[#F3ECF6] px-3 py-1.5 text-right">
                        <span className="block text-[10px] font-semibold tracking-wide text-[#512462]/80 uppercase">
                          Taxa de Sala
                        </span>
                        <span className="font-heading text-sm font-bold text-[#512462]">
                          {formatCentsToBrl(clinic.defaultRoomFeeCents)}
                        </span>
                      </div>
                    </div>

                    <dl className="mt-4 space-y-1.5 text-xs text-slate-600">
                      {clinic.address && (
                        <div>
                          <dt className="inline font-semibold text-slate-700">
                            Endereço:{" "}
                          </dt>
                          <dd className="inline">{clinic.address}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="inline font-semibold text-slate-700">
                          WhatsApp:{" "}
                        </dt>
                        <dd className="inline">
                          {formatPhoneDisplay(clinic.whatsapp)}
                        </dd>
                      </div>
                      {clinic.financeContact && (
                        <div className="flex items-center gap-1">
                          <Wallet className="h-3.5 w-3.5 text-slate-400" />
                          <dt className="font-semibold text-slate-700">
                            Financeiro:
                          </dt>
                          <dd>{clinic.financeContact}</dd>
                        </div>
                      )}
                      {clinic.notes && (
                        <div className="rounded-xl bg-[#FAFAFA] p-2.5 text-slate-600 ring-1 ring-slate-200/70">
                          {clinic.notes}
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0ea271]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(clinic)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(clinic)}
                      disabled={togglingId === clinic.id}
                      className={`ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        clinic.isActive
                          ? "border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {togglingId === clinic.id
                        ? "Salvando..."
                        : clinic.isActive
                          ? "Desativar"
                          : "Reativar"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clinic-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2
                id="clinic-modal-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                {editingClinic ? "Editar Clínica Parceira" : "Nova Clínica Parceira"}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="clinic-name"
                  className="block text-sm font-medium text-[#1E293B]"
                >
                  Nome da Clínica *
                </label>
                <input
                  id="clinic-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Ex.: Clínica Vet Sul"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="clinic-city"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Cidade *
                  </label>
                  <input
                    id="clinic-city"
                    type="text"
                    list="sul-fluminense-cities"
                    required
                    value={form.city}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, city: e.target.value }))
                    }
                    placeholder="Volta Redonda"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  />
                  <datalist id="sul-fluminense-cities">
                    {SUL_FLUMINENSE_CITIES.map((city) => (
                      <option key={city} value={city} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label
                    htmlFor="clinic-room-fee"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Taxa Padrão de Sala (R$) *
                  </label>
                  <input
                    id="clinic-room-fee"
                    type="text"
                    inputMode="decimal"
                    required
                    value={form.roomFeeInput}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        roomFeeInput: e.target.value,
                      }))
                    }
                    placeholder="60,00"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {parsedFeePreview
                      ? `Será salvo como: ${parsedFeePreview}`
                      : "Informe o valor em reais (ex.: 60,00)"}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="clinic-address"
                  className="block text-sm font-medium text-[#1E293B]"
                >
                  Endereço
                </label>
                <input
                  id="clinic-address"
                  type="text"
                  value={form.address}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, address: e.target.value }))
                  }
                  placeholder="Rua, número, bairro"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="clinic-whatsapp"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    WhatsApp (Recepção)
                  </label>
                  <input
                    id="clinic-whatsapp"
                    type="tel"
                    value={form.whatsapp}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, whatsapp: e.target.value }))
                    }
                    placeholder="(24) 99999-0000"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="clinic-finance"
                    className="block text-sm font-medium text-[#1E293B]"
                  >
                    Contato Financeiro
                  </label>
                  <input
                    id="clinic-finance"
                    type="text"
                    value={form.financeContact}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        financeContact: e.target.value,
                      }))
                    }
                    placeholder="Nome / Pix / E-mail"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="clinic-notes"
                  className="block text-sm font-medium text-[#1E293B]"
                >
                  Observações Operacionais
                </label>
                <textarea
                  id="clinic-notes"
                  rows={3}
                  value={form.notes}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Estacionamento, regras de agendamento, acertos de sala em retornos..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-base text-[#1E293B] focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {saving
                    ? "Salvando..."
                    : editingClinic
                      ? "Salvar Alterações"
                      : "Cadastrar Clínica"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClinicsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-3xl bg-white" />
          <div className="h-48 animate-pulse rounded-2xl bg-white" />
        </div>
      }
    >
      <ClinicsContent />
    </Suspense>
  );
}
