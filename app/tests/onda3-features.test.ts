import { readFile } from "node:fs/promises";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/security/session", () => ({
  SESSION_COOKIE_NAME: "endocrino_session",
  requireSession: requireSessionMock,
}));

vi.mock("@/db", () => ({
  db: {},
}));

import { GET as getTimeline } from "@/app/api/pets/[id]/timeline/route";
import { POST as generateClinicalSummary } from "@/app/api/pets/[id]/clinical-summary/route";
import {
  GET as listAttachments,
  POST as uploadAttachment,
} from "@/app/api/pets/[id]/attachments/route";
import { DELETE as deleteAttachment } from "@/app/api/attachments/[id]/route";
import { GET as getAttachmentFile } from "@/app/api/attachments/[id]/file/route";
import {
  HUMAN_REVIEW_SUMMARY_DISCLAIMER,
  buildAnonymizedSummaryPrompt,
  generateClinicalHistorySummaryWithGemini,
  redactPotentialPii,
} from "@/lib/ai/clinical-summary";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  deletePrivateAttachmentFile,
  savePrivateAttachmentFile,
} from "@/lib/storage/private-files";
import {
  classifyVetSmartReferralSpecialty,
  parseVetSmartDietNotes,
} from "@/lib/vetsmart-migration-cleanup";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const VALID_PET_UUID = "11111111-1111-4111-8111-111111111111";

const PDF_ISSUER = {
  vetName: "Andreza Moreira",
  crmv: "CRMV-RJ Nº 17386",
  mapaRegistration: "MV00480272022",
  cpfCnpj: "123.456.789-00",
  phone: "(24) 99999-1234",
  email: "andreza.moreiras.vet@gmail.com",
};

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde,
]);

