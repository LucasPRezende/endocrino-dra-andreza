import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import type {
  ClinicalHistorySummaryDTO,
  PetSex,
  PetSpecies,
} from "@/lib/api-types";
import {
  AiConfigError,
  AiExtractionError,
} from "@/lib/ai/lab-extractor";
import {
  MARKER_DEFINITION_BY_CODE,
  isMarkerCode,
} from "@/lib/clinical-domain";
import { getGeminiConfig } from "@/lib/env";

export { AiConfigError, AiExtractionError };

export const HUMAN_REVIEW_SUMMARY_DISCLAIMER =
  "Apoio clínico gerado por inteligência artificial a partir de dados anonimizados. Revise sempre o prontuário original antes de tomar condutas.";

export interface GeminiSummaryClient {
  models: {
    generateContent: (params: {
      model: string;
      contents: Array<{ text: string }>;
      config?: {
        temperature?: number;
        responseMimeType?: string;
        responseSchema?: Schema;
      };
    }) => Promise<{ text?: string }>;
  };
}

export interface ClinicalSummaryInput {
  patient: {
    species: PetSpecies;
    breed: string | null;
    sex: PetSex;
    neutered: boolean;
    approxAgeText: string | null;
    chronicConditions: string | null;
    allergies: string | null;
    size: string | null;
    temperament: string | null;
  };
  appointments: Array<{
    date: string;
    visitType: string;
    weightKg: number | null;
    bcs1To9: number | null;
    systolicBp: number | null;
    diagnosisTags: string[];
    assessmentText: string | null;
    planText: string | null;
  }>;
  weightMarkers: Array<{
    date: string;
    valueKg: number;
  }>;
  verifiedLabMarkers: Array<{
    date: string;
    markerCode: string;
    valueNumeric: number;
    unit: string;
  }>;
  documents: Array<{
    issueDate: string;
    docType: string;
    title: string;
    clinicalExcerpt: string | null;
  }>;
  verifiedLabReportsCount?: number;
  customClient?: GeminiSummaryClient;
}

const CLINICAL_SUMMARY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    overview: {
      type: Type.STRING,
      description:
        "Síntese clínica executiva em português (1 parágrafo objetivo, sem dados pessoais).",
    },
    keyFindings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Lista de achados clínicos, laboratoriais e ponderal relevantes em ordem cronológica ou de prioridade.",
    },
    activeTherapies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Lista de terapias, medicações e protocolos registrados nas prescrições e planos recentes.",
    },
    alertsAndFollowUp: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Alertas de segurança (alergias, comorbidades, controle especial) e pontos sugeridos para acompanhamento.",
    },
  },
  required: [
    "overview",
    "keyFindings",
    "activeTherapies",
    "alertsAndFollowUp",
  ],
};

const rawSummarySchema = z.object({
  overview: z.string().trim().min(1),
  keyFindings: z.array(z.unknown()).default([]),
  activeTherapies: z.array(z.unknown()).default([]),
  alertsAndFollowUp: z.array(z.unknown()).default([]),
});

const SPECIES_LABELS: Record<PetSpecies, string> = {
  dog: "Cão (Canino)",
  cat: "Gato (Felino)",
};

const SEX_LABELS: Record<PetSex, string> = {
  male: "Macho",
  female: "Fêmea",
  unknown: "Não informado",
};

/**
 * Defesa em profundidade: remove padrões óbvios de dados pessoais (CPF, RG,
 * telefone e e-mail) eventualmente presentes dentro de textos clínicos livres.
 */
export function redactPotentialPii(text: string): string {
  return text
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[omitido]")
    .replace(/\bCPF\s*:?\s*\d{11}\b/gi, "CPF: [omitido]")
    .replace(/(?<!\d)\d{11}(?!\d)/g, "[omitido]")
    .replace(/\bRG\s*:?\s*[\d.\-Xx]{6,14}\b/gi, "RG: [omitido]")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[omitido]")
    .replace(
      /(?:\+55\s?)?(?:\(?\d{2}\)?\s?)(?:9?\d{4}[-\s]?\d{4})\b/g,
      "[omitido]",
    )
    .replace(/(?<!\d)\d{4,5}-\d{4}(?!\d)/g, "[omitido]");
}

