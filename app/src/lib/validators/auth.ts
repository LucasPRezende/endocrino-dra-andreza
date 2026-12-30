import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ required_error: "E-mail é obrigatório." })
    .trim()
    .email("E-mail inválido.")
    .max(255, "E-mail muito longo.")
    .transform((val) => val.toLowerCase()),
  password: z
    .string({ required_error: "Senha é obrigatória." })
    .min(1, "Senha é obrigatória.")
    .max(512, "Senha muito longa."),
  totpCode: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) return undefined;
      const cleaned = val.replace(/\s+/g, "");
      return cleaned === "" ? undefined : cleaned;
    })
    .refine(
      (val) => val === undefined || /^\d{6}$/.test(val),
      "Código 2FA deve conter exatamente 6 dígitos numéricos.",
    ),
});

export type LoginInput = z.infer<typeof loginSchema>;
