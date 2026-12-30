"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FilePlus2,
  FileSignature,
  FileText,
  FlaskConical,
  KeyRound,
  Loader2,
  MessageCircle,
  Pill,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  DocumentDTO,
  DocumentType,
  GuidanceBlockDTO,
  LabOrderExamItem,
  PetDetailDTO,
  PrescriptionTemplateDTO,
  ReferralDraftDTO,
  ReferralReportMode,
  ReferralSpecialty,
  RxCompoundedFormula,
  RxControlledCategory,
  RxControlledItem,
  RxItemOrigin,
  RxSimpleItem,
  SettingsDTO,
  SignatureMode,
} from "@/lib/api-types";
import {
  DOCUMENT_TYPE_LABELS,
  LAB_ORDER_CATALOG,
  LAB_ORDER_CATEGORY_LABELS,
  type LabOrderCatalogItem,
  type LabOrderCategory,
  REFERRAL_SPECIALTY_PRESETS,
  RX_CONTROLLED_CATEGORY_META,
  RX_ITEM_ORIGIN_LABELS,
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
  getTutorMissingFields,
  isControlledRxDocument,
} from "@/lib/documents-domain";
import { getBrasiliaDateYmd } from "@/lib/finance-rules";
import { formatCentsToBrl, parseBrlToCents } from "@/lib/money";
import {
  buildDocumentShareMessage,
  buildPaymentReceiptMessage,
  buildWhatsAppLink,
} from "@/lib/whatsapp-templates";
import { ConsentTermModal } from "@/components/clinical/ConsentTermModal";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export interface DocumentsTabProps {
  pet: PetDetailDTO;
}

type PatientDocType =
  | "rx_simple"
  | "rx_compounded"
  | "rx_controlled"
  | "lab_order"
  | "referral_report"
  | "payment_receipt"
  | "consent_term";

type DocTypeFilter = "all" | PatientDocType;

interface ToastBannerState {
  message: string;
  doc?: DocumentDTO;
  whatsappUrl?: string | null;
}

const PATIENT_DOC_LAUNCHERS: ReadonlyArray<{
  docType: PatientDocType;
  label: string;
  description: string;
  badgeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    docType: "rx_simple",
    label: "Receita Simples",
    description: "Prescrição padrão de medicamentos e insulina",
    badgeClass: "bg-[#F3ECF6] text-[#512462]",
    icon: FileText,
  },
  {
    docType: "rx_compounded",
    label: "Receita Manipulada",
    description: "Fórmulas magistrais com cálculo automático de unidades",
    badgeClass: "bg-emerald-50 text-emerald-700",
    icon: Pill,
  },
  {
    docType: "rx_controlled",
    label: "Controle Especial",
    description:
      "Receituário controlado em 2 ou 3 vias (MAPA 837/2025 e Port. 344/98)",
    badgeClass: "bg-amber-50 text-amber-800",
    icon: ShieldAlert,
  },
  {
    docType: "lab_order",
    label: "Pedido de Exames",
    description: "Checklist endócrino com bloco automático de preparo",
    badgeClass: "bg-sky-50 text-sky-700",
    icon: FlaskConical,
  },
  {
    docType: "referral_report",
    label: "Contra-referência",
    description: "Laudo completo para clínica e colega encaminhador",
    badgeClass: "bg-amber-50 text-amber-800",
    icon: Stethoscope,
  },
  {
    docType: "payment_receipt",
    label: "Recibo de Pagamento",
    description: "Recibo discriminado com valor por extenso em reais",
    badgeClass: "bg-purple-50 text-[#512462]",
    icon: Receipt,
  },
  {
    docType: "consent_term",
    label: "Termos CRMV-RJ",
    description: "TCLEs e atestados oficiais da Resolução CFMV 1.321",
    badgeClass: "bg-teal-50 text-teal-700",
    icon: FileCheck2,
  },
];

const DOC_TYPE_BADGE_CLASS: Record<DocumentType, string> = {
  rx_simple: "bg-[#F3ECF6] text-[#512462]",
  rx_compounded: "bg-emerald-50 text-emerald-700",
  rx_controlled: "bg-amber-50 text-amber-900 border border-amber-200",
  lab_order: "bg-sky-50 text-sky-700",
  referral_report: "bg-amber-50 text-amber-800",
  payment_receipt: "bg-purple-50 text-[#512462]",
  clinic_settlement_pdf: "bg-slate-100 text-slate-700",
  consent_term: "bg-teal-50 text-teal-700",
};

const SIGNATURE_STATUS_META: Record<
  SignatureMode,
  { label: string; className: string }
