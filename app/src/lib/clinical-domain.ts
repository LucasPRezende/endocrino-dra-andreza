import type {
  AnamnesisChecklistDTO,
  GlycemicCurvePointDTO,
  GlycemicCurveSessionDTO,
  LabMarkerDTO,
  MarkerCategory,
  MarkerCode,
  PetSpecies,
} from "@/lib/api-types";
import { getBrasiliaDateYmd } from "@/lib/finance-rules";

const BRASILIA_TZ = "America/Sao_Paulo";

export const MARKER_CODES = [
  "GLUCOSE",
  "FRUCTOSAMINE",
  "T4_TOTAL",
  "T4_FREE",
  "TSH",
  "CORTISOL_BASAL",
  "CORTISOL_4H",
  "CORTISOL_8H",
  "CORTISOL_POST_ACTH",
  "CHOLESTEROL",
  "TRIGLYCERIDES",
  "ALP",
  "ALT",
  "CREATININE",
  "SDMA",
  "SYSTOLIC_BP",
  "WEIGHT",
] as const satisfies readonly MarkerCode[];

const MARKER_CODE_SET = new Set<string>(MARKER_CODES);

export function isMarkerCode(value: string): value is MarkerCode {
  return MARKER_CODE_SET.has(value);
}

export interface MarkerDefinition {
  code: MarkerCode;
  label: string;
  unit: string;
  category: MarkerCategory;
  referenceHint: string;
}

export const MARKER_DEFINITIONS: readonly MarkerDefinition[] = [
  {
    code: "GLUCOSE",
    label: "Glicemia",
    unit: "mg/dL",
    category: "metabolic",
    referenceHint: "Alvo usual na curva diabética: 100–250 mg/dL",
  },
  {
    code: "FRUCTOSAMINE",
    label: "Frutosamina",
    unit: "µmol/L",
    category: "metabolic",
    referenceHint: "Bom controle diabético: ~300–400 µmol/L (conforme laboratório)",
  },
  {
    code: "CHOLESTEROL",
    label: "Colesterol Total",
    unit: "mg/dL",
    category: "metabolic",
    referenceHint: "Avaliar dislipidemia associada a hipotireoidismo, HAC ou diabetes",
  },
  {
    code: "TRIGLYCERIDES",
    label: "Triglicerídeos",
    unit: "mg/dL",
    category: "metabolic",
    referenceHint: "Hipertrigliceridemia requer jejum adequado e controle lipídico",
  },
  {
    code: "T4_TOTAL",
    label: "T4 Total",
    unit: "µg/dL",
    category: "thyroid",
    referenceHint: "Interpretar sempre junto com quadro clínico e TSH/T4 livre",
  },
  {
    code: "T4_FREE",
    label: "T4 Livre (Diálise)",
    unit: "ng/dL",
    category: "thyroid",
    referenceHint: "Menos sujeito à síndrome do eutireoideo doente",
  },
  {
    code: "TSH",
    label: "TSH Endógeno",
    unit: "ng/mL",
    category: "thyroid",
    referenceHint: "Auxilia na diferenciação do hipotireoidismo primário canino",
  },
  {
    code: "CORTISOL_BASAL",
    label: "Cortisol Basal",
    unit: "µg/dL",
    category: "adrenal",
    referenceHint: "Triagem inicial (especialmente para exclusão de hipoadrenocorticismo)",
  },
  {
    code: "CORTISOL_4H",
    label: "Cortisol 4h (Supressão Dexametasona)",
    unit: "µg/dL",
    category: "adrenal",
    referenceHint: "Auxilia na diferenciação entre HAC hipofisário e adrenal",
  },
  {
    code: "CORTISOL_8H",
    label: "Cortisol 8h (Supressão Dexametasona)",
    unit: "µg/dL",
    category: "adrenal",
    referenceHint: "Critério diagnóstico do teste de supressão por baixa dose",
  },
  {
    code: "CORTISOL_POST_ACTH",
    label: "Cortisol Pós-ACTH",
    unit: "µg/dL",
    category: "adrenal",
    referenceHint: "Padrão-ouro no monitoramento de trilostano e diagnóstico de Addison",
  },
  {
    code: "ALP",
    label: "Fosfatase Alcalina (FA)",
    unit: "U/L",
    category: "target_organ",
    referenceHint: "Isoenzima induzida por glicocorticoide frequentemente elevada no HAC",
  },
  {
    code: "ALT",
    label: "Alanina Aminotransferase (ALT)",
    unit: "U/L",
    category: "target_organ",
    referenceHint: "Monitoramento hepatocelular em hepatopatia esteroidal ou lipidose",
  },
  {
    code: "CREATININE",
    label: "Creatinina",
    unit: "mg/dL",
    category: "target_organ",
    referenceHint: "Estadiamento renal (IRIS) considerando massa muscular",
  },
  {
    code: "SDMA",
    label: "SDMA",
    unit: "µg/dL",
    category: "target_organ",
    referenceHint: "Biomarcador precoce de TFG independente de massa muscular",
  },
  {
    code: "SYSTOLIC_BP",
    label: "Pressão Arterial Sistólica (PAS)",
    unit: "mmHg",
    category: "target_organ",
    referenceHint: "Risco de lesão em órgão-alvo >= 160 mmHg (ACVIM)",
  },
  {
    code: "WEIGHT",
    label: "Peso Corporal",
    unit: "kg",
    category: "target_organ",
    referenceHint: "Acompanhamento evolutivo de ganho/perda ponderal",
  },
] as const;

