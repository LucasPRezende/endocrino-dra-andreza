import { z } from "zod";

export const uuidParamSchema = z.string().uuid("Identificador inválido.");

export function optionalNullableText(maxLength = 500) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    })
    .refine(
      (val) => val === undefined || val === null || val.length <= maxLength,
      `Texto deve ter no máximo ${maxLength} caracteres.`,
    );
}

export const optionalNullableEmail = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim().toLowerCase();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      z.string().email().max(255).safeParse(val).success,
    "E-mail inválido.",
  );

export const optionalNullableUuid = z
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
      z.string().uuid().safeParse(val).success,
    "Identificador UUID inválido.",
  );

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

export const optionalNullableDate = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) => val === undefined || val === null || isValidIsoDate(val),
    "Data inválida. Use o formato YYYY-MM-DD.",
  );
