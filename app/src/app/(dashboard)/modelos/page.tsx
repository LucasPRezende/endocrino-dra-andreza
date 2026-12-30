"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileText,
  FlaskConical,
  MessageCircle,
  Pencil,
  Pill,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  DocumentType,
  GuidanceBlockDTO,
  PrescriptionTemplateDTO,
  SettingsDTO,
  WaTemplatesDTO,
} from "@/lib/api-types";
import { ApiError, apiFetch, unwrapItem, unwrapList } from "@/components/ui-helpers";
import { DEFAULT_WA_TEMPLATES } from "@/lib/documents-domain";

export const dynamic = "force-dynamic";

type ActiveTab = "templates" | "guidance" | "whatsapp";

const COMMON_GUIDANCE_CATEGORIES = [
  "Insulinoterapia",
  "Hiperadrenocorticismo",
  "Tireoide",
  "Política de Retorno",
  "Geral",
] as const;

interface GuidanceFormState {
  title: string;
  categoryTag: string;
  bodyText: string;
}

function createInitialGuidanceForm(): GuidanceFormState {
  return {
    title: "",
    categoryTag: "Geral",
    bodyText: "",
  };
}
type TemplateDocType = "rx_simple" | "rx_compounded" | "lab_order";
type TypeFilter = "all" | TemplateDocType;

interface SimpleItemForm {
  route: string;
  drugName: string;
  presentation: string;
  quantity: string;
  dosageInstructions: string;
  notes: string;
}

interface CompoundedFormulaForm {
  activeIngredient: string;
  concentration: string;
  pharmaceuticalForm: string;
  vehicle: string;
  dosesPerDay: number;
  durationDays: number;
  extraMarginUnits: number;
  posology: string;
  notes: string;
}

interface TemplateFormState {
  title: string;
  docType: TemplateDocType;
  conditionTag: string;
  simpleItems: SimpleItemForm[];
  compoundedFormulas: CompoundedFormulaForm[];
  examCodes: string[];
  postTrilostaneWindow: string;
  clinicalIndication: string;
  generalNotes: string;
}

const DOC_TYPE_META: Record<
  TemplateDocType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  rx_simple: {
    label: "Receita Simples",
    shortLabel: "Simples",
    badgeClass: "bg-[#F3ECF6] text-[#512462]",
    icon: FileText,
  },
  rx_compounded: {
    label: "Receita Manipulada",
    shortLabel: "Manipulada",
    badgeClass: "bg-emerald-50 text-emerald-700",
    icon: Pill,
  },
  lab_order: {
    label: "Pedido de Exames",
    shortLabel: "Exames",
    badgeClass: "bg-sky-50 text-sky-700",
    icon: FlaskConical,
  },
};

const LAB_EXAM_OPTIONS: ReadonlyArray<{
  code: string;
  label: string;
  category: string;
}> = [
  {
    code: "LDDST",
    label: "Supressão com Dexametasona (LDDST)",
    category: "Adrenal",
  },
  {
    code: "ACTH_STIM",
    label: "Estimulação com ACTH",
    category: "Adrenal",
  },
  {
    code: "CORTISOL_POST_TRILOSTANE",
    label: "Cortisol Pós-Trilostano",
    category: "Adrenal",
  },
  {
    code: "GLYCEMIC_CURVE",
    label: "Curva Glicêmica Seriada",
    category: "Metabólico",
  },
  {
    code: "FRUCTOSAMINE_LAB",
    label: "Frutosamina Sérica",
    category: "Metabólico",
  },
  {
    code: "GLUCOSE_LAB",
    label: "Glicemia em Jejum",
    category: "Metabólico",
  },
  {
    code: "T4_TOTAL_TSH",
    label: "T4 Total / T4 Livre + TSH Endógeno",
    category: "Tireoide",
  },
  {
    code: "LIPID_PROFILE",
    label: "Perfil Lipídico (Colesterol + Triglicerídeos)",
    category: "Metabólico",
  },
  {
    code: "BIOCHEM_PANEL",
    label: "Painel Bioquímico Renal e Hepático",
    category: "Órgãos-Alvo",
  },
  {
    code: "HEMOG_CBC",
    label: "Hemograma Completo",
    category: "Geral",
  },
  {
    code: "URINALYSIS_UPC",
    label: "Urinálise + Relação Proteína/Creatinina (RPC)",
    category: "Órgãos-Alvo",
  },
  {
    code: "SYSTOLIC_BP_MEAS",
    label: "Aferição de Pressão Arterial Sistólica",
    category: "Órgãos-Alvo",
  },
  {
    code: "US_ABDOMEN",
    label: "Ultrassonografia Abdominal",
    category: "Imagem",
  },
];

const LAB_EXAM_LABEL_BY_CODE = new Map(
  LAB_EXAM_OPTIONS.map((item) => [item.code, item.label]),
);

const WA_TEMPLATE_FIELDS: ReadonlyArray<{
  key: keyof WaTemplatesDTO;
  title: string;
  description: string;
  recommendedVars: string[];
}> = [
  {
    key: "confirm",
    title: "Confirmação de Atendimento",
    description:
      "Enviada ao Responsável Legal antes da consulta em clínica parceira ou domicílio.",
    recommendedVars: ["{tutor_nome}", "{pet_nome}", "{data}", "{hora}", "{local}"],
  },
  {
    key: "return_reminder",
    title: "Lembrete de Retorno",
    description:
      "Usada na Central do Dia para convidar o Responsável Legal a agendar a reavaliação.",
    recommendedVars: ["{tutor_nome}", "{pet_nome}", "{data}"],
  },
  {
    key: "clinic_settlement",
    title: "Fechamento com Clínica Parceira",
    description:
      "Resumo mensal de taxas de sala para envio à equipe financeira da clínica.",
    recommendedVars: [
      "{clinica}",
      "{competencia}",
      "{qtd_atendimentos}",
      "{valor_total}",
    ],
  },
  {
    key: "document_share",
    title: "Envio de Receita, Pedido ou Laudo",
    description:
      "Mensagem sugerida ao compartilhar PDFs timbrados com o Responsável Legal.",
    recommendedVars: [
      "{tutor_nome}",
      "{pet_nome}",
      "{doc_codigo}",
      "{doc_titulo}",
      "{preparo}",
    ],
  },
  {
    key: "payment_receipt",
    title: "Envio de Recibo de Pagamento",
    description:
      "Acompanha o recibo emitido após confirmação do pagamento pelo Responsável Legal.",
    recommendedVars: [
      "{tutor_nome}",
      "{pet_nome}",
      "{doc_codigo}",
      "{valor_total}",
      "{forma_pagamento}",
    ],
  },
];

