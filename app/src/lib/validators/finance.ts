import { z } from "zod";
import {
  optionalNullableDate,
  optionalNullableText,
  optionalNullableUuid,
  uuidParamSchema,
} from "@/lib/validators/common";
import { isoDateSchema } from "@/lib/validators/schedule";

export const periodYmSchema = z
  .string({ required_error: "Período (YYYY-MM) é obrigatório." })
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Período inválido. Use o formato YYYY-MM.");

export const centsSchema = z
  .number({
    required_error: "Valor em centavos é obrigatório.",
    invalid_type_error: "Valor deve ser um número inteiro em centavos.",
  })
  .int("Valor deve ser um número inteiro em centavos.")
  .min(0, "Valor não pode ser negativo.")
  .max(100_000_000, "Valor excede o limite permitido.");

export const financeDirectionSchema = z.enum(["income", "expense"], {
  errorMap: () => ({ message: "Direção deve ser 'income' ou 'expense'." }),
});

export const financeCategorySchema = z.enum(
  [
    "consult",
    "travel_fee",
    "package",
    "room_fee",
    "fuel",
    "supply",
    "card_fee",
    "tax",
    "other",
  ],
  {
    errorMap: () => ({ message: "Categoria financeira inválida." }),
  },
);

export const financeStatusSchema = z.enum(["pending", "paid", "waived"], {
  errorMap: () => ({ message: "Status financeiro inválido." }),
});

export const settlementStatusSchema = z.enum(["open", "sent", "paid"], {
  errorMap: () => ({ message: "Status do repasse inválido." }),
});

const optionalNullableDatetime = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      z.string().datetime({ offset: true }).safeParse(val).success,
    "Data/hora de pagamento inválida (use ISO 8601).",
  );

export const financeEntriesQuerySchema = z.object({
  month: periodYmSchema.optional(),
  direction: financeDirectionSchema.optional(),
  category: financeCategorySchema.optional(),
  status: financeStatusSchema.optional(),
  clinicId: uuidParamSchema.optional(),
});

export const createFinancialEntrySchema = z.object({
  appointmentId: optionalNullableUuid,
  clinicId: optionalNullableUuid,
  direction: financeDirectionSchema,
  category: financeCategorySchema,
  description: z
    .string({ required_error: "Descrição é obrigatória." })
    .trim()
    .min(2, "Descrição deve ter ao menos 2 caracteres.")
    .max(300, "Descrição deve ter no máximo 300 caracteres."),
  amountCents: centsSchema,
  status: financeStatusSchema.default("pending"),
  competenceDate: isoDateSchema,
  dueDate: optionalNullableDate,
  paidAt: optionalNullableDatetime,
  paymentMethod: optionalNullableText(80),
});

export const updateFinancialEntrySchema = z
  .object({
    clinicId: optionalNullableUuid,
    direction: financeDirectionSchema.optional(),
    category: financeCategorySchema.optional(),
    description: z
      .string()
      .trim()
      .min(2, "Descrição deve ter ao menos 2 caracteres.")
      .max(300, "Descrição deve ter no máximo 300 caracteres.")
      .optional(),
    amountCents: centsSchema.optional(),
    status: financeStatusSchema.optional(),
    competenceDate: isoDateSchema.optional(),
    dueDate: optionalNullableDate,
    paidAt: optionalNullableDatetime,
    paymentMethod: optionalNullableText(80),
  })
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar.",
  );

export const settlementsQuerySchema = z.object({
  month: periodYmSchema.optional(),
});

export const createSettlementSchema = z.object({
  clinicId: uuidParamSchema,
  periodYm: periodYmSchema,
});

export const updateSettlementSchema = z.object({
  status: settlementStatusSchema,
});
