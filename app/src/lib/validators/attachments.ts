import { z } from "zod";
import {
  optionalNullableDate,
  optionalNullableText,
} from "@/lib/validators/common";

export const petAttachmentCategorySchema = z.enum(
  ["imaging_report", "clinical_photo", "other"],
  {
    errorMap: () => ({
      message:
        "Categoria deve ser 'imaging_report', 'clinical_photo' ou 'other'.",
    }),
  },
);

export const createPetAttachmentMetaSchema = z.object({
  category: petAttachmentCategorySchema.default("other"),
  title: z
    .string({ required_error: "Título é obrigatório." })
    .trim()
    .min(2, "Título deve ter ao menos 2 caracteres.")
    .max(200, "Título deve ter no máximo 200 caracteres."),
  notes: optionalNullableText(1000),
  capturedAt: optionalNullableDate,
});

export type PetAttachmentCategoryInput = z.infer<
  typeof petAttachmentCategorySchema
>;
export type CreatePetAttachmentMetaInput = z.infer<
  typeof createPetAttachmentMetaSchema
>;
