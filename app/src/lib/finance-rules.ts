import type {
  DreSummaryDTO,
  FinanceCategory,
  FinanceDirection,
  FinanceStatus,
  LocationType,
  VisitType,
} from "@/lib/api-types";

const BRASILIA_TZ = "America/Sao_Paulo";
const BRASILIA_OFFSET = "-03:00";

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  first_consult: "Primeira consulta endocrinológica",
  return_free: "Retorno gratuito",
  return_paid: "Retorno",
  glycemic_curve: "Curva glicêmica",
  test_procedure: "Teste / procedimento endócrino",
};

function assertNonNegativeSafeInt(value: number, fieldName: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(
      `${fieldName} deve ser um número inteiro não negativo em centavos.`,
    );
  }
  return value;
}

function parseYmdParts(ymd: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!match) {
    throw new Error(`Data inválida (esperado YYYY-MM-DD): "${ymd}"`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Data calendário inválida: "${ymd}"`);
  }
  return { year, month, day };
}

function formatUtcDateYmd(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Retorna a data no fuso America/Sao_Paulo no formato YYYY-MM-DD.
 */
export function getBrasiliaDateYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BRASILIA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Não foi possível formatar a data no fuso America/Sao_Paulo.");
  }

  return `${year}-${month}-${day}`;
}

/**
 * Retorna o ano-mês atual no fuso America/Sao_Paulo (YYYY-MM).
 */
export function getCurrentBrasiliaYm(date: Date = new Date()): string {
  return getBrasiliaDateYmd(date).slice(0, 7);
}

/**
 * Retorna o intervalo de datas YYYY-MM-DD e instantes UTC correspondentes a um mês em Brasília.
 */
export function getBrasiliaMonthRange(periodYm: string): {
  startYmd: string;
  endYmd: string;
  startAt: Date;
  endAtExclusive: Date;
} {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodYm.trim());
  if (!match) {
    throw new Error(`Período inválido (esperado YYYY-MM): "${periodYm}"`);
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const mm = String(month).padStart(2, "0");
  const startYmd = `${year}-${mm}-01`;
  const endYmd = `${year}-${mm}-${String(lastDay).padStart(2, "0")}`;

  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonthNum = month === 12 ? 1 : month + 1;
  const nextMonthStartYmd = `${nextMonthYear}-${String(nextMonthNum).padStart(2, "0")}-01`;

  return {
    startYmd,
    endYmd,
    startAt: new Date(`${startYmd}T00:00:00${BRASILIA_OFFSET}`),
    endAtExclusive: new Date(`${nextMonthStartYmd}T00:00:00${BRASILIA_OFFSET}`),
  };
}

/**
 * Retorna os limites UTC [início, fim exclusivo) para um dia YYYY-MM-DD em Brasília.
 */
export function getBrasiliaDayRange(ymd: string): {
  startAt: Date;
  endAtExclusive: Date;
} {
  const { year, month, day } = parseYmdParts(ymd);
  const normalizedStart = formatUtcDateYmd(new Date(Date.UTC(year, month - 1, day)));
  const nextDay = formatUtcDateYmd(new Date(Date.UTC(year, month - 1, day + 1)));
  return {
    startAt: new Date(`${normalizedStart}T00:00:00${BRASILIA_OFFSET}`),
    endAtExclusive: new Date(`${nextDay}T00:00:00${BRASILIA_OFFSET}`),
  };
}

/**
 * Soma intervalDays em UTC a partir de baseDateIso e retorna YYYY-MM-DD.
 */
export function calculateNextReturnDate(
  baseDateIso: string,
  intervalDays: number,
): string {
  if (!Number.isSafeInteger(intervalDays) || intervalDays < 0) {
    throw new Error("Intervalo de retorno deve ser um inteiro não negativo.");
  }

  let year: number;
  let month: number;
  let day: number;

  if (/^\d{4}-\d{2}-\d{2}$/.test(baseDateIso.trim())) {
    const parsed = parseYmdParts(baseDateIso);
    year = parsed.year;
    month = parsed.month;
    day = parsed.day;
  } else {
    const parsed = new Date(baseDateIso);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Data base inválida para cálculo de retorno: "${baseDateIso}"`);
    }
    year = parsed.getUTCFullYear();
    month = parsed.getUTCMonth() + 1;
    day = parsed.getUTCDate();
  }

  const target = new Date(Date.UTC(year, month - 1, day + intervalDays));
  return formatUtcDateYmd(target);
}

