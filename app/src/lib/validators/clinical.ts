import { z } from "zod";
import { MARKER_CODES } from "@/lib/clinical-domain";
import {
  optionalNullableDate,
  optionalNullableText,
  optionalNullableUuid,
} from "@/lib/validators/common";

export const markerCodeSchema = z.enum(MARKER_CODES, {
  errorMap: () => ({ message: "Código de marcador clínico inválido." }),
});

export const mcsStatusSchema = z.enum(
  ["normal", "mild_loss", "moderate_loss", "severe_loss"],
  {
    errorMap: () => ({
      message:
        "Escore de massa muscular deve ser normal, mild_loss, moderate_loss ou severe_loss.",
    }),
  },
);

export const anamnesisChecklistSchema = z.object({
  polyuria: z.boolean().default(false),
  polydipsia: z.boolean().default(false),
  polyphagia: z.boolean().default(false),
  hyporexia: z.boolean().default(false),
  lethargy: z.boolean().default(false),
  heatIntolerance: z.boolean().default(false),
  restlessness: z.boolean().default(false),
  weightChange: z.boolean().default(false),
  alopeciaOrSkin: z.boolean().default(false),
  vomitingOrDiarrhea: z.boolean().default(false),
  notes: z
    .string()
    .trim()
    .max(2000, "Observações da anamnese devem ter no máximo 2000 caracteres.")
    .optional(),
});

export const upsertClinicalNoteSchema = z.object({
  appointmentId: z.string().uuid("Atendimento inválido."),
  weightKg: z
    .union([
      z
        .number()
        .finite("Peso inválido.")
        .positive("Peso deve ser maior que zero.")
        .max(250, "Peso deve ser no máximo 250 kg."),
      z.null(),
    ])
    .optional(),
  bcs1To9: z
    .union([
      z
        .number()
        .int("ECC deve ser um número inteiro de 1 a 9.")
        .min(1, "ECC mínimo é 1.")
        .max(9, "ECC máximo é 9."),
      z.null(),
    ])
    .optional(),
  mcs: z.union([mcsStatusSchema, z.null()]).optional(),
  systolicBp: z
    .union([
      z
        .number()
        .int("PAS deve ser um número inteiro.")
        .min(20, "PAS mínima é 20 mmHg.")
        .max(350, "PAS máxima é 350 mmHg."),
      z.null(),
    ])
    .optional(),
  anamnesisJson: z.union([anamnesisChecklistSchema, z.null()]).optional(),
  physicalExamText: optionalNullableText(5000),
  diagnosisTags: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Tag diagnóstica não pode ser vazia.")
        .max(100, "Tag diagnóstica deve ter no máximo 100 caracteres."),
    )
    .max(20, "Máximo de 20 tags diagnósticas.")
    .optional()
    .default([]),
  assessmentText: optionalNullableText(5000),
  planText: optionalNullableText(5000),
});

export function parseBrasiliaDateTime(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map((v) => Number.parseInt(v, 10));
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      return null;
    }
    return new Date(`${trimmed}T12:00:00-03:00`);
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}:00-03:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}-03:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const optionalMeasuredAtSchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => val === undefined || parseBrasiliaDateTime(val) !== null,
    "Data/hora da medição inválida.",
  );

const requiredMeasuredAtSchema = z
  .string({ required_error: "Data/hora da medição é obrigatória." })
  .trim()
  .min(1, "Data/hora da medição é obrigatória.")
  .refine(
    (val) => parseBrasiliaDateTime(val) !== null,
    "Data/hora da medição inválida.",
  );

const markerMetaJsonSchema = z
  .record(z.unknown())
  .nullable()
  .optional()
  .refine((val) => {
    if (val === undefined || val === null) return true;
    return JSON.stringify(val).length <= 4000;
  }, "Metadados do marcador excedem o limite permitido.");

export const verifiedMarkerInputSchema = z.object({
  markerCode: markerCodeSchema,
  valueNumeric: z
    .number({ required_error: "Valor numérico é obrigatório." })
    .finite("Valor numérico inválido.")
    .min(0, "Valor do marcador não pode ser negativo.")
    .max(100000, "Valor do marcador fora da faixa permitida."),
  unit: z
    .string()
    .trim()
    .min(1, "Unidade do marcador não pode ser vazia.")
    .max(40, "Unidade deve ter no máximo 40 caracteres.")
    .optional(),
  measuredAt: optionalMeasuredAtSchema,
  metaJson: markerMetaJsonSchema,
});

export const createLabReportSchema = z.object({
  appointmentId: optionalNullableUuid,
  labName: optionalNullableText(200),
  examDate: optionalNullableDate,
  extractWithAi: z.boolean().optional().default(false),
  markers: z
    .array(verifiedMarkerInputSchema)
    .max(100, "Máximo de 100 marcadores por laudo.")
    .optional(),
});

export const verifyLabReportSchema = z.object({
  labName: optionalNullableText(200),
  examDate: optionalNullableDate,
  markers: z
    .array(verifiedMarkerInputSchema, {
      required_error: "Lista de marcadores revisados é obrigatória.",
    })
    .max(100, "Máximo de 100 marcadores por laudo."),
});

export const createMarkerPointSchema = z.object({
  markerCode: markerCodeSchema,
  valueNumeric: z
    .number({ required_error: "Valor numérico é obrigatório." })
    .finite("Valor numérico inválido.")
    .min(0, "Valor do marcador não pode ser negativo.")
    .max(100000, "Valor do marcador fora da faixa permitida."),
  unit: z
    .string()
    .trim()
    .min(1, "Unidade não pode ser vazia.")
    .max(40, "Unidade deve ter no máximo 40 caracteres.")
    .optional(),
  measuredAt: requiredMeasuredAtSchema,
  metaJson: markerMetaJsonSchema,
});

export const createMarkersBatchSchema = z.object({
  markers: z
    .array(createMarkerPointSchema, {
      required_error: "Informe ao menos uma medição.",
    })
    .min(1, "Informe ao menos uma medição.")
    .max(100, "Máximo de 100 medições por envio."),
  sessionMeta: z
    .object({
      sessionDate: optionalNullableDate,
      insulinType: optionalNullableText(120),
      insulinDoseUi: z
        .union([
          z
            .number()
            .finite("Dose de insulina inválida.")
            .min(0, "Dose de insulina não pode ser negativa.")
            .max(200, "Dose de insulina fora da faixa permitida."),
          z.null(),
        ])
        .optional(),
      feedingTime: optionalNullableText(40),
      notes: optionalNullableText(1000),
    })
    .optional(),
});

export type UpsertClinicalNoteInput = z.infer<typeof upsertClinicalNoteSchema>;
export type CreateLabReportInput = z.infer<typeof createLabReportSchema>;
export type VerifyLabReportInput = z.infer<typeof verifyLabReportSchema>;
export type CreateMarkersBatchInput = z.infer<typeof createMarkersBatchSchema>;
