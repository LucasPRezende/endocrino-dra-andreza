import { z } from "zod";
import { optionalNullableText } from "@/lib/validators/common";

const guidanceBlockBaseShape = {
  title: z
    .string({ required_error: "Título do bloco de orientação é obrigatório." })
    .trim()
    .min(2, "Título deve ter ao menos 2 caracteres.")
    .max(200, "Título deve ter no máximo 200 caracteres."),
  categoryTag: optionalNullableText(80),
  bodyText: z
    .string({ required_error: "Texto do bloco de orientação é obrigatório." })
    .trim()
    .min(5, "Texto deve ter ao menos 5 caracteres.")
    .max(8000, "Texto deve ter no máximo 8000 caracteres."),
  isDefault: z.boolean().optional(),
};

export const createGuidanceBlockSchema = z.object({
  ...guidanceBlockBaseShape,
  isDefault: z.boolean().optional().default(false),
});

export const updateGuidanceBlockSchema = z
  .object(guidanceBlockBaseShape)
  .partial()
  .refine(
    (obj) => Object.keys(obj).length > 0,
    "Informe ao menos um campo para atualizar o bloco de orientação.",
  );

export type CreateGuidanceBlockInput = z.infer<typeof createGuidanceBlockSchema>;
export type UpdateGuidanceBlockInput = z.infer<typeof updateGuidanceBlockSchema>;