export const MARKER_DEFINITION_BY_CODE: Record<MarkerCode, MarkerDefinition> =
  Object.fromEntries(
    MARKER_DEFINITIONS.map((def) => [def.code, def]),
  ) as Record<MarkerCode, MarkerDefinition>;

export type CardinalSignKey = Exclude<keyof AnamnesisChecklistDTO, "notes">;

export interface CardinalSignDefinition {
  key: CardinalSignKey;
  label: string;
}

export const CARDINAL_SIGNS: readonly CardinalSignDefinition[] = [
  { key: "polyuria", label: "Poliúria (PU)" },
  { key: "polydipsia", label: "Polidipsia (PD)" },
  { key: "polyphagia", label: "Polifagia" },
  { key: "hyporexia", label: "Hiporexia / Anorexia" },
  { key: "lethargy", label: "Letargia / Prostração" },
  { key: "heatIntolerance", label: "Intolerância ao calor / Ofegação" },
  { key: "restlessness", label: "Agitação / Vocalização" },
  { key: "weightChange", label: "Alteração de peso" },
  { key: "alopeciaOrSkin", label: "Alopecia / Alterações cutâneas" },
  { key: "vomitingOrDiarrhea", label: "Vômito ou diarreia" },
] as const;

export const DIAGNOSIS_TAG_OPTIONS = [
  "Diabetes Mellitus",
  "HAC / Cushing",
  "Hipotireoidismo",
  "Hipertireoidismo Felino",
  "Obesidade / Síndrome Metabólica",
  "Addison / Hipoadrenocorticismo",
  "Outro",
] as const;

function formatBrasiliaTimeHm(date: Date): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: BRASILIA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

function readMetaString(
  meta: Record<string, unknown> | null,
  key: string,
): string | null {
  if (!meta) return null;
  const val = meta[key];
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed === "" ? null : trimmed;
}

function readMetaNumber(
  meta: Record<string, unknown> | null,
  key: string,
): number | null {
  if (!meta) return null;
  const val = meta[key];
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  return null;
}

