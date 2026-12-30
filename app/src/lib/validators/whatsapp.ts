import { z } from "zod";
import { uuidParamSchema } from "@/lib/validators/common";

export const waRuleModeSchema = z.enum(["auto", "review_queue", "off"], {
  errorMap: () => ({
    message: "Modo da régua deve ser 'auto', 'review_queue' ou 'off'.",
  }),
});

export const waAutomationConfigSchema = z
  .object({
    appointmentReminderMode: waRuleModeSchema,
    appointmentReminderHour: z.number().int().min(0).max(23),
    returnReminderMode: waRuleModeSchema,
    returnReminderDaysAhead: z.number().int().min(1).max(60),
    returnReminderHour: z.number().int().min(0).max(23),
    quietHoursStart: z.number().int().min(1).max(23),
    quietHoursEnd: z.number().int().min(0).max(22),
    sendOnSundays: z.boolean(),
    defaultSendOnSchedule: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.quietHoursEnd >= data.quietHoursStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quietHoursEnd"],
        message:
          "O início da janela segura deve ser anterior ao horário limite de envio.",
      });
    }
  });

const optionalMessageText = z
  .string()
  .trim()
  .max(4000, "Mensagem deve ter no máximo 4000 caracteres.")
  .optional();

const optionalPhone = z
  .string()
  .trim()
  .min(8, "Telefone inválido.")
  .max(40, "Telefone deve ter no máximo 40 caracteres.")
  .optional();

export const sendWhatsappSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("appointment_confirm"),
    appointmentId: uuidParamSchema,
    customMessage: optionalMessageText,
  }),
  z.object({
    type: z.literal("return_reminder"),
    appointmentId: uuidParamSchema,
    customMessage: optionalMessageText,
  }),
  z.object({
    type: z.literal("document_pdf"),
    documentId: uuidParamSchema,
    recipientTarget: z.enum(["guardian", "clinic"]).default("guardian"),
    customPhone: optionalPhone,
    customMessage: optionalMessageText,
  }),
  z.object({
    type: z.literal("payment_receipt_pdf"),
    documentId: uuidParamSchema,
    customMessage: optionalMessageText,
  }),
  z.object({
    type: z.literal("clinic_settlement_pdf"),
    settlementId: uuidParamSchema,
    customMessage: optionalMessageText,
  }),
]);

export const testWhatsappSchema = z.object({
  phone: optionalPhone,
  message: z
    .string()
    .trim()
    .max(500, "Mensagem de teste deve ter no máximo 500 caracteres.")
    .optional(),
});

export const approveWhatsappMessageSchema = z.object({
  bodyText: optionalMessageText,
});

export const whatsappMessageKindSchema = z.enum([
  "appointment_scheduled",
  "appointment_reminder",
  "return_reminder",
  "document_share",
  "payment_receipt",
  "clinic_settlement",
  "manual_test",
]);

export const whatsappMessageStatusSchema = z.enum([
  "pending_review",
  "queued",
  "sent",
  "failed",
  "cancelled",
  "skipped",
]);

export const listWhatsappMessagesQuerySchema = z.object({
  status: whatsappMessageStatusSchema.optional(),
  kind: whatsappMessageKindSchema.optional(),
  limit: z
    .string()
    .optional()
    .transform((v) => {
      if (!v || v.trim() === "") return 30;
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? n : Number.NaN;
    })
    .refine(
      (n) => Number.isInteger(n) && n >= 1 && n <= 100,
      "limit deve ser um número inteiro entre 1 e 100.",
    ),
});