/**
 * Calcula a diferença em dias inteiros (targetYmd - baseYmd) em calendário UTC.
 */
export function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const target = parseYmdParts(targetYmd);
  const base = parseYmdParts(baseYmd);
  const targetMs = Date.UTC(target.year, target.month - 1, target.day);
  const baseMs = Date.UTC(base.year, base.month - 1, base.day);
  return Math.round((targetMs - baseMs) / 86_400_000);
}

export interface BuildCompletionEntriesInput {
  appointmentId: string;
  petName: string;
  tutorName: string;
  visitType: VisitType;
  locationType: LocationType;
  clinicId: string | null;
  clinicName: string | null;
  competenceDate: string;
  consultAmountCents: number;
  paymentStatus: "paid" | "pending";
  paymentMethod: string | null;
  paidAt: Date | null;
  roomFeeCents: number;
  waiveRoomFee: boolean;
  travelFeeCents: number;
  fuelCents: number;
  supplyCents: number;
}

export interface PlannedFinancialEntry {
  appointmentId: string;
  clinicId: string | null;
  direction: FinanceDirection;
  category: FinanceCategory;
  description: string;
  amountCents: number;
  status: FinanceStatus;
  competenceDate: string;
  dueDate: string | null;
  paidAt: Date | null;
  paymentMethod: string | null;
}

/**
 * Gera os lançamentos financeiros determinísticos da conclusão de um atendimento.
 * Regra de domínio: taxa de sala em clínica parceira é independente do valor cobrado do tutor.
 */
