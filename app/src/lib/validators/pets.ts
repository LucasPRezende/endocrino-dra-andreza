import { z } from "zod";
import {
  optionalNullableDate,
  optionalNullableText,
  optionalNullableUuid,
} from "@/lib/validators/common";

const petSpeciesSchema = z.enum(["dog", "cat"], {
  errorMap: () => ({ message: "Espécie deve ser 'dog' ou 'cat'." }),
});

const petSexSchema = z.enum(["male", "female", "unknown"], {
  errorMap: () => ({
    message: "Sexo deve ser 'male', 'female' ou 'unknown'.",
  }),
});

const basePetShape = {
  tutorId: z.string().uuid("Responsável legal inválido."),
  name: z
    .string({ required_error: "Nome do pet é obrigatório." })
    .trim()
    .min(1, "Nome do pet é obrigatório.")
    .max(120, "Nome do pet deve ter no máximo 120 caracteres."),
  species: petSpeciesSchema,
  sex: petSexSchema,
  neutered: z.boolean(),
  birthDate: optionalNullableDate,
  deceasedAt: optionalNullableDate,
  referringClinicId: optionalNullableUuid,
  referringVetName: optionalNullableText(160),
  referringVetPhone: optionalNullableText(40),
  breed: optionalNullableText(120),
  microchip: optionalNullableText(80),
  coatColor: optionalNullableText(120),
  dietNotes: optionalNullableText(2000),
  allergies: optionalNullableText(2000),
  chronicConditions: optionalNullableText(2000),
  internalNotes: optionalNullableText(4000),
  size: optionalNullableText(60),
  temperament: optionalNullableText(80),
  healthPlanName: optionalNullableText(120),
  healthPlanNumber: optionalNullableText(80),
};

export const createPetSchema = z.object({
  ...basePetShape,
  sex: petSexSchema.default("unknown"),
  neutered: z.boolean().default(false),
});

export const updatePetSchema = z
  .object({
    ...basePetShape,
    syncPastUnassignedAppointments: z.boolean().optional(),
  })
  .partial()
  .refine(
    (obj) =>
      Object.keys(obj).some((k) => k !== "syncPastUnassignedAppointments"),
    "Informe ao menos um campo para atualizar.",
  );

export const bulkAssignClinicSchema = z.object({
  petIds: z
    .array(z.string().uuid("ID de paciente inválido."))
    .min(1, "Selecione ao menos um paciente.")
    .max(200, "Máximo de 200 pacientes por operação."),
  referringClinicId: optionalNullableUuid.transform((v) => v ?? null),
  syncPastUnassignedAppointments: z.boolean().default(false),
});

export type BulkAssignClinicInput = z.infer<typeof bulkAssignClinicSchema>;

export const petListQuerySchema = z.object({
  search: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t ? t.slice(0, 120) : undefined;
    }),
  tutorId: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t || undefined;
    })
    .refine(
      (v) => v === undefined || z.string().uuid().safeParse(v).success,
      "tutorId inválido.",
    ),
  clinicId: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t || undefined;
    })
    .refine(
      (v) =>
        v === undefined ||
        v === "unassigned" ||
        z.string().uuid().safeParse(v).success,
      "clinicId inválido.",
    ),
  species: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t || undefined;
    })
    .refine(
      (v) => v === undefined || v === "dog" || v === "cat",
      "species deve ser 'dog' ou 'cat'.",
    ),
  status: z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t || undefined;
    })
    .pipe(
      z
        .enum(["active", "deceased", "all"], {
          errorMap: () => ({
            message: "status deve ser 'active', 'deceased' ou 'all'.",
          }),
        })
        .default("active"),
    ),
});

export type CreatePetInput = z.infer<typeof createPetSchema>;
export type UpdatePetInput = z.infer<typeof updatePetSchema>;
