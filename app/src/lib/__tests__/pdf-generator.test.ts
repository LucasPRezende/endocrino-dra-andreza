import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCfmvTermTemplate } from "@/lib/cfmv-terms";
import {
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
} from "@/lib/documents-domain";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";
import { renderSettlementPdfBuffer } from "@/lib/pdf/render-settlement";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  deletePrivateDocumentPdf,
  readPrivateDocumentPdf,
  savePrivateDocumentPdf,
} from "@/lib/storage/private-files";

const ISSUER = {
  vetName: "Andreza Moreira",
  crmv: "CRMV-RJ Nº 17386",
  mapaRegistration: "MV00480272022",
  cpfCnpj: "123.456.789-00",
  phone: "(24) 99999-1234",
  email: "andreza.moreiras.vet@gmail.com",
};

const PATIENT = {
  name: "Thor",
  species: "dog" as const,
  breed: "Poodle",
  sex: "male" as const,
};

const LEGAL_GUARDIAN = {
  name: "Mariana Oliveira",
  cpf: "111.222.333-44",
  phone: "(24) 99888-7766",
};

const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "endocrino-pdf-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

function assertValidPdfBuffer(buf: Buffer) {
  expect(Buffer.isBuffer(buf)).toBe(true);
  expect(buf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  expect(buf.length).toBeGreaterThan(1000);
}

function stringifyConsoleArg(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return arg.message;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

async function renderWithoutWrapWarnings(
  input: Parameters<typeof renderDocumentPdfBuffer>[0],
): Promise<Buffer> {
  const wrapWarnings: string[] = [];
  const wrapPattern = /can't wrap between pages/i;

  const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args) => {
    const joined = args.map(stringifyConsoleArg).join(" ");
    if (wrapPattern.test(joined)) {
      wrapWarnings.push(joined);
    }
  });
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args) => {
    const joined = args.map(stringifyConsoleArg).join(" ");
    if (wrapPattern.test(joined)) {
      wrapWarnings.push(joined);
    }
  });

  try {
    const buf = await renderDocumentPdfBuffer(input);
    expect(wrapWarnings).toEqual([]);
    return buf;
  } finally {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  }
}

