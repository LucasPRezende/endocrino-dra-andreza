import { z } from "zod";
import {
  optionalNullableDate,
  optionalNullableText,
  optionalNullableUuid,
  uuidParamSchema,
} from "@/lib/validators/common";

function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yStr, mStr, dStr] = dateStr.split("-");
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string({ required_error: "Data é obrigatória." })
  .trim()
  .refine(isValidIsoDate, "Data inválida. Use o formato YYYY-MM-DD.");

export const timeHmSchema = z
  .string({ required_error: "Horário é obrigatório." })
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Horário inválido. Use o formato HH:mm.");

export const locationTypeSchema = z.enum(["clinic", "home"], {
  errorMap: () => ({ message: "Local de atendimento deve ser 'clinic' ou 'home'." }),
});

export const visitTypeSchema = z.enum(
  ["first_consult", "return_free", "return_paid", "glycemic_curve", "test_procedure"],
  {
    errorMap: () => ({ message: "Tipo de atendimento inválido." }),
  },
);

export const appointmentStatusSchema = z.enum(
  ["scheduled", "confirmed", "completed", "cancelled", "no_show"],
  {
    errorMap: () => ({ message: "Status do atendimento inválido." }),
  },
);

const centsSchema = z
  .number({
    invalid_type_error: "Valor monetário deve ser um inteiro em centavos.",
  })
  .int("Valor monetário deve ser um inteiro em centavos.")
  .min(0, "Valor monetário não pode ser negativo.")
  .max(100_000_000, "Valor monetário excede o limite permitido.");

const optionalNullableIntervalDays = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed === "") return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : Number.NaN;
    }
    return val;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      (Number.isInteger(val) && val >= 1 && val <= 730),
    "Intervalo de retorno deve ser um número inteiro entre 1 e 730 dias.",
  );

const isoDatetimeSchema = z
  .string({ required_error: "Data e horário são obrigatórios." })
  .trim()
  .datetime({
    offset: true,
    message: "Data/hora inválida. Use formato ISO 8601 com fuso horário.",
  });

export const createScheduleBlockSchema = z
  .object({
    blockDate: isoDateSchema,
    startTime: timeHmSchema,
    endTime: timeHmSchema,
    city: z
      .string({ required_error: "Cidade é obrigatória." })
      .trim()
      .min(2, "Cidade deve ter ao menos 2 caracteres.")
      .max(100, "Cidade deve ter no máximo 100 caracteres."),
    locationType: locationTypeSchema,
    clinicId: optionalNullableUuid,
    notes: optionalNullableText(2000),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: "Horário final deve ser posterior ao horário inicial.",
    path: ["endTime"],
  })
  .refine(
    (data) => data.locationType !== "clinic" || Boolean(data.clinicId),
    {
      message: "Selecione a clínica parceira para bloco em clínica.",
      path: ["clinicId"],
    },
  );

export const scheduleBlockListQuerySchema = z.object({
  date: isoDateSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  city: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t.slice(0, 100) : undefined;
    }),
});

export const createAppointmentSchema = z
  .object({
    petId: uuidParamSchema,
    locationType: locationTypeSchema,
    clinicId: optionalNullableUuid,
    city: z
      .string({ required_error: "Cidade é obrigatória." })
      .trim()
      .min(2, "Cidade deve ter ao menos 2 caracteres.")
      .max(100, "Cidade deve ter no máximo 100 caracteres."),
    addressOverride: optionalNullableText(300),
    scheduledAt: isoDatetimeSchema,
    durationMin: z
      .number({ invalid_type_error: "Duração deve ser um número inteiro." })
      .int("Duração deve ser um inteiro em minutos.")
      .min(15, "Duração mínima é de 15 minutos.")
      .max(480, "Duração máxima é de 480 minutos.")
      .default(60),
    visitType: visitTypeSchema,
    status: z.enum(["scheduled", "confirmed"]).optional(),
    nextReturnDate: optionalNullableDate,
    returnIntervalDays: optionalNullableIntervalDays,
    notes: optionalNullableText(2000),
    sendWhatsAppConfirmation: z.boolean().optional(),
  })
  .refine(
    (data) => data.locationType !== "clinic" || Boolean(data.clinicId),
    {
      message: "Selecione a clínica parceira para atendimento em clínica.",
      path: ["clinicId"],
    },
  );

export const updateAppointmentSchema = z
  .object({
    petId: uuidParamSchema.optional(),
    locationType: locationTypeSchema.optional(),
    clinicId: optionalNullableUuid,
    city: z
      .string()
      .trim()
      .min(2, "Cidade deve ter ao menos 2 caracteres.")
      .max(100, "Cidade deve ter no máximo 100 caracteres.")
      .optional(),
    addressOverride: optionalNullableText(300),
    scheduledAt: isoDatetimeSchema.optional(),
    durationMin: z
      .number({ invalid_type_error: "Duração deve ser um número inteiro." })
      .int("Duração deve ser um inteiro em minutos.")
      .min(15, "Duração mínima é de 15 minutos.")
      .max(480, "Duração máxima é de 480 minutos.")
      .optional(),
    visitType: visitTypeSchema.optional(),
    status: appointmentStatusSchema.optional(),
    nextReturnDate: optionalNullableDate,
    returnIntervalDays: optionalNullableIntervalDays,
    notes: optionalNullableText(2000),
  })
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar.",
  );

export const appointmentListQuerySchema = z.object({
  date: isoDateSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  status: appointmentStatusSchema.optional(),
  clinicId: uuidParamSchema.optional(),
  petId: uuidParamSchema.optional(),
  locationType: locationTypeSchema.optional(),
});

export const completeAppointmentSchema = z.object({
  consultAmountCents: centsSchema,
  paymentStatus: z.enum(["paid", "pending"], {
    errorMap: () => ({ message: "Status de pagamento deve ser 'paid' ou 'pending'." }),
  }),
  paymentMethod: optionalNullableText(80),
  roomFeeCents: centsSchema.optional(),
  waiveRoomFee: z.boolean().default(false),
  travelFeeCents: centsSchema.default(0),
  fuelCents: centsSchema.default(0),
  supplyCents: centsSchema.default(0),
  returnIntervalDays: optionalNullableIntervalDays,
  nextReturnDate: optionalNullableDate,
  notes: optionalNullableText(2000),
});

export const returnsDueQuerySchema = z.object({
  daysAhead: z
    .string()
    .optional()
    .transform((v) => {
      if (!v || v.trim() === "") return 14;
      const n = Number(v);
      return Number.isFinite(n) ? n : Number.NaN;
    })
    .refine(
      (n) => Number.isInteger(n) && n >= 1 && n <= 180,
      "daysAhead deve ser um inteiro entre 1 e 180.",
    ),
});
