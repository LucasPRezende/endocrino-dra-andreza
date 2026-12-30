import type { WaAutomationConfigDTO, WaRuleMode } from "@/lib/api-types";
import { calculateNextReturnDate } from "@/lib/finance-rules";

export const DEFAULT_WA_AUTOMATION_CONFIG: WaAutomationConfigDTO = {
  appointmentReminderMode: "auto",
  appointmentReminderHour: 9,
  returnReminderMode: "review_queue",
  returnReminderDaysAhead: 7,
  returnReminderHour: 10,
  quietHoursStart: 20,
  quietHoursEnd: 8,
  sendOnSundays: false,
  defaultSendOnSchedule: true,
};

const VALID_RULE_MODES = new Set<WaRuleMode>(["auto", "review_queue", "off"]);

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.trunc(value);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

/**
 * Mescla configuração salva em banco (`settings.wa_automation_json`) com defaults seguros.
 */
export function mergeWaAutomationConfig(raw: unknown): WaAutomationConfigDTO {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const appointmentReminderMode =
    typeof obj.appointmentReminderMode === "string" &&
    VALID_RULE_MODES.has(obj.appointmentReminderMode as WaRuleMode)
      ? (obj.appointmentReminderMode as WaRuleMode)
      : DEFAULT_WA_AUTOMATION_CONFIG.appointmentReminderMode;

  const returnReminderMode =
    typeof obj.returnReminderMode === "string" &&
    VALID_RULE_MODES.has(obj.returnReminderMode as WaRuleMode)
      ? (obj.returnReminderMode as WaRuleMode)
      : DEFAULT_WA_AUTOMATION_CONFIG.returnReminderMode;

  let quietHoursEnd = clampInt(
    obj.quietHoursEnd,
    0,
    22,
    DEFAULT_WA_AUTOMATION_CONFIG.quietHoursEnd,
  );
  let quietHoursStart = clampInt(
    obj.quietHoursStart,
    1,
    23,
    DEFAULT_WA_AUTOMATION_CONFIG.quietHoursStart,
  );

  if (quietHoursEnd >= quietHoursStart) {
    quietHoursEnd = DEFAULT_WA_AUTOMATION_CONFIG.quietHoursEnd;
    quietHoursStart = DEFAULT_WA_AUTOMATION_CONFIG.quietHoursStart;
  }

  return {
    appointmentReminderMode,
    appointmentReminderHour: clampInt(
      obj.appointmentReminderHour,
      0,
      23,
      DEFAULT_WA_AUTOMATION_CONFIG.appointmentReminderHour,
    ),
    returnReminderMode,
    returnReminderDaysAhead: clampInt(
      obj.returnReminderDaysAhead,
      1,
      60,
      DEFAULT_WA_AUTOMATION_CONFIG.returnReminderDaysAhead,
    ),
    returnReminderHour: clampInt(
      obj.returnReminderHour,
      0,
      23,
      DEFAULT_WA_AUTOMATION_CONFIG.returnReminderHour,
    ),
    quietHoursStart,
    quietHoursEnd,
    sendOnSundays:
      typeof obj.sendOnSundays === "boolean"
        ? obj.sendOnSundays
        : DEFAULT_WA_AUTOMATION_CONFIG.sendOnSundays,
    defaultSendOnSchedule:
      typeof obj.defaultSendOnSchedule === "boolean"
        ? obj.defaultSendOnSchedule
        : DEFAULT_WA_AUTOMATION_CONFIG.defaultSendOnSchedule,
  };
}

const INVALID_PHONE_PLACEHOLDER_RE =
  /n[aã]o informado|sem telefone|pendente|indispon[ií]vel|null|n\/a/i;

/**
 * Normaliza telefone brasileiro para o formato exigido pela Evolution API (apenas dígitos, com DDI 55).
 * Retorna `null` se for placeholder conhecido ou inválido (< 10 ou > 15 dígitos).
 */
export function normalizeBrazilPhoneForEvolution(
  phone: string | null | undefined,
): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed || INVALID_PHONE_PLACEHOLDER_RE.test(trimmed)) {
    return null;
  }

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  // Remove zero inicial de discagem interurbana (ex.: 024999999999 -> 24999999999)
  if (digits.startsWith("0") && digits.length >= 11) {
    digits = digits.replace(/^0+/, "");
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  // Rejeita sequências obviamente fictícias (todos dígitos iguais)
  if (/^(\d)\1+$/.test(digits)) {
    return null;
  }

  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  return digits;
}