function sanitizeLine(value: string | null | undefined, maxLength = 500): string | null {
  if (!value) return null;
  const cleaned = redactPotentialPii(value)
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

function normalizeStringList(items: unknown[], maxItems = 12): string[] {
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const cleaned = sanitizeLine(item, 400);
    if (!cleaned) continue;
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Constrói um prompt estritamente anonimizado a partir de dados clínicos
 * allowlisted. Nunca recebe nome do pet, dados do Responsável Legal,
 * observações internas (`internalNotes`) ou laudos em `draft_ai`.
 */
export function buildAnonymizedSummaryPrompt(
  input: ClinicalSummaryInput,
): string {
  const { patient, appointments, weightMarkers, verifiedLabMarkers, documents } =
    input;

  const patientLines: string[] = [
    `- Espécie: ${SPECIES_LABELS[patient.species]}`,
    `- Raça: ${sanitizeLine(patient.breed, 100) ?? "Não informada"}`,
    `- Sexo: ${SEX_LABELS[patient.sex]} (${patient.neutered ? "Castrado(a)" : "Inteiro(a)/não confirmado"})`,
  ];

  if (patient.approxAgeText) {
    patientLines.push(
      `- Idade aproximada: ${sanitizeLine(patient.approxAgeText, 80)}`,
    );
  }
  if (patient.size) {
    patientLines.push(`- Porte: ${sanitizeLine(patient.size, 60)}`);
  }
  if (patient.temperament) {
    patientLines.push(
      `- Temperamento: ${sanitizeLine(patient.temperament, 80)}`,
    );
  }
  if (patient.chronicConditions) {
    patientLines.push(
      `- Doenças crônicas / condições prévias: ${sanitizeLine(patient.chronicConditions, 400)}`,
    );
  }
  if (patient.allergies) {
    patientLines.push(
      `- Alergias / restrições: ${sanitizeLine(patient.allergies, 400)}`,
    );
  }

  const apptLines = appointments.slice(0, 30).map((a) => {
    const parts: string[] = [`[${a.date}] ${sanitizeLine(a.visitType, 60) ?? "Atendimento"}`];
    if (a.weightKg !== null) parts.push(`Peso: ${a.weightKg.toFixed(2)} kg`);
    if (a.bcs1To9 !== null) parts.push(`ECC: ${a.bcs1To9}/9`);
    if (a.systolicBp !== null) parts.push(`PAS: ${a.systolicBp} mmHg`);
    if (a.diagnosisTags.length > 0) {
      const safeTags = a.diagnosisTags
        .map((t) => sanitizeLine(t, 80))
        .filter((t): t is string => Boolean(t));
      if (safeTags.length > 0) {
        parts.push(`Diagnósticos: ${safeTags.join(", ")}`);
      }
    }
    const assessment = sanitizeLine(a.assessmentText, 280);
    if (assessment) parts.push(`Avaliação: ${assessment}`);
    const plan = sanitizeLine(a.planText, 280);
    if (plan) parts.push(`Plano: ${plan}`);
    return `- ${parts.join(" | ")}`;
  });

  const weightLines = weightMarkers
    .slice(0, 40)
    .map((w) => `- [${w.date}] ${w.valueKg.toFixed(2)} kg`);

  const labLines = verifiedLabMarkers.slice(0, 80).map((m) => {
    const def = isMarkerCode(m.markerCode)
      ? MARKER_DEFINITION_BY_CODE[m.markerCode]
      : null;
    const label = def?.label ?? sanitizeLine(m.markerCode, 60) ?? "Marcador";
    const unit = sanitizeLine(m.unit, 40) ?? "";
    return `- [${m.date}] ${label}: ${m.valueNumeric} ${unit}`.trim();
  });

  const docLines = documents.slice(0, 30).map((d) => {
    const title = sanitizeLine(d.title, 160) ?? d.docType;
    const excerpt = sanitizeLine(d.clinicalExcerpt, 350);
    return excerpt
      ? `- [${d.issueDate}] (${d.docType}) ${title}: ${excerpt}`
      : `- [${d.issueDate}] (${d.docType}) ${title}`;
  });

  return [
    "Você é um assistente clínico de Endocrinologia Veterinária que produz sínteses técnicas de apoio para Médica Veterinária.",
    "Regras estritas de segurança e LGPD:",
    "1. Use exclusivamente os dados clínicos anonimizados fornecidos abaixo. Nunca invente valores, diagnósticos ou datas.",
    "2. Não solicite nem reproduza dados pessoais do Responsável Legal ou identificação nominativa do paciente.",
    "3. Caso algum dado esteja ausente, indique de forma objetiva (ex.: sem exames laboratoriais confirmados no período).",
    "4. Escreva em português brasileiro técnico, direto e estruturado.",
    "5. Se houver uso de medicamentos de controle especial, alergias ou comorbidades relevantes, destaque em `alertsAndFollowUp`.",
    "6. Em `activeTherapies`, cite apenas terapias explicitamente presentes em receitas ou planos clínicos registrados.",
    "## Perfil Clínico Anonimizado",
    patientLines.join("\n"),
    "## Histórico de Atendimentos",
    apptLines.length > 0
      ? apptLines.join("\n")
      : "- Nenhum atendimento clínico concluído/agendado registrado.",
    "## Evolução Ponderal",
    weightLines.length > 0
      ? weightLines.join("\n")
      : "- Nenhum registro isolado de peso disponível.",
    "## Marcadores Laboratoriais Verificados / Manuais",
    labLines.length > 0
      ? labLines.join("\n")
      : "- Nenhum marcador laboratorial confirmado registrado.",
    "## Documentos Clínicos Emitidos (Resumo Técnico)",
    docLines.length > 0
      ? docLines.join("\n")
      : "- Nenhum documento clínico (receita, pedido de exame ou laudo) registrado.",
  ].join("\n\n");
}

function normalizeSummaryResponse(
  rawText: string,
  input: ClinicalSummaryInput,
): ClinicalHistorySummaryDTO {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new AiExtractionError(
      "A resposta da IA para o resumo clínico não retornou um JSON válido.",
    );
  }

  const parsed = rawSummarySchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new AiExtractionError(
      "A estrutura JSON do resumo clínico retornado pela IA é inválida.",
    );
  }

  const overview = sanitizeLine(parsed.data.overview, 1500);
  if (!overview) {
    throw new AiExtractionError("A IA retornou uma visão geral clínica vazia.");
  }

  const fallbackLabReportsCount = new Set(
    input.verifiedLabMarkers.map((m) => m.date),
  ).size;

  return {
    overview,
    keyFindings: normalizeStringList(parsed.data.keyFindings, 12),
    activeTherapies: normalizeStringList(parsed.data.activeTherapies, 12),
    alertsAndFollowUp: normalizeStringList(parsed.data.alertsAndFollowUp, 12),
    disclaimer: HUMAN_REVIEW_SUMMARY_DISCLAIMER,
    generatedAt: new Date().toISOString(),
    sourceStats: {
      appointmentsCount: input.appointments.length,
      documentsCount: input.documents.length,
      verifiedLabReportsCount:
        input.verifiedLabReportsCount ?? fallbackLabReportsCount,
      weightRecordsCount: input.weightMarkers.length,
    },
  };
}

