import type { ReferralSpecialty } from "./api-types";

export interface VetSmartPetExistingFields {
  size: string | null;
  temperament: string | null;
  chronicConditions: string | null;
  internalNotes: string | null;
}

export interface ParsedVetSmartDietNotesResult {
  changed: boolean;
  size: string | null;
  temperament: string | null;
  chronicConditions: string | null;
  internalNotes: string | null;
  dietNotes: string | null;
}

function appendUniqueLine(
  current: string | null,
  lineToAdd: string,
): string | null {
  const cleaned = lineToAdd.trim();
  if (!cleaned) {
    return current;
  }

  const lines = (current ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.includes(cleaned)) {
    return lines.length > 0 ? lines.join("\n") : null;
  }

  lines.push(cleaned);
  return lines.join("\n");
}

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function matchSpecialty(text: string): ReferralSpecialty | null {
  if (!text) return null;
  const normalized = normalizeForMatch(text);
  if (normalized.includes("cardio")) return "cardiology";
  if (normalized.includes("gastro")) return "gastroenterology";
  if (normalized.includes("dermato")) return "dermatology";
  if (normalized.includes("nefro")) return "nephrology";
  if (
    normalized.includes("interna") ||
    normalized.includes("urgenc") ||
    normalized.includes("emergenc")
  ) {
    return "hospitalization";
  }
  return null;
}

/**
 * Extrai metadados estruturados de `pets.diet_notes` migrados do VetSmart sem
 * descartar nenhuma linha desconhecida. Estritamente idempotente.
 */
export function parseVetSmartDietNotes(
  dietNotes: string | null,
  existing: VetSmartPetExistingFields,
): ParsedVetSmartDietNotesResult {
  if (!dietNotes?.trim()) {
    return {
      changed: false,
      size: existing.size,
      temperament: existing.temperament,
      chronicConditions: existing.chronicConditions,
      internalNotes: existing.internalNotes,
      dietNotes: dietNotes ?? null,
    };
  }

  let size = existing.size?.trim() || null;
  let temperament = existing.temperament?.trim() || null;
  let chronicConditions = existing.chronicConditions?.trim() || null;
  let internalNotes = existing.internalNotes?.trim() || null;
  const remainingDietLines: string[] = [];

  const rawLines = dietNotes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  for (const line of rawLines) {
    if (
      /^\[VetSmart ID:[^\]]*\]$/i.test(line) ||
      /^\[Registro VetSmart:[^\]]*\]$/i.test(line)
    ) {
      internalNotes = appendUniqueLine(internalNotes, line);
      continue;
    }

    const internalObsMatch = line.match(
      /^Observa[çc][õo]es Internas\s*:\s*(.*)$/i,
    );
    if (internalObsMatch) {
      const value = internalObsMatch[1].trim();
      if (value) {
        internalNotes = appendUniqueLine(internalNotes, value);
      }
      continue;
    }

    const otherInfoMatch = line.match(/^Outras Informa[çc][õo]es\s*:\s*(.*)$/i);
    if (otherInfoMatch) {
      const value = otherInfoMatch[1].trim();
      if (value) {
        internalNotes = appendUniqueLine(
          internalNotes,
          `Outras Informações: ${value}`,
        );
      }
      continue;
    }

    const sizeMatch = line.match(/^Porte\s*:\s*(.*)$/i);
    if (sizeMatch) {
      const value = sizeMatch[1].trim();
      if (value) {
        if (!size) {
          size = value;
        } else if (size.toLowerCase() !== value.toLowerCase()) {
          internalNotes = appendUniqueLine(internalNotes, `Porte: ${value}`);
        }
      }
      continue;
    }

    const temperamentMatch = line.match(/^Temperamento\s*:\s*(.*)$/i);
    if (temperamentMatch) {
      const value = temperamentMatch[1].trim();
      if (value) {
        if (!temperament) {
          temperament = value;
        } else if (temperament.toLowerCase() !== value.toLowerCase()) {
          internalNotes = appendUniqueLine(
            internalNotes,
            `Temperamento: ${value}`,
          );
        }
      }
      continue;
    }

    const chronicMatch = line.match(/^Doen[çc]as Cr[ôo]nicas\s*:\s*(.*)$/i);
    if (chronicMatch) {
      const value = chronicMatch[1].trim();
      if (value) {
        chronicConditions = appendUniqueLine(chronicConditions, value);
      }
      continue;
    }

    remainingDietLines.push(line);
  }

  const newDietNotes =
    remainingDietLines.length > 0 ? remainingDietLines.join("\n") : null;

  const changed =
    size !== (existing.size ?? null) ||
    temperament !== (existing.temperament ?? null) ||
    chronicConditions !== (existing.chronicConditions ?? null) ||
    internalNotes !== (existing.internalNotes ?? null) ||
    newDietNotes !== (dietNotes ?? null);

  return {
    changed,
    size,
    temperament,
    chronicConditions,
    internalNotes,
    dietNotes: newDietNotes,
  };
}

/**
 * Classifica a especialidade de encaminhamento veterinário a partir do título
 * (prioridade) e, em seguida, da justificativa clínica.
 */
export function classifyVetSmartReferralSpecialty(
  title: string,
  reason?: string | null,
): ReferralSpecialty {
  const fromTitle = matchSpecialty(title);
  if (fromTitle) return fromTitle;

  const fromReason = reason ? matchSpecialty(reason) : null;
  if (fromReason) return fromReason;

  return "other";
}
