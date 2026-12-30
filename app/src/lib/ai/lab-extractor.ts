import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { z } from "zod";
import type {
  AiExtractedMarkerDTO,
  AiLabExtractionResultDTO,
  PetSpecies,
} from "@/lib/api-types";
import {
  MARKER_CODES,
  MARKER_DEFINITION_BY_CODE,
  MARKER_DEFINITIONS,
  isMarkerCode,
} from "@/lib/clinical-domain";
import { getGeminiConfig } from "@/lib/env";
import type { LabFileMimeType } from "@/lib/storage/private-files";

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

export class AiExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiExtractionError";
  }
}

export interface GeminiExtractorClient {
  models: {
    generateContent: (params: {
      model: string;
      contents: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { text: string }
      >;
      config?: {
        temperature?: number;
        responseMimeType?: string;
        responseSchema?: Schema;
      };
    }) => Promise<{ text?: string }>;
  };
}

export interface ExtractLabReportInput {
  fileBuffer: Buffer;
  mimeType: LabFileMimeType;
  species: PetSpecies;
  customClient?: GeminiExtractorClient;
}

const LAB_EXTRACTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    labName: {
      type: Type.STRING,
      nullable: true,
      description: "Nome do laboratório veterinário, se visível no laudo.",
    },
    examDate: {
      type: Type.STRING,
      nullable: true,
      description: "Data do exame ou coleta no formato YYYY-MM-DD, se visível.",
    },
    summaryNotes: {
      type: Type.STRING,
      nullable: true,
      description:
        "Resumo técnico objetivo de observações relevantes do laudo, sem dados pessoais.",
    },
    markers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          markerCode: {
            type: Type.STRING,
            enum: [...MARKER_CODES],
          },
          valueNumeric: {
            type: Type.NUMBER,
          },
          unit: {
            type: Type.STRING,
          },
          confidence: {
            type: Type.STRING,
            enum: ["high", "medium", "low"],
          },
          sourceExcerpt: {
            type: Type.STRING,
            description:
              "Trecho curto do laudo onde este resultado foi encontrado.",
          },
        },
        required: [
          "markerCode",
          "valueNumeric",
          "unit",
          "confidence",
          "sourceExcerpt",
        ],
      },
    },
  },
  required: ["labName", "examDate", "summaryNotes", "markers"],
};

const rawMarkerSchema = z.object({
  markerCode: z.unknown(),
  valueNumeric: z.unknown(),
  unit: z.unknown().optional(),
  confidence: z.unknown().optional(),
  sourceExcerpt: z.unknown().optional(),
});

const rawExtractionSchema = z.object({
  labName: z.unknown().optional(),
  examDate: z.unknown().optional(),
  summaryNotes: z.unknown().optional(),
  markers: z.array(rawMarkerSchema).default([]),
});

function isValidIsoYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map((part) => Number.parseInt(part, 10));
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function cleanOptionalText(val: unknown, maxLength: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed === "" ? null : trimmed.slice(0, maxLength);
}

function normalizeExtractionResponse(rawText: string): AiLabExtractionResultDTO {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new AiExtractionError(
      "A resposta da IA não retornou um JSON válido.",
    );
  }

  const parsed = rawExtractionSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new AiExtractionError(
      "Estrutura JSON retornada pela IA não corresponde ao formato esperado.",
    );
  }

  const rawDate = cleanOptionalText(parsed.data.examDate, 20);
  const examDate = rawDate && isValidIsoYmd(rawDate) ? rawDate : null;

  const markers: AiExtractedMarkerDTO[] = [];

  for (const item of parsed.data.markers) {
    if (typeof item.markerCode !== "string" || !isMarkerCode(item.markerCode)) {
      continue;
    }

    const numeric =
      typeof item.valueNumeric === "number"
        ? item.valueNumeric
        : typeof item.valueNumeric === "string"
          ? Number.parseFloat(item.valueNumeric.replace(",", "."))
          : Number.NaN;

    if (!Number.isFinite(numeric) || numeric < 0) {
      continue;
    }

    const def = MARKER_DEFINITION_BY_CODE[item.markerCode];
    const unit = cleanOptionalText(item.unit, 40) ?? def.unit;
    const confidence =
      item.confidence === "high" ||
      item.confidence === "medium" ||
      item.confidence === "low"
        ? item.confidence
        : "medium";
    const sourceExcerpt =
      cleanOptionalText(item.sourceExcerpt, 300) ?? `${def.label}: ${numeric}`;

    markers.push({
      markerCode: item.markerCode,
      valueNumeric: Math.round(numeric * 1000) / 1000,
      unit,
      confidence,
      sourceExcerpt,
    });
  }

  return {
    labName: cleanOptionalText(parsed.data.labName, 200),
    examDate,
    summaryNotes: cleanOptionalText(parsed.data.summaryNotes, 2000),
    markers,
  };
}

function buildClinicalExtractionPrompt(species: PetSpecies): string {
  const speciesLabel = species === "dog" ? "cão (canino)" : "gato (felino)";
  const catalogLines = MARKER_DEFINITIONS.map(
    (m) => `- ${m.code}: ${m.label} (unidade padrão: ${m.unit})`,
  ).join("\n");

  return [
    "Você é um assistente técnico de Endocrinologia Veterinária.",
    `Analise exclusivamente o laudo laboratorial anexado para a espécie: ${speciesLabel}.`,
    "Extraia apenas valores numéricos que estejam explicitamente presentes no laudo.",
    "Não invente, não estime e não inclua dados pessoais do responsável legal (nome, CPF, endereço ou valores financeiros).",
    "Mapeie somente os parâmetros encontrados para os códigos oficiais listados abaixo:",
    catalogLines,
    "Se um parâmetro não constar no laudo ou estiver ilegível, omita-o da lista `markers`.",
    "Quando houver dúvida ou qualidade ruim de OCR, marque `confidence` como `low` ou `medium`.",
  ].join("\n\n");
}

/**
 * Extrai marcadores endocrinológicos de um laudo (PDF/imagem) via Gemini API.
 * Privacidade: recebe e envia apenas o arquivo do laudo e a espécie clínica.
 * O resultado é apenas sugestão (`draft_ai`) e requer revisão humana obrigatória.
 */
export async function extractLabReportWithGemini(
  input: ExtractLabReportInput,
): Promise<AiLabExtractionResultDTO> {
  if (!Buffer.isBuffer(input.fileBuffer) || input.fileBuffer.length === 0) {
    throw new AiExtractionError("Arquivo de laudo inválido para extração.");
  }

  const { apiKey, model } = getGeminiConfig();
  if (!input.customClient && !apiKey) {
    throw new AiConfigError("GEMINI_API_KEY não configurada no servidor.");
  }

  const client: GeminiExtractorClient =
    input.customClient ??
    (new GoogleGenAI({ apiKey: apiKey as string }) as unknown as GeminiExtractorClient);

  const prompt = buildClinicalExtractionPrompt(input.species);
  const base64Data = input.fileBuffer.toString("base64");

  let responseText: string | undefined;
  try {
    const response = await client.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: base64Data,
          },
        },
        { text: prompt },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: LAB_EXTRACTION_RESPONSE_SCHEMA,
      },
    });
    responseText = response.text;
  } catch (err) {
    const detail = err instanceof Error ? err.message : "erro desconhecido";
    throw new AiExtractionError(
      `Erro ao consultar a API Gemini para extração do laudo: ${detail}`,
    );
  }

  if (!responseText || !responseText.trim()) {
    throw new AiExtractionError("A IA retornou uma resposta vazia.");
  }

  return normalizeExtractionResponse(responseText);
}
