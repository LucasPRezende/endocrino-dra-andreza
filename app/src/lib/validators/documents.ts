import { z } from "zod";
import { waAutomationConfigSchema } from "@/lib/validators/whatsapp";
import { CONSENT_TERM_KINDS } from "@/lib/cfmv-terms";
import {
  optionalNullableText,
  optionalNullableUuid,
  uuidParamSchema,
} from "@/lib/validators/common";
import { centsSchema } from "@/lib/validators/finance";
import { isoDateSchema } from "@/lib/validators/schedule";

const nonEmptyTrimmed = (label: string, maxLength: number) =>
  z
    .string({ required_error: `${label} é obrigatório(a).` })
    .trim()
    .min(1, `${label} é obrigatório(a).`)
    .max(maxLength, `${label} deve ter no máximo ${maxLength} caracteres.`);

const optionalTrimmed = (label: string, maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength, `${label} deve ter no máximo ${maxLength} caracteres.`)
    .optional();

export const rxItemOriginSchema = z.enum([
  "veterinary",
  "human_pharmacy",
  "compounded",
]);

export const attachedGuidanceBlockSchema = z.object({
  id: uuidParamSchema.optional(),
  title: nonEmptyTrimmed("Título do bloco de orientação", 200),
  bodyText: nonEmptyTrimmed("Texto do bloco de orientação", 8000),
});

export const rxSimpleItemSchema = z.object({
  route: nonEmptyTrimmed("Via de administração", 80),
  origin: rxItemOriginSchema.optional(),
  drugName: nonEmptyTrimmed("Nome do medicamento", 160),
  presentation: nonEmptyTrimmed("Apresentação", 160),
  quantity: nonEmptyTrimmed("Quantidade", 80),
  dosageInstructions: nonEmptyTrimmed("Posologia", 1000),
  notes: optionalTrimmed("Observações do item", 500),
});

export const rxControlledCategorySchema = z.enum([
  "mapa_compounded",
  "human_pharmacy_c1_c5",
]);

export const rxControlledItemSchema = z.object({
  route: nonEmptyTrimmed("Via de administração", 80),
  drugName: nonEmptyTrimmed("Nome do medicamento", 160),
  presentation: nonEmptyTrimmed("Apresentação", 160),
  quantity: nonEmptyTrimmed("Quantidade", 80),
  quantityInWords: optionalTrimmed("Quantidade por extenso", 120),
  dosageInstructions: nonEmptyTrimmed("Posologia", 1000),
  notes: optionalTrimmed("Observações do item", 1000),
});

export const rxCompoundedFormulaSchema = z.object({
  activeIngredient: nonEmptyTrimmed("Princípio ativo", 200),
  concentration: nonEmptyTrimmed("Concentração", 120),
  pharmaceuticalForm: nonEmptyTrimmed("Forma farmacêutica", 120),
  vehicle: nonEmptyTrimmed("Veículo / excipiente", 160),
  dosesPerDay: z
    .number({
      required_error: "Doses por dia é obrigatório.",
      invalid_type_error: "Doses por dia deve ser numérico.",
    })
    .finite("Doses por dia inválido.")
    .positive("Doses por dia deve ser maior que zero.")
    .max(24, "Doses por dia não pode exceder 24."),
  durationDays: z
    .number({
      required_error: "Duração do tratamento é obrigatória.",
      invalid_type_error: "Duração do tratamento deve ser um número inteiro.",
    })
    .int("Duração do tratamento deve ser um número inteiro de dias.")
    .min(1, "Duração mínima é de 1 dia.")
    .max(365, "Duração máxima é de 365 dias."),
  extraMarginUnits: z
    .number({ invalid_type_error: "Margem extra deve ser inteira." })
    .int("Margem extra deve ser um número inteiro.")
    .min(0, "Margem extra não pode ser negativa.")
    .max(100, "Margem extra máxima é de 100 unidades.")
    .default(0),
  baseUnits: z.number().int().min(1).max(100_000).optional(),
  totalUnits: z.number().int().min(1).max(100_100).optional(),
  posology: nonEmptyTrimmed("Posologia", 1000),
  notes: optionalTrimmed("Observações da fórmula", 500),
});

