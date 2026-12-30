import { describe, expect, it } from "vitest";
import {
  CFMV_TERMS_LIST,
  CONSENT_TERM_KINDS,
  formatPetAgeFromBirthDate,
  getCfmvTermTemplate,
} from "@/lib/cfmv-terms";
import {
  DEFAULT_WA_TEMPLATES,
  DOCUMENT_CODE_PREFIX,
  DOCUMENT_TYPE_LABELS,
  LAB_ORDER_CATALOG,
  REFERRAL_SPECIALTY_PRESETS,
  RX_CONTROLLED_CATEGORY_META,
  RX_ITEM_ORIGIN_LABELS,
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
  formatControlledRxNumber,
  formatDocumentCode,
  getTutorMissingFields,
  isControlledRxDocument,
} from "@/lib/documents-domain";
import {
  createDocumentSchema,
  createReceiptFromEntrySchema,
  createTemplateSchema,
  totpActionSchema,
  updateSettingsSchema,
  updateTemplateSchema,
} from "@/lib/validators/documents";
import {
  createGuidanceBlockSchema,
  updateGuidanceBlockSchema,
} from "@/lib/validators/guidance-blocks";
import { petListQuerySchema, updatePetSchema } from "@/lib/validators/pets";
import {
  buildDocumentShareMessage,
  buildPaymentReceiptMessage,
  renderWaTemplate,
} from "@/lib/whatsapp-templates";