function makeRequest(pathName: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${pathName}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function extractSearchablePdfText(pdfBuffer: Buffer): string {
  const chunks: string[] = [pdfBuffer.toString("latin1")];
  const streamMarker = Buffer.from("stream", "ascii");
  const endStreamMarker = Buffer.from("endstream", "ascii");

  let cursor = 0;
  while (cursor < pdfBuffer.length) {
    const start = pdfBuffer.indexOf(streamMarker, cursor);
    if (start === -1) break;

    let dataStart = start + streamMarker.length;
    if (pdfBuffer[dataStart] === 0x0d && pdfBuffer[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (pdfBuffer[dataStart] === 0x0a || pdfBuffer[dataStart] === 0x0d) {
      dataStart += 1;
    } else {
      cursor = dataStart;
      continue;
    }

    const end = pdfBuffer.indexOf(endStreamMarker, dataStart);
    if (end === -1) break;

    let dataEnd = end;
    if (pdfBuffer[dataEnd - 2] === 0x0d && pdfBuffer[dataEnd - 1] === 0x0a) {
      dataEnd -= 2;
    } else if (pdfBuffer[dataEnd - 1] === 0x0a || pdfBuffer[dataEnd - 1] === 0x0d) {
      dataEnd -= 1;
    }

    const rawSlice = pdfBuffer.subarray(dataStart, dataEnd);
    try {
      const inflated = zlib.inflateSync(rawSlice);
      chunks.push(inflated.toString("latin1"));
    } catch {
      // Stream não está comprimido com FlateDecode (ex.: imagem ou stream bruto)
    }

    cursor = end + endStreamMarker.length;
  }

  return chunks.join("\n");
}

describe("guards 401 nas API routes da Onda 3", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("GET /api/pets/[id]/timeline retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await getTimeline(
      makeRequest(`/api/pets/${ZERO_UUID}/timeline`, "GET"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("POST /api/pets/[id]/clinical-summary retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await generateClinicalSummary(
      makeRequest(`/api/pets/${ZERO_UUID}/clinical-summary`, "POST"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("GET /api/pets/[id]/attachments retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await listAttachments(
      makeRequest(`/api/pets/${ZERO_UUID}/attachments`, "GET"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("POST /api/pets/[id]/attachments retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await uploadAttachment(
      makeRequest(`/api/pets/${ZERO_UUID}/attachments`, "POST"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("DELETE /api/attachments/[id] retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await deleteAttachment(
      makeRequest(`/api/attachments/${ZERO_UUID}`, "DELETE"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("GET /api/attachments/[id]/file retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await getAttachmentFile(
      makeRequest(`/api/attachments/${ZERO_UUID}/file`, "GET"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });
});

describe("helpers de saneamento pós-migração VetSmart", () => {
  it("parseVetSmartDietNotes extrai todos os campos estruturados, zera dietNotes e é idempotente", () => {
    const rawDietNotes = [
      "Porte: Pequeno",
      "Temperamento: Dócil",
      "Doenças Crônicas: Diabetes Mellitus",
      "Observações Internas: Prefere contato via WhatsApp à tarde",
      "Outras Informações: Encaminhado por clínica parceira",
      "[VetSmart ID: 98765]",
      "[Registro VetSmart: ÓBITO]",
    ].join("\n");

    const firstPass = parseVetSmartDietNotes(rawDietNotes, {
      size: null,
      temperament: null,
      chronicConditions: null,
      internalNotes: null,
    });

    expect(firstPass.changed).toBe(true);
    expect(firstPass.size).toBe("Pequeno");
    expect(firstPass.temperament).toBe("Dócil");
    expect(firstPass.chronicConditions).toBe("Diabetes Mellitus");
    expect(firstPass.internalNotes).toContain(
      "Prefere contato via WhatsApp à tarde",
    );
    expect(firstPass.internalNotes).toContain(
      "Outras Informações: Encaminhado por clínica parceira",
    );
    expect(firstPass.internalNotes).toContain("[VetSmart ID: 98765]");
    expect(firstPass.internalNotes).toContain("[Registro VetSmart: ÓBITO]");
    expect(firstPass.dietNotes).toBeNull();

    const secondPass = parseVetSmartDietNotes(firstPass.dietNotes, {
      size: firstPass.size,
      temperament: firstPass.temperament,
      chronicConditions: firstPass.chronicConditions,
      internalNotes: firstPass.internalNotes,
    });

    expect(secondPass.changed).toBe(false);
    expect(secondPass.dietNotes).toBeNull();
    expect(secondPass.size).toBe("Pequeno");
    expect(secondPass.temperament).toBe("Dócil");
    expect(secondPass.chronicConditions).toBe("Diabetes Mellitus");
    expect(secondPass.internalNotes).toBe(firstPass.internalNotes);
  });

  it("parseVetSmartDietNotes preserva linhas reais de dieta, não sobrescreve valores existentes e mantém idempotência", () => {
    const rawDietNotes = [
      "Porte: Grande",
      "Temperamento: Agitado",
      "Ração metabólica 2x ao dia",
    ].join("\n");

    const firstPass = parseVetSmartDietNotes(rawDietNotes, {
      size: "Médio",
      temperament: "Calmo",
      chronicConditions: "Hipotireoidismo",
      internalNotes: "Nota prévia",
    });

    expect(firstPass.changed).toBe(true);
    expect(firstPass.size).toBe("Médio");
    expect(firstPass.temperament).toBe("Calmo");
    expect(firstPass.chronicConditions).toBe("Hipotireoidismo");
    expect(firstPass.dietNotes).toBe("Ração metabólica 2x ao dia");
    expect(firstPass.internalNotes).toContain("Nota prévia");
    expect(firstPass.internalNotes).toContain("Porte: Grande");
    expect(firstPass.internalNotes).toContain("Temperamento: Agitado");

    const secondPass = parseVetSmartDietNotes(firstPass.dietNotes, {
      size: firstPass.size,
      temperament: firstPass.temperament,
      chronicConditions: firstPass.chronicConditions,
      internalNotes: firstPass.internalNotes,
    });

    expect(secondPass.changed).toBe(false);
    expect(secondPass.dietNotes).toBe("Ração metabólica 2x ao dia");
    expect(secondPass.size).toBe("Médio");
    expect(secondPass.temperament).toBe("Calmo");
    expect(secondPass.internalNotes).toBe(firstPass.internalNotes);
  });

  it("classifyVetSmartReferralSpecialty classifica especialidades sem acentos, prioriza title e faz fallback para other", () => {
    expect(
      classifyVetSmartReferralSpecialty("Encaminhamento Cardiología", "gastro"),
    ).toBe("cardiology");
    expect(
      classifyVetSmartReferralSpecialty("Avaliação Clínica", "dor abdominal e gastroenterite"),
    ).toBe("gastroenterology");
    expect(
      classifyVetSmartReferralSpecialty("Encaminhamento Dermatológico", null),
    ).toBe("dermatology");
    expect(
      classifyVetSmartReferralSpecialty("Parecer Especializado", "suspeita de nefropatia crônica"),
    ).toBe("nephrology");
    expect(
      classifyVetSmartReferralSpecialty("Encaminhamento para Urgência", null),
    ).toBe("hospitalization");
    expect(
      classifyVetSmartReferralSpecialty("Encaminhamento Emergência", null),
    ).toBe("hospitalization");
    expect(
      classifyVetSmartReferralSpecialty("Internação para monitoramento", null),
    ).toBe("hospitalization");
    expect(
      classifyVetSmartReferralSpecialty("Avaliação Oftalmológica", "exame de retina"),
    ).toBe("other");
  });
});

describe("anonimização e revisão humana no resumo clínico por IA", () => {
  it("redactPotentialPii remove CPF, e-mail e telefones de textos clínicos", () => {
    const dirtyText =
      "Contato 123.456.789-00, e-mail responsavel@exemplo.com.br e tel (24) 99876-5432 ou 3344-5566.";
    const cleaned = redactPotentialPii(dirtyText);

    expect(cleaned).not.toContain("123.456.789-00");
    expect(cleaned).not.toContain("responsavel@exemplo.com.br");
    expect(cleaned).not.toContain("(24) 99876-5432");
    expect(cleaned).not.toContain("3344-5566");
    expect(cleaned).toContain("[omitido]");
  });

  it("buildAnonymizedSummaryPrompt e generateClinicalHistorySummaryWithGemini não vazam PII e retornam disclaimer obrigatório", async () => {
    let capturedPrompt = "";
    const customClient = {
      models: {
        generateContent: vi.fn(async (params: { contents: Array<{ text: string }> }) => {
          capturedPrompt = params.contents[0]?.text ?? "";
          return {
            text: JSON.stringify({
              overview: "Paciente canino em acompanhamento de Diabetes Mellitus estável.",
              keyFindings: ["Glicemia em queda controlada ao longo do período."],
              activeTherapies: ["Insulina NPH 4 UI BID SC após refeição."],
              alertsAndFollowUp: ["Monitorar sinais de hipoglicemia e agendar retorno em 30 dias."],
            }),
          };
        }),
      },
    };

    const input = {
      patient: {
        species: "dog" as const,
        breed: "Poodle",
        sex: "male" as const,
        neutered: true,
        approxAgeText: "9 anos",
        chronicConditions: "Diabetes Mellitus",
        allergies: "Dipirona (relato tel (24) 99911-2233)",
        size: "Pequeno",
        temperament: "Dócil",
      },
      appointments: [
        {
          date: "2026-12-01",
          visitType: "return_paid",
          weightKg: 7.4,
          bcs1To9: 5,
          systolicBp: 130,
          diagnosisTags: ["Diabetes Mellitus"],
          assessmentText: "Bom controle clínico. CPF citado 123.456.789-00.",
          planText: "Manter insulina e enviar dúvida para pessoa@teste.com.",
        },
      ],
      weightMarkers: [{ date: "2026-12-01", valueKg: 7.4 }],
      verifiedLabMarkers: [
        { date: "2026-11-28", markerCode: "GLUCOSE", valueNumeric: 180, unit: "mg/dL" },
      ],
      documents: [
        {
          issueDate: "2026-12-01",
          docType: "rx_simple",
          title: "Receita Insulina",
          clinicalExcerpt: "Insulina NPH 4 UI BID SC. Tel (24) 98888-7777.",
        },
      ],
      verifiedLabReportsCount: 1,
      customClient,
    };

    const builtPrompt = buildAnonymizedSummaryPrompt(input);
    expect(builtPrompt).not.toContain("123.456.789-00");
    expect(builtPrompt).not.toContain("pessoa@teste.com");
    expect(builtPrompt).not.toContain("(24) 99911-2233");
    expect(builtPrompt).not.toContain("(24) 98888-7777");

    const summary = await generateClinicalHistorySummaryWithGemini(input);

    expect(customClient.models.generateContent).toHaveBeenCalledTimes(1);
    expect(capturedPrompt).not.toContain("123.456.789-00");
    expect(capturedPrompt).not.toContain("pessoa@teste.com");
    expect(capturedPrompt).not.toContain("(24) 99911-2233");
    expect(capturedPrompt).not.toContain("(24) 98888-7777");
    expect(summary.disclaimer).toBe(HUMAN_REVIEW_SUMMARY_DISCLAIMER);
    expect(summary.overview).toBe(
      "Paciente canino em acompanhamento de Diabetes Mellitus estável.",
    );
    expect(summary.keyFindings).toEqual([
      "Glicemia em queda controlada ao longo do período.",
    ]);
    expect(summary.activeTherapies).toEqual([
      "Insulina NPH 4 UI BID SC após refeição.",
    ]);
    expect(summary.alertsAndFollowUp).toEqual([
      "Monitorar sinais de hipoglicemia e agendar retorno em 30 dias.",
    ]);
    expect(summary.sourceStats).toEqual({
      appointmentsCount: 1,
      documentsCount: 1,
      verifiedLabReportsCount: 1,
      weightRecordsCount: 1,
    });
  });
});

describe("exclusão de notas internas nos PDFs gerados", () => {
  const PET_SECRET = "SEGREDO-INTERNO-PET-999";
  const TUTOR_SECRET = "SEGREDO-INTERNO-TUTOR-888";

  it("código-fonte de geração e contexto de PDFs nunca referencia internalNotes nem tutors.notes", async () => {
    const filesToInspect = [
      path.resolve("src/lib/pdf/render-documents.tsx"),
      path.resolve("src/lib/pdf/PdfLetterheadLayout.tsx"),
      path.resolve("src/app/api/documents/_lib.ts"),
    ];

    for (const filePath of filesToInspect) {
      const content = await readFile(filePath, "utf8");
      expect(content).not.toMatch(/internalNotes|internal_notes|tutor\.notes|tutors\.notes/);
    }
  });

  it("rx_simple e referral_report ignoram internalNotes/notes extras no buffer bruto e em streams FlateDecode", async () => {
    const patientWithSecret = {
      name: "Thor",
      species: "dog" as const,
      breed: "Poodle",
      sex: "male" as const,
      internalNotes: PET_SECRET,
    } as never;

    const legalGuardianWithSecret = {
      name: "Mariana Oliveira",
      cpf: "111.222.333-44",
      phone: "(24) 99888-7766",
      notes: TUTOR_SECRET,
    } as never;

    const rxBuffer = await renderDocumentPdfBuffer({
      docCode: "RX-2026-9901",
      title: "Receita Simples — Privacidade",
      issuer: PDF_ISSUER,
      patient: patientWithSecret,
      legalGuardian: legalGuardianWithSecret,
      payload: {
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            drugName: "Levotiroxina Sódica",
            presentation: "Comprimidos 100 mcg",
            quantity: "30 comprimidos",
            dosageInstructions: "Administrar 1 comprimido VO BID.",
          },
        ],
      },
    });

    const rxText = extractSearchablePdfText(rxBuffer);
    expect(rxBuffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(rxText.length).toBeGreaterThan(rxBuffer.length);
    expect(rxText).not.toContain(PET_SECRET);
    expect(rxText).not.toContain(TUTOR_SECRET);

    const referralBuffer = await renderDocumentPdfBuffer({
      docCode: "CR-2026-9902",
      title: "Carta de Encaminhamento — Cardiologia",
      issuer: PDF_ISSUER,
      patient: patientWithSecret,
      legalGuardian: legalGuardianWithSecret,
      payload: {
        docType: "referral_report",
        issueDate: "2026-12-21",
        city: "Resende",
        reportMode: "specialist_referral",
        targetSpecialty: "cardiology",
        referralReason: "Avaliação cardiológica complementar.",
        clinicalFindings: "Sopro sistólico discreto.",
        labSummary: "Exames bioquímicos normais.",
        currentDiagnosis: "Hipotireoidismo estável.",
        activeMedications: "Levotiroxina 100 mcg BID.",
        clinicalAlerts: "Sem alertas adicionais.",
      },
    });

    const referralText = extractSearchablePdfText(referralBuffer);
    expect(referralBuffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(referralText.length).toBeGreaterThan(referralBuffer.length);
    expect(referralText).not.toContain(PET_SECRET);
    expect(referralText).not.toContain(TUTOR_SECRET);
  });
});

describe("armazenamento privado de anexos clínicos", () => {
  let tempRoot = "";

  afterAll(async () => {
    if (tempRoot) {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("salva PDF e PNG válidos sob attachments/<petId>/<uuid>.<ext>, bloqueia magic bytes inválidos/traversal e exclui com segurança", async () => {
    tempRoot = await mkdtemp(path.join(os.tmpdir(), "endocrino-att-"));

    try {
      const pdfSaved = await savePrivateAttachmentFile({
        petId: VALID_PET_UUID,
        buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"),
        customRoot: tempRoot,
      });
      expect(pdfSaved.mimeType).toBe("application/pdf");
      expect(pdfSaved.storageKey).toMatch(
        new RegExp(
          `^attachments/${VALID_PET_UUID}/[0-9a-f-]{36}\\.pdf$`,
          "i",
        ),
      );

      const pngSaved = await savePrivateAttachmentFile({
        petId: VALID_PET_UUID,
        buffer: VALID_PNG_BUFFER,
        customRoot: tempRoot,
      });
      expect(pngSaved.mimeType).toBe("image/png");
      expect(pngSaved.storageKey).toMatch(
        new RegExp(
          `^attachments/${VALID_PET_UUID}/[0-9a-f-]{36}\\.png$`,
          "i",
        ),
      );

      const storedPdfStat = await stat(path.join(tempRoot, pdfSaved.storageKey));
      expect(storedPdfStat.isFile()).toBe(true);

      await expect(
        savePrivateAttachmentFile({
          petId: VALID_PET_UUID,
          buffer: Buffer.from("texto simples disfarçado de pdf"),
          customRoot: tempRoot,
        }),
      ).rejects.toThrow(InvalidLabFileError);

      await expect(
        savePrivateAttachmentFile({
          petId: "../etc",
          buffer: Buffer.from("%PDF-1.4\nteste"),
          customRoot: tempRoot,
        }),
      ).rejects.toThrow(UnsafeStoragePathError);

      await deletePrivateAttachmentFile(pdfSaved.storageKey, tempRoot);
      await deletePrivateAttachmentFile(pngSaved.storageKey, tempRoot);

      await expect(
        stat(path.join(tempRoot, pdfSaved.storageKey)),
      ).rejects.toThrow();

      // Ignora arquivo ausente sem lançar erro
      await expect(
        deletePrivateAttachmentFile(pdfSaved.storageKey, tempRoot),
      ).resolves.toBeUndefined();
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
      tempRoot = "";
    }
  });
});