export const labOrderExamItemSchema = z.object({
  code: nonEmptyTrimmed("Código do exame", 60),
  name: nonEmptyTrimmed("Nome do exame", 200),
  category: nonEmptyTrimmed("Categoria do exame", 60),
  prepKey: z.string().trim().max(60).nullable().optional(),
});

export const labOrderPrepBlockSchema = z.object({
  prepKey: nonEmptyTrimmed("Chave de preparo", 60),
  title: nonEmptyTrimmed("Título do preparo", 200),
  instructions: nonEmptyTrimmed("Instruções de preparo", 1500),
});

export const paymentReceiptItemSchema = z.object({
  description: nonEmptyTrimmed("Descrição do serviço", 300),
  amountCents: centsSchema,
});

const commonDocumentMeta = {
  appointmentId: optionalNullableUuid,
  templateId: optionalNullableUuid,
  title: z
    .string()
    .trim()
    .min(2, "Título deve ter ao menos 2 caracteres.")
    .max(200, "Título deve ter no máximo 200 caracteres.")
    .optional(),
  issueDate: isoDateSchema,
  city: nonEmptyTrimmed("Cidade", 120),
};

const createRxSimpleSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("rx_simple"),
  items: z
    .array(rxSimpleItemSchema)
    .max(30, "Máximo de 30 itens por receita.")
    .default([]),
  freeTextBody: optionalTrimmed("Texto livre da receita", 12000),
  generalNotes: optionalTrimmed("Observações gerais", 8000),
  attachedGuidanceBlocks: z
    .array(attachedGuidanceBlockSchema)
    .max(10)
    .optional(),
});

const createRxCompoundedSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("rx_compounded"),
  formulas: z
    .array(rxCompoundedFormulaSchema)
    .min(1, "Informe ao menos 1 fórmula manipulada.")
    .max(20, "Máximo de 20 fórmulas por receita."),
  generalNotes: optionalTrimmed("Observações gerais", 8000),
  attachedGuidanceBlocks: z
    .array(attachedGuidanceBlockSchema)
    .max(10)
    .optional(),
});

export const createRxControlledSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("rx_controlled"),
  controlledCategory: rxControlledCategorySchema,
  continuousUse: z.boolean().default(false),
  copiesCount: z.union([z.literal(2), z.literal(3)]).optional(),
  guardianName: nonEmptyTrimmed("Nome do Responsável Legal", 200),
  guardianCpf: optionalNullableText(20),
  guardianRg: optionalNullableText(30),
  guardianAddress: optionalNullableText(300),
  guardianPhone: optionalNullableText(40),
  items: z
    .array(rxControlledItemSchema)
    .max(20, "Máximo de 20 itens por receita controlada.")
    .default([]),
  freeTextBody: optionalTrimmed("Texto livre da receita controlada", 12000),
  generalNotes: optionalTrimmed("Observações gerais", 8000),
  attachedGuidanceBlocks: z
    .array(attachedGuidanceBlockSchema)
    .max(10)
    .optional(),
});

const createLabOrderSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("lab_order"),
  clinicalIndication: optionalTrimmed("Indicação clínica", 1000),
  selectedExams: z
    .array(labOrderExamItemSchema)
    .max(40, "Máximo de 40 exames catalogados.")
    .default([]),
  customExams: z
    .array(nonEmptyTrimmed("Exame personalizado", 200))
    .max(30, "Máximo de 30 exames personalizados.")
    .default([]),
  postTrilostaneWindow: optionalTrimmed("Janela pós-trilostano", 160),
  prepBlocks: z.array(labOrderPrepBlockSchema).max(20).optional(),
  generalNotes: optionalTrimmed("Observações gerais", 2000),
});

const createReferralReportSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("referral_report"),
  reportMode: z
    .enum(["counter_referral", "specialist_referral"])
    .optional(),
  targetSpecialty: z
    .enum([
      "cardiology",
      "nephrology",
      "dermatology",
      "gastroenterology",
      "hospitalization",
      "other",
    ])
    .optional(),
  recipientClinicName: optionalTrimmed("Clínica destinatária", 200),
  recipientVetName: optionalTrimmed("Veterinário(a) destinatário(a)", 160),
  referralReason: nonEmptyTrimmed("Motivo da contra-referência", 2000),
  clinicalFindings: nonEmptyTrimmed("Achados clínicos", 4000),
  labSummary: nonEmptyTrimmed("Resumo laboratorial", 4000),
  currentDiagnosis: nonEmptyTrimmed("Diagnóstico atual", 1000),
  activeMedications: nonEmptyTrimmed("Medicações em vigor", 2000),
  clinicalAlerts: nonEmptyTrimmed("Alertas clínicos e anestésicos", 2000),
  reevaluationForecast: optionalTrimmed("Previsão de reavaliação", 500),
});

const createPaymentReceiptSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("payment_receipt"),
  payerName: nonEmptyTrimmed(
    "Nome do Responsável Legal pagador",
    200,
  ),
  payerCpf: optionalNullableText(20),
  petName: nonEmptyTrimmed("Nome do paciente", 120),
  items: z
    .array(paymentReceiptItemSchema)
    .min(1, "Informe ao menos 1 item discriminado no recibo.")
    .max(30, "Máximo de 30 itens por recibo."),
  totalAmountCents: centsSchema.optional(),
  amountInWords: optionalTrimmed("Valor por extenso", 400),
  paymentMethod: nonEmptyTrimmed("Forma de pagamento", 80),
  notes: optionalTrimmed("Observações do recibo", 1000),
});

export const consentTermKindSchema = z.enum(CONSENT_TERM_KINDS, {
  errorMap: () => ({ message: "Tipo de termo ou atestado CFMV inválido." }),
});

const createConsentTermSchema = z.object({
  ...commonDocumentMeta,
  docType: z.literal("consent_term"),
  termKind: consentTermKindSchema,
  serviceLocation: optionalTrimmed("Local de atendimento", 200),
  guardianName: nonEmptyTrimmed("Nome do Responsável Legal", 200),
  guardianCpf: optionalNullableText(20),
  guardianRg: optionalNullableText(30),
  guardianAddress: optionalNullableText(300),
  petAgeOrBirth: optionalNullableText(80),
  petCoatColor: optionalNullableText(100),
  petMicrochip: optionalNullableText(80),
  procedureDescription: nonEmptyTrimmed(
    "Descrição do procedimento / finalidade",
    3000,
  ),
  risksAndGuidance: optionalTrimmed("Riscos e orientações", 4000),
  declarationText: optionalTrimmed("Texto da declaração", 4000),
  observations: optionalTrimmed("Observações", 2000),
  includeWitnessLine: z.boolean().default(false),
  includeSecondCopy: z.boolean().default(true),
});

export const createDocumentSchema = z
  .discriminatedUnion("docType", [
    createRxSimpleSchema,
    createRxCompoundedSchema,
    createRxControlledSchema,
    createLabOrderSchema,
    createReferralReportSchema,
    createPaymentReceiptSchema,
    createConsentTermSchema,
  ])
  .superRefine((data, ctx) => {
    if (
      data.docType === "rx_simple" &&
      data.items.length === 0 &&
      !data.freeTextBody?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message:
          "Informe ao menos 1 medicamento estruturado ou preencha o texto livre da receita.",
      });
    }
    if (
      data.docType === "rx_controlled" &&
      data.items.length === 0 &&
      !data.freeTextBody?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message:
          "Informe ao menos 1 item controlado ou preencha o texto livre da receita.",
      });
    }
    if (
      data.docType === "lab_order" &&
      data.selectedExams.length === 0 &&
      data.customExams.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["selectedExams"],
        message: "Selecione ou informe ao menos 1 exame para emitir o pedido.",
      });
    }
  });

export const createReceiptFromEntrySchema = z.object({
  petId: uuidParamSchema.optional(),
  payerName: z
    .string()
    .trim()
    .min(2, "Nome do Responsável Legal pagador deve ter ao menos 2 caracteres.")
    .max(200, "Nome do Responsável Legal pagador deve ter no máximo 200 caracteres.")
    .optional(),
  payerCpf: optionalNullableText(20),
  paymentMethod: z
    .string()
    .trim()
    .min(2, "Forma de pagamento deve ter ao menos 2 caracteres.")
    .max(80, "Forma de pagamento deve ter no máximo 80 caracteres.")
    .optional(),
  consolidateAppointment: z.boolean().optional(),
  notes: optionalTrimmed("Observações", 1000),
});