/**
 * Gera resumo executivo anonimizado do histórico clínico via Gemini API.
 * O retorno é apenas apoio de leitura e nunca deve ser gravado automaticamente
 * em `clinical_notes` ou `documents`.
 */
export async function generateClinicalHistorySummaryWithGemini(
  input: ClinicalSummaryInput,
): Promise<ClinicalHistorySummaryDTO> {
  const { apiKey, model } = getGeminiConfig();
  if (!input.customClient && !apiKey) {
    throw new AiConfigError("GEMINI_API_KEY não configurada no servidor.");
  }

  const client: GeminiSummaryClient =
    input.customClient ??
    (new GoogleGenAI({ apiKey: apiKey as string }) as unknown as GeminiSummaryClient);

  const prompt = buildAnonymizedSummaryPrompt(input);

  let responseText: string | undefined;
  try {
    const response = await client.models.generateContent({
      model,
      contents: [{ text: prompt }],
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: CLINICAL_SUMMARY_RESPONSE_SCHEMA,
      },
    });
    responseText = response.text;
  } catch (err) {
    const detail = err instanceof Error ? err.message : "erro desconhecido";
    throw new AiExtractionError(
      `Erro ao consultar a API Gemini para gerar o resumo clínico: ${detail}`,
    );
  }

  if (!responseText || !responseText.trim()) {
    throw new AiExtractionError(
      "A IA retornou uma resposta vazia ao gerar o resumo clínico.",
    );
  }

  return normalizeSummaryResponse(responseText, input);
}
