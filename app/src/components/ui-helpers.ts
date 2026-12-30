import type { PetSex, PetSpecies } from "@/lib/api-types";

export const SUL_FLUMINENSE_CITIES = [
  "Volta Redonda",
  "Barra Mansa",
  "Resende",
  "Barra do Piraí",
  "Vassouras",
  "Miguel Pereira",
  "Piraí",
  "Pinheiral",
  "Porto Real",
  "Quatis",
  "Itatiaia",
] as const;

export const SPECIES_LABELS: Record<PetSpecies, string> = {
  dog: "Cão",
  cat: "Gato",
};

export const SEX_LABELS: Record<PetSex, string> = {
  female: "Fêmea",
  male: "Macho",
  unknown: "Não informado",
};

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown> | null;

  constructor(
    message: string,
    status: number,
    payload: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export async function apiFetch<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers,
  });

  const contentType = response.headers.get("content-type") ?? "";
  let parsed: unknown = null;

  if (contentType.includes("application/json")) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const payload =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;
    const message = extractErrorMessage(payload, response.status);
    throw new ApiError(message, response.status, payload);
  }

  return parsed as T;
}

function extractErrorMessage(
  payload: Record<string, unknown> | null,
  status: number,
): string {
  if (payload) {
    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error;
    }
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
  }

  if (status === 401) return "Sessão expirada ou credenciais inválidas.";
  if (status === 403) return "Acesso não autorizado.";
  if (status === 404) return "Registro não encontrado.";
  if (status === 429) {
    return "Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.";
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export function unwrapList<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) {
    return data as T[];
  }
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(record[key])) {
        return record[key] as T[];
      }
    }
    if (Array.isArray(record.items)) {
      return record.items as T[];
    }
    if (Array.isArray(record.data)) {
      return record.data as T[];
    }
  }
  return [];
}

export function unwrapItem<T>(data: unknown, keys: string[]): T {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const record = data as Record<string, unknown>;
    for (const key of keys) {
      const candidate = record[key];
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        return candidate as T;
      }
    }
    if (
      record.data &&
      typeof record.data === "object" &&
      !Array.isArray(record.data)
    ) {
      return record.data as T;
    }
  }
  return data as T;
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string,
): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;

  const normalized =
    digits.startsWith("55") && digits.length >= 12 ? digits : `55${digits}`;
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${normalized}${query}`;
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return "Não informado";
  const digits = phone.replace(/\D/g, "");
  const local =
    digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;

  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return phone;
}

export function calculatePetAge(birthDate: string | null | undefined): string {
  if (!birthDate) return "Idade não informada";
  const parsed = new Date(`${birthDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return "Idade não informada";

  const now = new Date();
  let years = now.getFullYear() - parsed.getFullYear();
  let months = now.getMonth() - parsed.getMonth();

  if (now.getDate() < parsed.getDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) return "Recém-nascido";
  if (years === 0 && months === 0) return "Menos de 1 mês";
  if (years === 0) return `${months} ${months === 1 ? "mês" : "meses"}`;
  if (months === 0) return `${years} ${years === 1 ? "ano" : "anos"}`;
  return `${years} ${years === 1 ? "ano" : "anos"} e ${months} ${months === 1 ? "mês" : "meses"}`;
}

export function formatDateBr(dateInput: string | null | undefined): string {
  if (!dateInput) return "Não informada";
  const clean = dateInput.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return dateInput;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