export interface BrasiliaDateParts {
  dateYmd: string;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0 = domingo ... 6 = sábado
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function getBrasiliaNowParts(now: Date = new Date()): BrasiliaDateParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const map = new Map<string, string>();
  for (const part of parts) {
    map.set(part.type, part.value);
  }

  const year = map.get("year") ?? "1970";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const rawHour = Number.parseInt(map.get("hour") ?? "0", 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number.parseInt(map.get("minute") ?? "0", 10);
  const weekdayStr = (map.get("weekday") ?? "sun").slice(0, 3).toLowerCase();
  const dayOfWeek = WEEKDAY_MAP[weekdayStr] ?? 0;

  return {
    dateYmd: `${year}-${month}-${day}`,
    hour,
    minute,
    dayOfWeek,
  };
}

/**
 * Verifica se o horário atual em Brasília está dentro da janela segura de envios automáticos.
 * `quietHoursEnd` = início permitido (ex.: 8h), `quietHoursStart` = fim permitido (ex.: 20h).
 */
export function isWithinAllowedSendWindow(
  config: WaAutomationConfigDTO,
  now: Date = new Date(),
): { allowed: boolean; reason?: string } {
  const { hour, dayOfWeek } = getBrasiliaNowParts(now);

  if (!config.sendOnSundays && dayOfWeek === 0) {
    return {
      allowed: false,
      reason: "Envios automáticos pausados aos domingos.",
    };
  }

  if (hour < config.quietHoursEnd || hour >= config.quietHoursStart) {
    const startLabel = String(config.quietHoursEnd).padStart(2, "0");
    const endLabel = String(config.quietHoursStart).padStart(2, "0");
    return {
      allowed: false,
      reason: `Fora da janela segura de envio (${startLabel}h às ${endLabel}h, horário de Brasília).`,
    };
  }

  return { allowed: true };
}

export function buildAppointmentReminderDedupeKey(
  appointmentId: string,
  appointmentDateYmd: string,
): string {
  return `appt_d1:${appointmentId}:${appointmentDateYmd}`;
}

export function buildReturnReminderDedupeKey(
  appointmentId: string,
  nextReturnDateYmd: string,
): string {
  return `ret_due:${appointmentId}:${nextReturnDateYmd}`;
}

/**
 * Trava de histórico: retorna true somente se a data de retorno estiver entre hoje e hoje + daysAhead.
 * Nunca dispara automação para retornos antigos/atrasados legados.
 */
export function isReturnDateEligibleForAutomation(
  nextReturnDateYmd: string,
  todayYmd: string,
  daysAhead: number,
): boolean {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(nextReturnDateYmd) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(todayYmd)
  ) {
    return false;
  }
  const safeDays = Math.max(1, Math.min(60, Math.trunc(daysAhead)));
  const maxYmd = calculateNextReturnDate(todayYmd, safeDays);
  return nextReturnDateYmd >= todayYmd && nextReturnDateYmd <= maxYmd;
}

/**
 * Normaliza nome de arquivo PDF para ASCII seguro (ex.: "RX-2026-0001.pdf").
 */
export function sanitizePdfFilename(base: string): string {
  const withoutExt = base.trim().replace(/\.pdf$/i, "");
  const ascii = withoutExt
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);

  return `${ascii || "documento"}.pdf`;
}

export function formatScheduledAtBrasiliaParts(scheduledAtIso: string): {
  dateBr: string;
  timeBr: string;
  dateYmd: string;
} {
  const date = new Date(scheduledAtIso);
  if (Number.isNaN(date.getTime())) {
    return { dateBr: scheduledAtIso, timeBr: "", dateYmd: "" };
  }

  const parts = getBrasiliaNowParts(date);
  const [y, m, d] = parts.dateYmd.split("-");
  return {
    dateBr: `${d}/${m}/${y}`,
    timeBr: `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`,
    dateYmd: parts.dateYmd,
  };
}
