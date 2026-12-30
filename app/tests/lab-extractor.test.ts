import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AiConfigError,
  extractLabReportWithGemini,
  type GeminiExtractorClient,
} from "@/lib/ai/lab-extractor";

const originalGeminiKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  if (originalGeminiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
});

describe("extrator de laudos via Gemini AI (Sprint 3)", () => {
  it("mapeia labName, examDate e marcadores válidos e descarta códigos desconhecidos ou NaN", async () => {
    const generateContentMock = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        labName: "  VetLab Diagnósticos  ",
        examDate: "2026-05-14",
        summaryNotes: "Amostra sem hemólise.",
        markers: [
          {
            markerCode: "GLUCOSE",
            valueNumeric: 245.5,
            unit: "mg/dL",
            confidence: "high",
            sourceExcerpt: "Glicose: 245,5 mg/dL",
          },
          {
            markerCode: "CORTISOL_POST_ACTH",
            valueNumeric: "4,2",
            unit: "µg/dL",
            confidence: "high",
            sourceExcerpt: "Cortisol pós-ACTH: 4,2 µg/dL",
          },
          {
            markerCode: "T4_TOTAL",
            valueNumeric: 0.9,
            unit: "µg/dL",
            confidence: "medium",
            sourceExcerpt: "T4 Total: 0.9 µg/dL",
          },
          {
            markerCode: "UNKNOWN_PARAMETER",
            valueNumeric: 12,
            unit: "mg/dL",
            confidence: "high",
            sourceExcerpt: "Desconhecido",
          },
          {
            markerCode: "ALP",
            valueNumeric: "not-a-number",
            unit: "U/L",
            confidence: "low",
            sourceExcerpt: "FA ilegível",
          },
          {
            markerCode: "ALT",
            valueNumeric: -5,
            unit: "U/L",
            confidence: "low",
            sourceExcerpt: "Valor negativo inválido",
          },
        ],
      }),
    });

    const mockClient: GeminiExtractorClient = {
      models: {
        generateContent: generateContentMock,
      },
    };

    const fakePdfBuffer = Buffer.from("%PDF-1.4\nGlicose 245.5 mg/dL", "utf8");
    const result = await extractLabReportWithGemini({
      fileBuffer: fakePdfBuffer,
      mimeType: "application/pdf",
      species: "dog",
      customClient: mockClient,
    });

    expect(result).toEqual({
      labName: "VetLab Diagnósticos",
      examDate: "2026-05-14",
      summaryNotes: "Amostra sem hemólise.",
      markers: [
        {
          markerCode: "GLUCOSE",
          valueNumeric: 245.5,
          unit: "mg/dL",
          confidence: "high",
          sourceExcerpt: "Glicose: 245,5 mg/dL",
        },
        {
          markerCode: "CORTISOL_POST_ACTH",
          valueNumeric: 4.2,
          unit: "µg/dL",
          confidence: "high",
          sourceExcerpt: "Cortisol pós-ACTH: 4,2 µg/dL",
        },
        {
          markerCode: "T4_TOTAL",
          valueNumeric: 0.9,
          unit: "µg/dL",
          confidence: "medium",
          sourceExcerpt: "T4 Total: 0.9 µg/dL",
        },
      ],
    });

    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const callArg = generateContentMock.mock.calls[0][0];
    const serializedContents = JSON.stringify(callArg.contents);

    // Garante envio apenas do arquivo inlineData + prompt clínico (sem dados pessoais de responsável legal)
    expect(callArg.contents).toHaveLength(2);
    expect(callArg.contents[0]).toEqual({
      inlineData: {
        mimeType: "application/pdf",
        data: fakePdfBuffer.toString("base64"),
      },
    });
    expect(serializedContents).not.toMatch(/123\.456\.789-00|99999-1234|Rua /);
  });

  it("lança AiConfigError quando GEMINI_API_KEY está ausente e sem customClient", async () => {
    delete process.env.GEMINI_API_KEY;

    await expect(
      extractLabReportWithGemini({
        fileBuffer: Buffer.from("%PDF-1.4\nteste", "utf8"),
        mimeType: "application/pdf",
        species: "cat",
      }),
    ).rejects.toThrow(AiConfigError);
  });
});
