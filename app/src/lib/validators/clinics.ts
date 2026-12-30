import { z } from "zod";
import { optionalNullableText } from "@/lib/validators/common";

export const createClinicSchema = z.object({
  name: z
    .string({ required_error: "Nome da clínica é obrigatório." })
    .trim()
    .min(2, "Nome da clínica deve ter ao menos 2 caracteres.")
    .max(160, "Nome da clínica deve ter no máximo 160 caracteres."),
  city: z
    .string({ required_error: "Cidade é obrigatória." })
    .trim()
    .min(2, "Cidade deve ter ao menos 2 caracteres.")
    .max(100, "Cidade deve ter no máximo 100 caracteres."),
  address: optionalNullableText(300),
  whatsapp: optionalNullableText(40),
  financeContact: optionalNullableText(160),
  defaultRoomFeeCents: z
    .number({
      required_error: "Taxa de sala é obrigatória.",
      invalid_type_error: "Taxa de sala deve ser um inteiro em centavos.",
    })
    .int("Taxa de sala deve ser um número inteiro em centavos.")
    .min(0, "Taxa de sala não pode ser negativa.")
    .max(100_000_000, "Taxa de sala excede o limite permitido."),
  notes: optionalNullableText(2000),
  isActive: z.boolean().optional(),
});

export const updateClinicSchema = createClinicSchema
  .partial()
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar.",
  );

export const clinicListQuerySchema = z.object({
  search: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t.slice(0, 120) : undefined;
    }),
  city: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t.slice(0, 100) : undefined;
    }),
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type CreateClinicInput = z.infer<typeof createClinicSchema>;
export type UpdateClinicInput = z.infer<typeof updateClinicSchema>;