function isIsoYmd(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Agrupa medições de glicemia (`GLUCOSE`) por sessão (data em Brasília) e calcula
 * nadir, pico, média, contagem na faixa-alvo e metadados da insulina/alimentação.
 */
export function summarizeGlycemicCurves(
  markers: ReadonlyArray<LabMarkerDTO>,
  targetMinMgDl = 100,
  targetMaxMgDl = 250,
): GlycemicCurveSessionDTO[] {
  if (
    !Number.isFinite(targetMinMgDl) ||
    !Number.isFinite(targetMaxMgDl) ||
    targetMinMgDl < 0 ||
    targetMaxMgDl < targetMinMgDl
  ) {
    throw new Error("Faixa-alvo glicêmica inválida.");
  }

  const glucoseMarkers = markers.filter((m) => m.markerCode === "GLUCOSE");
  if (glucoseMarkers.length === 0) {
    return [];
  }

  const grouped = new Map<
    string,
    Array<{
      marker: LabMarkerDTO;
      timestampMs: number;
      timeLabel: string;
      meta: Record<string, unknown> | null;
    }>
  >();

  for (const marker of glucoseMarkers) {
    const measuredDate = new Date(marker.measuredAt);
    if (Number.isNaN(measuredDate.getTime())) {
      continue;
    }

    const meta =
      marker.metaJson && typeof marker.metaJson === "object"
        ? (marker.metaJson as Record<string, unknown>)
        : null;

    const metaSessionDate = readMetaString(meta, "sessionDate");
    const sessionDate =
      metaSessionDate && isIsoYmd(metaSessionDate)
        ? metaSessionDate
        : getBrasiliaDateYmd(measuredDate);

    const metaTimeLabel = readMetaString(meta, "timeLabel");
    const timeLabel = metaTimeLabel ?? formatBrasiliaTimeHm(measuredDate);

    const bucket = grouped.get(sessionDate) ?? [];
    bucket.push({
      marker,
      timestampMs: measuredDate.getTime(),
      timeLabel,
      meta,
    });
    grouped.set(sessionDate, bucket);
  }

  const sessions: GlycemicCurveSessionDTO[] = [];

  for (const [sessionDate, items] of grouped.entries()) {
    items.sort((a, b) => a.timestampMs - b.timestampMs);

    const points: GlycemicCurvePointDTO[] = [];
    let nadir: { value: number; timeLabel: string } | null = null;
    let peak: { value: number; timeLabel: string } | null = null;
    let sum = 0;
    let inRangeCount = 0;
    let belowRangeCount = 0;
    let aboveRangeCount = 0;
    let insulinType: string | null = null;
    let insulinDoseUi: number | null = null;
    let feedingTime: string | null = null;

    for (const item of items) {
      const value = item.marker.valueNumeric;
      if (!Number.isFinite(value)) continue;

      points.push({
        markerId: item.marker.id,
        measuredAt: item.marker.measuredAt,
        timeLabel: item.timeLabel,
        valueMgDl: value,
      });

      sum += value;

      if (value < targetMinMgDl) {
        belowRangeCount += 1;
      } else if (value > targetMaxMgDl) {
        aboveRangeCount += 1;
      } else {
        inRangeCount += 1;
      }

      if (nadir === null || value < nadir.value) {
        nadir = { value, timeLabel: item.timeLabel };
      }
      if (peak === null || value > peak.value) {
        peak = { value, timeLabel: item.timeLabel };
      }

      if (insulinType === null) {
        insulinType = readMetaString(item.meta, "insulinType");
      }
      if (insulinDoseUi === null) {
        insulinDoseUi = readMetaNumber(item.meta, "insulinDoseUi");
      }
      if (feedingTime === null) {
        feedingTime = readMetaString(item.meta, "feedingTime");
      }
    }

    if (points.length === 0) continue;

    sessions.push({
      sessionDate,
      points,
      nadir,
      peak,
      meanMgDl: Math.round((sum / points.length) * 10) / 10,
      inRangeCount,
      belowRangeCount,
      aboveRangeCount,
      targetMinMgDl,
      targetMaxMgDl,
      insulinType,
      insulinDoseUi,
      feedingTime,
    });
  }

  sessions.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  return sessions;
}

function assertPositiveFinite(value: number, fieldName: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${fieldName} deve ser um número positivo.`);
  }
  return value;
}

export interface InsulinDoseInput {
  weightKg: number;
  uiPerKg: number;
}

export interface InsulinDoseResult {
  exactUi: number;
  rounded100UiHalfStep: number;
  rounded100UiWhole: number;
  rounded40Ui: number;
}

/**
 * Calcula a dose de insulina em UI e arredondamentos práticos para seringas/canetas
 * U-100 (passo 0,5 UI e 1 UI) e U-40 (passo 1 UI).
 */
export function calculateInsulinDose(
  input: InsulinDoseInput,
): InsulinDoseResult {
  const weightKg = assertPositiveFinite(input.weightKg, "weightKg");
  const uiPerKg = assertPositiveFinite(input.uiPerKg, "uiPerKg");

  const rawUi = weightKg * uiPerKg;

  return {
    exactUi: Math.round(rawUi * 100) / 100,
    rounded100UiHalfStep: Math.round(rawUi * 2) / 2,
    rounded100UiWhole: Math.round(rawUi),
    rounded40Ui: Math.round(rawUi),
  };
}

export interface MedicationDoseInput {
  weightKg: number;
  mgPerKg: number;
  dosesPerDay: number;
}

export interface MedicationDoseResult {
  singleDoseMg: number;
  dailyDoseMg: number;
}

/**
 * Calcula dose por tomada e dose diária total em mg com base em peso e frequência.
 */
export function calculateMedicationDose(
  input: MedicationDoseInput,
): MedicationDoseResult {
  const weightKg = assertPositiveFinite(input.weightKg, "weightKg");
  const mgPerKg = assertPositiveFinite(input.mgPerKg, "mgPerKg");
  const dosesPerDay = assertPositiveFinite(input.dosesPerDay, "dosesPerDay");

  const single = weightKg * mgPerKg;
  const daily = single * dosesPerDay;

  return {
    singleDoseMg: Math.round(single * 100) / 100,
    dailyDoseMg: Math.round(daily * 100) / 100,
  };
}

export type NutritionGoal = "weight_loss" | "maintenance";

export interface ObesityNutritionInput {
  idealWeightKg: number;
  species: PetSpecies;
  goal: NutritionGoal;
  customFactor?: number;
  kcalPerKgFood?: number;
}

export interface ObesityNutritionResult {
  rerKcal: number;
  factor: number;
  merKcal: number;
  gramsPerDay: number | null;
}

const DEFAULT_MER_FACTORS: Record<PetSpecies, Record<NutritionGoal, number>> = {
  dog: {
    weight_loss: 1.0,
    maintenance: 1.6,
  },
  cat: {
    weight_loss: 0.8,
    maintenance: 1.2,
  },
};

/**
 * Calcula RER (`70 * peso_ideal^0.75`), MER pelo fator clínico e gramas/dia de ração.
 */
export function calculateObesityNutrition(
  input: ObesityNutritionInput,
): ObesityNutritionResult {
  const idealWeightKg = assertPositiveFinite(
    input.idealWeightKg,
    "idealWeightKg",
  );

  const factor =
    input.customFactor !== undefined
      ? assertPositiveFinite(input.customFactor, "customFactor")
      : DEFAULT_MER_FACTORS[input.species][input.goal];

  const rerKcal = Math.round(70 * Math.pow(idealWeightKg, 0.75));
  const merKcal = Math.round(rerKcal * factor);

  let gramsPerDay: number | null = null;
  if (input.kcalPerKgFood !== undefined) {
    if (!Number.isFinite(input.kcalPerKgFood) || input.kcalPerKgFood < 0) {
      throw new Error("kcalPerKgFood deve ser um número não negativo.");
    }
    if (input.kcalPerKgFood > 0) {
      gramsPerDay = Math.round((merKcal * 1000) / input.kcalPerKgFood);
    }
  }

  return {
    rerKcal,
    factor,
    merKcal,
    gramsPerDay,
  };
}