describe("gerador de PDFs timbrados A4 e armazenamento privado (Sprint 4)", () => {
  it("renderiza Receita Simples (rx_simple) como PDF válido", async () => {
    const buf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0001",
      title: "Receita Simples — Levotiroxina",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "rx_simple",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            drugName: "Levotiroxina Sódica",
            presentation: "Comprimidos 100 mcg",
            quantity: "1 caixa (30 comprimidos)",
            dosageInstructions:
              "Administrar 1 comprimido por via oral a cada 12 horas, preferencialmente 30 minutos antes da refeição.",
            notes: "Uso contínuo até reavaliação.",
          },
        ],
        generalNotes: "Retorno para dosagem de T4 Total em 30 dias.",
      },
    });

    assertValidPdfBuffer(buf);
  });

  it("renderiza Receita Manipulada (rx_compounded) com cálculo automático como PDF válido", async () => {
    const qty = calculateCompoundedQuantity({
      dosesPerDay: 2,
      durationDays: 30,
      extraMarginUnits: 5,
    });

    const buf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0002",
      title: "Receita Manipulada — Trilostano",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "rx_compounded",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        formulas: [
          {
            activeIngredient: "Trilostano",
            concentration: "10 mg",
            pharmaceuticalForm: "Cápsula gelatinosa dura",
            vehicle: "Excipiente padrão q.s.p.",
            dosesPerDay: 2,
            durationDays: 30,
            extraMarginUnits: 5,
            baseUnits: qty.baseUnits,
            totalUnits: qty.totalUnits,
            posology:
              "Administrar 1 cápsula por via oral a cada 12 horas, sempre junto com a refeição.",
            notes: "Manipular em farmácia veterinária registrada no MAPA.",
          },
        ],
        generalNotes: "Observar apetite e disposição; suspender se vômitos.",
      },
    });

    assertValidPdfBuffer(buf);
  });

  it("renderiza Pedido de Exames (lab_order) com quadro de preparo automático como PDF válido", async () => {
    const prepBlocks = buildAutomaticPrepInstructions(
      ["CORTISOL_POST_TRILOSTANE", "BIOCHEM_PANEL", "URINALYSIS_UPC"],
      "4 a 6 horas após a administração da cápsula da manhã com alimento",
    );

    const buf = await renderDocumentPdfBuffer({
      docCode: "EX-2026-0003",
      title: "Pedido de Exames — Controle HAC",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "lab_order",
        issueDate: "2026-06-15",
        city: "Barra Mansa",
        clinicalIndication:
          "Monitorização terapêutica de hiperadrenocorticismo com trilostano.",
        selectedExams: [
          {
            code: "CORTISOL_POST_TRILOSTANE",
            name: "Cortisol Pós-Trilostano",
            category: "hormonal",
            prepKey: "acth_trilostane",
          },
          {
            code: "BIOCHEM_PANEL",
            name: "Perfil Hepático & Renal — ALT, FA, Creatinina, Ureia, SDMA, Eletrólitos",
            category: "biochem",
            prepKey: "fasting_8_12h",
          },
          {
            code: "URINALYSIS_UPC",
            name: "Urinálise Completa + Relação Proteína/Creatinina Urinária — RPCU",
            category: "urinalysis",
            prepKey: "urinalysis",
          },
        ],
        customExams: ["Dosagem de Potássio e Sódio"],
        postTrilostaneWindow:
          "4 a 6 horas após a administração da cápsula da manhã com alimento",
        prepBlocks,
        generalNotes: "Encaminhar resultados para o e-mail clínico.",
      },
    });

    assertValidPdfBuffer(buf);
  });

  it("renderiza Laudo de Contra-referência (referral_report) como PDF válido", async () => {
    const buf = await renderDocumentPdfBuffer({
      docCode: "CR-2026-0004",
      title: "Contra-referência Endocrinológica",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "referral_report",
        issueDate: "2026-06-15",
        city: "Resende",
        recipientClinicName: "Hospital Veterinário Sul Fluminense",
        recipientVetName: "Marcos Almeida",
        referralReason:
          "Paciente encaminhado para procedimento odontológico sob anestesia geral.",
        clinicalFindings:
          "Peso 8,4 kg, ECC 5/9, mucosas normocoradas, PAS 130 mmHg.",
        labSummary:
          "Frutosamina 310 umol/L (bom controle); perfil renal e hepático dentro da referência.",
        currentDiagnosis: "Diabetes Mellitus Canina estável",
        activeMedications: "Insulina NPH 6 UI BID SC após refeição.",
        clinicalAlerts:
          "Manter monitorização glicêmica transanestésica a cada 30 min; administrar metade da dose matinal de insulina no dia do jejum pré-anestésico.",
        reevaluationForecast: "Retorno endocrinológico em 30 dias.",
      },
    });

    assertValidPdfBuffer(buf);
  });

  it("renderiza Recibo de Pagamento (payment_receipt) como PDF válido", async () => {
    const totalAmountCents = 35000;
    const buf = await renderDocumentPdfBuffer({
      docCode: "REC-2026-0042",
      title: "Recibo de Consulta Endocrinológica",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "payment_receipt",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        payerName: LEGAL_GUARDIAN.name,
        payerCpf: LEGAL_GUARDIAN.cpf,
        petName: PATIENT.name,
        items: [
          {
            description: "Primeira consulta especializada em Endocrinologia",
            amountCents: 30000,
          },
          {
            description: "Taxa de deslocamento domiciliar",
            amountCents: 5000,
          },
        ],
        totalAmountCents,
        amountInWords: centsToBrlInWords(totalAmountCents),
        paymentMethod: "Pix",
        notes: "Quitação integral realizada no ato do atendimento.",
      },
    });

    assertValidPdfBuffer(buf);
  });

  it("renderiza Extrato Mensal de Clínica (clinic_settlement_pdf) como PDF válido", async () => {
    const buf = await renderSettlementPdfBuffer({
      docCode: "EXT-2026-0001",
      issuer: ISSUER,
      clinic: {
        name: "Clínica Vet Sul",
        city: "Volta Redonda",
        address: "Av. Amaral Peixoto, 500",
        financeContact: "financeiro@vetsul.com.br",
      },
      periodYm: "2026-06",
      status: "sent",
      totalConsultsCount: 2,
      totalAmountCents: 12000,
      generatedDateIso: "2026-06-30",
      entries: [
        {
          competenceDate: "2026-06-05",
          petName: "Thor",
          tutorName: "Mariana Oliveira",
          visitType: "first_consult",
          entryStatus: "pending",
          description: "Taxa de sala — 1ª Consulta",
          amountCents: 6000,
        },
        {
          competenceDate: "2026-06-19",
          petName: "Mel",
          tutorName: "Carlos Silva",
          visitType: "return_free",
          entryStatus: "pending",
          description: "Taxa de sala — Retorno",
          amountCents: 6000,
        },
      ],
    });

    assertValidPdfBuffer(buf);
  });

  it("salva, lê e exclui PDFs privados validando magic bytes e traversal", async () => {
    const root = await makeTempRoot();
    const petId = "11111111-1111-4111-8111-111111111111";

    const pdfBuf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0099",
      title: "Receita Teste Storage",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "rx_simple",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            drugName: "Metimazol",
            presentation: "Comprimido 5 mg",
            quantity: "30 comprimidos",
            dosageInstructions: "1/2 comprimido a cada 12 horas.",
          },
        ],
      },
    });

    const saved = await savePrivateDocumentPdf({
      petId,
      docCode: "RX-2026-0099",
      variant: "original",
      buffer: pdfBuf,
      customRoot: root,
    });
    expect(saved.storageKey).toBe(`documents/${petId}/RX-2026-0099.pdf`);

    const savedSigned = await savePrivateDocumentPdf({
      petId,
      docCode: "RX-2026-0099",
      variant: "signed",
      buffer: pdfBuf,
      customRoot: root,
    });
    expect(savedSigned.storageKey).toBe(
      `documents/${petId}/RX-2026-0099-signed.pdf`,
    );

    const readBack = await readPrivateDocumentPdf(saved.storageKey, root);
    expect(readBack.mimeType).toBe("application/pdf");
    expect(readBack.buffer.equals(pdfBuf)).toBe(true);

    await expect(
      savePrivateDocumentPdf({
        petId,
        docCode: "RX-2026-0099",
        buffer: Buffer.from("<html>not a pdf</html>"),
        customRoot: root,
      }),
    ).rejects.toThrow(InvalidLabFileError);

    await expect(
      savePrivateDocumentPdf({
        petId,
        docCode: "../evil",
        buffer: pdfBuf,
        customRoot: root,
      }),
    ).rejects.toThrow(UnsafeStoragePathError);

    await deletePrivateDocumentPdf(saved.storageKey, root);
    await deletePrivateDocumentPdf(savedSigned.storageKey, root);
    await expect(
      deletePrivateDocumentPdf(saved.storageKey, root),
    ).resolves.toBeUndefined();
  });

  it("renderiza Termo CFMV (TCLE) em 1 via, 2 vias com testemunha e Atestado Sanitário", async () => {
    const singleCopy = await renderDocumentPdfBuffer({
      docCode: "TRM-2026-0001",
      title: "TCLE para Exames — Thor",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "consent_term",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        termKind: "tcle_exams",
        officialTitle:
          "Termo de Consentimento Livre e Esclarecido para Realização de Exames",
        anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo III",
        serviceLocation: "Clínica Parceira Sul Fluminense",
        guardianName: LEGAL_GUARDIAN.name,
        guardianCpf: LEGAL_GUARDIAN.cpf,
        guardianRg: "12.345.678-9",
        guardianAddress: "Rua das Flores, 100 - Centro, Volta Redonda - RJ",
        petAgeOrBirth: "8 anos",
        petCoatColor: "Branca",
        petMicrochip: "985112000123456",
        procedureDescription:
          "Teste de supressão com baixa dose de dexametasona (basal, 4h e 8h).",
        risksAndGuidance:
          "Esclarecido sobre preparo, contenção e possíveis hematomas no local de coleta.",
        declarationText:
          "Declaro, na qualidade de Responsável Legal, que autorizo a realização dos exames.",
        observations: "Jejum alimentar confirmado.",
        requiresGuardianSignature: true,
        includeWitnessLine: false,
        includeSecondCopy: false,
      },
    });
    assertValidPdfBuffer(singleCopy);

    const twoCopies = await renderDocumentPdfBuffer({
      docCode: "TRM-2026-0002",
      title: "TCLE para Eutanásia — Thor",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "consent_term",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        termKind: "tcle_euthanasia",
        officialTitle:
          "Termo de Consentimento Livre e Esclarecido para Realização de Eutanásia",
        anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo IX",
        guardianName: LEGAL_GUARDIAN.name,
        guardianCpf: LEGAL_GUARDIAN.cpf,
        procedureDescription: "Quadro clínico irreversível.",
        declarationText:
          "Autorizo livremente a realização do procedimento conforme Resolução CFMV 1.000/2012.",
        requiresGuardianSignature: true,
        includeWitnessLine: true,
        includeSecondCopy: true,
      },
    });
    assertValidPdfBuffer(twoCopies);
    expect((await PDFDocument.load(singleCopy)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(twoCopies)).getPageCount()).toBe(2);

    const cert = await renderDocumentPdfBuffer({
      docCode: "TRM-2026-0003",
      title: "Atestado Sanitário — Thor",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "consent_term",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        termKind: "health_certificate",
        officialTitle: "Atestado Sanitário (Saúde Animal)",
        anexoRef: "Resolução CFMV nº 1.321/2020 — Anexo I",
        guardianName: LEGAL_GUARDIAN.name,
        procedureDescription: "Avaliação clínica para viagem nacional.",
        declarationText:
          "Atesto que o animal encontra-se clinicamente sadio nesta data.",
        requiresGuardianSignature: false,
        includeWitnessLine: false,
        includeSecondCopy: false,
      },
    });
    assertValidPdfBuffer(cert);
    expect((await PDFDocument.load(cert)).getPageCount()).toBe(1);
  });

  it("renderiza Receita Simples mista com origens, texto livre e múltiplos blocos de orientação (incluindo bloco longo)", async () => {
    const longGuidanceText = Array.from(
      { length: 28 },
      (_, idx) =>
        `• Orientação ${idx + 1}: mantenha rigorosamente o horário das refeições, observe ingestão de água, apetite e disposição do paciente ao longo do dia, e registre qualquer sinal diferente para revisão no retorno.`,
    ).join("\n");

    const buf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0150",
      title: "Receita Mista — Controle Integrado",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            origin: "veterinary",
            drugName: "Maropitant 16 mg",
            presentation: "Comprimido",
            quantity: "1 caixa (4 comprimidos)",
            dosageInstructions: "1/2 comprimido VO a cada 24 horas por 4 dias.",
          },
          {
            route: "Via subcutânea",
            origin: "human_pharmacy",
            drugName: "Insulina Glargina 100 UI/mL",
            presentation: "Caneta 3 mL",
            quantity: "1 unidade",
            dosageInstructions: "Aplicar 3 UI SC a cada 12 horas após alimento.",
          },
          {
            route: "Via oral",
            origin: "compounded",
            drugName: "Silimarina + SAMe",
            presentation: "Cápsula palatável",
            quantity: "30 cápsulas",
            dosageInstructions: "Administrar 1 cápsula VO a cada 24 horas.",
          },
        ],
        freeTextBody:
          "Uso contínuo e dieta fracionada.\nOferecer duas refeições principais em horários fixos antes das aplicações.",
        attachedGuidanceBlocks: [
          {
            title: "Protocolo de Insulinoterapia (Aplicação e Armazenamento)",
            bodyText:
              "Conservar entre 2 °C e 8 °C. Não congelar e não reutilizar agulhas ou seringas.",
          },
          {
            title: "Manual Detalhado de Monitoramento Domiciliar",
            bodyText: longGuidanceText,
          },
        ],
        generalNotes: "Retornar com diário alimentar e glicêmico atualizado.",
      },
    });

    assertValidPdfBuffer(buf);
    const pageCount = (await PDFDocument.load(buf)).getPageCount();
    expect(pageCount).toBeGreaterThanOrEqual(2);
  });

  it("renderiza Receita Manipulada com blocos de orientação anexados como PDF válido", async () => {
    const qty = calculateCompoundedQuantity({
      dosesPerDay: 2,
      durationDays: 30,
      extraMarginUnits: 2,
    });

    const buf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0151",
      title: "Receita Manipulada — Trilostano com Orientações",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "rx_compounded",
        issueDate: "2026-12-21",
        city: "Barra Mansa",
        formulas: [
          {
            activeIngredient: "Trilostano",
            concentration: "10 mg",
            pharmaceuticalForm: "Cápsula gelatinosa",
            vehicle: "Excipiente padrão q.s.p.",
            dosesPerDay: 2,
            durationDays: 30,
            extraMarginUnits: 2,
            baseUnits: qty.baseUnits,
            totalUnits: qty.totalUnits,
            posology: "1 cápsula VO a cada 12 horas junto com alimento.",
          },
        ],
        attachedGuidanceBlocks: [
          {
            title: "Monitoramento e Sinais de Alerta — Trilostano (HAC)",
            bodyText:
              "Suspender e avisar imediatamente em caso de vômitos, diarreia, apatia ou recusa alimentar.",
          },
          {
            title: "Política de Acompanhamento via WhatsApp (48h)",
            bodyText:
              "Mensagens pontuais são respondidas em até 48 horas úteis; urgências devem procurar hospital 24h.",
          },
        ],
      },
    });

    assertValidPdfBuffer(buf);
    expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("renderiza Carta de Encaminhamento para Especialista (specialist_referral / cardiology) como PDF válido", async () => {
    const buf = await renderDocumentPdfBuffer({
      docCode: "CR-2026-0152",
      title: "Carta de Encaminhamento — Cardiologia",
      issuer: ISSUER,
      patient: PATIENT,
      legalGuardian: LEGAL_GUARDIAN,
      payload: {
        docType: "referral_report",
        issueDate: "2026-12-21",
        city: "Resende",
        reportMode: "specialist_referral",
        targetSpecialty: "cardiology",
        recipientClinicName: "Centro de Diagnóstico Sul Fluminense",
        recipientVetName: "Equipe de Cardiologia",
        referralReason:
          "Solicita-se avaliação cardiológica especializada (ecocardiograma / eletrocardiograma) para estadiamento cardiovascular.",
        clinicalFindings:
          "Sopro sistólico grau III/VI em foco mitral, PAS 145 mmHg, ECC 5/9.",
        labSummary:
          "Bioquímica renal e eletrólitos dentro da faixa de referência.",
        currentDiagnosis: "Hipotireoidismo canino compensado.",
        activeMedications: "Levotiroxina Sódica 100 mcg VO BID.",
        clinicalAlerts:
          "Atenção à pressão arterial sistólica e evitar jejuns prolongados sem alinhamento prévio.",
        reevaluationForecast: "Retorno após laudo cardiológico.",
      },
    });

    assertValidPdfBuffer(buf);
    expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  describe("regressão de paginação sem warnings 'can't wrap between pages' e rx_controlled", () => {
    it("renderiza referral_report gigante (>= 10.500 chars) em >= 3 páginas sem warnings de wrap", async () => {
      const clinicalFindings = Array.from(
        { length: 75 },
        (_, idx) =>
          `Achado clínico ${idx + 1}: paciente mantém evolução metabólica em acompanhamento seriado, com avaliação de hidratação, mucosas, ausculta cardiopulmonar, palpação abdominal, escore corporal 5/9 e pressão arterial sistólica estável ao longo das reavaliações.`,
      ).join("\n");
      expect(clinicalFindings.length).toBeGreaterThanOrEqual(10500);

      const buf = await renderWithoutWrapWarnings({
        docCode: "CR-2026-0901",
        title: "Carta de Encaminhamento — Histórico Extenso",
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: {
          docType: "referral_report",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          reportMode: "specialist_referral",
          targetSpecialty: "hospitalization",
          recipientClinicName: "Hospital Veterinário Sul Fluminense",
          recipientVetName: "Equipe de Internação",
          referralReason:
            "Encaminhamento com relato clínico completo para acompanhamento integrado e monitorização intensiva.",
          clinicalFindings,
          labSummary:
            "Série histórica com frutosamina, glicemia, perfil renal, hepático e eletrólitos conferidos.",
          currentDiagnosis: "Diabetes Mellitus + Hiperadrenocorticismo",
          activeMedications:
            "Insulina Glargina 3 UI SC BID e Trilostano 10 mg VO BID com alimento.",
          clinicalAlerts:
            "Monitorar glicemia a cada 2 horas; evitar corticoides e jejuns prolongados.",
          reevaluationForecast: "Reavaliação endocrinológica após alta hospitalar.",
        },
      });

      assertValidPdfBuffer(buf);
      expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(3);
    });

    it("renderiza lab_order extenso (35 exames customizados + múltiplos blocos de preparo) em >= 2 páginas sem warnings de wrap", async () => {
      const customExams = Array.from(
        { length: 35 },
        (_, idx) =>
          `Exame Complementar Específico ${String(idx + 1).padStart(2, "0")} — Avaliação laboratorial detalhada para estadiamento endócrino e metabólico`,
      );
      const prepBlocks = buildAutomaticPrepInstructions(
        [
          "LDDST",
          "CORTISOL_POST_TRILOSTANE",
          "GLYCEMIC_CURVE",
          "BIOCHEM_PANEL",
          "URINALYSIS_UPC",
          "SYSTOLIC_BP_MEAS",
        ],
        "4 a 6 horas após a cápsula da manhã com alimento",
      );
      expect(prepBlocks.length).toBeGreaterThanOrEqual(5);

      const buf = await renderWithoutWrapWarnings({
        docCode: "EX-2026-0902",
        title: "Pedido de Exames — Painel Completo Extenso",
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: {
          docType: "lab_order",
          issueDate: "2026-12-21",
          city: "Barra Mansa",
          clinicalIndication:
            "Investigação ampla de endocrinopatia complexa e comorbidades sistêmicas.",
          selectedExams: [
            {
              code: "LDDST",
              name: "Teste de Supressão com Baixa Dose de Dexametasona",
              category: "hormonal",
              prepKey: "lddst",
            },
            {
              code: "CORTISOL_POST_TRILOSTANE",
              name: "Cortisol Pós-Trilostano",
              category: "hormonal",
              prepKey: "acth_trilostane",
            },
            {
              code: "GLYCEMIC_CURVE",
              name: "Curva Glicêmica Seriada",
              category: "glycemic",
              prepKey: "glycemic_curve",
            },
            {
              code: "BIOCHEM_PANEL",
              name: "Perfil Hepático & Renal Completo",
              category: "biochem",
              prepKey: "fasting_8_12h",
            },
            {
              code: "URINALYSIS_UPC",
              name: "Urinálise Completa + RPCU",
              category: "urinalysis",
              prepKey: "urinalysis",
            },
            {
              code: "SYSTOLIC_BP_MEAS",
              name: "Aferição de Pressão Arterial Sistólica — Doppler",
              category: "image_cardio",
              prepKey: "blood_pressure",
            },
          ],
          customExams,
          postTrilostaneWindow: "4 a 6 horas após a cápsula da manhã com alimento",
          prepBlocks,
          generalNotes:
            "Identificar corretamente o horário exato de cada coleta e enviar resultados em PDF.",
        },
      });

      assertValidPdfBuffer(buf);
      expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(2);
    });

    it("renderiza rx_simple longa (dosageInstructions >= 1.500 chars + generalNotes >= 3.000 chars) em >= 2 páginas sem warnings de wrap", async () => {
      const dosageInstructions = Array.from(
        { length: 14 },
        (_, idx) =>
          `Etapa ${idx + 1}: administrar a dose prescrita sempre no mesmo horário, associada à alimentação habitual, conferindo previamente a seringa ou o comprimido e registrando horário, apetite e ingestão de água no diário de acompanhamento.`,
      ).join("\n");
      const generalNotes = Array.from(
        { length: 24 },
        (_, idx) =>
          `Observação ${idx + 1}: manter monitoramento domiciliar atento a sinais de alerta como vômitos, diarreia, prostração, tremor, aumento súbito da sede ou alteração de apetite; em caso de urgência procurar atendimento 24h.`,
      ).join("\n");
      expect(dosageInstructions.length).toBeGreaterThanOrEqual(1500);
      expect(generalNotes.length).toBeGreaterThanOrEqual(3000);

      const buf = await renderWithoutWrapWarnings({
        docCode: "RX-2026-0903",
        title: "Receita Simples — Orientações Extensas",
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: {
          docType: "rx_simple",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          items: [
            {
              route: "Via oral",
              origin: "veterinary",
              drugName: "Levotiroxina Sódica",
              presentation: "Comprimido 200 mcg",
              quantity: "1 caixa (60 comprimidos)",
              dosageInstructions,
            },
          ],
          generalNotes,
        },
      });

      assertValidPdfBuffer(buf);
      expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(2);
    });

    it("renderiza rx_controlled (mapa_compounded, 3 vias, uso contínuo, com blocos de orientação) sem warnings de wrap", async () => {
      const buf = await renderWithoutWrapWarnings({
        docCode: "CE-2026-0001",
        title: "Receita de Controle Especial — Fenobarbital Manipulado",
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: {
          docType: "rx_controlled",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          controlledCategory: "mapa_compounded",
          controlNumber: "MV00480272022-0001-2026",
          continuousUse: true,
          copiesCount: 3,
          guardianName: LEGAL_GUARDIAN.name,
          guardianCpf: LEGAL_GUARDIAN.cpf,
          guardianRg: "12.345.678-9",
          guardianPhone: LEGAL_GUARDIAN.phone,
          guardianAddress: "Rua das Flores, 100 — Centro, Volta Redonda - RJ",
          items: [
            {
              route: "Via oral",
              drugName: "Fenobarbital",
              presentation: "Cápsula manipulada 30 mg",
              quantity: "60 cápsulas",
              quantityInWords: "sessenta cápsulas",
              dosageInstructions:
                "Administrar 1 cápsula por via oral a cada 12 horas, sem interromper abruptamente.",
              notes: "Manipular em farmácia veterinária registrada no MAPA.",
            },
          ],
          attachedGuidanceBlocks: [
            {
              title: "Monitoramento de Medicações Controladas",
              bodyText:
                "Manter fora do alcance de crianças e outros animais. Nunca suspender o tratamento sem orientação médica veterinária.",
            },
          ],
          generalNotes: "Retorno em 30 dias para dosagem sérica e revisão hepática.",
        },
      });

      assertValidPdfBuffer(buf);
      expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(3);
    });

    it("renderiza rx_controlled (human_pharmacy_c1_c5, 2 vias, freeTextBody) sem warnings de wrap", async () => {
      const buf = await renderWithoutWrapWarnings({
        docCode: "CE-2026-0002",
        title: "Receita de Controle Especial — Farmácia Humana",
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: {
          docType: "rx_controlled",
          issueDate: "2026-12-21",
          city: "Resende",
          controlledCategory: "human_pharmacy_c1_c5",
          controlNumber: "MV00480272022-0002-2026",
          continuousUse: false,
          copiesCount: 2,
          guardianName: LEGAL_GUARDIAN.name,
          guardianCpf: LEGAL_GUARDIAN.cpf,
          guardianPhone: LEGAL_GUARDIAN.phone,
          items: [],
          freeTextBody:
            "Uso Oral — Farmácia Humana (Lista C1)\n1. Gabapentina 50 mg — 1 frasco (solução oral sem xilitol).\nAdministrar 0,5 mL por via oral a cada 12 horas por 15 dias.",
          generalNotes: "Proibida utilização de formulações contendo xilitol.",
        },
      });

      assertValidPdfBuffer(buf);
      expect((await PDFDocument.load(buf)).getPageCount()).toBeGreaterThanOrEqual(2);
    });

    it("renderiza Termo de Consentimento Informado — Uso de Trilostano (1 via e 2 vias) sem warnings de wrap", async () => {
      const tpl = getCfmvTermTemplate("tcle_trilostane");
      const basePayload = {
        docType: "consent_term" as const,
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        termKind: "tcle_trilostane" as const,
        officialTitle: tpl.officialTitle,
        anexoRef: tpl.anexoRef,
        serviceLocation: "Atendimento Domiciliar",
        guardianName: LEGAL_GUARDIAN.name,
        guardianCpf: LEGAL_GUARDIAN.cpf,
        guardianRg: "12.345.678-9",
        guardianAddress: "Rua das Palmeiras, 120 - Centro, Volta Redonda - RJ",
        petAgeOrBirth: "9 anos e 2 meses",
        procedureDescription: tpl.defaultProcedureText,
        risksAndGuidance: tpl.defaultRisksAndGuidance,
        declarationText: tpl.defaultDeclarationText,
        requiresGuardianSignature: true,
        includeWitnessLine: false,
      };

      const oneCopy = await renderWithoutWrapWarnings({
        docCode: "TRM-2026-0091",
        title: `${tpl.shortLabel} — Thor`,
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: { ...basePayload, includeSecondCopy: false },
      });
      assertValidPdfBuffer(oneCopy);
      expect((await PDFDocument.load(oneCopy)).getPageCount()).toBe(1);

      const twoCopies = await renderWithoutWrapWarnings({
        docCode: "TRM-2026-0092",
        title: `${tpl.shortLabel} — Thor`,
        issuer: ISSUER,
        patient: PATIENT,
        legalGuardian: LEGAL_GUARDIAN,
        payload: { ...basePayload, includeSecondCopy: true },
      });
      assertValidPdfBuffer(twoCopies);
      expect((await PDFDocument.load(twoCopies)).getPageCount()).toBe(2);
    });
  });
});
