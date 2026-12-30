"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  FileCheck2,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type { DocumentDTO, PetDetailDTO, TermDraftDTO } from "@/lib/api-types";
import {
  CFMV_TERMS_LIST,
  type ConsentTermKind,
  formatPetAgeFromBirthDate,
  getCfmvTermTemplate,
} from "@/lib/cfmv-terms";
import { apiFetch, unwrapItem } from "@/components/ui-helpers";

export interface ConsentTermModalProps {
  pet: PetDetailDTO;
  issueDate: string;
  city: string;
  onIssueDateChange: (value: string) => void;
  onCityChange: (value: string) => void;
  onClose: () => void;
  onCreated: (doc: DocumentDTO) => void;
}

export function ConsentTermModal({
  pet,
  issueDate,
  city,
  onIssueDateChange,
  onCityChange,
  onClose,
  onCreated,
}: ConsentTermModalProps) {
  const initialTemplate = getCfmvTermTemplate("tcle_exams");

  const [termKind, setTermKind] = useState<ConsentTermKind>("tcle_exams");
  const [serviceLocation, setServiceLocation] = useState(
    pet.referringClinic?.name ?? "Atendimento Domiciliar",
  );
  const [guardianName, setGuardianName] = useState(pet.tutor.name);
  const [guardianCpf, setGuardianCpf] = useState(pet.tutor.cpf ?? "");
  const [guardianRg, setGuardianRg] = useState(pet.tutor.rg ?? "");
  const [guardianAddress, setGuardianAddress] = useState(
    pet.tutor.address ?? "",
  );
  const [petAgeOrBirth, setPetAgeOrBirth] = useState(
    formatPetAgeFromBirthDate(pet.birthDate) ?? "",
  );
  const [petCoatColor, setPetCoatColor] = useState(pet.coatColor ?? "");
  const [petMicrochip, setPetMicrochip] = useState(pet.microchip ?? "");
  const [procedureDescription, setProcedureDescription] = useState(
    initialTemplate.defaultProcedureText,
  );
  const [risksAndGuidance, setRisksAndGuidance] = useState(
    initialTemplate.defaultRisksAndGuidance,
  );
  const [declarationText, setDeclarationText] = useState(
    initialTemplate.defaultDeclarationText,
  );
  const [observations, setObservations] = useState("");
  const [includeWitnessLine, setIncludeWitnessLine] = useState(
    initialTemplate.defaultIncludeWitness,
  );
  const [includeSecondCopy, setIncludeSecondCopy] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TermDraftDTO | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const procedureTouchedRef = useRef(false);
  const observationsTouchedRef = useRef(false);
  const locationTouchedRef = useRef(false);
  const termKindRef = useRef<ConsentTermKind>("tcle_exams");

  useEffect(() => {
    let active = true;
    setLoadingDraft(true);
    void (async () => {
      try {
        const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/term-draft`);
        if (!active) return;
        const loaded = unwrapItem<TermDraftDTO>(raw, ["draft"]);
        if (!loaded) return;
        setDraft(loaded);

        if (!locationTouchedRef.current && loaded.serviceLocation) {
          setServiceLocation(loaded.serviceLocation);
        }
        if (loaded.petAgeText) {
          setPetAgeOrBirth(loaded.petAgeText);
        }
        if (loaded.city) {
          onCityChange(loaded.city);
        }
        const suggested = loaded.suggestedProcedures?.[termKindRef.current];
        if (!procedureTouchedRef.current && suggested) {
          setProcedureDescription(suggested);
        }
        if (!observationsTouchedRef.current && loaded.suggestedObservations) {
          setObservations(loaded.suggestedObservations);
        }
      } catch {
        // Fallback silencioso: mantém textos-base oficiais prontos para emissão
      } finally {
        if (active) setLoadingDraft(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet.id]);

  const selectedTemplate = useMemo(
    () => getCfmvTermTemplate(termKind),
    [termKind],
  );

  const termOptions = useMemo(
    () => CFMV_TERMS_LIST.filter((t) => t.category === "term"),
    [],
  );
  const certOptions = useMemo(
    () => CFMV_TERMS_LIST.filter((t) => t.category === "certificate"),
    [],
  );

  function handleTermKindChange(nextKind: ConsentTermKind) {
    const next = getCfmvTermTemplate(nextKind);
    termKindRef.current = nextKind;
    procedureTouchedRef.current = false;
    setTermKind(nextKind);
    setProcedureDescription(
      draft?.suggestedProcedures?.[nextKind] || next.defaultProcedureText,
    );
    setRisksAndGuidance(next.defaultRisksAndGuidance);
    setDeclarationText(next.defaultDeclarationText);
    setIncludeWitnessLine(next.defaultIncludeWitness);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!city.trim()) {
      setError("Informe a cidade de emissão.");
      return;
    }
    if (!guardianName.trim()) {
      setError("Informe o nome do Responsável Legal.");
      return;
    }
    if (!procedureDescription.trim()) {
      setError(`Preencha o campo "${selectedTemplate.procedureLabel}".`);
      return;
    }

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "consent_term",
          termKind,
          issueDate,
          city: city.trim(),
          ...(serviceLocation.trim()
            ? { serviceLocation: serviceLocation.trim() }
            : {}),
          guardianName: guardianName.trim(),
          guardianCpf: guardianCpf.trim() || null,
          guardianRg: guardianRg.trim() || null,
          guardianAddress: guardianAddress.trim() || null,
          petAgeOrBirth: petAgeOrBirth.trim() || null,
          petCoatColor: petCoatColor.trim() || null,
          petMicrochip: petMicrochip.trim() || null,
          procedureDescription: procedureDescription.trim(),
          ...(risksAndGuidance.trim()
            ? { risksAndGuidance: risksAndGuidance.trim() }
            : {}),
          ...(declarationText.trim()
            ? { declarationText: declarationText.trim() }
            : {}),
          ...(observations.trim() ? { observations: observations.trim() } : {}),
          includeWitnessLine: selectedTemplate.requiresGuardianSignature
            ? includeWitnessLine
            : false,
          includeSecondCopy,
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      onCreated(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir o termo/atestado.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-cfmv-term-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-teal-50 p-2 text-teal-700">
              <FileCheck2 className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="modal-cfmv-term-title"
                className="font-heading text-lg font-bold text-[#1E293B]"
              >
                Emitir Termo ou Atestado CRMV-RJ — {pet.name}
              </h2>
              <p className="text-xs text-slate-500">
                Modelos oficiais da Resolução CFMV nº 1.321/2020 · Responsável
                Legal: {pet.tutor.name}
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Seleção do Modelo Oficial */}
          <div className="rounded-2xl border border-[#512462]/15 bg-[#FAF7FC] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="cfmv-term-kind"
                className="text-xs font-bold text-[#512462]"
              >
                Modelo Oficial (CRMV-RJ / CFMV nº 1.321/2020) *
              </label>
              <a
                href="https://www.crmvrj.org.br/downloads/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#512462] hover:underline"
              >
                <span>Referência CRMV-RJ</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <select
              id="cfmv-term-kind"
              value={termKind}
              onChange={(e) =>
                handleTermKindChange(e.target.value as ConsentTermKind)
              }
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#512462]/20 bg-white px-3 py-2 text-sm font-medium text-[#1E293B] focus:border-[#512462] focus:outline-none"
            >
              <optgroup label="Termos de Consentimento e Esclarecimento">
                {termOptions.map((item) => (
                  <option key={item.kind} value={item.kind}>
                    {item.shortLabel} ({item.anexoRef.split("—")[1]?.trim()})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Atestados Oficiais">
                {certOptions.map((item) => (
                  <option key={item.kind} value={item.kind}>
                    {item.shortLabel} ({item.anexoRef.split("—")[1]?.trim()})
                  </option>
                ))}
              </optgroup>
            </select>
            <p className="mt-1.5 text-[11px] text-slate-600">
              <strong className="text-[#512462]">
                {selectedTemplate.anexoRef}:
              </strong>{" "}
              {selectedTemplate.officialTitle}
            </p>
            {loadingDraft ? (
              <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <Loader2 className="h-3 w-3 animate-spin text-[#512462]" />
                Buscando dados recentes do prontuário para pré-preencher...
              </p>
            ) : draft?.sourceSummary ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
                <Sparkles className="h-3 w-3 shrink-0 text-emerald-600" />
                <span>{draft.sourceSummary}</span>
              </p>
            ) : null}
          </div>

          {/* Data, Cidade e Local */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="cfmv-date"
                className="block text-xs font-semibold text-slate-700"
              >
                Data de emissão *
              </label>
              <input
                id="cfmv-date"
                type="date"
                required
                value={issueDate}
                onChange={(e) => onIssueDateChange(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="cfmv-city"
                className="block text-xs font-semibold text-slate-700"
              >
                Cidade *
              </label>
              <input
                id="cfmv-city"
                type="text"
                required
                value={city}
                onChange={(e) => onCityChange(e.target.value)}
                placeholder="Volta Redonda"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="cfmv-location"
                className="block text-xs font-semibold text-slate-700"
              >
                Local do atendimento
              </label>
              <input
                id="cfmv-location"
                type="text"
                value={serviceLocation}
                onChange={(e) => {
                  locationTouchedRef.current = true;
                  setServiceLocation(e.target.value);
                }}
                placeholder="Clínica parceira ou Domicílio"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
          </div>

          {/* Identificação Complementar CFMV */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cfmv-guardian-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Nome do Responsável Legal *
              </label>
              <input
                id="cfmv-guardian-name"
                type="text"
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="cfmv-guardian-cpf"
                  className="block text-xs font-semibold text-slate-700"
                >
                  CPF
                </label>
                <input
                  id="cfmv-guardian-cpf"
                  type="text"
                  value={guardianCpf}
                  onChange={(e) => setGuardianCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="cfmv-guardian-rg"
                  className="block text-xs font-semibold text-slate-700"
                >
                  RG (opcional)
                </label>
                <input
                  id="cfmv-guardian-rg"
                  type="text"
                  value={guardianRg}
                  onChange={(e) => setGuardianRg(e.target.value)}
                  placeholder="Nº RG"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="cfmv-guardian-address"
              className="block text-xs font-semibold text-slate-700"
            >
              Endereço do Responsável Legal (opcional)
            </label>
            <input
              id="cfmv-guardian-address"
              type="text"
              value={guardianAddress}
              onChange={(e) => setGuardianAddress(e.target.value)}
              placeholder="Rua, nº, bairro, cidade - UF"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="cfmv-pet-age"
                className="block text-xs font-semibold text-slate-700"
              >
                Idade / Nascimento do Pet
              </label>
              <input
                id="cfmv-pet-age"
                type="text"
                value={petAgeOrBirth}
                onChange={(e) => setPetAgeOrBirth(e.target.value)}
                placeholder="Ex.: 8 anos"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="cfmv-pet-coat"
                className="block text-xs font-semibold text-slate-700"
              >
                Pelagem / Cor
              </label>
              <input
                id="cfmv-pet-coat"
                type="text"
                value={petCoatColor}
                onChange={(e) => setPetCoatColor(e.target.value)}
                placeholder="Ex.: Caramelo"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="cfmv-pet-chip"
                className="block text-xs font-semibold text-slate-700"
              >
                Microchip
              </label>
              <input
                id="cfmv-pet-chip"
                type="text"
                value={petMicrochip}
                onChange={(e) => setPetMicrochip(e.target.value)}
                placeholder="Nº microchip"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
              />
            </div>
          </div>

          {/* Conteúdo do Termo / Atestado */}
          <div>
            <label
              htmlFor="cfmv-procedure"
              className="block text-xs font-semibold text-slate-700"
            >
              {selectedTemplate.procedureLabel} *
            </label>
            <textarea
              id="cfmv-procedure"
              required
              rows={2}
              value={procedureDescription}
              onChange={(e) => {
                procedureTouchedRef.current = true;
                setProcedureDescription(e.target.value);
              }}
              placeholder={selectedTemplate.procedurePlaceholder}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cfmv-risks"
              className="block text-xs font-semibold text-slate-700"
            >
              Riscos, Esclarecimentos e Orientações
            </label>
            <textarea
              id="cfmv-risks"
              rows={3}
              value={risksAndGuidance}
              onChange={(e) => setRisksAndGuidance(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cfmv-declaration"
              className="block text-xs font-semibold text-slate-700"
            >
              {selectedTemplate.requiresGuardianSignature
                ? "Declaração de Ciência e Consentimento"
                : "Texto do Atestado"}
            </label>
            <textarea
              id="cfmv-declaration"
              rows={3}
              value={declarationText}
              onChange={(e) => setDeclarationText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cfmv-obs"
              className="block text-xs font-semibold text-slate-700"
            >
              Observações adicionais (opcional)
            </label>
            <input
              id="cfmv-obs"
              type="text"
              value={observations}
              onChange={(e) => {
                observationsTouchedRef.current = true;
                setObservations(e.target.value);
              }}
              placeholder="Ressalvas específicas do caso..."
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
            />
          </div>

          {/* Opções de Emissão */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#1E293B]">
              <input
                type="checkbox"
                checked={includeSecondCopy}
                onChange={(e) => setIncludeSecondCopy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>
                <strong>Emitir em 2 vias</strong> (1ª Via Prontuário / Médica
                Veterinária + 2ª Via Responsável Legal — recomendado pela
                Resolução CFMV nº 1.321/2020)
              </span>
            </label>

            {selectedTemplate.requiresGuardianSignature && (
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#1E293B]">
                <input
                  type="checkbox"
                  checked={includeWitnessLine}
                  onChange={(e) => setIncludeWitnessLine(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                />
                <span>
                  Incluir linha de assinatura para <strong>Testemunha</strong>{" "}
                  (recomendado para Eutanásia e Retirada Sem Alta Médica)
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#3B1848] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              {submitting ? "Emitindo PDF..." : "Emitir Termo / Atestado"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