describe("domínio de documentos timbrados (Sprint 4)", () => {
  describe("formatDocumentCode", () => {
    it("gera códigos padronizados e preenchidos com zeros à esquerda para todos os tipos", () => {
      expect(DOCUMENT_CODE_PREFIX.rx_simple).toBe("RX");
      expect(DOCUMENT_CODE_PREFIX.rx_compounded).toBe("RX");
      expect(DOCUMENT_CODE_PREFIX.lab_order).toBe("EX");
      expect(DOCUMENT_CODE_PREFIX.referral_report).toBe("CR");
      expect(DOCUMENT_CODE_PREFIX.payment_receipt).toBe("REC");
      expect(DOCUMENT_CODE_PREFIX.clinic_settlement_pdf).toBe("EXT");
      expect(DOCUMENT_CODE_PREFIX.consent_term).toBe("TRM");

      expect(DOCUMENT_TYPE_LABELS.payment_receipt).toBe("Recibo de Pagamento");
      expect(DOCUMENT_TYPE_LABELS.consent_term).toBe("Termo / Atestado CFMV");

      expect(formatDocumentCode("rx_simple", 2026, 1)).toBe("RX-2026-0001");
      expect(formatDocumentCode("rx_compounded", 2026, 15)).toBe("RX-2026-0015");
      expect(formatDocumentCode("lab_order", 2026, 7)).toBe("EX-2026-0007");
      expect(formatDocumentCode("referral_report", 2026, 123)).toBe("CR-2026-0123");
      expect(formatDocumentCode("payment_receipt", 2026, 42)).toBe("REC-2026-0042");
      expect(formatDocumentCode("clinic_settlement_pdf", 2026, 1005)).toBe(
        "EXT-2026-1005",
      );
      expect(formatDocumentCode("consent_term", 2026, 3)).toBe("TRM-2026-0003");
    });

    it("rejeita ano ou sequência inválidos", () => {
      expect(() => formatDocumentCode("rx_simple", 1999, 1)).toThrow();
      expect(() => formatDocumentCode("rx_simple", 2026, 0)).toThrow();
      expect(() => formatDocumentCode("rx_simple", 2026, -3)).toThrow();
    });
  });

  describe("calculateCompoundedQuantity", () => {
    it("calcula baseUnits arredondado para cima e soma extraMarginUnits", () => {
      expect(
        calculateCompoundedQuantity({
          dosesPerDay: 2,
          durationDays: 30,
          extraMarginUnits: 0,
        }),
      ).toEqual({
        baseUnits: 60,
        extraMarginUnits: 0,
        totalUnits: 60,
      });

      expect(
        calculateCompoundedQuantity({
          dosesPerDay: 1.5,
          durationDays: 15,
          extraMarginUnits: 4,
        }),
      ).toEqual({
        baseUnits: 23,
        extraMarginUnits: 4,
        totalUnits: 27,
      });
    });

    it("rejeita entradas inválidas", () => {
      expect(() =>
        calculateCompoundedQuantity({
          dosesPerDay: 0,
          durationDays: 10,
          extraMarginUnits: 0,
        }),
      ).toThrow();
      expect(() =>
        calculateCompoundedQuantity({
          dosesPerDay: 1,
          durationDays: 10,
          extraMarginUnits: -1,
        }),
      ).toThrow();
    });
  });

  describe("buildAutomaticPrepInstructions & LAB_ORDER_CATALOG", () => {
    it("contém todos os exames essenciais do catálogo endocrinológico", () => {
      const codes = new Set(LAB_ORDER_CATALOG.map((item) => item.code));
      expect(codes.has("LDDST")).toBe(true);
      expect(codes.has("ACTH_STIM")).toBe(true);
      expect(codes.has("CORTISOL_POST_TRILOSTANE")).toBe(true);
      expect(codes.has("GLYCEMIC_CURVE")).toBe(true);
      expect(codes.has("FRUCTOSAMINE_LAB")).toBe(true);
      expect(codes.has("GLUCOSE_LAB")).toBe(true);
      expect(codes.has("T4_TOTAL_TSH")).toBe(true);
      expect(codes.has("LIPID_PROFILE")).toBe(true);
      expect(codes.has("BIOCHEM_PANEL")).toBe(true);
      expect(codes.has("HEMOG_CBC")).toBe(true);
      expect(codes.has("URINALYSIS_UPC")).toBe(true);
      expect(codes.has("SYSTOLIC_BP_MEAS")).toBe(true);
      expect(codes.has("US_ABDOMEN")).toBe(true);
    });

    it("deduplica blocos de preparo, ignora prepKey nulo e respeita ordem lógica", () => {
      const blocks = buildAutomaticPrepInstructions([
        "SYSTOLIC_BP_MEAS",
        "HEMOG_CBC",
        "LIPID_PROFILE",
        "FRUCTOSAMINE_LAB",
        "T4_TOTAL_TSH",
        "BIOCHEM_PANEL",
        "US_ABDOMEN",
        "LDDST",
        "ACTH_STIM",
        "CORTISOL_POST_TRILOSTANE",
        "GLYCEMIC_CURVE",
        "URINALYSIS_UPC",
      ]);

      expect(blocks.map((b) => b.prepKey)).toEqual([
        "lddst",
        "acth_trilostane",
        "glycemic_curve",
        "fasting_8_12h",
        "urinalysis",
        "blood_pressure",
      ]);

      const fastingCount = blocks.filter(
        (b) => b.prepKey === "fasting_8_12h",
      ).length;
      expect(fastingCount).toBe(1);

      const bpBlock = blocks.find((b) => b.prepKey === "blood_pressure")!;
      expect(bpBlock.instructions).toContain("Responsável Legal");
      expect(bpBlock.instructions).not.toMatch(/\btutor(es)?\b/i);
    });

    it("aplica janela customizada pós-trilostano ou usa padrão", () => {
      const defaultBlocks = buildAutomaticPrepInstructions([
        "CORTISOL_POST_TRILOSTANE",
      ]);
      expect(defaultBlocks[0].instructions).toContain(
        "4 a 6 horas após a administração da dose da manhã com alimento",
      );

      const customBlocks = buildAutomaticPrepInstructions(
        ["CORTISOL_POST_TRILOSTANE"],
        "3 a 5 horas pós-cápsula com refeição úmida",
      );
      expect(customBlocks[0].instructions).toContain(
        "3 a 5 horas pós-cápsula com refeição úmida",
      );
    });

    it("retorna lista vazia quando apenas exames sem preparo são selecionados", () => {
      expect(buildAutomaticPrepInstructions(["HEMOG_CBC", "DESCONHECIDO"])).toEqual([]);
    });
  });

  describe("centsToBrlInWords", () => {
    it("converte valores em centavos para extenso em pt-BR corretamente", () => {
      expect(centsToBrlInWords(0)).toBe("zero reais");
      expect(centsToBrlInWords(1)).toBe("um centavo");
      expect(centsToBrlInWords(100)).toBe("um real");
      expect(centsToBrlInWords(101)).toBe("um real e um centavo");
      expect(centsToBrlInWords(25050)).toBe(
        "duzentos e cinquenta reais e cinquenta centavos",
      );
      expect(centsToBrlInWords(35000)).toBe("trezentos e cinquenta reais");
      expect(centsToBrlInWords(100000)).toBe("mil reais");
      expect(centsToBrlInWords(125000)).toBe("mil duzentos e cinquenta reais");
      expect(centsToBrlInWords(1000000)).toBe("dez mil reais");
      expect(centsToBrlInWords(100000000)).toBe("um milhão de reais");
    });

    it("rejeita valores negativos ou não inteiros", () => {
      expect(() => centsToBrlInWords(-1)).toThrow();
      expect(() => centsToBrlInWords(12.5)).toThrow();
    });
  });

  describe("mensagens WhatsApp para documentos e recibos", () => {
    it("renderWaTemplate substitui variáveis e limpa linhas extras", () => {
      const rendered = renderWaTemplate(
        "Olá, {responsavel}!\n{opcional1}\n{opcional2}\nAté logo.",
        { responsavel: "Mariana", opcional1: "", opcional2: "" },
      );
      expect(rendered).toBe("Olá, Mariana!\n\nAté logo.");
    });

    it("buildDocumentShareMessage usa terminologia CRMV e inclui preparo destacado", () => {
      const msg = buildDocumentShareMessage({
        tutorName: "Ana Paula",
        petName: "Thor",
        docType: "lab_order",
        docCode: "EX-2026-0008",
        docTitle: "Painel Cushing",
        prepHighlight: "Jejum de 8 a 12 horas (água à vontade).",
      });

      expect(msg).toContain("Ana Paula");
      expect(msg).toContain("Pedido de Exames");
      expect(msg).toContain("EX-2026-0008");
      expect(msg).toContain("Thor");
      expect(msg).toContain("Painel Cushing");
      expect(msg).toContain("Jejum de 8 a 12 horas");
      expect(msg).not.toMatch(/\btutor(es)?\b/i);
    });

    it("buildPaymentReceiptMessage formata valor e aceita template customizado", () => {
      const msg = buildPaymentReceiptMessage({
        tutorName: "Carlos Silva",
        petName: "Mel",
        docCode: "REC-2026-0042",
        amountCents: 35000,
        paymentMethod: "Pix",
      });

      expect(msg).toContain("Carlos Silva");
      expect(msg).toContain("REC-2026-0042");
      expect(msg).toContain("Mel");
      expect(msg).toContain("R$ 350,00");
      expect(msg).toContain("Pix");
      expect(msg).not.toMatch(/\btutor(es)?\b/i);

      const customMsg = buildPaymentReceiptMessage({
        tutorName: "",
        petName: "Mel",
        docCode: "REC-2026-0043",
        amountCents: 25000,
        paymentMethod: "Cartão",
        customTemplate: "Recibo {codigo} para {responsavel}: {valor_total} ({forma_pagamento}).",
      });
      expect(customMsg).toBe(
        "Recibo REC-2026-0043 para Responsável Legal: R$ 250,00 (Cartão).",
      );

      const canonicalMsg = buildPaymentReceiptMessage({
        tutorName: "Carla Mendes",
        petName: "Mel",
        docCode: "REC-2026-0044",
        amountCents: 32000,
        paymentMethod: "Pix",
        customTemplate:
          "Olá {tutor_nome}, recibo {doc_codigo} de {pet_nome}: {valor_total} via {forma_pagamento}.",
      });
      expect(canonicalMsg).toBe(
        "Olá Carla Mendes, recibo REC-2026-0044 de Mel: R$ 320,00 via Pix.",
      );
    });

    it("DEFAULT_WA_TEMPLATES não usa a palavra Tutor", () => {
      for (const value of Object.values(DEFAULT_WA_TEMPLATES)) {
        expect(value).not.toMatch(/\btutor(es)?\b/i);
      }
    });
  });

  describe("validadores Zod de documentos, templates, configurações e 2FA", () => {
    it("valida os 5 tipos de criação de documentos", () => {
      const rx = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            drugName: "Levotiroxina Sódica",
            presentation: "Comprimido 100 mcg",
            quantity: "1 caixa (30 comprimidos)",
            dosageInstructions: "Administrar 1 comprimido a cada 12 horas.",
          },
        ],
      });
      expect(rx.success).toBe(true);

      const emptyLab = createDocumentSchema.safeParse({
        docType: "lab_order",
        issueDate: "2026-06-15",
        city: "Volta Redonda",
        selectedExams: [],
        customExams: [],
      });
      expect(emptyLab.success).toBe(false);
    });

    it("valida createReceiptFromEntrySchema, templates, settings e totpActionSchema", () => {
      expect(
        createReceiptFromEntrySchema.safeParse({
          petId: "11111111-1111-4111-8111-111111111111",
          paymentMethod: "Pix",
          consolidateAppointment: true,
        }).success,
      ).toBe(true);

      expect(
        createTemplateSchema.safeParse({
          title: "Protocolo Hipotireoidismo",
          docType: "rx_simple",
          conditionTag: "hipotireoidismo",
          itemsJson: [{ drugName: "Levotiroxina" }],
        }).success,
      ).toBe(true);

      expect(updateTemplateSchema.safeParse({}).success).toBe(false);

      expect(
        updateSettingsSchema.safeParse({
          vetName: "Andreza Moreira",
          crmv: "CRMV-RJ 17386",
          mapaRegistration: "MV00480272022",
          cpfCnpj: "123.456.789-00",
          phone: "(24) 99999-0000",
          email: "andreza.moreiras.vet@gmail.com",
          defaultReturnDays: 30,
          waTemplatesJson: DEFAULT_WA_TEMPLATES,
        }).success,
      ).toBe(true);

      expect(CFMV_TERMS_LIST.length).toBe(13);
      for (const kind of CONSENT_TERM_KINDS) {
        const tpl = getCfmvTermTemplate(kind);
        expect(tpl.officialTitle.length).toBeGreaterThan(10);
        if (kind === "tcle_trilostane") {
          expect(tpl.anexoRef).toContain("Trilostano");
          expect(tpl.defaultRisksAndGuidance).toContain("Insuficiência adrenal aguda");
          expect(tpl.defaultDeclarationText).toContain("WhatsApp");
        } else {
          expect(tpl.anexoRef).toContain("1.321/2020");
        }
        expect(tpl.defaultProcedureText.length).toBeGreaterThan(20);
        expect(tpl.defaultDeclarationText).not.toMatch(/\btutor(a|\(a\)|es)?\b/i);
      }

      expect(
        createDocumentSchema.safeParse({
          docType: "consent_term",
          termKind: "tcle_trilostane",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          guardianName: "Carla Mendes",
          procedureDescription: getCfmvTermTemplate("tcle_trilostane").defaultProcedureText,
          risksAndGuidance: getCfmvTermTemplate("tcle_trilostane").defaultRisksAndGuidance,
          declarationText: getCfmvTermTemplate("tcle_trilostane").defaultDeclarationText,
          includeWitnessLine: false,
          includeSecondCopy: true,
        }).success,
      ).toBe(true);

      expect(
        formatPetAgeFromBirthDate("2018-03-15", new Date("2026-06-20T12:00:00Z")),
      ).toBe("8 anos e 3 meses (nasc. 15/03/2018)");
      expect(
        formatPetAgeFromBirthDate("2026-03-21", new Date("2026-12-21T12:00:00Z")),
      ).toBe("9 meses (nasc. 21/03/2026)");
      expect(formatPetAgeFromBirthDate("invalida")).toBeNull();

      expect(
        createDocumentSchema.safeParse({
          docType: "consent_term",
          termKind: "tcle_exams",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          guardianName: "Carla Mendes",
          procedureDescription: "Teste de supressão com baixa dose de dexametasona.",
          includeWitnessLine: false,
          includeSecondCopy: true,
        }).success,
      ).toBe(true);

      expect(
        createDocumentSchema.safeParse({
          docType: "consent_term",
          termKind: "invalido",
          issueDate: "2026-12-21",
          city: "Volta Redonda",
          guardianName: "Carla Mendes",
          procedureDescription: "Teste.",
        }).success,
      ).toBe(false);

      expect(totpActionSchema.safeParse({ action: "setup" }).success).toBe(true);
      expect(
        totpActionSchema.safeParse({ action: "enable", code: "123456" }).success,
      ).toBe(true);
      expect(
        totpActionSchema.safeParse({ action: "enable", code: "12ab" }).success,
      ).toBe(false);
      expect(totpActionSchema.safeParse({ action: "disable" }).success).toBe(
        false,
      );
      expect(
        totpActionSchema.safeParse({
          action: "disable",
          password: "minha-senha-segura",
        }).success,
      ).toBe(true);
    });
  });

  describe("evoluções Onda 1 + Onda 2 (receita mista, controle especial, cadastro, encaminhamento e blocos)", () => {
    it("isControlledRxDocument identifica apenas rx_simple com Controle Especial no título ou payload", () => {
      expect(
        isControlledRxDocument({
          docType: "rx_simple",
          title: "Receita de Controle Especial — Fenobarbital",
        }),
      ).toBe(true);

      expect(
        isControlledRxDocument({
          docType: "rx_simple",
          title: "Receituário — Thor",
          payloadJson: {
            generalNotes: "Emitido como receituário de controle especial (2 vias).",
          },
        }),
      ).toBe(true);

      expect(
        isControlledRxDocument({
          docType: "rx_simple",
          title: "Receita Simples — Levotiroxina",
          payloadJson: { generalNotes: "Uso contínuo." },
        }),
      ).toBe(false);

      expect(
        isControlledRxDocument({
          docType: "lab_order",
          title: "Controle Especial — Exames",
        }),
      ).toBe(false);

      expect(
        isControlledRxDocument({
          docType: "referral_report",
          title: "Controle Especial — Carta",
        }),
      ).toBe(false);

      expect(
        isControlledRxDocument({
          docType: "consent_term",
          title: "Controle Especial — Termo",
        }),
      ).toBe(false);
    });

    it("getTutorMissingFields detecta telefone e CPF ausentes, placeholders ou curtos", () => {
      expect(getTutorMissingFields({ phone: "", cpf: null })).toEqual({
        missingPhone: true,
        missingCpf: true,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({ phone: "Não informado", cpf: "123.456.789-0" }),
      ).toEqual({
        missingPhone: true,
        missingCpf: true,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({
          phone: "sem telefone",
          cpf: "123.456.789-00",
        }),
      ).toEqual({
        missingPhone: true,
        missingCpf: false,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({
          phone: "pendente",
          cpf: "123.456.789-00",
        }),
      ).toEqual({
        missingPhone: true,
        missingCpf: false,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({
          phone: "12345",
          cpf: "12345678901",
        }),
      ).toEqual({
        missingPhone: true,
        missingCpf: false,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({
          phone: "(24) 9999-8888",
          cpf: null,
        }),
      ).toEqual({
        missingPhone: false,
        missingCpf: true,
        hasMissing: true,
      });

      expect(
        getTutorMissingFields({
          phone: "(24) 99999-8888",
          cpf: "123.456.789-00",
        }),
      ).toEqual({
        missingPhone: false,
        missingCpf: false,
        hasMissing: false,
      });
    });

    it("REFERRAL_SPECIALTY_PRESETS possui 6 especialidades únicas sem Tutor nem Endocrinologia", () => {
      expect(REFERRAL_SPECIALTY_PRESETS).toHaveLength(6);

      const keys = new Set(REFERRAL_SPECIALTY_PRESETS.map((p) => p.specialty));
      expect(keys.size).toBe(6);

      for (const preset of REFERRAL_SPECIALTY_PRESETS) {
        expect(preset.label.trim().length).toBeGreaterThan(0);
        expect(preset.defaultReason.trim().length).toBeGreaterThan(0);
        expect(preset.defaultAlerts.trim().length).toBeGreaterThan(0);
        expect(preset.label).not.toMatch(/\btutor(es)?\b/i);
        expect(preset.defaultReason).not.toMatch(/\btutor(es)?\b/i);
        expect(preset.label).not.toMatch(/endocrinologia/i);
        expect(preset.defaultReason).not.toMatch(/endocrinologia/i);
      }
    });

    it("RX_ITEM_ORIGIN_LABELS cobre veterinary, human_pharmacy e compounded", () => {
      expect(RX_ITEM_ORIGIN_LABELS.veterinary).toBe("Uso Veterinário");
      expect(RX_ITEM_ORIGIN_LABELS.human_pharmacy).toBe("Farmácia Humana");
      expect(RX_ITEM_ORIGIN_LABELS.compounded).toBe("Manipulado");
    });

    it("createDocumentSchema aceita receitas mistas, texto livre, blocos e encaminhamento especialista", () => {
      const humanItemRx = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [
          {
            route: "Via subcutânea",
            origin: "human_pharmacy",
            drugName: "Insulina Glargina 100 UI/mL",
            presentation: "Caneta descartável 3 mL",
            quantity: "1 unidade",
            dosageInstructions: "Aplicar 2 UI a cada 12 horas após alimentação.",
          },
        ],
      });
      expect(humanItemRx.success).toBe(true);

      const freeTextOnlyRx = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [],
        freeTextBody:
          "Uso humano (Farmácia Humana)\n1. Omeprazol 10 mg — 1 cápsula VO SID em jejum por 14 dias.",
      });
      expect(freeTextOnlyRx.success).toBe(true);

      const longNotes = "Orientação complementar. ".repeat(120);
      expect(longNotes.length).toBeGreaterThan(2000);
      expect(longNotes.length).toBeLessThanOrEqual(8000);

      const mixedRx = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [
          {
            route: "Via oral",
            origin: "veterinary",
            drugName: "Maropitant 16 mg",
            presentation: "Comprimido",
            quantity: "1 caixa",
            dosageInstructions: "1/2 comprimido VO SID se vômitos.",
          },
        ],
        freeTextBody:
          "Complemento livre: manter dieta pastosa morna em pequenas porções.",
        generalNotes: longNotes,
        attachedGuidanceBlocks: [
          {
            title: "Política de Acompanhamento via WhatsApp (48h)",
            bodyText: "Mensagens respondidas em até 48 horas úteis.",
          },
        ],
      });
      expect(mixedRx.success).toBe(true);

      const notesTooLong = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [],
        freeTextBody: "Texto válido.",
        generalNotes: "a".repeat(8001),
      });
      expect(notesTooLong.success).toBe(false);

      const emptyRx = createDocumentSchema.safeParse({
        docType: "rx_simple",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        items: [],
        freeTextBody: "   ",
      });
      expect(emptyRx.success).toBe(false);

      const compoundedWithGuidance = createDocumentSchema.safeParse({
        docType: "rx_compounded",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        formulas: [
          {
            activeIngredient: "Trilostano",
            concentration: "10 mg",
            pharmaceuticalForm: "Cápsula",
            vehicle: "Excipiente q.s.p.",
            dosesPerDay: 2,
            durationDays: 30,
            extraMarginUnits: 2,
            posology: "1 cápsula VO a cada 12 horas junto com alimento.",
          },
        ],
        attachedGuidanceBlocks: [
          {
            title: "Monitoramento e Sinais de Alerta — Trilostano (HAC)",
            bodyText: "Suspender e avisar em caso de vômitos ou apatia.",
          },
        ],
      });
      expect(compoundedWithGuidance.success).toBe(true);

      const specialistReferral = createDocumentSchema.safeParse({
        docType: "referral_report",
        issueDate: "2026-12-21",
        city: "Resende",
        reportMode: "specialist_referral",
        targetSpecialty: "cardiology",
        referralReason: "Solicita-se ecocardiograma para estadiamento.",
        clinicalFindings: "Sopro sistólico grau III/VI em foco mitral.",
        labSummary: "Bioquímica renal dentro da referência.",
        currentDiagnosis: "Hipotireoidismo controlado.",
        activeMedications: "Levotiroxina 100 mcg VO BID.",
        clinicalAlerts: "Atenção à pressão arterial sistólica.",
      });
      expect(specialistReferral.success).toBe(true);
      if (specialistReferral.success && specialistReferral.data.docType === "referral_report") {
        expect(specialistReferral.data.reportMode).toBe("specialist_referral");
        expect(specialistReferral.data.targetSpecialty).toBe("cardiology");
      }

      const legacyReferral = createDocumentSchema.safeParse({
        docType: "referral_report",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        referralReason: "Retorno à clínica de origem após avaliação.",
        clinicalFindings: "Paciente estável.",
        labSummary: "Frutosamina 310 umol/L.",
        currentDiagnosis: "Diabetes Mellitus estável.",
        activeMedications: "Insulina Glargina 3 UI BID.",
        clinicalAlerts: "Evitar corticoides.",
      });
      expect(legacyReferral.success).toBe(true);
      if (legacyReferral.success && legacyReferral.data.docType === "referral_report") {
        expect(legacyReferral.data.reportMode).toBeUndefined();
      }
    });

    it("valida petListQuerySchema (status), updatePetSchema (deceasedAt) e schemas de blocos de orientação", () => {
      expect(petListQuerySchema.parse({}).status).toBe("active");
      expect(petListQuerySchema.parse({ status: "deceased" }).status).toBe(
        "deceased",
      );
      expect(petListQuerySchema.parse({ status: "all" }).status).toBe("all");
      expect(
        petListQuerySchema.safeParse({ status: "archived" }).success,
      ).toBe(false);

      expect(
        updatePetSchema.safeParse({ deceasedAt: "2026-12-20" }).success,
      ).toBe(true);
      expect(updatePetSchema.safeParse({ deceasedAt: null }).success).toBe(
        true,
      );

      expect(
        createGuidanceBlockSchema.safeParse({
          title: "Protocolo de Insulinoterapia",
          categoryTag: "Insulinoterapia",
          bodyText: "Armazenar sob refrigeração entre 2 °C e 8 °C.",
        }).success,
      ).toBe(true);

      expect(
        createGuidanceBlockSchema.safeParse({
          title: "A",
          bodyText: "Curto",
        }).success,
      ).toBe(false);

      expect(
        updateGuidanceBlockSchema.safeParse({
          title: "Protocolo Atualizado",
        }).success,
      ).toBe(true);

      expect(updateGuidanceBlockSchema.safeParse({}).success).toBe(false);
    });
  });

  describe("Receita de Controle Especial (rx_controlled — Portarias MAPA 837/2025 e ANVISA 344/98)", () => {
    it("formatControlledRxNumber normaliza Cadastro MAPA, aplica fallback e rejeita entradas inválidas", () => {
      expect(formatControlledRxNumber("MV 00480272022", 2026, 1)).toBe(
        "MV00480272022-0001-2026",
      );
      expect(formatControlledRxNumber(null, 2026, 7)).toBe(
        "CRMV17386-0007-2026",
      );
      expect(formatControlledRxNumber("   ", 2026, 7)).toBe(
        "CRMV17386-0007-2026",
      );
      expect(() => formatControlledRxNumber("MV00480272022", 1999, 1)).toThrow();
      expect(() => formatControlledRxNumber("MV00480272022", 2026, 0)).toThrow();
      expect(() => formatControlledRxNumber("MV00480272022", 2026, -2)).toThrow();
    });

    it("isControlledRxDocument retorna true para docType rx_controlled independente do título ou payload", () => {
      expect(
        isControlledRxDocument({
          docType: "rx_controlled",
          title: "Receita — Thor",
          payloadJson: { generalNotes: "Sem palavra-chave" },
        }),
      ).toBe(true);
      expect(
        isControlledRxDocument({
          docType: "rx_controlled",
          title: "Prescrição",
        }),
      ).toBe(true);
    });

    it("RX_CONTROLLED_CATEGORY_META define vias padrão corretas (3 MAPA e 2 ANVISA 344/98)", () => {
      expect(RX_CONTROLLED_CATEGORY_META.mapa_compounded.defaultCopies).toBe(3);
      expect(
        RX_CONTROLLED_CATEGORY_META.human_pharmacy_c1_c5.defaultCopies,
      ).toBe(2);
    });

    it("createDocumentSchema valida rx_controlled (item estruturado, texto livre, uso contínuo + blocos e rejeição vazio)", () => {
      const structured = createDocumentSchema.safeParse({
        docType: "rx_controlled",
        controlledCategory: "human_pharmacy_c1_c5",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        guardianName: "Mariana Oliveira",
        items: [
          {
            route: "Via oral",
            drugName: "Fenobarbital",
            presentation: "Comprimido 50 mg",
            quantity: "1 caixa (30 comprimidos)",
            quantityInWords: "uma caixa com trinta comprimidos",
            dosageInstructions: "1/2 comprimido VO a cada 12 horas.",
          },
        ],
      });
      expect(structured.success).toBe(true);

      const freeTextOnly = createDocumentSchema.safeParse({
        docType: "rx_controlled",
        controlledCategory: "human_pharmacy_c1_c5",
        issueDate: "2026-12-21",
        city: "Resende",
        guardianName: "Mariana Oliveira",
        items: [],
        freeTextBody:
          "Gabapentina 50 mg — solução oral sem xilitol, 0,5 mL VO BID.",
      });
      expect(freeTextOnly.success).toBe(true);

      const continuousWithBlocks = createDocumentSchema.safeParse({
        docType: "rx_controlled",
        controlledCategory: "mapa_compounded",
        continuousUse: true,
        copiesCount: 3,
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        guardianName: "Mariana Oliveira",
        items: [
          {
            route: "Via oral",
            drugName: "Fenobarbital Manipulado",
            presentation: "Cápsula 30 mg",
            quantity: "60 cápsulas",
            dosageInstructions: "1 cápsula VO a cada 12 horas.",
          },
        ],
        attachedGuidanceBlocks: [
          {
            title: "Armazenamento Seguro de Controlados",
            bodyText: "Guardar em local seco, longe de crianças e animais.",
          },
        ],
      });
      expect(continuousWithBlocks.success).toBe(true);

      const emptyControlled = createDocumentSchema.safeParse({
        docType: "rx_controlled",
        controlledCategory: "mapa_compounded",
        issueDate: "2026-12-21",
        city: "Volta Redonda",
        guardianName: "Mariana Oliveira",
        items: [],
        freeTextBody: "   ",
      });
      expect(emptyControlled.success).toBe(false);
    });
  });
});