> = {
  unsigned: {
    label: "Não assinado",
    className: "bg-slate-100 text-slate-600",
  },
  govbr_manual: {
    label: "Assinado Gov.br",
    className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
  icp_a1: {
    label: "Assinado ICP-Brasil",
    className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
};

const LAB_CATEGORY_ORDER: readonly LabOrderCategory[] = [
  "hormonal",
  "glycemic",
  "biochem",
  "urinalysis",
  "image_cardio",
];

const RECEIPT_PAYMENT_METHODS = [
  "Pix",
  "Cartão de Crédito",
  "Cartão de Débito",
  "Dinheiro",
  "Transferência",
] as const;

const ROUTE_SUGGESTIONS = [
  "Uso Oral (VO)",
  "Uso Subcutâneo (SC)",
  "Uso Tópico / Transdérmico",
  "Uso Oftálmico",
  "Uso Otológico",
] as const;

interface CompoundedFormulaDraft {
  activeIngredient: string;
  concentration: string;
  pharmaceuticalForm: string;
  vehicle: string;
  dosesPerDay: string;
  durationDays: string;
  marginMode: "0" | "2" | "custom";
  customMarginUnits: string;
  posology: string;
  notes: string;
}

interface ReceiptServiceDraft {
  description: string;
  amountBrl: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function makeEmptyRxSimpleItem(): RxSimpleItem {
  return {
    route: "Uso Oral (VO)",
    drugName: "",
    presentation: "",
    quantity: "",
    dosageInstructions: "",
    notes: "",
  };
}

function makeEmptyRxControlledItem(): RxControlledItem {
  return {
    route: "Uso Oral (VO)",
    drugName: "",
    presentation: "",
    quantity: "",
    quantityInWords: "",
    dosageInstructions: "",
    notes: "",
  };
}

function makeEmptyFormulaDraft(): CompoundedFormulaDraft {
  return {
    activeIngredient: "",
    concentration: "",
    pharmaceuticalForm: "Cápsula gelatinosa",
    vehicle: "Excipiente padrão q.s.p.",
    dosesPerDay: "2",
    durationDays: "30",
    marginMode: "0",
    customMarginUnits: "4",
    posology: "",
    notes: "",
  };
}

function getExtraMarginValue(draft: CompoundedFormulaDraft): number {
  if (draft.marginMode === "0") return 0;
  if (draft.marginMode === "2") return 2;
  const parsed = Number.parseInt(draft.customMarginUnits, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function computeFormulaPreview(draft: CompoundedFormulaDraft): {
  valid: boolean;
  baseUnits: number;
  extraMarginUnits: number;
  totalUnits: number;
} {
  const dosesPerDay = Number(draft.dosesPerDay.replace(",", "."));
  const durationDays = Number.parseInt(draft.durationDays, 10);
  const extraMarginUnits = getExtraMarginValue(draft);

  if (
    !Number.isFinite(dosesPerDay) ||
    dosesPerDay <= 0 ||
    !Number.isInteger(durationDays) ||
    durationDays <= 0
  ) {
    return {
      valid: false,
      baseUnits: 0,
      extraMarginUnits,
      totalUnits: 0,
    };
  }

  try {
    const res = calculateCompoundedQuantity({
      dosesPerDay,
      durationDays,
      extraMarginUnits,
    });
    return {
      valid: true,
      baseUnits: res.baseUnits,
      extraMarginUnits: res.extraMarginUnits,
      totalUnits: res.totalUnits,
    };
  } catch {
    return {
      valid: false,
      baseUnits: 0,
      extraMarginUnits,
      totalUnits: 0,
    };
  }
}

function extractDocumentIssueDate(doc: DocumentDTO): string {
  const payload = asRecord(doc.payloadJson);
  const issueDate = asString(payload.issueDate);
  if (/^\d{4}-\d{2}-\d{2}/.test(issueDate)) {
    return formatDateBr(issueDate);
  }
  return formatDateBr(doc.createdAt);
}

function buildDocumentWhatsAppUrl(
  doc: DocumentDTO,
  pet: PetDetailDTO,
): string | null {
  if (getTutorMissingFields(pet.tutor).missingPhone) return null;

  const payload = asRecord(doc.payloadJson);

  if (doc.docType === "payment_receipt") {
    const totalAmountCents = asNumber(payload.totalAmountCents, 0);
    const paymentMethod = asString(payload.paymentMethod, "Confirmado");
    const message = buildPaymentReceiptMessage({
      tutorName: pet.tutor.name,
      petName: pet.name,
      docCode: doc.docCode,
      amountCents: Number.isSafeInteger(totalAmountCents)
        ? Math.max(0, totalAmountCents)
        : 0,
      paymentMethod,
    });
    return buildWhatsAppLink(pet.tutor.phone, message);
  }

  let prepHighlight: string | undefined;
  if (doc.docType === "lab_order" && Array.isArray(payload.prepBlocks)) {
    const prepTitles = payload.prepBlocks
      .map((block) => {
        const b = asRecord(block);
        const title = asString(b.title);
        const instructions = asString(b.instructions);
        if (!title) return "";
        return instructions ? `• ${title}: ${instructions}` : `• ${title}`;
      })
      .filter(Boolean);
    if (prepTitles.length > 0) {
      prepHighlight = prepTitles.join("\n");
    }
  }

  const message = buildDocumentShareMessage({
    tutorName: pet.tutor.name,
    petName: pet.name,
    docType: doc.docType,
    docCode: doc.docCode,
    docTitle: doc.title,
    prepHighlight,
  });

  return buildWhatsAppLink(pet.tutor.phone, message);
}

export function DocumentsTab({ pet }: DocumentsTabProps) {
  const defaultCity =
    pet.referringClinic?.city?.trim() ||
    pet.tutor.city?.trim() ||
    "Volta Redonda";

  const tutorMissing = useMemo(
    () => getTutorMissingFields(pet.tutor),
    [pet.tutor],
  );

  const [documents, setDocuments] = useState<DocumentDTO[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastBannerState | null>(null);

  // Filtros
  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [waConnected, setWaConnected] = useState(false);
  const [waSendingDocKey, setWaSendingDocKey] = useState<string | null>(null);

  // Cache de templates por tipo
  const [templatesByType, setTemplatesByType] = useState<
    Partial<Record<"rx_simple" | "rx_compounded" | "lab_order", PrescriptionTemplateDTO[]>>
  >({});
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  // Blocos de Orientação
  const [guidanceBlocks, setGuidanceBlocks] = useState<GuidanceBlockDTO[]>([]);
  const [loadingGuidanceBlocks, setLoadingGuidanceBlocks] = useState(false);
  const [selectedGuidanceBlockIds, setSelectedGuidanceBlockIds] = useState<
    string[]
  >([]);
  const [expandedGuidanceBlockIds, setExpandedGuidanceBlockIds] = useState<
    string[]
  >([]);

  // Modal ativo de criação
  const [activeCreator, setActiveCreator] = useState<PatientDocType | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Estado comum dos formulários
  const [city, setCity] = useState(defaultCity);
  const [issueDate, setIssueDate] = useState(() => getBrasiliaDateYmd());
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");

  // 1) Receita Simples
  const [rxSimpleItems, setRxSimpleItems] = useState<RxSimpleItem[]>([
    makeEmptyRxSimpleItem(),
  ]);
  const [rxSimpleFreeTextBody, setRxSimpleFreeTextBody] = useState("");
  const [rxSimpleFreeTextOpen, setRxSimpleFreeTextOpen] = useState(true);
  const [rxSimpleGeneralNotes, setRxSimpleGeneralNotes] = useState("");

  // 2) Receita Manipulada
  const [rxCompoundedFormulas, setRxCompoundedFormulas] = useState<
    CompoundedFormulaDraft[]
  >([makeEmptyFormulaDraft()]);
  const [rxCompoundedGeneralNotes, setRxCompoundedGeneralNotes] = useState("");

  // 2b) Receita de Controle Especial
  const [rxCtrlCategory, setRxCtrlCategory] =
    useState<RxControlledCategory>("mapa_compounded");
  const [rxCtrlContinuousUse, setRxCtrlContinuousUse] = useState(false);
  const [rxCtrlGuardianName, setRxCtrlGuardianName] = useState(pet.tutor.name);
  const [rxCtrlGuardianCpf, setRxCtrlGuardianCpf] = useState(
    pet.tutor.cpf ?? "",
  );
  const [rxCtrlGuardianRg, setRxCtrlGuardianRg] = useState(pet.tutor.rg ?? "");
  const [rxCtrlGuardianPhone, setRxCtrlGuardianPhone] = useState(
    pet.tutor.phone ?? "",
  );
  const [rxCtrlGuardianAddress, setRxCtrlGuardianAddress] = useState(
    pet.tutor.address ?? "",
  );
  const [rxCtrlItems, setRxCtrlItems] = useState<RxControlledItem[]>([
    makeEmptyRxControlledItem(),
  ]);
  const [rxCtrlFreeTextBody, setRxCtrlFreeTextBody] = useState("");
  const [rxCtrlGeneralNotes, setRxCtrlGeneralNotes] = useState("");

  // 3) Pedido de Exames
  const [labSelectedCodes, setLabSelectedCodes] = useState<string[]>([]);
  const [labCustomExams, setLabCustomExams] = useState<string[]>([]);
  const [labCustomExamInput, setLabCustomExamInput] = useState("");
  const [labPostTrilostaneWindow, setLabPostTrilostaneWindow] = useState("");
  const [labClinicalIndication, setLabClinicalIndication] = useState("");
  const [labGeneralNotes, setLabGeneralNotes] = useState("");

  // 4) Laudo de Contra-referência / Encaminhamento para Especialista
  const [loadingReferralDraft, setLoadingReferralDraft] = useState(false);
  const [refReportMode, setRefReportMode] =
    useState<ReferralReportMode>("counter_referral");
  const [refTargetSpecialty, setRefTargetSpecialty] = useState<
    ReferralSpecialty | ""
  >("");
  const [refRecipientClinic, setRefRecipientClinic] = useState("");
  const [refRecipientVet, setRefRecipientVet] = useState("");
  const [refReason, setRefReason] = useState("");
  const [refClinicalFindings, setRefClinicalFindings] = useState("");
  const [refLabSummary, setRefLabSummary] = useState("");
  const [refCurrentDiagnosis, setRefCurrentDiagnosis] = useState("");
  const [refActiveMedications, setRefActiveMedications] = useState("");
  const [refClinicalAlerts, setRefClinicalAlerts] = useState("");
  const [refReevalForecast, setRefReevalForecast] = useState("");

  // 5) Recibo de Pagamento
  const [recPayerName, setRecPayerName] = useState(pet.tutor.name);
  const [recPayerCpf, setRecPayerCpf] = useState(pet.tutor.cpf ?? "");
  const [recPetName, setRecPetName] = useState(pet.name);
  const [recItems, setRecItems] = useState<ReceiptServiceDraft[]>([
    { description: "Consulta em Endocrinologia Veterinária", amountBrl: "" },
  ]);
  const [recPaymentMethod, setRecPaymentMethod] = useState<string>("Pix");
  const [recNotes, setRecNotes] = useState("");

  // Modal de Assinar em 1 Clique (e-CPF A1 ICP-Brasil)
  const [certStatus, setCertStatus] = useState<{
    loaded: boolean;
    hasCertificate: boolean;
    hasQuickPin: boolean;
    certSubject: string | null;
    certValidUntil: string | null;
  }>({
    loaded: false,
    hasCertificate: false,
    hasQuickPin: false,
    certSubject: null,
    certValidUntil: null,
  });
  const [signingA1Doc, setSigningA1Doc] = useState<DocumentDTO | null>(null);
  const [signA1Pin, setSignA1Pin] = useState("");
  const [showSignA1Pin, setShowSignA1Pin] = useState(false);
  const [signingA1Busy, setSigningA1Busy] = useState(false);
  const [signA1Error, setSignA1Error] = useState<string | null>(null);

  // Modal de Anexar PDF Assinado
  const [signingDoc, setSigningDoc] = useState<DocumentDTO | null>(null);
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [signatureMode, setSignatureMode] = useState<
    "govbr_manual" | "icp_a1"
  >("govbr_manual");
  const [uploadingSigned, setUploadingSigned] = useState(false);
  const [signedError, setSignedError] = useState<string | null>(null);

  // Modal de Excluir Documento
  const [deletingDoc, setDeletingDoc] = useState<DocumentDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    setDocsError(null);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`);
      const list = unwrapList<DocumentDTO>(raw, ["documents"]);
      setDocuments(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setDocsError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os documentos emitidos.",
      );
    } finally {
      setLoadingDocs(false);
    }
  }, [pet.id]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    let cancelled = false;
    async function loadCertStatus() {
      try {
        const raw = await apiFetch<unknown>("/api/settings");
        const s = unwrapItem<SettingsDTO>(raw, ["settings"]);
        if (!cancelled && s) {
          setCertStatus({
            loaded: true,
            hasCertificate: Boolean(s.hasCertificate),
            hasQuickPin: Boolean(s.hasQuickPin),
            certSubject: s.certSubject ?? null,
            certValidUntil: s.certValidUntil ?? null,
          });
        }
      } catch {
        if (!cancelled) {
          setCertStatus((prev) => ({ ...prev, loaded: true }));
        }
      }
      try {
        const waRes = await apiFetch<{ status: { connected: boolean } }>(
          "/api/whatsapp/status",
        );
        if (!cancelled) {
          setWaConnected(Boolean(waRes.status?.connected));
        }
      } catch {
        if (!cancelled) {
          setWaConnected(false);
        }
      }
    }
    void loadCertStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSendDocPdfViaWa(
    doc: DocumentDTO,
    recipientTarget: "guardian" | "clinic" = "guardian",
  ) {
    const busyKey = `${doc.id}:${recipientTarget}`;
    if (waSendingDocKey) return;
    setWaSendingDocKey(busyKey);
    try {
      await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          type:
            doc.docType === "payment_receipt"
              ? "payment_receipt_pdf"
              : "document_pdf",
          documentId: doc.id,
          ...(doc.docType === "payment_receipt" ? {} : { recipientTarget }),
        }),
      });
      setToast({
        message:
          recipientTarget === "clinic"
            ? `PDF ${doc.docCode} enviado no WhatsApp da clínica parceira!`
            : `PDF ${doc.docCode}${doc.hasSignedPdf ? " (assinado ICP-Brasil)" : ""} enviado no WhatsApp do Responsável Legal!`,
        doc,
        whatsappUrl: buildDocumentWhatsAppUrl(doc, pet),
      });
    } catch (err) {
      setToast({
        message:
          err instanceof Error
            ? `Falha no envio automático: ${err.message}`
            : "Não foi possível enviar o PDF via Evolution API.",
        doc,
        whatsappUrl: buildDocumentWhatsAppUrl(doc, pet),
      });
    } finally {
      setWaSendingDocKey(null);
    }
  }

  async function handleSubmitSignA1(event: React.FormEvent) {
    event.preventDefault();
    if (!signingA1Doc) return;
    setSignA1Error(null);
    if (!signA1Pin) {
      setSignA1Error("Informe a senha (PIN) do certificado e-CPF A1.");
      return;
    }

    setSigningA1Busy(true);
    try {
      const raw = await apiFetch<unknown>(
        `/api/documents/${signingA1Doc.id}/sign-a1`,
        {
          method: "POST",
          body: JSON.stringify({ pin: signA1Pin }),
        },
      );
      const updated = unwrapItem<DocumentDTO>(raw, ["document"]);
      setSigningA1Doc(null);
      setSignA1Pin("");
      setShowSignA1Pin(false);
      await loadDocuments();

      const waUrl = buildDocumentWhatsAppUrl(updated, pet);
      setToast({
        message: `Documento ${updated.docCode} assinado com ICP-Brasil (PAdES)!`,
        doc: updated,
        whatsappUrl: waUrl,
      });
    } catch (err) {
      setSignA1Error(
        err instanceof Error
          ? err.message
          : "Não foi possível assinar o documento com e-CPF A1.",
      );
    } finally {
      setSigningA1Busy(false);
    }
  }

  const loadTemplatesForType = useCallback(
    async (docType: "rx_simple" | "rx_compounded" | "lab_order") => {
      if (templatesByType[docType]) return;
      setLoadingTemplates(true);
      try {
        const raw = await apiFetch<unknown>(
          `/api/templates?docType=${encodeURIComponent(docType)}`,
        );
        const list = unwrapList<PrescriptionTemplateDTO>(raw, ["templates"]);
        setTemplatesByType((prev) => ({ ...prev, [docType]: list }));
      } catch {
        // Silencioso: a emissão manual continua disponível sem presets
      } finally {
        setLoadingTemplates(false);
      }
    },
    [templatesByType],
  );

  const loadGuidanceBlocks = useCallback(async () => {
    setLoadingGuidanceBlocks(true);
    try {
      const raw = await apiFetch<unknown>("/api/guidance-blocks");
      const list = unwrapList<GuidanceBlockDTO>(raw, [
        "guidanceBlocks",
        "blocks",
      ]);
      setGuidanceBlocks(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      // Silencioso: a emissão continua disponível sem blocos salvos
    } finally {
      setLoadingGuidanceBlocks(false);
    }
  }, []);

  useEffect(() => {
    void loadGuidanceBlocks();
  }, [loadGuidanceBlocks]);

  function toggleGuidanceBlockSelection(blockId: string) {
    setSelectedGuidanceBlockIds((prev) =>
      prev.includes(blockId)
        ? prev.filter((id) => id !== blockId)
        : [...prev, blockId],
    );
  }

  function toggleGuidanceBlockExpand(blockId: string) {
    setExpandedGuidanceBlockIds((prev) =>
      prev.includes(blockId)
        ? prev.filter((id) => id !== blockId)
        : [...prev, blockId],
    );
  }

  function buildAttachedGuidanceBlocksPayload() {
    return guidanceBlocks
      .filter((block) => selectedGuidanceBlockIds.includes(block.id))
      .map((block) => ({
        id: block.id,
        title: block.title,
        bodyText: block.bodyText,
      }));
  }

  function applyReferralSpecialtyPreset(specialty: ReferralSpecialty) {
    const preset = REFERRAL_SPECIALTY_PRESETS.find(
      (item) => item.specialty === specialty,
    );
    if (!preset) return;
    setRefTargetSpecialty(preset.specialty);
    setRefReason(preset.defaultReason);
    setRefClinicalAlerts((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return preset.defaultAlerts;
      if (trimmed.includes(preset.defaultAlerts)) return prev;
      return `${trimmed}\n\n${preset.defaultAlerts}`;
    });
  }

  const loadReferralDraft = useCallback(async () => {
    setLoadingReferralDraft(true);
    try {
      const raw = await apiFetch<unknown>(
        `/api/pets/${pet.id}/referral-draft`,
      );
      const draft = unwrapItem<ReferralDraftDTO>(raw, [
        "draft",
        "referralDraft",
      ]);
      if (draft && typeof draft === "object") {
        setRefRecipientClinic(
          draft.recipientClinicName || pet.referringClinic?.name || "",
        );
        setRefRecipientVet(
          draft.recipientVetName || pet.referringVetName || "",
        );
        setRefReason(draft.referralReason || "");
        setRefClinicalFindings(draft.clinicalFindings || "");
        setRefLabSummary(draft.labSummary || "");
        setRefCurrentDiagnosis(draft.currentDiagnosis || "");
        setRefActiveMedications(draft.activeMedications || "");
        setRefClinicalAlerts(draft.clinicalAlerts || "");
        setRefReevalForecast(draft.reevaluationForecast || "");
      }
    } catch {
      // Fallback para dados básicos do cadastro do paciente
      setRefRecipientClinic(pet.referringClinic?.name ?? "");
      setRefRecipientVet(pet.referringVetName ?? "");
    } finally {
      setLoadingReferralDraft(false);
    }
  }, [pet.id, pet.referringClinic?.name, pet.referringVetName]);

  function openCreator(docType: PatientDocType) {
    setModalError(null);
    setCity(defaultCity);
    setIssueDate(getBrasiliaDateYmd());
    setSelectedTemplateId("");
    setSelectedGuidanceBlockIds([]);
    setExpandedGuidanceBlockIds([]);
    setActiveCreator(docType);

    if (docType === "rx_simple") {
      setRxSimpleItems([makeEmptyRxSimpleItem()]);
      setRxSimpleFreeTextBody("");
      setRxSimpleFreeTextOpen(true);
      setRxSimpleGeneralNotes("");
      void loadTemplatesForType("rx_simple");
      void loadGuidanceBlocks();
    } else if (docType === "rx_compounded") {
      setRxCompoundedFormulas([makeEmptyFormulaDraft()]);
      setRxCompoundedGeneralNotes("");
      void loadTemplatesForType("rx_compounded");
      void loadGuidanceBlocks();
    } else if (docType === "rx_controlled") {
      setRxCtrlCategory("mapa_compounded");
      setRxCtrlContinuousUse(false);
      setRxCtrlGuardianName(pet.tutor.name ?? "");
      setRxCtrlGuardianCpf(pet.tutor.cpf ?? "");
      setRxCtrlGuardianRg(pet.tutor.rg ?? "");
      setRxCtrlGuardianPhone(pet.tutor.phone ?? "");
      setRxCtrlGuardianAddress(pet.tutor.address ?? "");
      setRxCtrlItems([makeEmptyRxControlledItem()]);
      setRxCtrlFreeTextBody("");
      setRxCtrlGeneralNotes("");
      void loadGuidanceBlocks();
    } else if (docType === "lab_order") {
      setLabSelectedCodes([]);
      setLabCustomExams([]);
      setLabCustomExamInput("");
      setLabPostTrilostaneWindow("");
      setLabClinicalIndication("");
      setLabGeneralNotes("");
      void loadTemplatesForType("lab_order");
    } else if (docType === "referral_report") {
      setRefReportMode("counter_referral");
      setRefTargetSpecialty("");
      setRefRecipientClinic(pet.referringClinic?.name ?? "");
      setRefRecipientVet(pet.referringVetName ?? "");
      setRefReason("");
      setRefClinicalFindings("");
      setRefLabSummary("");
      setRefCurrentDiagnosis("");
      setRefActiveMedications("");
      setRefClinicalAlerts("");
      setRefReevalForecast("");
      void loadReferralDraft();
    } else if (docType === "payment_receipt") {
      setRecPayerName(pet.tutor.name);
      setRecPayerCpf(pet.tutor.cpf ?? "");
      setRecPetName(pet.name);
      setRecItems([
        {
          description: "Consulta Veterinária",
          amountBrl: "",
        },
      ]);
      setRecPaymentMethod("Pix");
      setRecNotes("");
    }
  }

  function applyPreset(
    docType: "rx_simple" | "rx_compounded" | "lab_order",
    templateId: string,
  ) {
    setSelectedTemplateId(templateId);
    if (!templateId) return;

    const list = templatesByType[docType] ?? [];
    const preset = list.find((t) => t.id === templateId);
    if (!preset) return;

    const root = asRecord(preset.itemsJson);
    const rawArr = Array.isArray(preset.itemsJson) ? preset.itemsJson : null;

    if (docType === "rx_simple") {
      const itemsRaw = Array.isArray(root.items) ? root.items : rawArr ?? [];
      const mapped: RxSimpleItem[] = itemsRaw.map((entry) => {
        const r = asRecord(entry);
        const rawOrigin = asString(r.origin);
        const origin: RxItemOrigin | undefined =
          rawOrigin === "veterinary" ||
          rawOrigin === "human_pharmacy" ||
          rawOrigin === "compounded"
            ? rawOrigin
            : undefined;
        return {
          route: asString(r.route, "Uso Oral (VO)"),
          ...(origin ? { origin } : {}),
          drugName: asString(r.drugName),
          presentation: asString(r.presentation),
          quantity: asString(r.quantity),
          dosageInstructions: asString(r.dosageInstructions),
          notes: asString(r.notes),
        };
      });
      setRxSimpleItems(
        mapped.length > 0 ? mapped : [makeEmptyRxSimpleItem()],
      );
      const presetFreeText = asString(root.freeTextBody);
      if (presetFreeText) {
        setRxSimpleFreeTextBody(presetFreeText);
        setRxSimpleFreeTextOpen(true);
      }
      setRxSimpleGeneralNotes(asString(root.generalNotes));
    } else if (docType === "rx_compounded") {
      const formulasRaw = Array.isArray(root.formulas)
        ? root.formulas
        : rawArr ?? [];
      const mapped: CompoundedFormulaDraft[] = formulasRaw.map((entry) => {
        const r = asRecord(entry);
        const margin = Math.max(0, Math.round(asNumber(r.extraMarginUnits, 0)));
        const marginMode: CompoundedFormulaDraft["marginMode"] =
          margin === 0 ? "0" : margin === 2 ? "2" : "custom";

        return {
          activeIngredient: asString(r.activeIngredient),
          concentration: asString(r.concentration),
          pharmaceuticalForm: asString(
            r.pharmaceuticalForm,
            "Cápsula gelatinosa",
          ),
          vehicle: asString(r.vehicle, "Excipiente padrão q.s.p."),
          dosesPerDay: String(asNumber(r.dosesPerDay, 2)),
          durationDays: String(Math.max(1, Math.round(asNumber(r.durationDays, 30)))),
          marginMode,
          customMarginUnits: marginMode === "custom" ? String(margin) : "4",
          posology: asString(r.posology),
          notes: asString(r.notes),
        };
      });
      setRxCompoundedFormulas(
        mapped.length > 0 ? mapped : [makeEmptyFormulaDraft()],
      );
      setRxCompoundedGeneralNotes(asString(root.generalNotes));
    } else if (docType === "lab_order") {
      const codes = Array.isArray(root.examCodes)
        ? root.examCodes.filter((c): c is string => typeof c === "string")
        : [];
      setLabSelectedCodes(codes);
      setLabPostTrilostaneWindow(asString(root.postTrilostaneWindow));
      setLabClinicalIndication(asString(root.clinicalIndication));
      setLabGeneralNotes(asString(root.generalNotes));
    }
  }

  // Derived data for Pedido de Exames
  const showTrilostaneWindowInput =
    labSelectedCodes.includes("ACTH_STIM") ||
    labSelectedCodes.includes("CORTISOL_POST_TRILOSTANE");

  const livePrepBlocks = useMemo(
    () =>
      buildAutomaticPrepInstructions(
        labSelectedCodes,
        showTrilostaneWindowInput ? labPostTrilostaneWindow : undefined,
      ),
    [labSelectedCodes, showTrilostaneWindowInput, labPostTrilostaneWindow],
  );

  const groupedCatalog = useMemo(() => {
    const map = new Map<LabOrderCategory, LabOrderCatalogItem[]>();
    for (const cat of LAB_CATEGORY_ORDER) {
      map.set(cat, []);
    }
    for (const item of LAB_ORDER_CATALOG) {
      const list = map.get(item.category);
      if (list) list.push(item);
    }
    return map;
  }, []);

  // Derived data for Recibo de Pagamento
  const receiptCalculation = useMemo(() => {
    let totalCents = 0;
    let hasInvalid = false;

    for (const row of recItems) {
      if (!row.amountBrl.trim()) {
        hasInvalid = true;
        continue;
      }
      try {
        const cents = parseBrlToCents(row.amountBrl);
        if (cents <= 0) {
          hasInvalid = true;
        } else {
          totalCents += cents;
        }
      } catch {
        hasInvalid = true;
      }
    }

    let inWords = "";
    if (totalCents > 0) {
      try {
        inWords = centsToBrlInWords(totalCents);
      } catch {
        inWords = "";
      }
    }

    return {
      totalCents,
      hasInvalid,
      inWords,
    };
  }, [recItems]);

  // Lista filtrada
  const filteredDocuments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return documents.filter((doc) => {
      if (typeFilter === "rx_controlled") {
        if (!isControlledRxDocument(doc)) return false;
      } else if (typeFilter !== "all" && doc.docType !== typeFilter) {
        return false;
      }
      if (!query) return true;
      return (
        doc.docCode.toLowerCase().includes(query) ||
        doc.title.toLowerCase().includes(query) ||
        DOCUMENT_TYPE_LABELS[doc.docType].toLowerCase().includes(query)
      );
    });
  }, [documents, typeFilter, searchTerm]);

  function handleCreatedDocument(created: DocumentDTO) {
    setDocuments((prev) => [created, ...prev]);
    setActiveCreator(null);
    const whatsappUrl = buildDocumentWhatsAppUrl(created, pet);
    setToast({
      message: `Documento ${created.docCode} (${DOCUMENT_TYPE_LABELS[created.docType]}) emitido com sucesso.`,
      doc: created,
      whatsappUrl,
    });
  }

  async function handleSubmitRxControlled(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }

    if (!rxCtrlGuardianName.trim()) {
      setModalError("Informe o nome do Responsável Legal.");
      return;
    }

    const trimmedFreeText = rxCtrlFreeTextBody.trim();
    const hasFreeText = trimmedFreeText.length > 0;

    const cleanItems: RxControlledItem[] = [];
    for (let i = 0; i < rxCtrlItems.length; i++) {
      const item = rxCtrlItems[i];
      const isCompletelyBlank =
        !item.drugName.trim() &&
        !item.presentation.trim() &&
        !item.quantity.trim() &&
        !(item.quantityInWords ?? "").trim() &&
        !item.dosageInstructions.trim() &&
        !(item.notes ?? "").trim();

      if (isCompletelyBlank && hasFreeText) {
        continue;
      }

      if (
        !item.drugName.trim() ||
        !item.presentation.trim() ||
        !item.quantity.trim() ||
        !item.dosageInstructions.trim()
      ) {
        setModalError(
          `Preencha medicamento, apresentação, quantidade e posologia do item #${i + 1} (ou remova o item vazio).`,
        );
        return;
      }

      cleanItems.push({
        route: item.route.trim() || "Uso Oral (VO)",
        drugName: item.drugName.trim(),
        presentation: item.presentation.trim(),
        quantity: item.quantity.trim(),
        ...(item.quantityInWords?.trim()
          ? { quantityInWords: item.quantityInWords.trim() }
          : {}),
        dosageInstructions: item.dosageInstructions.trim(),
        ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
      });
    }

    if (cleanItems.length === 0 && !hasFreeText) {
      setModalError(
        "Adicione pelo menos 1 item controlado estruturado ou preencha o texto livre controlado.",
      );
      return;
    }

    const attachedGuidanceBlocks = buildAttachedGuidanceBlocksPayload();

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "rx_controlled",
          issueDate,
          city: city.trim(),
          controlledCategory: rxCtrlCategory,
          continuousUse: rxCtrlContinuousUse,
          copiesCount: RX_CONTROLLED_CATEGORY_META[rxCtrlCategory].defaultCopies,
          guardianName: rxCtrlGuardianName.trim(),
          guardianCpf: rxCtrlGuardianCpf.trim() || null,
          guardianRg: rxCtrlGuardianRg.trim() || null,
          guardianPhone: rxCtrlGuardianPhone.trim() || null,
          guardianAddress: rxCtrlGuardianAddress.trim() || null,
          items: cleanItems,
          ...(hasFreeText ? { freeTextBody: trimmedFreeText } : {}),
          ...(rxCtrlGeneralNotes.trim()
            ? { generalNotes: rxCtrlGeneralNotes.trim() }
            : {}),
          ...(attachedGuidanceBlocks.length > 0
            ? { attachedGuidanceBlocks }
            : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir a receita de controle especial.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitRxSimple(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }

    const trimmedFreeText = rxSimpleFreeTextBody.trim();
    const hasFreeText = trimmedFreeText.length > 0;

    const cleanItems: RxSimpleItem[] = [];
    for (let i = 0; i < rxSimpleItems.length; i++) {
      const item = rxSimpleItems[i];
      const isCompletelyBlank =
        !item.drugName.trim() &&
        !item.presentation.trim() &&
        !item.quantity.trim() &&
        !item.dosageInstructions.trim() &&
        !(item.notes ?? "").trim();

      if (isCompletelyBlank && hasFreeText) {
        continue;
      }

      if (
        !item.drugName.trim() ||
        !item.presentation.trim() ||
        !item.quantity.trim() ||
        !item.dosageInstructions.trim()
      ) {
        setModalError(
          `Preencha medicamento, apresentação, quantidade e posologia do item #${i + 1} (ou remova o item vazio).`,
        );
        return;
      }
      cleanItems.push({
        route: item.route.trim() || "Uso Oral (VO)",
        ...(item.origin ? { origin: item.origin } : {}),
        drugName: item.drugName.trim(),
        presentation: item.presentation.trim(),
        quantity: item.quantity.trim(),
        dosageInstructions: item.dosageInstructions.trim(),
        ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
      });
    }

    if (cleanItems.length === 0 && !hasFreeText) {
      setModalError(
        "Adicione pelo menos 1 medicamento estruturado ou preencha o texto livre da receita.",
      );
      return;
    }

    const attachedGuidanceBlocks = buildAttachedGuidanceBlocksPayload();

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "rx_simple",
          issueDate,
          city: city.trim(),
          ...(selectedTemplateId ? { templateId: selectedTemplateId } : {}),
          items: cleanItems,
          ...(hasFreeText ? { freeTextBody: trimmedFreeText } : {}),
          ...(rxSimpleGeneralNotes.trim()
            ? { generalNotes: rxSimpleGeneralNotes.trim() }
            : {}),
          ...(attachedGuidanceBlocks.length > 0
            ? { attachedGuidanceBlocks }
            : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir a receita simples.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitRxCompounded(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }

    const cleanFormulas: RxCompoundedFormula[] = [];
    for (let i = 0; i < rxCompoundedFormulas.length; i++) {
      const f = rxCompoundedFormulas[i];
      if (
        !f.activeIngredient.trim() ||
        !f.concentration.trim() ||
        !f.pharmaceuticalForm.trim() ||
        !f.vehicle.trim() ||
        !f.posology.trim()
      ) {
        setModalError(
          `Preencha princípio ativo, concentração, forma, veículo e posologia da fórmula #${i + 1}.`,
        );
        return;
      }

      const preview = computeFormulaPreview(f);
      if (!preview.valid) {
        setModalError(
          `Informe doses por dia e duração em dias válidos na fórmula #${i + 1}.`,
        );
        return;
      }

      cleanFormulas.push({
        activeIngredient: f.activeIngredient.trim(),
        concentration: f.concentration.trim(),
        pharmaceuticalForm: f.pharmaceuticalForm.trim(),
        vehicle: f.vehicle.trim(),
        dosesPerDay: Number(f.dosesPerDay.replace(",", ".")),
        durationDays: Number.parseInt(f.durationDays, 10),
        extraMarginUnits: preview.extraMarginUnits,
        baseUnits: preview.baseUnits,
        totalUnits: preview.totalUnits,
        posology: f.posology.trim(),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      });
    }

    const attachedGuidanceBlocks = buildAttachedGuidanceBlocksPayload();

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "rx_compounded",
          issueDate,
          city: city.trim(),
          ...(selectedTemplateId ? { templateId: selectedTemplateId } : {}),
          formulas: cleanFormulas,
          ...(rxCompoundedGeneralNotes.trim()
            ? { generalNotes: rxCompoundedGeneralNotes.trim() }
            : {}),
          ...(attachedGuidanceBlocks.length > 0
            ? { attachedGuidanceBlocks }
            : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir a receita manipulada.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitLabOrder(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }

    if (labSelectedCodes.length === 0 && labCustomExams.length === 0) {
      setModalError(
        "Selecione ao menos 1 exame no checklist ou adicione um exame personalizado.",
      );
      return;
    }

    const selectedExams: LabOrderExamItem[] = labSelectedCodes
      .map((code) => LAB_ORDER_CATALOG.find((item) => item.code === code))
      .filter((item): item is LabOrderCatalogItem => Boolean(item))
      .map((item) => ({
        code: item.code,
        name: item.name,
        category: item.category,
        prepKey: item.prepKey,
      }));

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "lab_order",
          issueDate,
          city: city.trim(),
          ...(selectedTemplateId ? { templateId: selectedTemplateId } : {}),
          ...(labClinicalIndication.trim()
            ? { clinicalIndication: labClinicalIndication.trim() }
            : {}),
          selectedExams,
          customExams: labCustomExams,
          ...(showTrilostaneWindowInput && labPostTrilostaneWindow.trim()
            ? { postTrilostaneWindow: labPostTrilostaneWindow.trim() }
            : {}),
          prepBlocks: livePrepBlocks,
          ...(labGeneralNotes.trim()
            ? { generalNotes: labGeneralNotes.trim() }
            : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir o pedido de exames.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitReferralReport(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }

    if (
      !refReason.trim() ||
      !refClinicalFindings.trim() ||
      !refLabSummary.trim() ||
      !refCurrentDiagnosis.trim() ||
      !refActiveMedications.trim() ||
      !refClinicalAlerts.trim()
    ) {
      setModalError(
        "Preencha todos os campos clínicos obrigatórios do laudo de contra-referência.",
      );
      return;
    }

    const selectedPreset =
      refReportMode === "specialist_referral" && refTargetSpecialty
        ? REFERRAL_SPECIALTY_PRESETS.find(
            (p) => p.specialty === refTargetSpecialty,
          )
        : undefined;

    const generatedTitle =
      refReportMode === "specialist_referral"
        ? selectedPreset
          ? `Carta de Encaminhamento Veterinário — ${selectedPreset.label}`
          : "Carta de Encaminhamento Veterinário"
        : undefined;

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "referral_report",
          ...(generatedTitle ? { title: generatedTitle } : {}),
          reportMode: refReportMode,
          ...(refReportMode === "specialist_referral" && refTargetSpecialty
            ? { targetSpecialty: refTargetSpecialty }
            : {}),
          issueDate,
          city: city.trim(),
          ...(refRecipientClinic.trim()
            ? { recipientClinicName: refRecipientClinic.trim() }
            : {}),
          ...(refRecipientVet.trim()
            ? { recipientVetName: refRecipientVet.trim() }
            : {}),
          referralReason: refReason.trim(),
          clinicalFindings: refClinicalFindings.trim(),
          labSummary: refLabSummary.trim(),
          currentDiagnosis: refCurrentDiagnosis.trim(),
          activeMedications: refActiveMedications.trim(),
          clinicalAlerts: refClinicalAlerts.trim(),
          ...(refReevalForecast.trim()
            ? { reevaluationForecast: refReevalForecast.trim() }
            : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : refReportMode === "specialist_referral"
            ? "Não foi possível emitir a carta de encaminhamento."
            : "Não foi possível emitir o laudo de contra-referência.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitPaymentReceipt(event: React.FormEvent) {
    event.preventDefault();
    setModalError(null);

    if (!city.trim()) {
      setModalError("Informe a cidade de emissão.");
      return;
    }
    if (!recPayerName.trim()) {
      setModalError("Informe o nome do Responsável Legal pagador.");
      return;
    }
    if (!recPetName.trim()) {
      setModalError("Informe o nome do paciente.");
      return;
    }

    const parsedItems: Array<{ description: string; amountCents: number }> = [];
    for (let i = 0; i < recItems.length; i++) {
      const row = recItems[i];
      if (!row.description.trim()) {
        setModalError(`Informe a descrição do serviço #${i + 1}.`);
        return;
      }
      let amountCents = 0;
      try {
        amountCents = parseBrlToCents(row.amountBrl);
        if (amountCents <= 0) {
          setModalError(`Informe um valor maior que zero no item #${i + 1}.`);
          return;
        }
      } catch {
        setModalError(
          `Valor inválido no item #${i + 1}. Use o formato em reais (ex.: 250,00).`,
        );
        return;
      }
      parsedItems.push({
        description: row.description.trim(),
        amountCents,
      });
    }

    const totalAmountCents = parsedItems.reduce(
      (acc, item) => acc + item.amountCents,
      0,
    );
    const amountInWords = centsToBrlInWords(totalAmountCents);

    setSubmitting(true);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${pet.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          docType: "payment_receipt",
          issueDate,
          city: city.trim(),
          payerName: recPayerName.trim(),
          payerCpf: recPayerCpf.trim() || null,
          petName: recPetName.trim(),
          items: parsedItems,
          totalAmountCents,
          amountInWords,
          paymentMethod: recPaymentMethod,
          ...(recNotes.trim() ? { notes: recNotes.trim() } : {}),
        }),
      });
      const created = unwrapItem<DocumentDTO>(raw, ["document"]);
      handleCreatedDocument(created);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Não foi possível emitir o recibo de pagamento.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadSignedPdf(event: React.FormEvent) {
    event.preventDefault();
    if (!signingDoc) return;
    setSignedError(null);

    if (!signedFile) {
      setSignedError("Selecione o arquivo PDF assinado digitalmente.");
      return;
    }

    const formData = new FormData();
    formData.append("file", signedFile);
    formData.append("signatureMode", signatureMode);

    setUploadingSigned(true);
    try {
      const response = await fetch(
        `/api/documents/${signingDoc.id}/signed-pdf`,
        {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        },
      );

      const payload = (await response.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;

      if (!response.ok) {
        const msg =
          (payload && typeof payload.error === "string" && payload.error) ||
          "Não foi possível anexar o PDF assinado.";
        setSignedError(msg);
        return;
      }

      const updated = unwrapItem<DocumentDTO>(payload, ["document"]);
      setDocuments((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d)),
      );
      setSigningDoc(null);
      setSignedFile(null);
      setToast({
        message: `Versão assinada anexada ao documento ${updated.docCode}.`,
        doc: updated,
        whatsappUrl: buildDocumentWhatsAppUrl(updated, pet),
      });
    } catch (err) {
      setSignedError(
        err instanceof Error
          ? err.message
          : "Falha ao enviar o PDF assinado.",
      );
    } finally {
      setUploadingSigned(false);
    }
  }

  async function handleDeleteDocument() {
    if (!deletingDoc) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await apiFetch<unknown>(`/api/documents/${deletingDoc.id}`, {
        method: "DELETE",
      });
      setDocuments((prev) => prev.filter((d) => d.id !== deletingDoc.id));
      setToast({
        message: `Documento ${deletingDoc.docCode} excluído.`,
      });
      setDeletingDoc(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o documento.",
      );
    } finally {
      setDeleting(false);
    }
  }

  function addCustomExam() {
    const clean = labCustomExamInput.trim();
    if (!clean) return;
    if (!labCustomExams.includes(clean)) {
      setLabCustomExams((prev) => [...prev, clean]);
    }
    setLabCustomExamInput("");
  }

  function renderGuidanceBlocksPicker(
    idPrefix: string,
    caption = "Anexe orientações padronizadas ao PDF para o Responsável Legal.",
  ) {
    return (
      <div className="space-y-3 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/35 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#512462]" />
            <div>
              <h3 className="text-xs font-bold tracking-wide text-[#512462] uppercase">
                Blocos de Orientação em 1 clique ({selectedGuidanceBlockIds.length}{" "}
                selecionado{selectedGuidanceBlockIds.length === 1 ? "" : "s"})
              </h3>
              <p className="text-[11px] text-slate-600">{caption}</p>
            </div>
          </div>
          <Link
            href="/modelos"
            className="text-[11px] font-semibold text-[#512462] underline underline-offset-2 hover:text-[#3f1b4d]"
          >
            Gerenciar biblioteca
          </Link>
        </div>

        {loadingGuidanceBlocks && guidanceBlocks.length === 0 ? (
          <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Carregando blocos de orientação...
          </div>
        ) : guidanceBlocks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#512462]/20 bg-white/80 px-3 py-2.5 text-xs text-slate-600">
            Nenhum bloco de orientação cadastrado ainda. Crie blocos em{" "}
            <Link
              href="/modelos"
              className="font-semibold text-[#512462] underline underline-offset-2"
            >
              Modelos & Mensagens → Blocos de Orientação
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-2">
            {guidanceBlocks.map((block) => {
              const checked = selectedGuidanceBlockIds.includes(block.id);
              const expanded = expandedGuidanceBlockIds.includes(block.id);
              return (
                <div
                  key={block.id}
                  className={`rounded-xl border bg-white p-3 transition-colors ${
                    checked
                      ? "border-[#512462] ring-1 ring-[#512462]/15"
                      : "border-slate-200 hover:border-[#512462]/35"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label
                      htmlFor={`${idPrefix}-guidance-${block.id}`}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5"
                    >
                      <input
                        id={`${idPrefix}-guidance-${block.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGuidanceBlockSelection(block.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#512462] accent-[#512462]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[#1E293B]">
                            {block.title}
                          </span>
                          {block.categoryTag && (
                            <span className="rounded-full bg-[#F3ECF6] px-2 py-0.5 text-[10px] font-semibold text-[#512462]">
                              {block.categoryTag}
                            </span>
                          )}
                          {block.isDefault && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                              Padrão
                            </span>
                          )}
                        </span>
                        <span
                          className={`mt-1 block whitespace-pre-line text-[11px] leading-relaxed text-slate-600 ${
                            expanded ? "" : "line-clamp-2"
                          }`}
                        >
                          {block.bodyText}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => toggleGuidanceBlockExpand(block.id)}
                      aria-label={
                        expanded
                          ? `Recolher prévia de ${block.title}`
                          : `Expandir prévia de ${block.title}`
                      }
                      className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                    >
                      {expanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Menos</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Ver</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast Feedback com atalhos rápidos */}
      {toast && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981] sm:mt-0" />
            <span>{toast.message}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {toast.doc && !toast.doc.hasSignedPdf && certStatus.hasCertificate && (
              <button
                type="button"
                onClick={() => {
                  setSigningA1Doc(toast.doc ?? null);
                  setSignA1Pin("");
                  setShowSignA1Pin(false);
                  setSignA1Error(null);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Assinar ICP-Brasil
              </button>
            )}
            {toast.doc && toast.doc.signatureMode === "icp_a1" && (
              <a
                href="https://validar.iti.gov.br"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Validar no ITI
              </a>
            )}
            {toast.doc && (
              <a
                href={`/api/documents/${toast.doc.id}/pdf${
                  toast.doc.hasSignedPdf ? "?variant=signed" : ""
                }`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#512462] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
              >
                <Eye className="h-3.5 w-3.5" />
                Abrir PDF
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
            )}
            {waConnected && toast.doc && (
              <button
                type="button"
                disabled={waSendingDocKey === `${toast.doc.id}:guardian`}
                onClick={() => void handleSendDocPdfViaWa(toast.doc!, "guardian")}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waSendingDocKey === `${toast.doc.id}:guardian`
                  ? "Enviando PDF..."
                  : "Enviar PDF no WhatsApp"}
              </button>
            )}
            {toast.whatsappUrl ? (
              <a
                href={toast.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  waConnected
                    ? "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100/60"
                    : "bg-[#10B981] text-white hover:bg-[#0ea271]"
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waConnected ? "wa.me" : "Enviar via WhatsApp"}
              </a>
            ) : (
              toast.doc &&
              tutorMissing.missingPhone && (
                <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  Sem WhatsApp válido cadastrado — complete o telefone na aba
                  Resumo & Cadastro
                </span>
              )
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Fechar aviso"
              className="rounded-lg p-1.5 text-emerald-800 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Barra de Lançamento dos 5 Documentos Timbrados */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              Emitir Novo Documento Timbrado (A4)
            </h2>
            <p className="text-xs text-slate-600 sm:text-sm">
              Gere PDFs oficiais de <strong>{pet.name}</strong> para o
              Responsável Legal <strong>{pet.tutor.name}</strong> com cabeçalho
              CRMV-RJ Nº 17386.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PATIENT_DOC_LAUNCHERS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.docType}
                type="button"
                onClick={() => openCreator(item.docType)}
                className="group flex min-h-[96px] flex-col items-start justify-between rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 text-left transition-all hover:border-[#512462]/40 hover:bg-[#F3ECF6]/50"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${item.badgeClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <Plus className="h-4 w-4 text-slate-400 transition-colors group-hover:text-[#512462]" />
                </div>
                <div className="mt-3">
                  <p className="font-heading text-sm font-bold text-[#1E293B]">
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Lista Filtrável de Documentos Emitidos */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              Documentos Emitidos ({filteredDocuments.length})
            </h2>
            <p className="text-xs text-slate-500">
              Visualize, baixe, anexe versão assinada (Gov.br ou ICP-Brasil) e
              compartilhe com o Responsável Legal.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadDocuments()}
            disabled={loadingDocs}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingDocs ? "animate-spin" : ""}`}
            />
            Atualizar
          </button>
        </div>

        {/* Filtros */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter("all")}
              className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                typeFilter === "all"
                  ? "bg-[#512462] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
              }`}
            >
              Todos ({documents.length})
            </button>
            {PATIENT_DOC_LAUNCHERS.map((item) => {
              const count =
                item.docType === "rx_controlled"
                  ? documents.filter((d) => isControlledRxDocument(d)).length
                  : documents.filter((d) => d.docType === item.docType).length;
              return (
                <button
                  key={item.docType}
                  type="button"
                  onClick={() => setTypeFilter(item.docType)}
                  className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    typeFilter === item.docType
                      ? "bg-[#512462] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
                  }`}
                >
                  {item.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código (RX, EX...) ou título"
              aria-label="Buscar documentos emitidos"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] pr-3 pl-9 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Conteúdo da Lista */}
        {tutorMissing.missingPhone && documents.length > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Sem WhatsApp válido cadastrado — complete o telefone na aba{" "}
              <strong>Resumo & Cadastro</strong> para habilitar o envio rápido
              de documentos.
            </span>
          </div>
        )}

        {docsError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{docsError}</span>
          </div>
        )}

        {loadingDocs ? (
          <div className="mt-4 space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-8 text-center">
            <FilePlus2 className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="font-heading mt-3 text-base font-bold text-[#1E293B]">
              Nenhum documento encontrado
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {documents.length === 0
                ? `Utilize os botões acima para emitir a primeira receita, pedido de exames, laudo ou recibo para ${pet.name}.`
                : "Nenhum documento corresponde ao filtro selecionado."}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {filteredDocuments.map((doc) => {
              const sigMeta = SIGNATURE_STATUS_META[doc.signatureMode];
              const pdfViewUrl = `/api/documents/${doc.id}/pdf${
                doc.hasSignedPdf ? "?variant=signed" : ""
              }`;
              const pdfDownloadUrl = `/api/documents/${doc.id}/pdf?download=1${
                doc.hasSignedPdf ? "&variant=signed" : ""
              }`;
              const waUrl = buildDocumentWhatsAppUrl(doc, pet);
              const isControlled = isControlledRxDocument(doc);
              const ctrlNumber =
                doc.docType === "rx_controlled"
                  ? asString(asRecord(doc.payloadJson).controlNumber).trim()
                  : "";

              return (
                <article
                  key={doc.id}
                  className="rounded-2xl border border-slate-200/90 bg-[#FAFAFA] p-4 transition-colors hover:border-[#512462]/25"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#512462] ring-1 ring-[#512462]/20">
                          {doc.docCode}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            DOC_TYPE_BADGE_CLASS[doc.docType]
                          }`}
                        >
                          {DOCUMENT_TYPE_LABELS[doc.docType]}
                        </span>
                        {isControlled && doc.docType !== "rx_controlled" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                            Controle Especial
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sigMeta.className}`}
                        >
                          {doc.signatureMode !== "unsigned" && (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          {sigMeta.label}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-[#1E293B] sm:text-base">
                        {doc.title}
                      </h3>

                      <p className="text-xs text-slate-500">
                        Emissão: {extractDocumentIssueDate(doc)}
                        {ctrlNumber ? (
                          <>
                            {" · "}
                            <span className="font-mono font-medium text-amber-900">
                              Nº {ctrlNumber}
                            </span>
                          </>
                        ) : null}
                        {doc.signedAt
                          ? ` · Assinado em ${formatDateBr(doc.signedAt)}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={pdfViewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3f1b4d]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visualizar PDF
                      </a>

                      <a
                        href={pdfDownloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-[#512462]" />
                        Baixar PDF
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          setSigningA1Doc(doc);
                          setSignA1Pin("");
                          setShowSignA1Pin(false);
                          setSignA1Error(null);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {doc.signatureMode === "icp_a1"
                          ? "Reassinar ICP-Brasil"
                          : "Assinar ICP-Brasil"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSigningDoc(doc);
                          setSignedFile(null);
                          setSignatureMode(
                            doc.signatureMode === "icp_a1"
                              ? "icp_a1"
                              : "govbr_manual",
                          );
                          setSignedError(null);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        {doc.hasSignedPdf
                          ? "Substituir Assinado"
                          : "Anexar Assinado"}
                      </button>

                      {waConnected && waUrl && (
                        <button
                          type="button"
                          disabled={waSendingDocKey === `${doc.id}:guardian`}
                          onClick={() =>
                            void handleSendDocPdfViaWa(doc, "guardian")
                          }
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          {waSendingDocKey === `${doc.id}:guardian`
                            ? "Enviando PDF..."
                            : doc.hasSignedPdf
                              ? "Enviar Assinado"
                              : "Enviar PDF"}
                        </button>
                      )}

                      {waConnected &&
                        doc.docType === "referral_report" &&
                        Boolean(
                          pet.referringClinic?.whatsapp ||
                            pet.referringVetPhone,
                        ) && (
                          <button
                            type="button"
                            disabled={waSendingDocKey === `${doc.id}:clinic`}
                            onClick={() =>
                              void handleSendDocPdfViaWa(doc, "clinic")
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {waSendingDocKey === `${doc.id}:clinic`
                              ? "Enviando..."
                              : "Enviar p/ Clínica"}
                          </button>
                        )}

                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                            waConnected
                              ? "border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
                              : "bg-[#10B981] text-white hover:bg-[#0ea271]"
                          }`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          {waConnected ? "wa.me" : "WhatsApp"}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setToast({
                              message:
                                "Sem WhatsApp válido cadastrado — complete o telefone na aba Resumo & Cadastro",
                            })
                          }
                          title="Sem WhatsApp válido cadastrado — complete o telefone na aba Resumo & Cadastro"
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Sem WhatsApp
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDeletingDoc(doc);
                          setDeleteError(null);
                        }}
                        aria-label={`Excluir documento ${doc.docCode}`}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* =================================================================== */}
      {/* MODAL 1: RECEITA SIMPLES                                            */}
      {/* =================================================================== */}
      {activeCreator === "rx_simple" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rx-simple-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-rx-simple-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Nova Receita Simples — {pet.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Responsável Legal: {pet.tutor.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitRxSimple} className="mt-4 space-y-5">
              {/* Seletor de Preset + Cidade/Data */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="rx-simple-preset"
                    className="block text-xs font-semibold tracking-wide text-[#512462] uppercase"
                  >
                    Aplicar Modelo / Preset Clínico (opcional)
                  </label>
                  <select
                    id="rx-simple-preset"
                    value={selectedTemplateId}
                    onChange={(e) => applyPreset("rx_simple", e.target.value)}
                    disabled={loadingTemplates}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="">
                      {loadingTemplates
                        ? "Carregando modelos..."
                        : "Selecionar modelo salvo..."}
                    </option>
                    {(templatesByType.rx_simple ?? []).map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.title}
                        {tpl.conditionTag ? ` (${tpl.conditionTag})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="rx-simple-city"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="rx-simple-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rx-simple-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="rx-simple-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              {/* Lista de Medicamentos */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#1E293B]">
                    Medicamentos Prescritos ({rxSimpleItems.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setRxSimpleItems((prev) => [
                        ...prev,
                        makeEmptyRxSimpleItem(),
                      ])
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/25 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Medicamento
                  </button>
                </div>

                {rxSimpleItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-[#FAFAFA] px-4 py-3 text-xs text-slate-600">
                    Nenhum item estruturado adicionado. Você pode emitir uma
                    receita apenas com o campo{" "}
                    <strong>Texto livre / prescrição mista rápida</strong>{" "}
                    abaixo ou clicar em{" "}
                    <strong>Adicionar Medicamento</strong>.
                  </p>
                ) : null}

                {rxSimpleItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-[#F3ECF6] px-2.5 py-1 text-xs font-bold text-[#512462]">
                        Item #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRxSimpleItems((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Via de administração *
                        </label>
                        <input
                          type="text"
                          list="route-suggestions"
                          value={item.route}
                          onChange={(e) =>
                            setRxSimpleItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, route: e.target.value } : row,
                              ),
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Origem (opcional)
                        </label>
                        <select
                          value={item.origin ?? ""}
                          onChange={(e) => {
                            const val = e.target.value as RxItemOrigin | "";
                            setRxSimpleItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      origin: val || undefined,
                                    }
                                  : row,
                              ),
                            );
                          }}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        >
                          <option value="">Não especificar</option>
                          <option value="veterinary">
                            {RX_ITEM_ORIGIN_LABELS.veterinary}
                          </option>
                          <option value="human_pharmacy">
                            {RX_ITEM_ORIGIN_LABELS.human_pharmacy}
                          </option>
                          <option value="compounded">
                            {RX_ITEM_ORIGIN_LABELS.compounded}
                          </option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600">
                          Nome do medicamento *
                        </label>
                        <input
                          type="text"
                          value={item.drugName}
                          onChange={(e) =>
                            setRxSimpleItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, drugName: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Insulina Glargina 100 UI/mL"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Apresentação *
                        </label>
                        <input
                          type="text"
                          value={item.presentation}
                          onChange={(e) =>
                            setRxSimpleItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, presentation: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Caneta 3 mL / Comprimidos 50 mg"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Quantidade *
                        </label>
                        <input
                          type="text"
                          value={item.quantity}
                          onChange={(e) =>
                            setRxSimpleItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, quantity: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: 1 frasco / 30 comprimidos"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Posologia e orientações de uso *
                      </label>
                      <textarea
                        rows={3}
                        value={item.dosageInstructions}
                        onChange={(e) =>
                          setRxSimpleItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, dosageInstructions: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="Ex.: Aplicar 2 UI por via subcutânea a cada 12 horas, sempre após a refeição."
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Observações específicas do item (opcional)
                      </label>
                      <input
                        type="text"
                        value={item.notes ?? ""}
                        onChange={(e) =>
                          setRxSimpleItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, notes: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Ex.: Armazenar em geladeira (2°C a 8°C)"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>
                  </div>
                ))}

                <datalist id="route-suggestions">
                  {ROUTE_SUGGESTIONS.map((route) => (
                    <option key={route} value={route} />
                  ))}
                </datalist>
              </div>

              {/* Texto livre / prescrição mista rápida */}
              <div className="rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
                <button
                  type="button"
                  onClick={() => setRxSimpleFreeTextOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div>
                    <span className="block text-xs font-bold tracking-wide text-[#512462] uppercase">
                      Texto livre / prescrição mista rápida (opcional)
                    </span>
                    <span className="text-[11px] text-slate-600">
                      Use sozinho ou combinado com os medicamentos estruturados
                      acima.
                    </span>
                  </div>
                  {rxSimpleFreeTextOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#512462]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#512462]" />
                  )}
                </button>

                {rxSimpleFreeTextOpen && (
                  <div className="mt-3 space-y-1.5">
                    <textarea
                      id="rx-simple-free-text"
                      rows={5}
                      maxLength={12000}
                      value={rxSimpleFreeTextBody}
                      onChange={(e) => setRxSimpleFreeTextBody(e.target.value)}
                      placeholder={
                        "Ex.:\nUSO ORAL\n1) Medicamento X 10 mg — 1 caixa\nDar 1 comprimido a cada 12 horas por 14 dias."
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs leading-relaxed text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
                    />
                    <div className="flex justify-end text-[11px] text-slate-400">
                      {rxSimpleFreeTextBody.length.toLocaleString("pt-BR")} /
                      12.000
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rx-simple-general-notes"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Observações gerais da receita (opcional)
                  </label>
                  <span
                    className={`text-[11px] ${
                      rxSimpleGeneralNotes.length >= 7800
                        ? "text-amber-700"
                        : "text-slate-400"
                    }`}
                  >
                    {rxSimpleGeneralNotes.length.toLocaleString("pt-BR")} /
                    8.000
                  </span>
                </div>
                <textarea
                  id="rx-simple-general-notes"
                  rows={3}
                  maxLength={8000}
                  value={rxSimpleGeneralNotes}
                  onChange={(e) => setRxSimpleGeneralNotes(e.target.value)}
                  placeholder="Recomendações adicionais ao Responsável Legal..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              {renderGuidanceBlocksPicker("rx-simple")}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {submitting ? "Emitindo PDF..." : "Emitir Receita Simples"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 1B: RECEITA DE CONTROLE ESPECIAL                              */}
      {/* =================================================================== */}
      {activeCreator === "rx_controlled" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rx-controlled-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-amber-800">
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-rx-controlled-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Receita de Controle Especial — {pet.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Responsável Legal: {pet.tutor.name} ·{" "}
                    {RX_CONTROLLED_CATEGORY_META[rxCtrlCategory].defaultCopies}{" "}
                    vias (
                    {RX_CONTROLLED_CATEGORY_META[rxCtrlCategory].normLabel})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmitRxControlled}
              className="mt-4 space-y-5"
            >
              {/* Categoria regulatória + aviso legal */}
              <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4">
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold tracking-wide text-amber-900 uppercase">
                    Modalidade do Receituário Controlado *
                  </legend>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        rxCtrlCategory === "mapa_compounded"
                          ? "border-[#512462] bg-white ring-1 ring-[#512462]/15"
                          : "border-slate-200 bg-white/80 hover:border-amber-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="rx-ctrl-category"
                        value="mapa_compounded"
                        checked={rxCtrlCategory === "mapa_compounded"}
                        onChange={() => setRxCtrlCategory("mapa_compounded")}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#512462]"
                      />
                      <span className="min-w-0 text-xs">
                        <span className="block font-bold text-[#1E293B]">
                          Manipulado Veterinário Controlado
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-600">
                          Portaria MAPA 837/2025 — 3 vias
                        </span>
                      </span>
                    </label>

                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        rxCtrlCategory === "human_pharmacy_c1_c5"
                          ? "border-[#512462] bg-white ring-1 ring-[#512462]/15"
                          : "border-slate-200 bg-white/80 hover:border-amber-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name="rx-ctrl-category"
                        value="human_pharmacy_c1_c5"
                        checked={rxCtrlCategory === "human_pharmacy_c1_c5"}
                        onChange={() =>
                          setRxCtrlCategory("human_pharmacy_c1_c5")
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#512462]"
                      />
                      <span className="min-w-0 text-xs">
                        <span className="block font-bold text-[#1E293B]">
                          Farmácia Humana / Drogaria
                        </span>
                        <span className="mt-0.5 block text-[11px] text-slate-600">
                          Portaria ANVISA 344/98 — 2 vias
                        </span>
                      </span>
                    </label>
                  </div>
                </fieldset>

                <div className="space-y-1.5 rounded-xl border border-amber-200 bg-white/90 px-3 py-2.5 text-xs leading-relaxed text-slate-700">
                  <p className="font-medium text-amber-950">
                    {RX_CONTROLLED_CATEGORY_META[rxCtrlCategory].legalNote}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Para industrializados veterinários controlados (SIPEAGRO) ou
                    receitas que exijam QR Code SNCR em drogaria, emita no
                    portal oficial e arquive o PDF na aba{" "}
                    <strong>Anexos</strong>.
                  </p>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <input
                    id="rx-ctrl-continuous-use"
                    type="checkbox"
                    checked={rxCtrlContinuousUse}
                    onChange={(e) => setRxCtrlContinuousUse(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#512462]"
                  />
                  <span className="min-w-0 flex-1 text-xs">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#1E293B]">
                        Uso Contínuo (validade de 180 dias — Portaria MAPA
                        837/2025)
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          rxCtrlContinuousUse
                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {rxCtrlContinuousUse
                          ? "Validade: 180 dias"
                          : "Validade: 30 dias corridos"}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Desmarcado: validade padrão de 30 dias corridos a partir
                      da data de emissão.
                    </span>
                  </span>
                </label>
              </div>

              {/* Cidade e Data */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="rx-ctrl-city"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="rx-ctrl-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rx-ctrl-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="rx-ctrl-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              {/* Identificação do Responsável Legal */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
                <div>
                  <h3 className="text-xs font-bold tracking-wide text-[#512462] uppercase">
                    Identificação do Responsável Legal (Comprador)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    Dados pré-preenchidos a partir do cadastro para agilizar a
                    dispensação na farmácia ou drogaria.
                  </p>
                </div>

                {(!rxCtrlGuardianCpf.trim() ||
                  !rxCtrlGuardianAddress.trim()) && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      {!rxCtrlGuardianCpf.trim() &&
                      !rxCtrlGuardianAddress.trim()
                        ? "CPF e endereço do Responsável Legal estão em branco. "
                        : !rxCtrlGuardianCpf.trim()
                          ? "CPF do Responsável Legal está em branco. "
                          : "Endereço do Responsável Legal está em branco. "}
                      Você pode emitir mesmo assim, mas farmácias costumam exigir
                      esses dados para retenção da receita controlada.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="rx-ctrl-guardian-name"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Nome completo do Responsável Legal *
                    </label>
                    <input
                      id="rx-ctrl-guardian-name"
                      type="text"
                      required
                      maxLength={200}
                      value={rxCtrlGuardianName}
                      onChange={(e) => setRxCtrlGuardianName(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rx-ctrl-guardian-cpf"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      CPF
                    </label>
                    <input
                      id="rx-ctrl-guardian-cpf"
                      type="text"
                      maxLength={20}
                      value={rxCtrlGuardianCpf}
                      onChange={(e) => setRxCtrlGuardianCpf(e.target.value)}
                      placeholder="000.000.000-00"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rx-ctrl-guardian-rg"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      RG / Documento
                    </label>
                    <input
                      id="rx-ctrl-guardian-rg"
                      type="text"
                      maxLength={30}
                      value={rxCtrlGuardianRg}
                      onChange={(e) => setRxCtrlGuardianRg(e.target.value)}
                      placeholder="Ex.: 00.000.000-0 DETRAN-RJ"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rx-ctrl-guardian-phone"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Telefone
                    </label>
                    <input
                      id="rx-ctrl-guardian-phone"
                      type="text"
                      maxLength={40}
                      value={rxCtrlGuardianPhone}
                      onChange={(e) => setRxCtrlGuardianPhone(e.target.value)}
                      placeholder="(24) 99999-9999"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rx-ctrl-guardian-address"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Endereço completo
                    </label>
                    <input
                      id="rx-ctrl-guardian-address"
                      type="text"
                      maxLength={300}
                      value={rxCtrlGuardianAddress}
                      onChange={(e) => setRxCtrlGuardianAddress(e.target.value)}
                      placeholder="Rua, nº, bairro, cidade/UF"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Lista de Itens Controlados */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#1E293B]">
                    Medicamentos / Itens Controlados ({rxCtrlItems.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setRxCtrlItems((prev) => [
                        ...prev,
                        makeEmptyRxControlledItem(),
                      ])
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/25 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Item
                  </button>
                </div>

                {rxCtrlItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-[#FAFAFA] px-4 py-3 text-xs text-slate-600">
                    Nenhum item estruturado adicionado. Você pode emitir usando
                    apenas o campo{" "}
                    <strong>Texto livre controlado (opcional)</strong> abaixo ou
                    clicar em <strong>Adicionar Item</strong>.
                  </p>
                ) : null}

                {rxCtrlItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                        Item Controlado #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRxCtrlItems((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Via de administração *
                        </label>
                        <input
                          type="text"
                          list="rx-ctrl-route-suggestions"
                          value={item.route}
                          onChange={(e) =>
                            setRxCtrlItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, route: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Apresentação *
                        </label>
                        <input
                          type="text"
                          value={item.presentation}
                          onChange={(e) =>
                            setRxCtrlItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, presentation: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Cápsulas 10 mg / Solução oral 10 mg/mL"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600">
                          Medicamento / Princípio ativo *
                        </label>
                        <input
                          type="text"
                          value={item.drugName}
                          onChange={(e) =>
                            setRxCtrlItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, drugName: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Fenobarbital / Gabapentina / Pregabalina"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Quantidade *
                        </label>
                        <input
                          type="text"
                          value={item.quantity}
                          onChange={(e) =>
                            setRxCtrlItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, quantity: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: 1 caixa / 60 cápsulas"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Quantidade por extenso (opcional)
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={item.quantityInWords ?? ""}
                          onChange={(e) =>
                            setRxCtrlItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, quantityInWords: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: uma caixa / sessenta cápsulas"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Posologia *
                      </label>
                      <textarea
                        rows={3}
                        value={item.dosageInstructions}
                        onChange={(e) =>
                          setRxCtrlItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, dosageInstructions: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="Ex.: Administrar 1 cápsula por via oral a cada 12 horas."
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Observações (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={1000}
                        value={item.notes ?? ""}
                        onChange={(e) =>
                          setRxCtrlItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, notes: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Ex.: Excipiente hipoalergênico sem xilitol."
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>
                  </div>
                ))}

                <datalist id="rx-ctrl-route-suggestions">
                  {ROUTE_SUGGESTIONS.map((route) => (
                    <option key={route} value={route} />
                  ))}
                </datalist>
              </div>

              {/* Texto livre controlado */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
                <div>
                  <label
                    htmlFor="rx-ctrl-free-text"
                    className="block text-xs font-bold tracking-wide text-[#512462] uppercase"
                  >
                    Texto livre controlado (opcional)
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Use sozinho ou combinado com os itens estruturados acima.
                  </p>
                </div>
                <textarea
                  id="rx-ctrl-free-text"
                  rows={5}
                  maxLength={12000}
                  value={rxCtrlFreeTextBody}
                  onChange={(e) => setRxCtrlFreeTextBody(e.target.value)}
                  placeholder={
                    "Ex.:\nUSO ORAL\n1) Manipular 60 (sessenta) cápsulas de ..."
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs leading-relaxed text-[#1E293B] focus:border-[#512462] focus:outline-none sm:text-sm"
                />
                <div className="flex justify-end text-[11px] text-slate-400">
                  {rxCtrlFreeTextBody.length.toLocaleString("pt-BR")} / 12.000
                </div>
              </div>

              {/* Observações gerais */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rx-ctrl-general-notes"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Observações gerais (opcional)
                  </label>
                  <span
                    className={`text-[11px] ${
                      rxCtrlGeneralNotes.length >= 7800
                        ? "text-amber-700"
                        : "text-slate-400"
                    }`}
                  >
                    {rxCtrlGeneralNotes.length.toLocaleString("pt-BR")} / 8.000
                  </span>
                </div>
                <textarea
                  id="rx-ctrl-general-notes"
                  rows={3}
                  maxLength={8000}
                  value={rxCtrlGeneralNotes}
                  onChange={(e) => setRxCtrlGeneralNotes(e.target.value)}
                  placeholder="Recomendações adicionais ao Responsável Legal ou à farmácia..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              {renderGuidanceBlocksPicker(
                "rx-ctrl",
                "Serão impressos apenas na 2ª Via (Responsável Legal), mantendo a 1ª Via de retenção enxuta.",
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  {submitting
                    ? "Emitindo PDF..."
                    : "Emitir Receita de Controle Especial"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: RECEITA MANIPULADA                                         */}
      {/* =================================================================== */}
      {activeCreator === "rx_compounded" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rx-compounded-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
                  <Pill className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-rx-compounded-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Nova Receita Manipulada — {pet.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Responsável Legal: {pet.tutor.name} · Cálculo automático de
                    unidades totais
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmitRxCompounded}
              className="mt-4 space-y-5"
            >
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="rx-comp-preset"
                    className="block text-xs font-semibold tracking-wide text-[#512462] uppercase"
                  >
                    Aplicar Fórmula / Preset Manipulado (opcional)
                  </label>
                  <select
                    id="rx-comp-preset"
                    value={selectedTemplateId}
                    onChange={(e) =>
                      applyPreset("rx_compounded", e.target.value)
                    }
                    disabled={loadingTemplates}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="">
                      {loadingTemplates
                        ? "Carregando modelos..."
                        : "Selecionar fórmula salva..."}
                    </option>
                    {(templatesByType.rx_compounded ?? []).map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.title}
                        {tpl.conditionTag ? ` (${tpl.conditionTag})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="rx-comp-city"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="rx-comp-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rx-comp-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="rx-comp-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#1E293B]">
                    Fórmulas Magistrais ({rxCompoundedFormulas.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setRxCompoundedFormulas((prev) => [
                        ...prev,
                        makeEmptyFormulaDraft(),
                      ])
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/25 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Fórmula
                  </button>
                </div>

                {rxCompoundedFormulas.map((formula, idx) => {
                  const preview = computeFormulaPreview(formula);

                  return (
                    <div
                      key={idx}
                      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-[#F3ECF6] px-2.5 py-1 text-xs font-bold text-[#512462]">
                            Fórmula #{idx + 1}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                              preview.valid
                                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {preview.valid
                              ? `Manipular: ${preview.totalUnits} unidades (${preview.baseUnits} base + ${preview.extraMarginUnits} margem)`
                              : "Informe doses/dia e duração"}
                          </span>
                        </div>

                        {rxCompoundedFormulas.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRxCompoundedFormulas((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remover
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Princípio ativo *
                          </label>
                          <input
                            type="text"
                            required
                            value={formula.activeIngredient}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        activeIngredient: e.target.value,
                                      }
                                    : row,
                                ),
                              )
                            }
                            placeholder="Ex.: Trilostano"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Concentração *
                          </label>
                          <input
                            type="text"
                            required
                            value={formula.concentration}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, concentration: e.target.value }
                                    : row,
                                ),
                              )
                            }
                            placeholder="Ex.: 10 mg / unidade"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Forma farmacêutica *
                          </label>
                          <input
                            type="text"
                            required
                            value={formula.pharmaceuticalForm}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        pharmaceuticalForm: e.target.value,
                                      }
                                    : row,
                                ),
                              )
                            }
                            placeholder="Ex.: Cápsula gelatinosa / Biscoito / Gel"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Veículo / excipiente *
                          </label>
                          <input
                            type="text"
                            required
                            value={formula.vehicle}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, vehicle: e.target.value }
                                    : row,
                                ),
                              )
                            }
                            placeholder="Ex.: Excipiente padrão q.s.p."
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Cálculo de Quantidade */}
                      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-[#FAFAFA] p-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Doses por dia *
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="24"
                            required
                            value={formula.dosesPerDay}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, dosesPerDay: e.target.value }
                                    : row,
                                ),
                              )
                            }
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Duração (dias) *
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="365"
                            required
                            value={formula.durationDays}
                            onChange={(e) =>
                              setRxCompoundedFormulas((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, durationDays: e.target.value }
                                    : row,
                                ),
                              )
                            }
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <span className="block text-xs font-semibold text-slate-600">
                            Margem extra (un.)
                          </span>
                          <div className="mt-1 flex items-center gap-1.5">
                            {(["0", "2", "custom"] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  setRxCompoundedFormulas((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, marginMode: mode }
                                        : row,
                                    ),
                                  )
                                }
                                className={`min-h-[42px] flex-1 rounded-xl border px-2 text-xs font-semibold ${
                                  formula.marginMode === mode
                                    ? "border-[#512462] bg-[#512462] text-white"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                {mode === "0"
                                  ? "0"
                                  : mode === "2"
                                    ? "+2"
                                    : "Outro"}
                              </button>
                            ))}
                          </div>
                          {formula.marginMode === "custom" && (
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={formula.customMarginUnits}
                              onChange={(e) =>
                                setRxCompoundedFormulas((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          customMarginUnits: e.target.value,
                                        }
                                      : row,
                                  ),
                                )
                              }
                              aria-label="Quantidade personalizada de margem extra"
                              className="mt-1.5 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                            />
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Posologia *
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={formula.posology}
                          onChange={(e) =>
                            setRxCompoundedFormulas((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, posology: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Administrar 1 cápsula por via oral a cada 12 horas junto à refeição."
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Observações da fórmula (opcional)
                        </label>
                        <input
                          type="text"
                          value={formula.notes}
                          onChange={(e) =>
                            setRxCompoundedFormulas((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, notes: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Ex.: Suspender e comunicar se houver anorexia ou vômitos"
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rx-comp-general-notes"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Observações gerais da receita (opcional)
                  </label>
                  <span
                    className={`text-[11px] ${
                      rxCompoundedGeneralNotes.length >= 7800
                        ? "text-amber-700"
                        : "text-slate-400"
                    }`}
                  >
                    {rxCompoundedGeneralNotes.length.toLocaleString("pt-BR")} /
                    8.000
                  </span>
                </div>
                <textarea
                  id="rx-comp-general-notes"
                  rows={3}
                  maxLength={8000}
                  value={rxCompoundedGeneralNotes}
                  onChange={(e) => setRxCompoundedGeneralNotes(e.target.value)}
                  placeholder="Recomendações de retorno, monitorização ou manipulação..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              {renderGuidanceBlocksPicker("rx-comp")}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {submitting ? "Emitindo PDF..." : "Emitir Receita Manipulada"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 3: PEDIDO DE EXAMES                                           */}
      {/* =================================================================== */}
      {activeCreator === "lab_order" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-lab-order-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-sky-50 p-2 text-sky-700">
                  <FlaskConical className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-lab-order-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Novo Pedido de Exames — {pet.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Responsável Legal: {pet.tutor.name} · Bloco automático de
                    preparo incluído no PDF
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitLabOrder} className="mt-4 space-y-5">
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="lab-order-preset"
                    className="block text-xs font-semibold tracking-wide text-[#512462] uppercase"
                  >
                    Aplicar Painel / Preset de Exames (opcional)
                  </label>
                  <select
                    id="lab-order-preset"
                    value={selectedTemplateId}
                    onChange={(e) => applyPreset("lab_order", e.target.value)}
                    disabled={loadingTemplates}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  >
                    <option value="">
                      {loadingTemplates
                        ? "Carregando painéis..."
                        : "Selecionar painel salvo..."}
                    </option>
                    {(templatesByType.lab_order ?? []).map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.title}
                        {tpl.conditionTag ? ` (${tpl.conditionTag})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="lab-order-city"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="lab-order-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="lab-order-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="lab-order-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="lab-clinical-indication"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Indicação clínica / suspeita diagnóstica (opcional)
                  </label>
                  <input
                    id="lab-clinical-indication"
                    type="text"
                    value={labClinicalIndication}
                    onChange={(e) => setLabClinicalIndication(e.target.value)}
                    placeholder="Ex.: Investigação de poliúria/polidipsia, monitoramento pós-trilostano..."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              {/* Checklist agrupado por categoria */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#1E293B]">
                  Checklist de Exames Endocrinológicos ({labSelectedCodes.length}{" "}
                  selecionado{labSelectedCodes.length === 1 ? "" : "s"})
                </h3>

                <div className="space-y-3">
                  {LAB_CATEGORY_ORDER.map((category) => {
                    const items = groupedCatalog.get(category) ?? [];
                    if (items.length === 0) return null;

                    return (
                      <div
                        key={category}
                        className="rounded-2xl border border-slate-200 bg-white p-3.5"
                      >
                        <p className="text-xs font-bold tracking-wide text-[#512462] uppercase">
                          {LAB_ORDER_CATEGORY_LABELS[category]}
                        </p>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {items.map((item) => {
                            const checked = labSelectedCodes.includes(
                              item.code,
                            );
                            return (
                              <label
                                key={item.code}
                                className={`flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 text-xs transition-colors ${
                                  checked
                                    ? "border-[#512462] bg-[#F3ECF6]/60 text-[#1E293B]"
                                    : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setLabSelectedCodes((prev) =>
                                      prev.includes(item.code)
                                        ? prev.filter((c) => c !== item.code)
                                        : [...prev, item.code],
                                    )
                                  }
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                                />
                                <span className="leading-snug font-medium">
                                  {item.name}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Janela Pós-Trilostano condicional */}
              {showTrilostaneWindowInput && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <label
                    htmlFor="lab-trilostane-window"
                    className="block text-xs font-bold text-amber-950"
                  >
                    Janela de Coleta Pós-Trilostano / ACTH (opcional)
                  </label>
                  <input
                    id="lab-trilostane-window"
                    type="text"
                    value={labPostTrilostaneWindow}
                    onChange={(e) => setLabPostTrilostaneWindow(e.target.value)}
                    placeholder="4 a 6 horas após a administração da dose da manhã com alimento"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              )}

              {/* Exames Personalizados Extras */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <label
                  htmlFor="lab-custom-exam-input"
                  className="block text-xs font-bold text-[#1E293B]"
                >
                  Outros Exames Personalizados (opcional)
                </label>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="lab-custom-exam-input"
                    type="text"
                    value={labCustomExamInput}
                    onChange={(e) => setLabCustomExamInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomExam();
                      }
                    }}
                    placeholder="Ex.: Dosagem de Insulina Sérica / Cultura Urinária..."
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustomExam}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#512462]/25 bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e7daf0]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Exame
                  </button>
                </div>

                {labCustomExams.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {labCustomExams.map((exam, idx) => (
                      <span
                        key={`${exam}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]"
                      >
                        {exam}
                        <button
                          type="button"
                          onClick={() =>
                            setLabCustomExams((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={`Remover exame ${exam}`}
                          className="rounded-full p-0.5 hover:bg-[#512462]/15"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Pré-visualização ao vivo das instruções de preparo */}
              <div className="rounded-2xl border-l-4 border-[#512462] bg-[#F3ECF6]/70 p-4 ring-1 ring-[#512462]/20">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-[#512462] uppercase">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Prévia das Instruções de Preparo que aparecerão no PDF
                  </span>
                </div>

                {livePrepBlocks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600">
                    Selecione exames no checklist acima para gerar
                    automaticamente os blocos de jejum e preparo para o
                    Responsável Legal.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {livePrepBlocks.map((block) => (
                      <div
                        key={block.prepKey}
                        className="rounded-xl bg-white/90 p-3 text-xs ring-1 ring-[#512462]/15"
                      >
                        <p className="font-bold text-[#512462]">
                          {block.title}
                        </p>
                        <p className="mt-1 leading-relaxed text-slate-700">
                          {block.instructions}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="lab-general-notes"
                  className="block text-xs font-semibold text-slate-600"
                >
                  Observações adicionais ao laboratório / Responsável Legal
                  (opcional)
                </label>
                <textarea
                  id="lab-general-notes"
                  rows={2}
                  value={labGeneralNotes}
                  onChange={(e) => setLabGeneralNotes(e.target.value)}
                  placeholder="Enviar cópia do resultado para o e-mail/WhatsApp da endocrinologia..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {submitting ? "Emitindo PDF..." : "Emitir Pedido de Exames"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 4: LAUDO DE CONTRA-REFERÊNCIA                                 */}
      {/* =================================================================== */}
      {activeCreator === "referral_report" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-referral-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-3xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-amber-50 p-2 text-amber-800">
                  <Stethoscope className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-referral-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    {refReportMode === "specialist_referral"
                      ? `Carta de Encaminhamento${
                          refTargetSpecialty
                            ? ` (${
                                REFERRAL_SPECIALTY_PRESETS.find(
                                  (p) => p.specialty === refTargetSpecialty,
                                )?.label ?? ""
                              })`
                            : ""
                        } — ${pet.name}`
                      : `Laudo de Contra-referência — ${pet.name}`}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pré-preenchido automaticamente com o último SOAP e exames
                    verificados
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingReferralDraft && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#512462]/15 bg-[#F3ECF6]/60 px-3.5 py-2.5 text-xs font-semibold text-[#512462]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando resumo clínico e laboratorial do prontuário...
              </div>
            )}

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmitReferralReport}
              className="mt-4 space-y-4"
            >
              {/* Toggle de Modo */}
              <div className="space-y-3 rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/40 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRefReportMode("counter_referral");
                      setRefTargetSpecialty("");
                    }}
                    className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      refReportMode === "counter_referral"
                        ? "bg-[#512462] text-white shadow-xs"
                        : "border border-[#512462]/20 bg-white text-[#512462] hover:bg-[#F3ECF6]"
                    }`}
                  >
                    Laudo de Contra-referência
                  </button>
                  <button
                    type="button"
                    onClick={() => setRefReportMode("specialist_referral")}
                    className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      refReportMode === "specialist_referral"
                        ? "bg-[#512462] text-white shadow-xs"
                        : "border border-[#512462]/20 bg-white text-[#512462] hover:bg-[#F3ECF6]"
                    }`}
                  >
                    Carta de Encaminhamento para Especialista
                  </button>
                </div>

                {refReportMode === "specialist_referral" && (
                  <div className="space-y-2 border-t border-[#512462]/10 pt-3">
                    <p className="text-[11px] font-semibold text-[#512462]">
                      Selecione a especialidade de destino para sugerir motivo e
                      alertas (os dados clínicos do prontuário são mantidos):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {REFERRAL_SPECIALTY_PRESETS.map((preset) => {
                        const active = refTargetSpecialty === preset.specialty;
                        return (
                          <button
                            key={preset.specialty}
                            type="button"
                            onClick={() =>
                              applyReferralSpecialtyPreset(preset.specialty)
                            }
                            className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                              active
                                ? "bg-[#512462] text-white shadow-2xs"
                                : "border border-[#512462]/25 bg-white text-[#512462] hover:bg-[#F3ECF6]"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#512462]/15 bg-[#FAFAFA] p-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ref-clinic-name"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Clínica destinatária (opcional)
                  </label>
                  <input
                    id="ref-clinic-name"
                    type="text"
                    value={refRecipientClinic}
                    onChange={(e) => setRefRecipientClinic(e.target.value)}
                    placeholder="Ex.: Clínica Parceira Sul Fluminense"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ref-vet-name"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Médico(a) Veterinário(a) destinatário(a) (opcional)
                  </label>
                  <input
                    id="ref-vet-name"
                    type="text"
                    value={refRecipientVet}
                    onChange={(e) => setRefRecipientVet(e.target.value)}
                    placeholder="Nome do(a) colega encaminhador(a)"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ref-city"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="ref-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ref-date"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="ref-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ref-reason"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {refReportMode === "specialist_referral"
                    ? "Motivo do encaminhamento *"
                    : "Motivo do encaminhamento / contra-referência *"}
                </label>
                <textarea
                  id="ref-reason"
                  rows={2}
                  required
                  value={refReason}
                  onChange={(e) => setRefReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ref-diagnosis"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {refReportMode === "specialist_referral"
                    ? "Diagnóstico atual / suspeita clínica *"
                    : "Diagnóstico endocrinológico atual *"}
                </label>
                <input
                  id="ref-diagnosis"
                  type="text"
                  required
                  value={refCurrentDiagnosis}
                  onChange={(e) => setRefCurrentDiagnosis(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ref-findings"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Achados clínicos e exame físico *
                  </label>
                  <textarea
                    id="ref-findings"
                    rows={4}
                    required
                    value={refClinicalFindings}
                    onChange={(e) => setRefClinicalFindings(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ref-lab-summary"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Resumo laboratorial verificado *
                  </label>
                  <textarea
                    id="ref-lab-summary"
                    rows={4}
                    required
                    value={refLabSummary}
                    onChange={(e) => setRefLabSummary(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ref-meds"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Terapia / medicações em vigor *
                </label>
                <textarea
                  id="ref-meds"
                  rows={3}
                  required
                  value={refActiveMedications}
                  onChange={(e) => setRefActiveMedications(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ref-alerts"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Alertas clínicos, cirúrgicos e anestésicos *
                </label>
                <textarea
                  id="ref-alerts"
                  rows={3}
                  required
                  value={refClinicalAlerts}
                  onChange={(e) => setRefClinicalAlerts(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ref-forecast"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {refReportMode === "specialist_referral"
                    ? "Previsão de retorno / acompanhamento conjunto (opcional)"
                    : "Previsão de reavaliação endocrinológica (opcional)"}
                </label>
                <input
                  id="ref-forecast"
                  type="text"
                  value={refReevalForecast}
                  onChange={(e) => setRefReevalForecast(e.target.value)}
                  placeholder={
                    refReportMode === "specialist_referral"
                      ? "Ex.: Retorno em 30 dias após parecer do(a) especialista"
                      : "Ex.: Retorno endocrinológico em 30 dias com exames prévios"
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {submitting
                    ? "Emitindo PDF..."
                    : refReportMode === "specialist_referral"
                      ? "Emitir Carta de Encaminhamento"
                      : "Emitir Laudo de Contra-referência"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeCreator === "consent_term" && (
        <ConsentTermModal
          pet={pet}
          issueDate={issueDate}
          city={city}
          onIssueDateChange={setIssueDate}
          onCityChange={setCity}
          onClose={() => setActiveCreator(null)}
          onCreated={handleCreatedDocument}
        />
      )}

      {/* =================================================================== */}
      {/* MODAL 5: RECIBO DE PAGAMENTO                                        */}
      {/* =================================================================== */}
      {activeCreator === "payment_receipt" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-receipt-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                  <Receipt className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-receipt-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Emitir Recibo de Pagamento — {pet.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Responsável Legal: {pet.tutor.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCreator(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {tutorMissing.missingCpf && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  CPF do Responsável Legal está em branco no cadastro. Você pode
                  emitir o recibo normalmente ou completar o dado na aba{" "}
                  <strong>Resumo & Cadastro</strong>.
                </span>
              </div>
            )}

            {modalError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmitPaymentReceipt}
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rec-payer-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Nome do Responsável Legal pagador *
                  </label>
                  <input
                    id="rec-payer-name"
                    type="text"
                    required
                    value={recPayerName}
                    onChange={(e) => setRecPayerName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rec-payer-cpf"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    CPF do Responsável Legal (opcional)
                  </label>
                  <input
                    id="rec-payer-cpf"
                    type="text"
                    value={recPayerCpf}
                    onChange={(e) => setRecPayerCpf(e.target.value)}
                    placeholder="000.000.000-00"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rec-pet-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Nome do paciente *
                  </label>
                  <input
                    id="rec-pet-name"
                    type="text"
                    required
                    value={recPetName}
                    onChange={(e) => setRecPetName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rec-payment-method"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Forma de pagamento *
                  </label>
                  <select
                    id="rec-payment-method"
                    value={recPaymentMethod}
                    onChange={(e) => setRecPaymentMethod(e.target.value)}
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
                    htmlFor="rec-city"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Cidade de emissão *
                  </label>
                  <input
                    id="rec-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="rec-date"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Data de emissão *
                  </label>
                  <input
                    id="rec-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                  />
                </div>
              </div>

              {/* Itens do Recibo */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wide text-[#512462] uppercase">
                    Serviços Discriminados
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecItems((prev) => [
                        ...prev,
                        { description: "", amountBrl: "" },
                      ])
                    }
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#512462]/25 bg-white px-3 py-1 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar Item
                  </button>
                </div>

                {recItems.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-7">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Descrição do serviço #{idx + 1} *
                      </label>
                      <input
                        type="text"
                        required
                        value={row.description}
                        onChange={(e) =>
                          setRecItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, description: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="Ex.: Consulta em Endocrinologia Veterinária"
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Valor (R$) *
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={row.amountBrl}
                        onChange={(e) =>
                          setRecItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, amountBrl: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="Ex.: 280,00"
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-1">
                      {recItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRecItems((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={`Remover item ${idx + 1}`}
                          className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Preview Total + Valor por Extenso */}
              <div className="rounded-2xl border border-[#10B981]/30 bg-emerald-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-emerald-800 uppercase">
                    Valor Total do Recibo
                  </span>
                  <span className="font-heading text-xl font-bold text-[#10B981]">
                    {receiptCalculation.totalCents > 0
                      ? formatCentsToBrl(receiptCalculation.totalCents)
                      : "R$ 0,00"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-emerald-900">
                  <strong>Por extenso: </strong>
                  {receiptCalculation.inWords
                    ? receiptCalculation.inWords
                    : "Informe um valor válido acima para visualizar por extenso."}
                </p>
              </div>

              <div>
                <label
                  htmlFor="rec-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Observações do recibo (opcional)
                </label>
                <input
                  id="rec-notes"
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder="Ex.: Atendimento domiciliar / clínica parceira..."
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveCreator(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-4 w-4" />
                  )}
                  {submitting ? "Emitindo PDF..." : "Emitir Recibo de Pagamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ANEXAR PDF ASSINADO (GOV.BR / ICP-BRASIL)                    */}
      {/* =================================================================== */}
      {signingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-signed-pdf-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-xl bg-[#F3ECF6] p-2 text-[#512462]">
                  <FileSignature className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-signed-pdf-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Anexar PDF Assinado
                  </h2>
                  <p className="text-xs text-slate-500">
                    {signingDoc.docCode} · {signingDoc.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSigningDoc(null)}
                aria-label="Fechar janela"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {signedError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{signedError}</span>
              </div>
            )}

            <form onSubmit={handleUploadSignedPdf} className="mt-4 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Modalidade da assinatura digital *
                </span>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setSignatureMode("govbr_manual")}
                    className={`min-h-[54px] rounded-xl border p-3 text-left text-xs transition-colors ${
                      signatureMode === "govbr_manual"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <p className="font-bold">Assinador Gov.br</p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      Assinado gratuitamente no portal assinador.iti.br
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSignatureMode("icp_a1")}
                    className={`min-h-[54px] rounded-xl border p-3 text-left text-xs transition-colors ${
                      signatureMode === "icp_a1"
                        ? "border-[#512462] bg-[#F3ECF6] text-[#512462]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <p className="font-bold">ICP-Brasil (e-CPF A1/A3)</p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      e-CPF A1 ou A3 em nuvem (Vidaas / BirdID)
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="signed-pdf-file"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Arquivo PDF assinado *
                </label>
                <label
                  htmlFor="signed-pdf-file"
                  className="mt-1.5 flex min-h-[96px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#512462]/25 bg-[#FAFAFA] p-4 text-center hover:border-[#512462]/50 hover:bg-[#F3ECF6]/30"
                >
                  <Upload className="h-6 w-6 text-[#512462]" />
                  <span className="mt-2 text-xs font-semibold text-[#1E293B]">
                    {signedFile
                      ? signedFile.name
                      : "Clique para selecionar o arquivo .pdf assinado"}
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-500">
                    Apenas arquivos PDF válidos com assinatura digital
                  </span>
                  <input
                    id="signed-pdf-file"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) =>
                      setSignedFile(e.target.files?.[0] ?? null)
                    }
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setSigningDoc(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploadingSigned}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
                >
                  {uploadingSigned ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {uploadingSigned ? "Enviando..." : "Salvar PDF Assinado"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ASSINAR DOCUMENTO EM 1 CLIQUE (e-CPF A1 ICP-BRASIL)          */}
      {/* =================================================================== */}
      {signingA1Doc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-sign-a1-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-emerald-50 p-2.5 text-[#10B981]">
                  <KeyRound className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="modal-sign-a1-title"
                    className="font-heading text-lg font-bold text-[#1E293B]"
                  >
                    Assinar {signingA1Doc.docCode}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Assinatura digital PAdES ICP-Brasil (e-CPF A1)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSigningA1Doc(null)}
                aria-label="Fechar modal de assinatura"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!certStatus.hasCertificate ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                  <p className="font-semibold">
                    Nenhum certificado e-CPF A1 (.pfx) cadastrado ainda.
                  </p>
                  <p className="mt-1">
                    Assim que você receber o arquivo{" "}
                    <code className="font-mono">.pfx</code>, cadastre-o em{" "}
                    <strong>Configurações → Assinatura Digital</strong> para
                    liberar a assinatura em 1 clique.
                  </p>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setSigningA1Doc(null)}
                    className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Fechar
                  </button>
                  <Link
                    href="/config"
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d]"
                  >
                    Ir para Configurações
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitSignA1} className="mt-4 space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-slate-700">
                  <p className="font-semibold text-emerald-900">
                    {signingA1Doc.title}
                  </p>
                  {certStatus.certSubject && (
                    <p className="mt-1 break-words">
                      <span className="font-semibold">Certificado:</span>{" "}
                      {certStatus.certSubject}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-emerald-800">
                    {certStatus.hasQuickPin
                      ? "PIN rápido ativo (também aceita a senha completa do .pfx). O PIN nunca é salvo."
                      : "O PIN é usado apenas nesta assinatura e nunca é salvo."}
                  </p>
                </div>

                {signA1Error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{signA1Error}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="sign-a1-pin"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    {certStatus.hasQuickPin
                      ? "PIN Rápido de Assinatura *"
                      : "Senha (PIN) do certificado e-CPF A1 *"}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="sign-a1-pin"
                      type={showSignA1Pin ? "text" : "password"}
                      value={signA1Pin}
                      onChange={(e) => setSignA1Pin(e.target.value)}
                      autoFocus
                      autoComplete="off"
                      placeholder={
                        certStatus.hasQuickPin
                          ? "Digite seu PIN rápido (6+ caracteres)"
                          : "Digite seu PIN para assinar"
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pr-10 pl-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignA1Pin((prev) => !prev)}
                      aria-label={showSignA1Pin ? "Ocultar PIN" : "Mostrar PIN"}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-[#512462]"
                    >
                      {showSignA1Pin ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {!certStatus.hasQuickPin && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Senha muito longa?{" "}
                      <Link
                        href="/config"
                        className="font-semibold text-[#512462] underline underline-offset-2"
                      >
                        Configure um PIN rápido em Configurações
                      </Link>
                      .
                    </p>
                  )}
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setSigningA1Doc(null)}
                    disabled={signingA1Busy}
                    className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={signingA1Busy}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
                  >
                    {signingA1Busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    {signingA1Busy ? "Assinando..." : "Assinar Agora"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CONFIRMAR EXCLUSÃO DE DOCUMENTO                              */}
      {/* =================================================================== */}
      {deletingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-doc-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full rounded-t-3xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-3xl sm:p-6">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-rose-100 p-2.5 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="modal-delete-doc-title"
                  className="font-heading text-lg font-bold text-[#1E293B]"
                >
                  Excluir documento {deletingDoc.docCode}?
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Esta ação removerá permanentemente{" "}
                  <strong>{deletingDoc.title}</strong> e o respectivo PDF do
                  prontuário de {pet.name}.
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeletingDoc(null)}
                disabled={deleting}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteDocument()}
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