export function buildCompletionFinancialEntries(
  input: BuildCompletionEntriesInput,
): PlannedFinancialEntry[] {
  const consultAmountCents = assertNonNegativeSafeInt(
    input.consultAmountCents,
    "consultAmountCents",
  );
  const roomFeeCents = assertNonNegativeSafeInt(input.roomFeeCents, "roomFeeCents");
  const travelFeeCents = assertNonNegativeSafeInt(
    input.travelFeeCents,
    "travelFeeCents",
  );
  const fuelCents = assertNonNegativeSafeInt(input.fuelCents, "fuelCents");
  const supplyCents = assertNonNegativeSafeInt(input.supplyCents, "supplyCents");

  parseYmdParts(input.competenceDate);

  const entries: PlannedFinancialEntry[] = [];
  const effectivePaidAt =
    input.paymentStatus === "paid" ? (input.paidAt ?? new Date()) : null;
  const effectiveMethod =
    input.paymentStatus === "paid" ? (input.paymentMethod ?? null) : null;

  if (consultAmountCents > 0) {
    const visitLabel = VISIT_TYPE_LABELS[input.visitType];
    entries.push({
      appointmentId: input.appointmentId,
      clinicId: input.locationType === "clinic" ? input.clinicId : null,
      direction: "income",
      category: "consult",
      description: `${visitLabel} — ${input.petName} (${input.tutorName})`,
      amountCents: consultAmountCents,
      status: input.paymentStatus,
      competenceDate: input.competenceDate,
      dueDate: input.paymentStatus === "pending" ? input.competenceDate : null,
      paidAt: effectivePaidAt,
      paymentMethod: effectiveMethod,
    });
  }

  if (input.locationType === "clinic" && input.clinicId) {
    const clinicLabel = input.clinicName ?? "Clínica parceira";

    if (input.waiveRoomFee) {
      entries.push({
        appointmentId: input.appointmentId,
        clinicId: input.clinicId,
        direction: "expense",
        category: "room_fee",
        description: `Taxa de sala isenta — ${clinicLabel} · ${input.petName} (${input.tutorName})`,
        amountCents: 0,
        status: "waived",
        competenceDate: input.competenceDate,
        dueDate: null,
        paidAt: null,
        paymentMethod: null,
      });
    } else if (roomFeeCents > 0) {
      // Lançada mesmo quando visitType === "return_free" e consultAmountCents === 0.
      entries.push({
        appointmentId: input.appointmentId,
        clinicId: input.clinicId,
        direction: "expense",
        category: "room_fee",
        description: `Taxa de sala — ${clinicLabel} · ${input.petName} (${input.tutorName})`,
        amountCents: roomFeeCents,
        status: "pending",
        competenceDate: input.competenceDate,
        dueDate: null,
        paidAt: null,
        paymentMethod: null,
      });
    }
  }

  if (input.locationType === "home") {
    if (travelFeeCents > 0) {
      entries.push({
        appointmentId: input.appointmentId,
        clinicId: null,
        direction: "income",
        category: "travel_fee",
        description: `Taxa de deslocamento domiciliar — ${input.petName} (${input.tutorName})`,
        amountCents: travelFeeCents,
        status: input.paymentStatus,
        competenceDate: input.competenceDate,
        dueDate: input.paymentStatus === "pending" ? input.competenceDate : null,
        paidAt: effectivePaidAt,
        paymentMethod: effectiveMethod,
      });
    }

    if (fuelCents > 0) {
      entries.push({
        appointmentId: input.appointmentId,
        clinicId: null,
        direction: "expense",
        category: "fuel",
        description: `Combustível (atendimento domiciliar) — ${input.petName} (${input.tutorName})`,
        amountCents: fuelCents,
        status: "paid",
        competenceDate: input.competenceDate,
        dueDate: null,
        paidAt: input.paidAt ?? new Date(),
        paymentMethod: null,
      });
    }

    if (supplyCents > 0) {
      entries.push({
        appointmentId: input.appointmentId,
        clinicId: null,
        direction: "expense",
        category: "supply",
        description: `Insumos clínicos (atendimento domiciliar) — ${input.petName} (${input.tutorName})`,
        amountCents: supplyCents,
        status: "paid",
        competenceDate: input.competenceDate,
        dueDate: null,
        paidAt: input.paidAt ?? new Date(),
        paymentMethod: null,
      });
    }
  }

  return entries;
}

export interface DreEntryInput {
  direction: FinanceDirection;
  category: FinanceCategory;
  amountCents: number;
  status: FinanceStatus;
}

/**
 * Calcula o resumo DRE mensal exclusivamente em centavos inteiros,
 * ignorando lançamentos com status === "waived".
 */
export function calculateDreSummary(
  periodYm: string,
  entries: ReadonlyArray<DreEntryInput>,
): DreSummaryDTO {
  let grossRevenueCents = 0;
  let receivedRevenueCents = 0;
  let pendingRevenueCents = 0;
  let roomFeesCents = 0;
  let operationalCostsCents = 0;
  let totalExpensesCents = 0;
  let paidExpensesCents = 0;
  let pendingExpensesCents = 0;

  for (const entry of entries) {
    if (entry.status === "waived") {
      continue;
    }

    const amount = assertNonNegativeSafeInt(entry.amountCents, "amountCents");

    if (entry.direction === "income") {
      grossRevenueCents += amount;
      if (entry.status === "paid") {
        receivedRevenueCents += amount;
      } else {
        pendingRevenueCents += amount;
      }
    } else {
      totalExpensesCents += amount;
      if (entry.category === "room_fee") {
        roomFeesCents += amount;
      } else {
        operationalCostsCents += amount;
      }

      if (entry.status === "paid") {
        paidExpensesCents += amount;
      } else {
        pendingExpensesCents += amount;
      }
    }
  }

  return {
    periodYm,
    grossRevenueCents,
    receivedRevenueCents,
    pendingRevenueCents,
    roomFeesCents,
    operationalCostsCents,
    totalExpensesCents,
    paidExpensesCents,
    pendingExpensesCents,
    netProfitCents: grossRevenueCents - totalExpensesCents,
    cashNetProfitCents: receivedRevenueCents - paidExpensesCents,
  };
}