const WA_PLACEHOLDERS: ReadonlyArray<{
  token: string;
  label: string;
}> = [
  { token: "{tutor_nome}", label: "Nome do Responsável Legal" },
  { token: "{pet_nome}", label: "Nome do Pet" },
  { token: "{data}", label: "Data" },
  { token: "{hora}", label: "Horário" },
  { token: "{local}", label: "Local / Clínica" },
  { token: "{competencia}", label: "Competência (MM/AAAA)" },
  { token: "{clinica}", label: "Clínica Parceira" },
  { token: "{qtd_atendimentos}", label: "Qtd. Atendimentos" },
  { token: "{valor_total}", label: "Valor Total" },
  { token: "{forma_pagamento}", label: "Forma de Pagamento" },
  { token: "{doc_codigo}", label: "Código do Documento" },
  { token: "{doc_titulo}", label: "Título do Documento" },
  { token: "{preparo}", label: "Orientações de Preparo" },
];

function createEmptySimpleItem(): SimpleItemForm {
  return {
    route: "Uso Oral (VO)",
    drugName: "",
    presentation: "",
    quantity: "",
    dosageInstructions: "",
    notes: "",
  };
}

function createEmptyFormula(): CompoundedFormulaForm {
  return {
    activeIngredient: "",
    concentration: "",
    pharmaceuticalForm: "Cápsula gelatinosa",
    vehicle: "Excipiente padrão q.s.p.",
    dosesPerDay: 2,
    durationDays: 30,
    extraMarginUnits: 0,
    posology: "",
    notes: "",
  };
}

