import { z } from "zod";
import {
  optionalNullableDate,
  optionalNullableEmail,
  optionalNullableText,
} from "@/lib/validators/common";

export const createTutorSchema = z.object({
  name: z
    .string({ required_error: "Nome do responsável legal é obrigatório." })
    .trim()
    .min(2, "Nome do responsável legal deve ter ao menos 2 caracteres.")
    .max(160, "Nome do responsável legal deve ter no máximo 160 caracteres."),
  phone: z
    .string({ required_error: "Telefone/WhatsApp é obrigatório." })
    .trim()
    .min(8, "Telefone/WhatsApp deve ter ao menos 8 caracteres.")
    .max(40, "Telefone/WhatsApp deve ter no máximo 40 caracteres."),
  cpf: optionalNullableText(20),
  rg: optionalNullableText(30),
  birthDate: optionalNullableDate,
  email: optionalNullableEmail,
  city: optionalNullableText(100),
  address: optionalNullableText(300),
  notes: optionalNullableText(2000),
  waOptOut: z.boolean().optional(),
});

export const updateTutorSchema = createTutorSchema
  .partial()
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar.",
  );

export const tutorListQuerySchema = z.object({
  search: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t.slice(0, 120) : undefined;
    }),
});

export type CreateTutorInput = z.infer<typeof createTutorSchema>;
export type UpdateTutorInput = z.infer<typeof updateTutorSchema>;