export const documentTypeSchema = z.enum(
  [
    "rx_simple",
    "rx_compounded",
    "rx_controlled",
    "lab_order",
    "referral_report",
    "payment_receipt",
    "clinic_settlement_pdf",
    "consent_term",
  ],
  {
    errorMap: () => ({ message: "Tipo de documento inválido." }),
  },
);

const templateItemsJsonSchema = z.union([
  z.record(z.string(), z.unknown()),
  z.array(z.record(z.string(), z.unknown())),
]);

export const createTemplateSchema = z.object({
  title: z
    .string({ required_error: "Título do template é obrigatório." })
    .trim()
    .min(2, "Título deve ter ao menos 2 caracteres.")
    .max(160, "Título deve ter no máximo 160 caracteres."),
  docType: documentTypeSchema,
  conditionTag: optionalNullableText(80),
  itemsJson: templateItemsJsonSchema,
});

export const updateTemplateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Título deve ter ao menos 2 caracteres.")
      .max(160, "Título deve ter no máximo 160 caracteres.")
      .optional(),
    docType: documentTypeSchema.optional(),
    conditionTag: optionalNullableText(80),
    itemsJson: templateItemsJsonSchema.optional(),
  })
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar o template.",
  );

export const waTemplatesSchema = z.object({
  confirm: nonEmptyTrimmed("Template de confirmação", 2000),
  return_reminder: nonEmptyTrimmed("Template de lembrete de retorno", 2000),
  clinic_settlement: nonEmptyTrimmed("Template de repasse de clínica", 2000),
  document_share: nonEmptyTrimmed("Template de envio de documento", 2000),
  payment_receipt: nonEmptyTrimmed("Template de envio de recibo", 2000),
});

export const updateSettingsSchema = z.object({
  vetName: z
    .string({ required_error: "Nome da médica veterinária é obrigatório." })
    .trim()
    .min(2, "Nome deve ter ao menos 2 caracteres.")
    .max(160, "Nome deve ter no máximo 160 caracteres."),
  crmv: z
    .string({ required_error: "CRMV é obrigatório." })
    .trim()
    .min(3, "CRMV deve ter ao menos 3 caracteres.")
    .max(60, "CRMV deve ter no máximo 60 caracteres."),
  mapaRegistration: optionalNullableText(60),
  cpfCnpj: optionalNullableText(30),
  phone: z
    .string({ required_error: "Telefone é obrigatório." })
    .trim()
    .min(8, "Telefone inválido.")
    .max(40, "Telefone deve ter no máximo 40 caracteres."),
  email: z
    .string({ required_error: "E-mail é obrigatório." })
    .trim()
    .toLowerCase()
    .email("E-mail inválido.")
    .max(255, "E-mail deve ter no máximo 255 caracteres."),
  defaultReturnDays: z
    .number({
      required_error: "Prazo padrão de retorno é obrigatório.",
      invalid_type_error: "Prazo padrão de retorno deve ser inteiro.",
    })
    .int("Prazo padrão de retorno deve ser inteiro.")
    .min(1, "Prazo mínimo de retorno é 1 dia.")
    .max(365, "Prazo máximo de retorno é 365 dias."),
  waTemplatesJson: waTemplatesSchema,
  waAutomationJson: waAutomationConfigSchema.optional(),
});

const totpCodeSchema = z
  .string({ required_error: "Código 2FA é obrigatório." })
  .trim()
  .regex(/^\d{6}$/, "Código 2FA deve conter exatamente 6 dígitos numéricos.");

export const totpActionSchema = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("setup"),
    }),
    z.object({
      action: z.literal("enable"),
      code: totpCodeSchema,
    }),
    z.object({
      action: z.literal("disable"),
      password: z
        .string()
        .min(1, "Senha não pode ser vazia.")
        .max(200, "Senha excede o limite permitido.")
        .optional(),
      code: totpCodeSchema.optional(),
    }),
  ])
  .superRefine((data, ctx) => {
    if (data.action === "disable" && !data.password && !data.code) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["code"],
        message: "Informe a senha da conta ou o código 2FA para desativar o TOTP.",
      });
    }
  });