function createInitialForm(docType: TemplateDocType = "rx_simple"): TemplateFormState {
  return {
    title: "",
    docType,
    conditionTag: "",
    simpleItems: [createEmptySimpleItem()],
    compoundedFormulas: [createEmptyFormula()],
    examCodes: [],
    postTrilostaneWindow: "",
    clinicalIndication: "",
    generalNotes: "",
  };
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

function parseTemplateItems(
  docType: DocumentType,
  itemsJson: PrescriptionTemplateDTO["itemsJson"],
): {
  simpleItems: SimpleItemForm[];
  compoundedFormulas: CompoundedFormulaForm[];
  examCodes: string[];
  postTrilostaneWindow: string;
  clinicalIndication: string;
  generalNotes: string;
} {
  const root = asRecord(itemsJson);
  const rawList = Array.isArray(itemsJson) ? itemsJson : null;

  if (docType === "rx_simple") {
    const arr = Array.isArray(root.items) ? root.items : rawList ?? [];
    const simpleItems = arr.map((entry) => {
      const r = asRecord(entry);
      return {
        route: asString(r.route, "Uso Oral (VO)"),
        drugName: asString(r.drugName),
        presentation: asString(r.presentation),
        quantity: asString(r.quantity),
        dosageInstructions: asString(r.dosageInstructions),
        notes: asString(r.notes),
      };
    });
    return {
      simpleItems: simpleItems.length > 0 ? simpleItems : [createEmptySimpleItem()],
      compoundedFormulas: [createEmptyFormula()],
      examCodes: [],
      postTrilostaneWindow: "",
      clinicalIndication: "",
      generalNotes: asString(root.generalNotes),
    };
  }

  if (docType === "rx_compounded") {
    const arr = Array.isArray(root.formulas) ? root.formulas : rawList ?? [];
    const compoundedFormulas = arr.map((entry) => {
      const r = asRecord(entry);
      return {
        activeIngredient: asString(r.activeIngredient),
        concentration: asString(r.concentration),
        pharmaceuticalForm: asString(r.pharmaceuticalForm, "Cápsula gelatinosa"),
        vehicle: asString(r.vehicle, "Excipiente padrão q.s.p."),
        dosesPerDay: Math.max(1, asNumber(r.dosesPerDay, 2)),
        durationDays: Math.max(1, asNumber(r.durationDays, 30)),
        extraMarginUnits: Math.max(0, asNumber(r.extraMarginUnits, 0)),
        posology: asString(r.posology),
        notes: asString(r.notes),
      };
    });
    return {
      simpleItems: [createEmptySimpleItem()],
      compoundedFormulas:
        compoundedFormulas.length > 0
          ? compoundedFormulas
          : [createEmptyFormula()],
      examCodes: [],
      postTrilostaneWindow: "",
      clinicalIndication: "",
      generalNotes: asString(root.generalNotes),
    };
  }

  const examCodes = Array.isArray(root.examCodes)
    ? root.examCodes.filter((c): c is string => typeof c === "string")
    : [];

  return {
    simpleItems: [createEmptySimpleItem()],
    compoundedFormulas: [createEmptyFormula()],
    examCodes,
    postTrilostaneWindow: asString(root.postTrilostaneWindow),
    clinicalIndication: asString(root.clinicalIndication),
    generalNotes: asString(root.generalNotes),
  };
}

function isSupportedTemplateDocType(docType: DocumentType): docType is TemplateDocType {
  return (
    docType === "rx_simple" ||
    docType === "rx_compounded" ||
    docType === "lab_order"
  );
}

export default function ModelosPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("templates");
  const [toast, setToast] = useState<string | null>(null);

  // Aba 1: Presets Clínicos
  const [templates, setTemplates] = useState<PrescriptionTemplateDTO[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Modal Criar / Editar Preset
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] =
    useState<PrescriptionTemplateDTO | null>(null);
  const [form, setForm] = useState<TemplateFormState>(() => createInitialForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Modal Confirmar Exclusão
  const [deletingTemplate, setDeletingTemplate] =
    useState<PrescriptionTemplateDTO | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Aba 2: Blocos de Orientação
  const [guidanceBlocks, setGuidanceBlocks] = useState<GuidanceBlockDTO[]>([]);
  const [loadingGuidance, setLoadingGuidance] = useState(true);
  const [guidanceError, setGuidanceError] = useState<string | null>(null);
  const [guidanceCategoryFilter, setGuidanceCategoryFilter] =
    useState<string>("all");
  const [guidanceSearchTerm, setGuidanceSearchTerm] = useState("");

  // Modal Criar / Editar Bloco de Orientação
  const [guidanceModalOpen, setGuidanceModalOpen] = useState(false);
  const [editingGuidance, setEditingGuidance] =
    useState<GuidanceBlockDTO | null>(null);
  const [guidanceForm, setGuidanceForm] = useState<GuidanceFormState>(() =>
    createInitialGuidanceForm(),
  );
  const [guidanceFormError, setGuidanceFormError] = useState<string | null>(
    null,
  );
  const [savingGuidance, setSavingGuidance] = useState(false);

  // Modal Confirmar Exclusão de Bloco
  const [deletingGuidance, setDeletingGuidance] =
    useState<GuidanceBlockDTO | null>(null);
  const [confirmingDeleteGuidance, setConfirmingDeleteGuidance] =
    useState(false);

  // Aba 3: Mensagens WhatsApp
  const [settings, setSettings] = useState<SettingsDTO | null>(null);
  const [waTemplates, setWaTemplates] = useState<WaTemplatesDTO>(
    DEFAULT_WA_TEMPLATES,
  );
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [savingWa, setSavingWa] = useState(false);
  const [activeWaKey, setActiveWaKey] =
    useState<keyof WaTemplatesDTO>("confirm");
  const waTextareaRefs = useRef<
    Partial<Record<keyof WaTemplatesDTO, HTMLTextAreaElement | null>>
  >({});

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4000);
  }

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    setTemplatesError(null);
    try {
      const raw = await apiFetch<unknown>("/api/templates");
      const list = unwrapList<PrescriptionTemplateDTO>(raw, ["templates"]);
      setTemplates(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setTemplatesError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os modelos clínicos.",
      );
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setSettingsError(null);
    try {
      const raw = await apiFetch<unknown>("/api/settings");
      const loaded = unwrapItem<SettingsDTO>(raw, ["settings"]);
      setSettings(loaded);
      if (loaded?.waTemplatesJson) {
        setWaTemplates({
          confirm:
            loaded.waTemplatesJson.confirm ?? DEFAULT_WA_TEMPLATES.confirm,
          return_reminder:
            loaded.waTemplatesJson.return_reminder ??
            DEFAULT_WA_TEMPLATES.return_reminder,
          clinic_settlement:
            loaded.waTemplatesJson.clinic_settlement ??
            DEFAULT_WA_TEMPLATES.clinic_settlement,
          document_share:
            loaded.waTemplatesJson.document_share ??
            DEFAULT_WA_TEMPLATES.document_share,
          payment_receipt:
            loaded.waTemplatesJson.payment_receipt ??
            DEFAULT_WA_TEMPLATES.payment_receipt,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setSettingsError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os modelos de WhatsApp.",
      );
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const loadGuidanceBlocks = useCallback(async () => {
    setLoadingGuidance(true);
    setGuidanceError(null);
    try {
      const raw = await apiFetch<unknown>("/api/guidance-blocks");
      const list = unwrapList<GuidanceBlockDTO>(raw, [
        "guidanceBlocks",
        "blocks",
      ]);
      setGuidanceBlocks(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setGuidanceError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os blocos de orientação.",
      );
    } finally {
      setLoadingGuidance(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
    void loadGuidanceBlocks();
    void loadSettings();
  }, [loadTemplates, loadGuidanceBlocks, loadSettings]);

  const guidanceCategories = useMemo(() => {
    const unique = new Set<string>(COMMON_GUIDANCE_CATEGORIES);
    for (const block of guidanceBlocks) {
      const tag = block.categoryTag?.trim();
      if (tag) unique.add(tag);
    }
    return Array.from(unique);
  }, [guidanceBlocks]);

  const filteredGuidanceBlocks = useMemo(() => {
    const query = guidanceSearchTerm.trim().toLowerCase();
    return guidanceBlocks.filter((block) => {
      if (
        guidanceCategoryFilter !== "all" &&
        (block.categoryTag?.trim() ?? "") !== guidanceCategoryFilter
      ) {
        return false;
      }
      if (!query) return true;
      const inTitle = block.title.toLowerCase().includes(query);
      const inCategory = (block.categoryTag ?? "").toLowerCase().includes(query);
      const inBody = block.bodyText.toLowerCase().includes(query);
      return inTitle || inCategory || inBody;
    });
  }, [guidanceBlocks, guidanceCategoryFilter, guidanceSearchTerm]);

  function openCreateGuidanceModal() {
    setEditingGuidance(null);
    setGuidanceForm({
      title: "",
      categoryTag:
        guidanceCategoryFilter !== "all" ? guidanceCategoryFilter : "Geral",
      bodyText: "",
    });
    setGuidanceFormError(null);
    setGuidanceModalOpen(true);
  }

  function openEditGuidanceModal(block: GuidanceBlockDTO) {
    setEditingGuidance(block);
    setGuidanceForm({
      title: block.title,
      categoryTag: block.categoryTag ?? "",
      bodyText: block.bodyText,
    });
    setGuidanceFormError(null);
    setGuidanceModalOpen(true);
  }

  async function handleSaveGuidanceBlock(event: React.FormEvent) {
    event.preventDefault();
    setGuidanceFormError(null);

    const trimmedTitle = guidanceForm.title.trim();
    const trimmedBody = guidanceForm.bodyText.trim();
    const trimmedCategory = guidanceForm.categoryTag.trim();

    if (trimmedTitle.length < 2) {
      setGuidanceFormError("Informe um título com pelo menos 2 caracteres.");
      return;
    }
    if (trimmedBody.length < 5) {
      setGuidanceFormError(
        "Informe o texto de orientação com pelo menos 5 caracteres.",
      );
      return;
    }
    if (trimmedBody.length > 8000) {
      setGuidanceFormError(
        "O texto de orientação deve ter no máximo 8.000 caracteres.",
      );
      return;
    }

    setSavingGuidance(true);
    try {
      const payload = {
        title: trimmedTitle,
        categoryTag: trimmedCategory || null,
        bodyText: trimmedBody,
      };

      if (editingGuidance) {
        const res = await apiFetch<unknown>(
          `/api/guidance-blocks/${editingGuidance.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
        const updated = unwrapItem<GuidanceBlockDTO>(res, [
          "guidanceBlock",
          "block",
        ]);
        setGuidanceBlocks((prev) =>
          prev.map((item) => (item.id === editingGuidance.id ? updated : item)),
        );
        showToast("Bloco de orientação atualizado com sucesso.");
      } else {
        const res = await apiFetch<unknown>("/api/guidance-blocks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const created = unwrapItem<GuidanceBlockDTO>(res, [
          "guidanceBlock",
          "block",
        ]);
        setGuidanceBlocks((prev) => [created, ...prev]);
        showToast("Novo bloco de orientação cadastrado.");
      }
      setGuidanceModalOpen(false);
    } catch (err) {
      setGuidanceFormError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o bloco de orientação.",
      );
    } finally {
      setSavingGuidance(false);
    }
  }

  async function handleDeleteGuidanceBlock() {
    if (!deletingGuidance || confirmingDeleteGuidance) return;
    setConfirmingDeleteGuidance(true);
    try {
      await apiFetch<unknown>(`/api/guidance-blocks/${deletingGuidance.id}`, {
        method: "DELETE",
      });
      setGuidanceBlocks((prev) =>
        prev.filter((item) => item.id !== deletingGuidance.id),
      );
      showToast(`Bloco "${deletingGuidance.title}" removido.`);
      setDeletingGuidance(null);
    } catch (err) {
      setGuidanceError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o bloco de orientação.",
      );
      setDeletingGuidance(null);
    } finally {
      setConfirmingDeleteGuidance(false);
    }
  }

  const filteredTemplates = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return templates.filter((item) => {
      if (typeFilter !== "all" && item.docType !== typeFilter) {
        return false;
      }
      if (!query) return true;
      const inTitle = item.title.toLowerCase().includes(query);
      const inTag = (item.conditionTag ?? "").toLowerCase().includes(query);
      return inTitle || inTag;
    });
  }, [templates, typeFilter, searchTerm]);

  const typeCounts = useMemo(() => {
    return {
      all: templates.length,
      rx_simple: templates.filter((t) => t.docType === "rx_simple").length,
      rx_compounded: templates.filter((t) => t.docType === "rx_compounded")
        .length,
      lab_order: templates.filter((t) => t.docType === "lab_order").length,
    };
  }, [templates]);

  function openCreateModal() {
    setEditingTemplate(null);
    const defaultType: TemplateDocType =
      typeFilter === "all" ? "rx_simple" : typeFilter;
    setForm(createInitialForm(defaultType));
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(template: PrescriptionTemplateDTO) {
    const parsed = parseTemplateItems(template.docType, template.itemsJson);
    const docType: TemplateDocType = isSupportedTemplateDocType(template.docType)
      ? template.docType
      : "rx_simple";

    setEditingTemplate(template);
    setForm({
      title: template.title,
      docType,
      conditionTag: template.conditionTag ?? "",
      simpleItems: parsed.simpleItems,
      compoundedFormulas: parsed.compoundedFormulas,
      examCodes: parsed.examCodes,
      postTrilostaneWindow: parsed.postTrilostaneWindow,
      clinicalIndication: parsed.clinicalIndication,
      generalNotes: parsed.generalNotes,
    });
    setFormError(null);
    setModalOpen(true);
  }

  function toggleExamCode(code: string) {
    setForm((prev) => {
      const exists = prev.examCodes.includes(code);
      return {
        ...prev,
        examCodes: exists
          ? prev.examCodes.filter((c) => c !== code)
          : [...prev.examCodes, code],
      };
    });
  }

  async function handleSaveTemplate(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      setFormError("Informe o título do modelo clínico.");
      return;
    }

    let itemsJson: Record<string, unknown>;

    if (form.docType === "rx_simple") {
      const validItems = form.simpleItems
        .map((item) => ({
          route: item.route.trim() || "Uso Oral (VO)",
          drugName: item.drugName.trim(),
          presentation: item.presentation.trim(),
          quantity: item.quantity.trim(),
          dosageInstructions: item.dosageInstructions.trim(),
          ...(item.notes.trim() ? { notes: item.notes.trim() } : {}),
        }))
        .filter((item) => item.drugName.length > 0);

      if (validItems.length === 0) {
        setFormError("Adicione pelo menos um medicamento com nome preenchido.");
        return;
      }

      const missingDosage = validItems.some((item) => !item.dosageInstructions);
      if (missingDosage) {
        setFormError(
          "Preencha a posologia / instruções de uso de todos os medicamentos.",
        );
        return;
      }

      itemsJson = {
        items: validItems,
        ...(form.generalNotes.trim()
          ? { generalNotes: form.generalNotes.trim() }
          : {}),
      };
    } else if (form.docType === "rx_compounded") {
      const validFormulas = form.compoundedFormulas
        .map((formula) => ({
          activeIngredient: formula.activeIngredient.trim(),
          concentration: formula.concentration.trim(),
          pharmaceuticalForm:
            formula.pharmaceuticalForm.trim() || "Cápsula gelatinosa",
          vehicle: formula.vehicle.trim() || "Excipiente padrão q.s.p.",
          dosesPerDay: Math.max(1, Math.round(formula.dosesPerDay || 1)),
          durationDays: Math.max(1, Math.round(formula.durationDays || 1)),
          extraMarginUnits: Math.max(
            0,
            Math.round(formula.extraMarginUnits || 0),
          ),
          posology: formula.posology.trim(),
          ...(formula.notes.trim() ? { notes: formula.notes.trim() } : {}),
        }))
        .filter((formula) => formula.activeIngredient.length > 0);

      if (validFormulas.length === 0) {
        setFormError("Adicione pelo menos uma fórmula manipulada com ativo.");
        return;
      }

      const missingFields = validFormulas.some(
        (formula) => !formula.concentration || !formula.posology,
      );
      if (missingFields) {
        setFormError(
          "Informe concentração e posologia para todas as fórmulas manipuladas.",
        );
        return;
      }

      itemsJson = {
        formulas: validFormulas,
        ...(form.generalNotes.trim()
          ? { generalNotes: form.generalNotes.trim() }
          : {}),
      };
    } else {
      if (form.examCodes.length === 0) {
        setFormError("Selecione pelo menos um exame no checklist.");
        return;
      }

      itemsJson = {
        examCodes: form.examCodes,
        ...(form.postTrilostaneWindow.trim()
          ? { postTrilostaneWindow: form.postTrilostaneWindow.trim() }
          : {}),
        ...(form.clinicalIndication.trim()
          ? { clinicalIndication: form.clinicalIndication.trim() }
          : {}),
        ...(form.generalNotes.trim()
          ? { generalNotes: form.generalNotes.trim() }
          : {}),
      };
    }

    setSavingTemplate(true);
    try {
      const payload = {
        title: trimmedTitle,
        docType: form.docType,
        conditionTag: form.conditionTag.trim() || null,
        itemsJson,
      };

      if (editingTemplate) {
        const res = await apiFetch<unknown>(
          `/api/templates/${editingTemplate.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
        const updated = unwrapItem<PrescriptionTemplateDTO>(res, ["template"]);
        setTemplates((prev) =>
          prev.map((item) => (item.id === editingTemplate.id ? updated : item)),
        );
        showToast("Modelo clínico atualizado com sucesso.");
      } else {
        const res = await apiFetch<unknown>("/api/templates", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const created = unwrapItem<PrescriptionTemplateDTO>(res, ["template"]);
        setTemplates((prev) => [created, ...prev]);
        showToast("Novo modelo clínico cadastrado.");
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o modelo clínico.",
      );
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate() {
    if (!deletingTemplate || confirmingDelete) return;
    setConfirmingDelete(true);
    try {
      await apiFetch<unknown>(`/api/templates/${deletingTemplate.id}`, {
        method: "DELETE",
      });
      setTemplates((prev) =>
        prev.filter((item) => item.id !== deletingTemplate.id),
      );
      showToast(`Modelo "${deletingTemplate.title}" removido.`);
      setDeletingTemplate(null);
    } catch (err) {
      setTemplatesError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o modelo clínico.",
      );
      setDeletingTemplate(null);
    } finally {
      setConfirmingDelete(false);
    }
  }

  function insertPlaceholder(token: string) {
    const key = activeWaKey;
    const textarea = waTextareaRefs.current[key];
    const currentText = waTemplates[key] ?? "";

    if (!textarea) {
      setWaTemplates((prev) => ({
        ...prev,
        [key]: `${currentText}${currentText.endsWith(" ") || !currentText ? "" : " "}${token}`,
      }));
      return;
    }

    const start = textarea.selectionStart ?? currentText.length;
    const end = textarea.selectionEnd ?? currentText.length;
    const nextValue =
      currentText.slice(0, start) + token + currentText.slice(end);

    setWaTemplates((prev) => ({
      ...prev,
      [key]: nextValue,
    }));

    requestAnimationFrame(() => {
      textarea.focus();
      const nextCursor = start + token.length;
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  }

  async function handleSaveWaTemplates(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) {
      setSettingsError(
        "Aguarde o carregamento das configurações antes de salvar.",
      );
      return;
    }

    setSavingWa(true);
    setSettingsError(null);
    try {
      const res = await apiFetch<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          vetName: settings.vetName,
          crmv: settings.crmv,
          mapaRegistration: settings.mapaRegistration,
          cpfCnpj: settings.cpfCnpj,
          phone: settings.phone,
          email: settings.email,
          defaultReturnDays: settings.defaultReturnDays,
          waTemplatesJson: waTemplates,
        }),
      });
      const updated = unwrapItem<SettingsDTO>(res, ["settings"]);
      setSettings(updated);
      if (updated?.waTemplatesJson) {
        setWaTemplates(updated.waTemplatesJson);
      }
      showToast("Modelos de mensagens WhatsApp salvos com sucesso.");
    } catch (err) {
      setSettingsError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar os modelos de WhatsApp.",
      );
    } finally {
      setSavingWa(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[#1E293B]">
            Modelos & Mensagens
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Presets de receitas, pedidos de exames endocrinológicos e mensagens
            padrão de WhatsApp para Responsáveis Legais e clínicas parceiras.
          </p>
        </div>

        {activeTab === "templates" && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3B1848]"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Preset Clínico</span>
          </button>
        )}

        {activeTab === "guidance" && (
          <button
            type="button"
            onClick={openCreateGuidanceModal}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3B1848]"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Bloco de Orientação</span>
          </button>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-2xs"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Seções de Modelos"
        className="inline-flex w-full flex-wrap gap-2 rounded-2xl border border-[#512462]/12 bg-white p-1.5 sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "templates"}
          onClick={() => setActiveTab("templates")}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial ${
            activeTab === "templates"
              ? "bg-[#512462] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          <span>Presets Clínicos ({templates.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "guidance"}
          onClick={() => setActiveTab("guidance")}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial ${
            activeTab === "guidance"
              ? "bg-[#512462] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Blocos de Orientação ({guidanceBlocks.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "whatsapp"}
          onClick={() => setActiveTab("whatsapp")}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors sm:flex-initial ${
            activeTab === "whatsapp"
              ? "bg-[#512462] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
          }`}
        >
          <MessageCircle className="h-4 w-4" />
          <span>Mensagens WhatsApp</span>
        </button>
      </div>

      {/* ABA 1: PRESETS CLÍNICOS */}
      {activeTab === "templates" && (
        <section className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "all", label: `Todos (${typeCounts.all})` },
                  {
                    id: "rx_simple",
                    label: `Receita Simples (${typeCounts.rx_simple})`,
                  },
                  {
                    id: "rx_compounded",
                    label: `Receita Manipulada (${typeCounts.rx_compounded})`,
                  },
                  {
                    id: "lab_order",
                    label: `Pedido de Exames (${typeCounts.lab_order})`,
                  },
                ] as const
              ).map((chip) => {
                const active = typeFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setTypeFilter(chip.id)}
                    className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[#512462] text-white shadow-2xs"
                        : "border border-[#512462]/15 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6] hover:text-[#512462]"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por título ou condição..."
                aria-label="Buscar presets clínicos"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pr-3.5 pl-10 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {templatesError && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{templatesError}</span>
            </div>
          )}

          {loadingTemplates ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-48 animate-pulse rounded-2xl border border-[#512462]/10 bg-white p-5"
                />
              ))}
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#512462]/25 bg-white px-6 py-12 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-[#512462]/50" />
              <h2 className="font-heading mt-3 text-base font-bold text-[#1E293B]">
                Nenhum preset encontrado
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Crie presets reutilizáveis de receitas simples, manipuladas ou
                pedidos de exames para agilizar a emissão no prontuário.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3B1848]"
              >
                <Plus className="h-4 w-4" />
                <span>Criar Primeiro Preset</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredTemplates.map((template) => {
                const docType: TemplateDocType = isSupportedTemplateDocType(
                  template.docType,
                )
                  ? template.docType
                  : "rx_simple";
                const meta = DOC_TYPE_META[docType];
                const Icon = meta.icon;
                const parsed = parseTemplateItems(
                  template.docType,
                  template.itemsJson,
                );

                return (
                  <article
                    key={template.id}
                    className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs transition-shadow hover:shadow-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.badgeClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {meta.label}
                          </span>
                          {template.conditionTag && (
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                              {template.conditionTag}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-medium text-slate-400">
                          {template.usageCount === 1
                            ? "Usado 1 vez"
                            : `Usado ${template.usageCount} vezes`}
                        </span>
                      </div>

                      <h2 className="font-heading mt-3 break-words text-base font-bold text-[#1E293B]">
                        {template.title}
                      </h2>

                      {/* Preview Summary */}
                      <div className="mt-3 min-w-0 space-y-1.5 overflow-hidden rounded-xl bg-[#FAFAFA] p-3 text-xs text-slate-600">
                        {docType === "rx_simple" && (
                          <ul className="min-w-0 space-y-1">
                            {parsed.simpleItems.slice(0, 3).map((it, idx) => (
                              <li key={idx} className="truncate">
                                <span className="font-semibold text-[#1E293B]">
                                  {it.drugName || "Item sem nome"}
                                </span>
                                {it.route ? ` · ${it.route}` : ""}
                              </li>
                            ))}
                            {parsed.simpleItems.length > 3 && (
                              <li className="text-slate-400">
                                + {parsed.simpleItems.length - 3} item(ns)
                              </li>
                            )}
                          </ul>
                        )}

                        {docType === "rx_compounded" && (
                          <ul className="min-w-0 space-y-1">
                            {parsed.compoundedFormulas
                              .slice(0, 3)
                              .map((f, idx) => {
                                const total =
                                  f.dosesPerDay * f.durationDays +
                                  f.extraMarginUnits;
                                return (
                                  <li key={idx} className="truncate">
                                    <span className="font-semibold text-[#1E293B]">
                                      {f.activeIngredient || "Fórmula"}
                                    </span>
                                    {f.concentration
                                      ? ` (${f.concentration})`
                                      : ""}{" "}
                                    · {total} unid. ({f.durationDays}d)
                                  </li>
                                );
                              })}
                          </ul>
                        )}

                        {docType === "lab_order" && (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-[#1E293B]">
                              {parsed.examCodes.length}{" "}
                              {parsed.examCodes.length === 1
                                ? "exame selecionado"
                                : "exames selecionados"}
                            </p>
                            <p className="line-clamp-2 text-slate-600">
                              {parsed.examCodes
                                .map(
                                  (code) =>
                                    LAB_EXAM_LABEL_BY_CODE.get(code) ?? code,
                                )
                                .join(" · ")}
                            </p>
                            {parsed.postTrilostaneWindow && (
                              <p className="text-[11px] font-medium text-[#512462]">
                                Janela pós-Trilostano:{" "}
                                {parsed.postTrilostaneWindow}
                              </p>
                            )}
                          </div>
                        )}

                        {parsed.generalNotes && (
                          <p className="line-clamp-2 border-t border-slate-200/80 pt-1.5 text-[11px] text-slate-500">
                            Obs.: {parsed.generalNotes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => openEditModal(template)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/15 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] transition-colors hover:bg-[#512462] hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingTemplate(template)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ABA 2: BLOCOS DE ORIENTAÇÃO */}
      {activeTab === "guidance" && (
        <section className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#512462]/12 bg-white p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGuidanceCategoryFilter("all")}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  guidanceCategoryFilter === "all"
                    ? "bg-[#512462] text-white shadow-2xs"
                    : "border border-[#512462]/15 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6] hover:text-[#512462]"
                }`}
              >
                Todas ({guidanceBlocks.length})
              </button>
              {guidanceCategories.map((cat) => {
                const count = guidanceBlocks.filter(
                  (b) => (b.categoryTag?.trim() ?? "") === cat,
                ).length;
                const active = guidanceCategoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setGuidanceCategoryFilter(cat)}
                    className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[#512462] text-white shadow-2xs"
                        : "border border-[#512462]/15 bg-[#FAFAFA] text-slate-700 hover:bg-[#F3ECF6] hover:text-[#512462]"
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={guidanceSearchTerm}
                onChange={(e) => setGuidanceSearchTerm(e.target.value)}
                placeholder="Buscar por título, tag ou texto..."
                aria-label="Buscar blocos de orientação"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] py-2 pr-3.5 pl-10 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {guidanceError && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{guidanceError}</span>
            </div>
          )}

          {loadingGuidance ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-48 animate-pulse rounded-2xl border border-[#512462]/10 bg-white p-5"
                />
              ))}
            </div>
          ) : filteredGuidanceBlocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#512462]/25 bg-white px-6 py-12 text-center">
              <BookOpen className="mx-auto h-10 w-10 text-[#512462]/50" />
              <h2 className="font-heading mt-3 text-base font-bold text-[#1E293B]">
                Nenhum bloco de orientação encontrado
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Cadastre blocos reutilizáveis de orientações para o Responsável
                Legal e anexe em 1 clique nas receitas simples e manipuladas.
              </p>
              <button
                type="button"
                onClick={openCreateGuidanceModal}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3B1848]"
              >
                <Plus className="h-4 w-4" />
                <span>Criar Primeiro Bloco</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredGuidanceBlocks.map((block) => (
                <article
                  key={block.id}
                  className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs transition-shadow hover:shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {block.categoryTag && (
                          <span className="inline-flex items-center rounded-full bg-[#F3ECF6] px-2.5 py-1 text-xs font-semibold text-[#512462]">
                            {block.categoryTag}
                          </span>
                        )}
                        {block.isDefault && (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            Padrão
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-medium text-slate-400">
                        {block.usageCount === 1
                          ? "Usado 1 vez"
                          : `Usado ${block.usageCount} vezes`}
                      </span>
                    </div>

                    <h2 className="font-heading mt-3 break-words text-base font-bold text-[#1E293B]">
                      {block.title}
                    </h2>

                    <div className="mt-3 overflow-hidden rounded-xl bg-[#FAFAFA] p-3 text-xs leading-relaxed text-slate-600">
                      <p className="line-clamp-4 whitespace-pre-line break-words">
                        {block.bodyText}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditGuidanceModal(block)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/15 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] transition-colors hover:bg-[#512462] hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingGuidance(block)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Excluir</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ABA 3: MENSAGENS WHATSAPP */}
      {activeTab === "whatsapp" && (
        <section className="space-y-5">
          {settingsError && (
            <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{settingsError}</span>
            </div>
          )}

          {/* Clickable Placeholders Card */}
          <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/60 p-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-heading text-sm font-bold text-[#512462]">
                  Variáveis Dinâmicas (clique para inserir no campo ativo)
                </h2>
                <p className="text-xs text-slate-600">
                  Campo selecionado:{" "}
                  <span className="font-semibold text-[#512462]">
                    {
                      WA_TEMPLATE_FIELDS.find((f) => f.key === activeWaKey)
                        ?.title
                    }
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {WA_PLACEHOLDERS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  onClick={() => insertPlaceholder(item.token)}
                  title={`Inserir ${item.label}`}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] shadow-2xs transition-colors hover:border-[#512462] hover:bg-[#512462] hover:text-white"
                >
                  <code className="font-mono text-[11px] font-bold">
                    {item.token}
                  </code>
                  <span className="text-[11px] opacity-80">· {item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {loadingSettings ? (
            <div className="space-y-4">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-36 animate-pulse rounded-2xl border border-[#512462]/10 bg-white p-5"
                />
              ))}
            </div>
          ) : (
            <form onSubmit={handleSaveWaTemplates} className="space-y-4">
              {WA_TEMPLATE_FIELDS.map((field) => {
                const isActiveField = activeWaKey === field.key;
                return (
                  <div
                    key={field.key}
                    className={`rounded-2xl border bg-white p-5 shadow-2xs transition-colors ${
                      isActiveField
                        ? "border-[#512462]/40 ring-2 ring-[#512462]/10"
                        : "border-[#512462]/12"
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <label
                          htmlFor={`wa-${field.key}`}
                          className="font-heading text-sm font-bold text-[#1E293B]"
                        >
                          {field.title}
                        </label>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {field.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setWaTemplates((prev) => ({
                            ...prev,
                            [field.key]: DEFAULT_WA_TEMPLATES[field.key],
                          }))
                        }
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#512462]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restaurar padrão</span>
                      </button>
                    </div>

                    <textarea
                      id={`wa-${field.key}`}
                      ref={(el) => {
                        waTextareaRefs.current[field.key] = el;
                      }}
                      rows={3}
                      value={waTemplates[field.key]}
                      onFocus={() => setActiveWaKey(field.key)}
                      onChange={(e) =>
                        setWaTemplates((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="mt-3 w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                    />

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>Recomendadas:</span>
                      {field.recommendedVars.map((v) => (
                        <span
                          key={v}
                          className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingWa || !settings}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3B1848] disabled:opacity-60 sm:w-auto"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingWa
                      ? "Salvando modelos..."
                      : "Salvar Modelos de WhatsApp"}
                  </span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* MODAL CRIAR / EDITAR PRESET CLÍNICO */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2
                  id="template-modal-title"
                  className="font-heading text-lg font-bold text-[#1E293B]"
                >
                  {editingTemplate
                    ? "Editar Preset Clínico"
                    : "Novo Preset Clínico"}
                </h2>
                <p className="text-xs text-slate-500">
                  Padronize prescrições e solicitações para agilizar o
                  atendimento.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar modal"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveTemplate}
              className="flex-1 space-y-5 overflow-y-auto px-5 py-4"
            >
              {formError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="preset-title"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Título do Modelo *
                  </label>
                  <input
                    id="preset-title"
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Ex.: Trilostano Manipulado (HAC / Cushing)"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="preset-doctype"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Tipo de Documento *
                  </label>
                  <select
                    id="preset-doctype"
                    value={form.docType}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        docType: e.target.value as TemplateDocType,
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  >
                    <option value="rx_simple">Receita Simples</option>
                    <option value="rx_compounded">Receita Manipulada</option>
                    <option value="lab_order">Pedido de Exames</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="preset-condition"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Endocrinopatia / Tag (opcional)
                  </label>
                  <input
                    id="preset-condition"
                    type="text"
                    value={form.conditionTag}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        conditionTag: e.target.value,
                      }))
                    }
                    placeholder="Ex.: Diabetes Mellitus, HAC/Cushing, Hipotireoidismo"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* RECEITA SIMPLES FIELDS */}
              {form.docType === "rx_simple" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-sm font-bold text-[#512462]">
                      Medicamentos da Receita Simples
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          simpleItems: [
                            ...prev.simpleItems,
                            createEmptySimpleItem(),
                          ],
                        }))
                      }
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#512462] hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Adicionar Item</span>
                    </button>
                  </div>

                  {form.simpleItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#512462]">
                          Item #{idx + 1}
                        </span>
                        {form.simpleItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.filter(
                                  (_, i) => i !== idx,
                                ),
                              }))
                            }
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Via de Administração
                          </label>
                          <input
                            type="text"
                            value={item.route}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? { ...it, route: e.target.value }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Uso Oral (VO) / Uso Subcutâneo (SC)"
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Fármaco / Medicamento *
                          </label>
                          <input
                            type="text"
                            value={item.drugName}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? { ...it, drugName: e.target.value }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Ex.: Levotiroxina Sódica Veterinária"
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Apresentação
                          </label>
                          <input
                            type="text"
                            value={item.presentation}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? { ...it, presentation: e.target.value }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Ex.: Frasco 100 UI/mL ou Comprimidos"
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Quantidade
                          </label>
                          <input
                            type="text"
                            value={item.quantity}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? { ...it, quantity: e.target.value }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Ex.: 1 frasco / 1 caixa"
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Posologia / Instruções ao Responsável Legal *
                          </label>
                          <textarea
                            rows={2}
                            value={item.dosageInstructions}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        dosageInstructions: e.target.value,
                                      }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Ex.: Administrar ___ comprimido(s) a cada 12 horas..."
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Observações do Item (opcional)
                          </label>
                          <input
                            type="text"
                            value={item.notes}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                simpleItems: prev.simpleItems.map((it, i) =>
                                  i === idx
                                    ? { ...it, notes: e.target.value }
                                    : it,
                                ),
                              }))
                            }
                            placeholder="Ex.: Em caso de hiporexia, entrar em contato antes da dose."
                            className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* RECEITA MANIPULADA FIELDS */}
              {form.docType === "rx_compounded" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-sm font-bold text-[#512462]">
                      Fórmulas para Farmácia de Manipulação
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          compoundedFormulas: [
                            ...prev.compoundedFormulas,
                            createEmptyFormula(),
                          ],
                        }))
                      }
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#512462] hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Adicionar Fórmula</span>
                    </button>
                  </div>

                  {form.compoundedFormulas.map((formula, idx) => {
                    const baseUnits =
                      Math.max(1, formula.dosesPerDay || 1) *
                      Math.max(1, formula.durationDays || 1);
                    const totalUnits =
                      baseUnits + Math.max(0, formula.extraMarginUnits || 0);

                    return (
                      <div
                        key={idx}
                        className="space-y-3 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#512462]">
                            Fórmula #{idx + 1} · Total: {totalUnits} unidades
                          </span>
                          {form.compoundedFormulas.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.filter(
                                      (_, i) => i !== idx,
                                    ),
                                }))
                              }
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remover</span>
                            </button>
                          )}
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Princípio Ativo *
                            </label>
                            <input
                              type="text"
                              value={formula.activeIngredient}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? {
                                            ...f,
                                            activeIngredient: e.target.value,
                                          }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: Trilostano"
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Concentração por Unidade *
                            </label>
                            <input
                              type="text"
                              value={formula.concentration}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? {
                                            ...f,
                                            concentration: e.target.value,
                                          }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: 10 mg ou 2,5 mg / 0,1 mL"
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Forma Farmacêutica
                            </label>
                            <input
                              type="text"
                              value={formula.pharmaceuticalForm}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? {
                                            ...f,
                                            pharmaceuticalForm: e.target.value,
                                          }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: Cápsula gelatinosa"
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Veículo / Excipiente
                            </label>
                            <input
                              type="text"
                              value={formula.vehicle}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? { ...f, vehicle: e.target.value }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: Excipiente padrão q.s.p."
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Doses/dia
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={12}
                                value={formula.dosesPerDay}
                                onChange={(e) =>
                                  setForm((prev) => ({
                                    ...prev,
                                    compoundedFormulas:
                                      prev.compoundedFormulas.map((f, i) =>
                                        i === idx
                                          ? {
                                              ...f,
                                              dosesPerDay: Number(
                                                e.target.value || 1,
                                              ),
                                            }
                                          : f,
                                      ),
                                  }))
                                }
                                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Dias
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={365}
                                value={formula.durationDays}
                                onChange={(e) =>
                                  setForm((prev) => ({
                                    ...prev,
                                    compoundedFormulas:
                                      prev.compoundedFormulas.map((f, i) =>
                                        i === idx
                                          ? {
                                              ...f,
                                              durationDays: Number(
                                                e.target.value || 1,
                                              ),
                                            }
                                          : f,
                                      ),
                                  }))
                                }
                                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Margem extra
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={60}
                                value={formula.extraMarginUnits}
                                onChange={(e) =>
                                  setForm((prev) => ({
                                    ...prev,
                                    compoundedFormulas:
                                      prev.compoundedFormulas.map((f, i) =>
                                        i === idx
                                          ? {
                                              ...f,
                                              extraMarginUnits: Number(
                                                e.target.value || 0,
                                              ),
                                            }
                                          : f,
                                      ),
                                  }))
                                }
                                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Posologia ao Responsável Legal *
                            </label>
                            <textarea
                              rows={2}
                              value={formula.posology}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? { ...f, posology: e.target.value }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: Administrar 1 cápsula por via oral a cada 12 horas junto à refeição."
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Alertas / Notas da Fórmula (opcional)
                            </label>
                            <input
                              type="text"
                              value={formula.notes}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  compoundedFormulas:
                                    prev.compoundedFormulas.map((f, i) =>
                                      i === idx
                                        ? { ...f, notes: e.target.value }
                                        : f,
                                    ),
                                }))
                              }
                              placeholder="Ex.: Suspender e avisar em caso de hiporexia ou vômito."
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-[#512462] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* PEDIDO DE EXAMES FIELDS */}
              {form.docType === "lab_order" && (
                <div className="space-y-4">
                  <div>
                    <h3 className="font-heading text-sm font-bold text-[#512462]">
                      Checklist de Exames Endocrinológicos ({form.examCodes.length}{" "}
                      selecionado{form.examCodes.length === 1 ? "" : "s"})
                    </h3>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {LAB_EXAM_OPTIONS.map((exam) => {
                        const checked = form.examCodes.includes(exam.code);
                        return (
                          <label
                            key={exam.code}
                            className={`flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                              checked
                                ? "border-[#512462] bg-[#F3ECF6]/70 text-[#1E293B]"
                                : "border-slate-200 bg-[#FAFAFA] text-slate-700 hover:border-[#512462]/40"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleExamCode(exam.code)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] accent-[#512462]"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">
                                {exam.label}
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {exam.category} · {exam.code}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="preset-trilostane-window"
                      className="block text-xs font-semibold text-[#1E293B]"
                    >
                      Janela Pós-Trilostano (opcional)
                    </label>
                    <input
                      id="preset-trilostane-window"
                      type="text"
                      value={form.postTrilostaneWindow}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          postTrilostaneWindow: e.target.value,
                        }))
                      }
                      placeholder="Ex.: 4 a 6 horas após a cápsula da manhã com alimento"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="preset-clinical-indication"
                      className="block text-xs font-semibold text-[#1E293B]"
                    >
                      Indicação Clínica Padrão (opcional)
                    </label>
                    <textarea
                      id="preset-clinical-indication"
                      rows={2}
                      value={form.clinicalIndication}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          clinicalIndication: e.target.value,
                        }))
                      }
                      placeholder="Ex.: Monitoramento terapêutico endocrinológico."
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* General Notes */}
              <div>
                <label
                  htmlFor="preset-general-notes"
                  className="block text-xs font-semibold text-[#1E293B]"
                >
                  Observações Gerais ao Responsável Legal / Equipe (opcional)
                </label>
                <textarea
                  id="preset-general-notes"
                  rows={2}
                  value={form.generalNotes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      generalNotes: e.target.value,
                    }))
                  }
                  placeholder="Ex.: Orientações de jejum, conservação ou retorno."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3B1848] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingTemplate ? "Salvando..." : "Salvar Preset Clínico"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CRIAR / EDITAR BLOCO DE ORIENTAÇÃO */}
      {guidanceModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guidance-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2
                  id="guidance-modal-title"
                  className="font-heading text-lg font-bold text-[#1E293B]"
                >
                  {editingGuidance
                    ? "Editar Bloco de Orientação"
                    : "Novo Bloco de Orientação"}
                </h2>
                <p className="text-xs text-slate-500">
                  Texto pronto para anexar em receitas e orientar o Responsável
                  Legal com clareza.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuidanceModalOpen(false)}
                aria-label="Fechar modal"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveGuidanceBlock}
              className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
            >
              {guidanceFormError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{guidanceFormError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="guidance-title"
                  className="block text-xs font-semibold text-[#1E293B]"
                >
                  Título *
                </label>
                <input
                  id="guidance-title"
                  type="text"
                  required
                  maxLength={200}
                  value={guidanceForm.title}
                  onChange={(e) =>
                    setGuidanceForm((prev) => ({
                      ...prev,
                      title: e.target.value,
                    }))
                  }
                  placeholder="Ex.: Protocolo de Insulinoterapia (Aplicação e Armazenamento)"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="guidance-category"
                  className="block text-xs font-semibold text-[#1E293B]"
                >
                  Categoria (opcional)
                </label>
                <input
                  id="guidance-category"
                  type="text"
                  list="guidance-category-suggestions"
                  maxLength={80}
                  value={guidanceForm.categoryTag}
                  onChange={(e) =>
                    setGuidanceForm((prev) => ({
                      ...prev,
                      categoryTag: e.target.value,
                    }))
                  }
                  placeholder="Ex.: Insulinoterapia, Hiperadrenocorticismo, Tireoide..."
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                />
                <datalist id="guidance-category-suggestions">
                  {guidanceCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="guidance-body"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Texto de Orientação *
                  </label>
                  <span
                    className={`text-[11px] font-medium ${
                      guidanceForm.bodyText.length >= 7800
                        ? "text-amber-700"
                        : "text-slate-400"
                    }`}
                  >
                    {guidanceForm.bodyText.length.toLocaleString("pt-BR")} /
                    8.000
                  </span>
                </div>
                <textarea
                  id="guidance-body"
                  rows={10}
                  required
                  maxLength={8000}
                  value={guidanceForm.bodyText}
                  onChange={(e) =>
                    setGuidanceForm((prev) => ({
                      ...prev,
                      bodyText: e.target.value,
                    }))
                  }
                  placeholder="Escreva orientações claras e práticas ao Responsável Legal..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2.5 text-sm leading-relaxed text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setGuidanceModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingGuidance}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3B1848] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingGuidance
                      ? "Salvando..."
                      : editingGuidance
                        ? "Salvar Alterações"
                        : "Criar Bloco de Orientação"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO DE BLOCO DE ORIENTAÇÃO */}
      {deletingGuidance && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-guidance-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h2
              id="delete-guidance-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Excluir Bloco de Orientação?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Tem certeza de que deseja remover o bloco{" "}
              <span className="font-semibold text-[#1E293B]">
                {deletingGuidance.title}
              </span>
              ? Receitas já emitidas anteriormente no prontuário preservam o
              texto anexado na época.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeletingGuidance(null)}
                disabled={confirmingDeleteGuidance}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteGuidanceBlock}
                disabled={confirmingDeleteGuidance}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                <span>
                  {confirmingDeleteGuidance
                    ? "Excluindo..."
                    : "Confirmar Exclusão"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR EXCLUSÃO */}
      {deletingTemplate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-template-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h2
              id="delete-template-title"
              className="font-heading text-lg font-bold text-[#1E293B]"
            >
              Excluir Preset Clínico?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Tem certeza de que deseja remover o modelo{" "}
              <span className="font-semibold text-[#1E293B]">
                {deletingTemplate.title}
              </span>
              ? Documentos já emitidos anteriormente no prontuário não serão
              afetados.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeletingTemplate(null)}
                disabled={confirmingDelete}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteTemplate}
                disabled={confirmingDelete}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                <span>
                  {confirmingDelete ? "Excluindo..." : "Confirmar Exclusão"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
