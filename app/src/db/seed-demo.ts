import * as fs from "node:fs";
import * as path from "node:path";
import { and, eq, inArray, like } from "drizzle-orm";
import type {
  AiLabExtractionResultDTO,
  DocumentPayload,
  DocumentType,
} from "../lib/api-types";
import {
  DEFAULT_WA_TEMPLATES,
  DOCUMENT_CODE_PREFIX,
  LAB_ORDER_CATALOG,
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
  formatDocumentCode,
} from "../lib/documents-domain";
import { getBrasiliaDateYmd } from "../lib/finance-rules";
import { renderDocumentPdfBuffer } from "../lib/pdf/render-documents";
import {
  savePrivateDocumentPdf,
  savePrivateLabFile,
} from "../lib/storage/private-files";
import {
  appointments,
  clinicSettlements,
  clinicalNotes,
  documents,
  financialEntries,
  labMarkers,
  labReports,
  partnerClinics,
  pets,
  scheduleBlocks,
  settings,
  tutors,
} from "./schema";

function loadEnvIfNeeded(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "app/.env"),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toBrasiliaTimestamp(ymd: string, hhmm: string): Date {
  return new Date(`${ymd}T${hhmm}:00-03:00`);
}

function buildDemoLabPdfBuffer(petName: string): Buffer {
  const content = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 168 >>
stream
BT
/F1 14 Tf
50 760 Td
(Laboratorio Vet Sul - Laudo Demonstrativo) Tj
0 -26 Td
/F1 11 Tf
(Paciente: ${petName} | Glicemia: 312 mg/dL | Frutosamina: 495 umol/L | ALT: 88 U/L) Tj
ET
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000461 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
529
%%EOF
`;
  return Buffer.from(content, "utf8");
}

async function seedDemo(): Promise<void> {
  loadEnvIfNeeded();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set.");
  }

  const { db, queryClient } = await import("./index");

  const todayYmd = getBrasiliaDateYmd();
  const currentYm = todayYmd.slice(0, 7);
  const currentYear = Number.parseInt(todayYmd.slice(0, 4), 10);

  async function nextDocCode(docType: DocumentType): Promise<string> {
    const prefix = DOCUMENT_CODE_PREFIX[docType];
    const codePrefix = `${prefix}-${currentYear}-`;
    const rows = await db
      .select({ docCode: documents.docCode })
      .from(documents)
      .where(like(documents.docCode, `${codePrefix}%`));

    let maxSeq = 0;
    for (const r of rows) {
      const suffix = r.docCode.slice(codePrefix.length);
      if (/^\d+$/.test(suffix)) {
        const parsed = Number.parseInt(suffix, 10);
        if (parsed > maxSeq) maxSeq = parsed;
      }
    }
    return formatDocumentCode(docType, currentYear, maxSeq + 1);
  }

  async function ensureClinic(input: {
    name: string;
    city: string;
    address: string;
    whatsapp: string;
    financeContact: string;
    defaultRoomFeeCents: number;
    notes: string;
  }) {
    const [existing] = await db
      .select()
      .from(partnerClinics)
      .where(eq(partnerClinics.name, input.name))
      .limit(1);

    if (existing) return existing;

    const [created] = await db
      .insert(partnerClinics)
      .values({ ...input, isActive: true })
      .returning();
    console.log(`[seed-demo] Created clinic: ${input.name}`);
    return created;
  }

  async function ensureTutor(input: {
    name: string;
    cpf: string;
    phone: string;
    email: string;
    city: string;
    address: string;
    notes: string;
  }) {
    const [existing] = await db
      .select()
      .from(tutors)
      .where(eq(tutors.phone, input.phone))
      .limit(1);

    if (existing) return existing;

    const [created] = await db.insert(tutors).values(input).returning();
    console.log(`[seed-demo] Created Responsável Legal: ${input.name}`);
    return created;
  }

  async function ensurePet(input: {
    tutorId: string;
    referringClinicId: string | null;
    referringVetName: string | null;
    referringVetPhone: string | null;
    name: string;
    species: "dog" | "cat";
    breed: string;
    sex: "male" | "female";
    neutered: boolean;
    birthDate: string;
    coatColor: string;
    dietNotes: string;
    allergies: string | null;
  }) {
    const [existing] = await db
      .select()
      .from(pets)
      .where(and(eq(pets.tutorId, input.tutorId), eq(pets.name, input.name)))
      .limit(1);

    if (existing) return existing;

    const [created] = await db.insert(pets).values(input).returning();
    console.log(`[seed-demo] Created pet: ${input.name}`);
    return created;
  }

  async function ensureAppointment(input: {
    petId: string;
    locationType: "clinic" | "home";
    clinicId: string | null;
    city: string;
    addressOverride: string | null;
    scheduledAt: Date;
    durationMin: number;
    visitType:
      | "first_consult"
      | "return_free"
      | "return_paid"
      | "glycemic_curve"
      | "test_procedure";
    status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
    nextReturnDate: string | null;
    returnIntervalDays: number | null;
    notes: string;
  }) {
    const [existing] = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.petId, input.petId),
          eq(appointments.scheduledAt, input.scheduledAt),
        ),
      )
      .limit(1);

    if (existing) return existing;

    const [created] = await db.insert(appointments).values(input).returning();
    return created;
  }

  async function ensureClinicalNote(input: {
    appointmentId: string;
    petId: string;
    weightKg: string;
    bcs1To9: number;
    mcs: string;
    systolicBp: number;
    anamnesisJson: Record<string, unknown>;
    physicalExamText: string;
    diagnosisTags: string[];
    assessmentText: string;
    planText: string;
  }) {
    const [existing] = await db
      .select()
      .from(clinicalNotes)
      .where(eq(clinicalNotes.appointmentId, input.appointmentId))
      .limit(1);

    if (existing) return existing;

    const [created] = await db.insert(clinicalNotes).values(input).returning();
    return created;
  }

  async function ensureFinancialEntry(input: {
    appointmentId: string | null;
    clinicId: string | null;
    settlementId?: string | null;
    direction: "income" | "expense";
    category:
      | "consult"
      | "travel_fee"
      | "package"
      | "room_fee"
      | "fuel"
      | "supply"
      | "card_fee"
      | "tax"
      | "other";
    description: string;
    amountCents: number;
    status: "pending" | "paid" | "waived";
    competenceDate: string;
    dueDate?: string | null;
    paidAt?: Date | null;
    paymentMethod?: string | null;
  }) {
    const [existing] = await db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.description, input.description),
          eq(financialEntries.competenceDate, input.competenceDate),
          eq(financialEntries.category, input.category),
        ),
      )
      .limit(1);

    if (existing) return existing;

    const [created] = await db
      .insert(financialEntries)
      .values(input)
      .returning();
    return created;
  }

  async function ensureDocument(input: {
    pet: typeof pets.$inferSelect;
    tutor: typeof tutors.$inferSelect;
    appointmentId: string | null;
    financialEntryId?: string | null;
    docType: Exclude<DocumentType, "clinic_settlement_pdf">;
    title: string;
    payload: DocumentPayload;
    issuer: {
      vetName: string;
      crmv: string;
      cpfCnpj: string | null;
      phone: string;
      email: string;
    };
  }) {
    const [existing] = await db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.petId, input.pet.id),
          eq(documents.docType, input.docType),
          eq(documents.title, input.title),
        ),
      )
      .limit(1);

    if (existing) return existing;

    const docCode = await nextDocCode(input.docType);
    const pdfBuffer = await renderDocumentPdfBuffer({
      docCode,
      title: input.title,
      payload: input.payload,
      issuer: input.issuer,
      patient: {
        name: input.pet.name,
        species: input.pet.species,
        breed: input.pet.breed,
        sex: input.pet.sex,
      },
      legalGuardian: {
        name: input.tutor.name,
        cpf: input.tutor.cpf,
        phone: input.tutor.phone,
      },
    });

    const saved = await savePrivateDocumentPdf({
      petId: input.pet.id,
      docCode,
      variant: "original",
      buffer: pdfBuffer,
    });

    const [created] = await db
      .insert(documents)
      .values({
        docCode,
        appointmentId: input.appointmentId,
        financialEntryId: input.financialEntryId ?? null,
        petId: input.pet.id,
        docType: input.docType,
        title: input.title,
        payloadJson: input.payload,
        pdfUrl: saved.storageKey,
        signatureMode: "unsigned",
      })
      .returning();

    console.log(`[seed-demo] Created PDF document: ${docCode} (${input.title})`);
    return created;
  }

  try {
    // 0. Align settings.waTemplatesJson with Sprint 4 canonical variables if needed
    const [settingsRow] = await db.select().from(settings).limit(1);
    if (settingsRow) {
      const currentWa =
        settingsRow.waTemplatesJson &&
        typeof settingsRow.waTemplatesJson === "object"
          ? (settingsRow.waTemplatesJson as Record<string, unknown>)
          : {};
      const needsWaUpgrade =
        !currentWa.document_share ||
        !currentWa.payment_receipt ||
        String(currentWa.clinic_settlement ?? "").includes("{total_consultas}");

      if (needsWaUpgrade) {
        await db
          .update(settings)
          .set({
            waTemplatesJson: DEFAULT_WA_TEMPLATES,
            updatedAt: new Date(),
          })
          .where(eq(settings.id, settingsRow.id));
        console.log("[seed-demo] Aligned settings.waTemplatesJson to canonical placeholders.");
      }
    }

    const issuer = {
      vetName: settingsRow?.vetName || "Andreza Moreira",
      crmv: settingsRow?.crmv || "CRMV-RJ Nº 17386",
      mapaRegistration: settingsRow?.mapaRegistration ?? "MV00480272022",
      cpfCnpj: settingsRow?.cpfCnpj ?? null,
      phone: settingsRow?.phone || "(24) 99999-9999",
      email: settingsRow?.email || "andreza.moreiras.vet@gmail.com",
    };

    // 1. Partner Clinics (4 cities in Sul Fluminense)
    const clinicVr = await ensureClinic({
      name: "Clínica Veterinária Sul Fluminense",
      city: "Volta Redonda",
      address: "Av. Amaral Peixoto, 450 - Centro, Volta Redonda - RJ",
      whatsapp: "24999001122",
      financeContact: "Financeiro / Recepção",
      defaultRoomFeeCents: 6000,
      notes: "Clínica parceira exemplo em Volta Redonda.",
    });

    const clinicBm = await ensureClinic({
      name: "Centro Veterinário Barra Mansa",
      city: "Barra Mansa",
      address: "Rua Duque de Caxias, 180 - Centro, Barra Mansa - RJ",
      whatsapp: "24999003344",
      financeContact: "Administração",
      defaultRoomFeeCents: 7000,
      notes: "Clínica parceira exemplo em Barra Mansa.",
    });

    const clinicResende = await ensureClinic({
      name: "Hospital Veterinário Resende Pet",
      city: "Resende",
      address: "Av. Gustavo Jardim, 310 - Campos Elíseos, Resende - RJ",
      whatsapp: "24999114455",
      financeContact: "Coordenação Financeira (Mariana)",
      defaultRoomFeeCents: 6500,
      notes: "Estacionamento conveniado nos fundos; sala de especialidades 2.",
    });

    await ensureClinic({
      name: "Clínica Bem-Estar Animal",
      city: "Piraí",
      address: "Rua Barão do Piraí, 92 - Centro, Piraí - RJ",
      whatsapp: "24999225566",
      financeContact: "Recepção / Dr. Lucas",
      defaultRoomFeeCents: 5500,
      notes: "Atendimento quinzenal às quintas-feiras à tarde.",
    });

    // 2. Schedule Blocks for this week
    const blocksToEnsure = [
      {
        blockDate: todayYmd,
        startTime: "08:30",
        endTime: "12:30",
        city: "Volta Redonda",
        locationType: "clinic" as const,
        clinicId: clinicVr.id,
        notes: "Turno de endocrinologia — Clínica Sul Fluminense",
      },
      {
        blockDate: addDaysYmd(todayYmd, 1),
        startTime: "09:00",
        endTime: "13:00",
        city: "Barra Mansa",
        locationType: "clinic" as const,
        clinicId: clinicBm.id,
        notes: "Consultas e testes hormonais — Centro Vet Barra Mansa",
      },
      {
        blockDate: addDaysYmd(todayYmd, 2),
        startTime: "14:00",
        endTime: "18:00",
        city: "Resende",
        locationType: "home" as const,
        clinicId: null,
        notes: "Roteiro domiciliar em Resende e Região",
      },
    ];

    for (const blk of blocksToEnsure) {
      const [existingBlk] = await db
        .select({ id: scheduleBlocks.id })
        .from(scheduleBlocks)
        .where(
          and(
            eq(scheduleBlocks.blockDate, blk.blockDate),
            eq(scheduleBlocks.startTime, blk.startTime),
            eq(scheduleBlocks.city, blk.city),
          ),
        )
        .limit(1);

      if (!existingBlk) {
        await db.insert(scheduleBlocks).values(blk);
      }
    }

    // 3. Caso Demo 1 — Mel (Poodle, Diabetes Mellitus, Volta Redonda)
    const tutorCarla = await ensureTutor({
      name: "Carla Mendes Souza",
      cpf: "142.857.963-10",
      phone: "24998112201",
      email: "carla.mendes@exemplo.com",
      city: "Volta Redonda",
      address: "Rua 14, 210, Apto 302 - Vila Santa Cecília, Volta Redonda - RJ",
      notes: "Responsável muito aderente ao monitoramento glicêmico.",
    });

    const petMel = await ensurePet({
      tutorId: tutorCarla.id,
      referringClinicId: clinicVr.id,
      referringVetName: "Dra. Mariana Costa",
      referringVetPhone: "24998770011",
      name: "Mel",
      species: "dog",
      breed: "Poodle",
      sex: "female",
      neutered: true,
      birthDate: "2017-04-12",
      coatColor: "Champanhe",
      dietNotes: "Ração específica para cães diabéticos, 95 g às 08h e 95 g às 20h.",
      allergies: null,
    });

    const melD1 = addDaysYmd(todayYmd, -12);
    const melD2 = addDaysYmd(todayYmd, -4);
    const melFirstMonth = melD1.slice(0, 7) === currentYm ? melD1 : `${currentYm}-02`;
    const melReturnDay = melD2.slice(0, 7) === currentYm ? melD2 : `${currentYm}-05`;

    const melAppt1 = await ensureAppointment({
      petId: petMel.id,
      locationType: "clinic",
      clinicId: clinicVr.id,
      city: "Volta Redonda",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(melFirstMonth, "09:00"),
      durationMin: 60,
      visitType: "first_consult",
      status: "completed",
      nextReturnDate: melReturnDay,
      returnIntervalDays: 14,
      notes: "Primeira avaliação por poliúria, polidipsia e hiperglicemia persistente.",
    });

    const melAppt2 = await ensureAppointment({
      petId: petMel.id,
      locationType: "clinic",
      clinicId: clinicVr.id,
      city: "Volta Redonda",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(melReturnDay, "08:00"),
      durationMin: 90,
      visitType: "return_free",
      status: "completed",
      nextReturnDate: todayYmd,
      returnIntervalDays: 15,
      notes: "Retorno gratuito no prazo com curva glicêmica seriada.",
    });

    // Hoje para Central do Dia
    await ensureAppointment({
      petId: petMel.id,
      locationType: "clinic",
      clinicId: clinicVr.id,
      city: "Volta Redonda",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(todayYmd, "09:30"),
      durationMin: 60,
      visitType: "glycemic_curve",
      status: "confirmed",
      nextReturnDate: null,
      returnIntervalDays: 30,
      notes: "Reavaliação da curva glicêmica após ajuste para Glargina 3 UI BID.",
    });

    await ensureClinicalNote({
      appointmentId: melAppt1.id,
      petId: petMel.id,
      weightKg: "7.80",
      bcs1To9: 6,
      mcs: "mild_loss",
      systolicBp: 140,
      anamnesisJson: {
        polyuria: true,
        polydipsia: true,
        polyphagia: true,
        hyporexia: false,
        lethargy: true,
        heatIntolerance: false,
        restlessness: false,
        weightChange: true,
        alopeciaOrSkin: false,
        vomitingOrDiarrhea: false,
        notes: "Aumento importante de ingestão hídrica nas últimas 3 semanas.",
      },
      physicalExamText:
        "Mucosas róseas, TPC 2s, discreta catarata incipiente bilateral, abdome sem algia.",
      diagnosisTags: ["Diabetes Mellitus"],
      assessmentText:
        "Diabetes Mellitus canino em início de insulinoterapia, boa resposta clínica esperada.",
      planText:
        "Iniciar Insulina Glargina 3 UI SC a cada 12h após refeição fracionada + curva glicêmica em 14 dias.",
    });

    const existingMelMarkers = await db
      .select({ id: labMarkers.id })
      .from(labMarkers)
      .where(eq(labMarkers.petId, petMel.id))
      .limit(1);

    if (existingMelMarkers.length === 0) {
      const m45 = addDaysYmd(todayYmd, -45);
      const m20 = addDaysYmd(todayYmd, -20);
      const m3 = addDaysYmd(todayYmd, -3);
      const curveDay = addDaysYmd(todayYmd, -4);

      await db.insert(labMarkers).values([
        {
          petId: petMel.id,
          markerCode: "WEIGHT",
          valueNumeric: "8.200",
          unit: "kg",
          measuredAt: toBrasiliaTimestamp(m45, "09:00"),
          metaJson: { source: "manual" },
        },
        {
          petId: petMel.id,
          markerCode: "WEIGHT",
          valueNumeric: "7.800",
          unit: "kg",
          measuredAt: toBrasiliaTimestamp(m20, "09:00"),
          metaJson: { source: "soap" },
        },
        {
          petId: petMel.id,
          markerCode: "WEIGHT",
          valueNumeric: "7.650",
          unit: "kg",
          measuredAt: toBrasiliaTimestamp(m3, "09:30"),
          metaJson: { source: "soap" },
        },
        {
          petId: petMel.id,
          markerCode: "FRUCTOSAMINE",
          valueNumeric: "560.000",
          unit: "µmol/L",
          measuredAt: toBrasiliaTimestamp(m45, "10:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMel.id,
          markerCode: "FRUCTOSAMINE",
          valueNumeric: "435.000",
          unit: "µmol/L",
          measuredAt: toBrasiliaTimestamp(m20, "10:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMel.id,
          markerCode: "FRUCTOSAMINE",
          valueNumeric: "368.000",
          unit: "µmol/L",
          measuredAt: toBrasiliaTimestamp(m3, "10:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMel.id,
          markerCode: "SYSTOLIC_BP",
          valueNumeric: "145.000",
          unit: "mmHg",
          measuredAt: toBrasiliaTimestamp(m20, "09:00"),
          metaJson: { source: "soap" },
        },
        {
          petId: petMel.id,
          markerCode: "SYSTOLIC_BP",
          valueNumeric: "135.000",
          unit: "mmHg",
          measuredAt: toBrasiliaTimestamp(m3, "09:30"),
          metaJson: { source: "soap" },
        },
        // Curva Glicêmica completa (Nadir 118 às 14:00)
        ...[
          { time: "08:00", val: "310.000" },
          { time: "10:00", val: "242.000" },
          { time: "12:00", val: "164.000" },
          { time: "14:00", val: "118.000" },
          { time: "16:00", val: "176.000" },
          { time: "18:00", val: "248.000" },
        ].map((pt) => ({
          petId: petMel.id,
          markerCode: "GLUCOSE",
          valueNumeric: pt.val,
          unit: "mg/dL",
          measuredAt: toBrasiliaTimestamp(curveDay, pt.time),
          metaJson: {
            source: "glycemic_curve",
            sessionDate: curveDay,
            timeLabel: pt.time,
            insulinType: "Glargina",
            insulinDoseUi: 3,
            feedingTime: "07:45",
          },
        })),
      ]);
    }

    const melIncome = await ensureFinancialEntry({
      appointmentId: melAppt1.id,
      clinicId: clinicVr.id,
      direction: "income",
      category: "consult",
      description: "[Demo] 1ª Consulta — Mel (Carla Mendes Souza)",
      amountCents: 32000,
      status: "paid",
      competenceDate: melFirstMonth,
      paidAt: toBrasiliaTimestamp(melFirstMonth, "10:00"),
      paymentMethod: "Pix",
    });

    const melRoom1 = await ensureFinancialEntry({
      appointmentId: melAppt1.id,
      clinicId: clinicVr.id,
      direction: "expense",
      category: "room_fee",
      description: "[Demo] Taxa de sala — Mel (1ª Consulta)",
      amountCents: 6000,
      status: "pending",
      competenceDate: melFirstMonth,
    });

    const melRoom2 = await ensureFinancialEntry({
      appointmentId: melAppt2.id,
      clinicId: clinicVr.id,
      direction: "expense",
      category: "room_fee",
      description: "[Demo] Taxa de sala — Mel (Retorno gratuito no prazo)",
      amountCents: 6000,
      status: "pending",
      competenceDate: melReturnDay,
    });

    // Settlement fechado em aberto para Clínica Sul Fluminense no mês atual
    let [vrSettlement] = await db
      .select()
      .from(clinicSettlements)
      .where(
        and(
          eq(clinicSettlements.clinicId, clinicVr.id),
          eq(clinicSettlements.periodYm, currentYm),
        ),
      )
      .limit(1);

    if (!vrSettlement) {
      const [createdSettle] = await db
        .insert(clinicSettlements)
        .values({
          clinicId: clinicVr.id,
          periodYm: currentYm,
          totalConsultsCount: 2,
          totalAmountCents: 12000,
          status: "open",
        })
        .returning();
      vrSettlement = createdSettle;
    }

    if (vrSettlement) {
      await db
        .update(financialEntries)
        .set({ settlementId: vrSettlement.id })
        .where(
          inArray(financialEntries.id, [melRoom1.id, melRoom2.id]),
        );
    }

    await ensureDocument({
      pet: petMel,
      tutor: tutorCarla,
      appointmentId: melAppt1.id,
      docType: "rx_simple",
      title: "Prescrição Inicial — Insulina Glargina (Mel)",
      issuer,
      payload: {
        docType: "rx_simple",
        issueDate: melFirstMonth,
        city: "Volta Redonda",
        items: [
          {
            route: "Uso Subcutâneo (SC)",
            drugName: "Insulina Glargina 100 UI/mL",
            presentation: "Caneta aplicadora 100 UI/mL + seringas de 100 UI (0,3 mL)",
            quantity: "1 caneta + 1 caixa de seringas",
            dosageInstructions:
              "Aplicar 3 UI por via subcutânea a cada 12 horas (08h e 20h), sempre após a refeição completa.",
            notes: "Armazenar em geladeira (2°C a 8°C), sem congelar.",
          },
        ],
        generalNotes:
          "Manter dieta fracionada regular e observar apetite antes de cada aplicação.",
      },
    });

    await ensureDocument({
      pet: petMel,
      tutor: tutorCarla,
      appointmentId: melAppt1.id,
      financialEntryId: melIncome.id,
      docType: "payment_receipt",
      title: "Recibo de Pagamento — Consulta Mel",
      issuer,
      payload: {
        docType: "payment_receipt",
        issueDate: melFirstMonth,
        city: "Volta Redonda",
        payerName: tutorCarla.name,
        payerCpf: tutorCarla.cpf,
        petName: petMel.name,
        items: [
          {
            description: "1ª Consulta Endocrinológica — Mel (Poodle)",
            amountCents: 32000,
          },
        ],
        totalAmountCents: 32000,
        amountInWords: centsToBrlInWords(32000),
        paymentMethod: "Pix",
        notes: "Inclui retorno de acompanhamento dentro de 15 dias.",
      },
    });

    // 4. Caso Demo 2 — Bidu (Shih-Tzu, HAC/Cushing, Barra Mansa)
    const tutorRoberto = await ensureTutor({
      name: "Roberto Almeida Lima",
      cpf: "285.419.730-55",
      phone: "24998223302",
      email: "roberto.almeida@exemplo.com",
      city: "Barra Mansa",
      address: "Rua São Sebastião, 88 - Ano Bom, Barra Mansa - RJ",
      notes: "Prefere atendimento pela manhã em Barra Mansa.",
    });

    const petBidu = await ensurePet({
      tutorId: tutorRoberto.id,
      referringClinicId: clinicBm.id,
      referringVetName: "Dr. Felipe Nogueira",
      referringVetPhone: "24998880022",
      name: "Bidu",
      species: "dog",
      breed: "Shih-Tzu",
      sex: "male",
      neutered: true,
      birthDate: "2016-08-21",
      coatColor: "Branco e caramelo",
      dietNotes: "Ração sênior pequeno porte + controle de petiscos.",
      allergies: "Sensibilidade gastrointestinal a corticoides sistêmicos",
    });

    const biduPastDay =
      addDaysYmd(todayYmd, -10).slice(0, 7) === currentYm
        ? addDaysYmd(todayYmd, -10)
        : `${currentYm}-03`;

    const biduApptPast = await ensureAppointment({
      petId: petBidu.id,
      locationType: "clinic",
      clinicId: clinicBm.id,
      city: "Barra Mansa",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(biduPastDay, "10:00"),
      durationMin: 60,
      visitType: "first_consult",
      status: "completed",
      nextReturnDate: addDaysYmd(todayYmd, 3),
      returnIntervalDays: 14,
      notes: "Investigação de HAC: abdome abaulado, polidipsia e FA elevada.",
    });

    // Amanhã — confirmação WhatsApp 1 clique
    await ensureAppointment({
      petId: petBidu.id,
      locationType: "clinic",
      clinicId: clinicBm.id,
      city: "Barra Mansa",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, 1), "10:30"),
      durationMin: 45,
      visitType: "test_procedure",
      status: "scheduled",
      nextReturnDate: null,
      returnIntervalDays: 30,
      notes: "Coleta de Cortisol pós-Trilostano (4–6h após dose da manhã).",
    });

    await ensureClinicalNote({
      appointmentId: biduApptPast.id,
      petId: petBidu.id,
      weightKg: "6.40",
      bcs1To9: 7,
      mcs: "moderate_loss",
      systolicBp: 162,
      anamnesisJson: {
        polyuria: true,
        polydipsia: true,
        polyphagia: true,
        hyporexia: false,
        lethargy: false,
        heatIntolerance: true,
        restlessness: true,
        weightChange: false,
        alopeciaOrSkin: true,
        vomitingOrDiarrhea: false,
        notes: "Alopecia simétrica em flancos e pele fina com comedões.",
      },
      physicalExamText:
        "Abdome penduloso, hepatomegalia palpável discreta, PAS 162 mmHg.",
      diagnosisTags: ["HAC/Cushing"],
      assessmentText:
        "Hiperadrenocorticismo hipófise-dependente confirmado por LDDST.",
      planText:
        "Iniciar Trilostano 10 mg manipulado BID junto com alimento e reavaliar cortisol pós-Trilostano em 14 dias.",
    });

    const existingBiduMarkers = await db
      .select({ id: labMarkers.id })
      .from(labMarkers)
      .where(eq(labMarkers.petId, petBidu.id))
      .limit(1);

    if (existingBiduMarkers.length === 0) {
      const b30 = addDaysYmd(todayYmd, -30);
      await db.insert(labMarkers).values([
        {
          petId: petBidu.id,
          markerCode: "CORTISOL_BASAL",
          valueNumeric: "5.200",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(b30, "08:30"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "CORTISOL_4H",
          valueNumeric: "1.100",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(b30, "12:30"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "CORTISOL_8H",
          valueNumeric: "3.400",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(b30, "16:30"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "CORTISOL_POST_ACTH",
          valueNumeric: "4.600",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(biduPastDay, "13:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "ALP",
          valueNumeric: "840.000",
          unit: "U/L",
          measuredAt: toBrasiliaTimestamp(b30, "09:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "ALP",
          valueNumeric: "490.000",
          unit: "U/L",
          measuredAt: toBrasiliaTimestamp(biduPastDay, "10:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBidu.id,
          markerCode: "SYSTOLIC_BP",
          valueNumeric: "162.000",
          unit: "mmHg",
          measuredAt: toBrasiliaTimestamp(biduPastDay, "10:00"),
          metaJson: { source: "soap" },
        },
      ]);
    }

    await ensureFinancialEntry({
      appointmentId: biduApptPast.id,
      clinicId: clinicBm.id,
      direction: "income",
      category: "consult",
      description: "[Demo] 1ª Consulta — Bidu (Roberto Almeida Lima)",
      amountCents: 34000,
      status: "paid",
      competenceDate: biduPastDay,
      paidAt: toBrasiliaTimestamp(biduPastDay, "11:00"),
      paymentMethod: "Cartão de Crédito",
    });

    // Barra Mansa fica intencionalmente sem clinic_settlement fechado para testar "Fechar Mês" ao vivo!
    await ensureFinancialEntry({
      appointmentId: biduApptPast.id,
      clinicId: clinicBm.id,
      direction: "expense",
      category: "room_fee",
      description: "[Demo] Taxa de sala — Bidu (Centro Vet Barra Mansa)",
      amountCents: 7000,
      status: "pending",
      competenceDate: biduPastDay,
    });

    const trilCalc = calculateCompoundedQuantity({
      dosesPerDay: 2,
      durationDays: 30,
      extraMarginUnits: 2,
    });

    await ensureDocument({
      pet: petBidu,
      tutor: tutorRoberto,
      appointmentId: biduApptPast.id,
      docType: "rx_compounded",
      title: "Receita Manipulada — Trilostano 10 mg (Bidu)",
      issuer,
      payload: {
        docType: "rx_compounded",
        issueDate: biduPastDay,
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
            baseUnits: trilCalc.baseUnits,
            totalUnits: trilCalc.totalUnits,
            posology:
              "Administrar 1 cápsula por via oral a cada 12 horas, sempre junto ou logo após a alimentação.",
            notes: "Suspender em caso de letargia, vômito ou inapetência.",
          },
        ],
        generalNotes:
          "Retorno para dosagem de cortisol pós-Trilostano (4 a 6h após a cápsula da manhã).",
      },
    });

    await ensureDocument({
      pet: petBidu,
      tutor: tutorRoberto,
      appointmentId: biduApptPast.id,
      docType: "referral_report",
      title: "Laudo de Contra-referência — Dr. Felipe Nogueira",
      issuer,
      payload: {
        docType: "referral_report",
        issueDate: biduPastDay,
        city: "Barra Mansa",
        recipientClinicName: clinicBm.name,
        recipientVetName: "Dr. Felipe Nogueira",
        referralReason:
          "Retorno técnico após avaliação endocrinológica e confirmação diagnóstica de Hiperadrenocorticismo.",
        clinicalFindings:
          "Peso 6,40 kg, ECC 7/9, perda muscular moderada, abdome penduloso e PAS 162 mmHg.",
        labSummary:
          "LDDST compatível com HAC hipófise-dependente (Basal 5,2 / 4h 1,1 / 8h 3,4 µg/dL); FA reduzindo após início do controle.",
        currentDiagnosis: "Hiperadrenocorticismo (Cushing) + Hipertensão leve",
        activeMedications: "Trilostano 10 mg manipulado VO BID com alimento.",
        clinicalAlerts:
          "Atenção anestésica/cirúrgica: monitorar risco de hipoadrenocorticismo iatrogênico e hidratação caso apresente êmese ou anorexia.",
        reevaluationForecast: "Reavaliação endócrina programada em 14 dias.",
      },
    });

    // 5. Caso Demo 3 — Mia (Siamês, Hipertireoidismo Felino, Domiciliar Resende)
    const tutorFernanda = await ensureTutor({
      name: "Fernanda Oliveira Castro",
      cpf: "319.604.821-77",
      phone: "24998334403",
      email: "fernanda.castro@exemplo.com",
      city: "Resende",
      address: "Rua Pintor Nunes de Paula, 145 - Manejo, Resende - RJ",
      notes: "Atendimento domiciliar por estresse da gata em deslocamento.",
    });

    const petMia = await ensurePet({
      tutorId: tutorFernanda.id,
      referringClinicId: clinicResende.id,
      referringVetName: "Dra. Patrícia Rocha",
      referringVetPhone: "24998990033",
      name: "Mia",
      species: "cat",
      breed: "Siamês",
      sex: "female",
      neutered: true,
      birthDate: "2013-02-10",
      coatColor: "Seal Point",
      dietNotes: "Sachê renal/sênior + ração super premium fracionada 4x/dia.",
      allergies: null,
    });

    const miaPastDay =
      addDaysYmd(todayYmd, -8).slice(0, 7) === currentYm
        ? addDaysYmd(todayYmd, -8)
        : `${currentYm}-04`;

    const miaAppt = await ensureAppointment({
      petId: petMia.id,
      locationType: "home",
      clinicId: null,
      city: "Resende",
      addressOverride: tutorFernanda.address,
      scheduledAt: toBrasiliaTimestamp(miaPastDay, "15:00"),
      durationMin: 60,
      visitType: "first_consult",
      status: "completed",
      nextReturnDate: addDaysYmd(todayYmd, -2), // Em atraso para Radar de Retornos!
      returnIntervalDays: 21,
      notes: "Atendimento domiciliar: perda de peso apesar de apetite voraz.",
    });

    await ensureClinicalNote({
      appointmentId: miaAppt.id,
      petId: petMia.id,
      weightKg: "3.15",
      bcs1To9: 3,
      mcs: "moderate_loss",
      systolicBp: 168,
      anamnesisJson: {
        polyuria: true,
        polydipsia: true,
        polyphagia: true,
        hyporexia: false,
        lethargy: false,
        heatIntolerance: true,
        restlessness: true,
        weightChange: true,
        alopeciaOrSkin: false,
        vomitingOrDiarrhea: true,
        notes: "Vocalização noturna intensa e taquicardia.",
      },
      physicalExamText:
        "Nódulo tireoidiano palpável à direita, FC 220 bpm, sopro sistólico grau II/VI, PAS 168 mmHg.",
      diagnosisTags: ["Hipertireoidismo Felino"],
      assessmentText:
        "Hipertireoidismo felino com hipertensão sistólica secundária; monitorar função renal após eutireoidismo.",
      planText:
        "Metimazol transdérmico 2,5 mg BID + reavaliar T4 Total, Creatinina, SDMA e PAS em 21 dias.",
    });

    const existingMiaMarkers = await db
      .select({ id: labMarkers.id })
      .from(labMarkers)
      .where(eq(labMarkers.petId, petMia.id))
      .limit(1);

    if (existingMiaMarkers.length === 0) {
      const d40 = addDaysYmd(todayYmd, -40);
      await db.insert(labMarkers).values([
        {
          petId: petMia.id,
          markerCode: "T4_TOTAL",
          valueNumeric: "8.400",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(d40, "15:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMia.id,
          markerCode: "T4_TOTAL",
          valueNumeric: "3.100",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(miaPastDay, "15:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMia.id,
          markerCode: "CREATININE",
          valueNumeric: "1.450",
          unit: "mg/dL",
          measuredAt: toBrasiliaTimestamp(miaPastDay, "15:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMia.id,
          markerCode: "SDMA",
          valueNumeric: "13.000",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(miaPastDay, "15:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petMia.id,
          markerCode: "SYSTOLIC_BP",
          valueNumeric: "168.000",
          unit: "mmHg",
          measuredAt: toBrasiliaTimestamp(miaPastDay, "15:00"),
          metaJson: { source: "soap" },
        },
      ]);
    }

    await ensureFinancialEntry({
      appointmentId: miaAppt.id,
      clinicId: null,
      direction: "income",
      category: "consult",
      description: "[Demo] Consulta Domiciliar — Mia (Resende)",
      amountCents: 35000,
      status: "paid",
      competenceDate: miaPastDay,
      paidAt: toBrasiliaTimestamp(miaPastDay, "16:15"),
      paymentMethod: "Pix",
    });

    await ensureFinancialEntry({
      appointmentId: miaAppt.id,
      clinicId: null,
      direction: "income",
      category: "travel_fee",
      description: "[Demo] Taxa de deslocamento — Mia (Resende)",
      amountCents: 5000,
      status: "paid",
      competenceDate: miaPastDay,
      paidAt: toBrasiliaTimestamp(miaPastDay, "16:15"),
      paymentMethod: "Pix",
    });

    await ensureFinancialEntry({
      appointmentId: miaAppt.id,
      clinicId: null,
      direction: "expense",
      category: "fuel",
      description: "[Demo] Combustível + pedágio Resende — Mia",
      amountCents: 4200,
      status: "paid",
      competenceDate: miaPastDay,
      paidAt: toBrasiliaTimestamp(miaPastDay, "16:30"),
      paymentMethod: "Cartão de Débito",
    });

    const miaExamCodes = ["T4_TOTAL_TSH", "BIOCHEM_PANEL", "SYSTOLIC_BP_MEAS"];
    const miaSelectedExams = LAB_ORDER_CATALOG.filter((item) =>
      miaExamCodes.includes(item.code),
    ).map((item) => ({
      code: item.code,
      name: item.name,
      category: item.category,
      prepKey: item.prepKey,
    }));

    await ensureDocument({
      pet: petMia,
      tutor: tutorFernanda,
      appointmentId: miaAppt.id,
      docType: "lab_order",
      title: "Pedido de Controle Tireoidiano & Renal (Mia)",
      issuer,
      payload: {
        docType: "lab_order",
        issueDate: miaPastDay,
        city: "Resende",
        clinicalIndication:
          "Controle de Hipertireoidismo Felino em uso de Metimazol e rastreio de azotemia mascarada.",
        selectedExams: miaSelectedExams,
        customExams: [],
        prepBlocks: buildAutomaticPrepInstructions(miaExamCodes),
        generalNotes:
          "Realizar coleta em ambiente silencioso após aclimatação da paciente.",
      },
    });

    // 6. Caso Demo 4 — Bob (Golden Retriever, Agendamento HOJE pronto para concluir)
    const tutorMarcos = await ensureTutor({
      name: "Marcos Vinícius Ferreira",
      cpf: "410.223.890-12",
      phone: "24998445504",
      email: "marcos.ferreira@exemplo.com",
      city: "Volta Redonda",
      address: "Av. Paulo de Frontin, 512 - Aterrado, Volta Redonda - RJ",
      notes: "Cão dócil, atendimento em clínica parceira.",
    });

    const petBob = await ensurePet({
      tutorId: tutorMarcos.id,
      referringClinicId: clinicVr.id,
      referringVetName: "Dra. Mariana Costa",
      referringVetPhone: "24998770011",
      name: "Bob",
      species: "dog",
      breed: "Golden Retriever",
      sex: "male",
      neutered: true,
      birthDate: "2019-11-05",
      coatColor: "Dourado",
      dietNotes: "Ração Obesity Control, 210 g/dia divididas em 2 porções.",
      allergies: null,
    });

    // Agendamento HOJE ainda em status 'scheduled' para testar "Concluir + Lançar" ao vivo
    await ensureAppointment({
      petId: petBob.id,
      locationType: "clinic",
      clinicId: clinicVr.id,
      city: "Volta Redonda",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(todayYmd, "11:00"),
      durationMin: 60,
      visitType: "return_paid",
      status: "scheduled",
      nextReturnDate: null,
      returnIntervalDays: 45,
      notes: "Reavaliação de peso, ECC e T4 pós-levotiroxina.",
    });

    const existingBobMarkers = await db
      .select({ id: labMarkers.id })
      .from(labMarkers)
      .where(eq(labMarkers.petId, petBob.id))
      .limit(1);

    if (existingBobMarkers.length === 0) {
      await db.insert(labMarkers).values([
        {
          petId: petBob.id,
          markerCode: "WEIGHT",
          valueNumeric: "38.400",
          unit: "kg",
          measuredAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, -60), "11:00"),
          metaJson: { source: "soap" },
        },
        {
          petId: petBob.id,
          markerCode: "WEIGHT",
          valueNumeric: "36.100",
          unit: "kg",
          measuredAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, -30), "11:00"),
          metaJson: { source: "soap" },
        },
        {
          petId: petBob.id,
          markerCode: "T4_TOTAL",
          valueNumeric: "0.750",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, -60), "11:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBob.id,
          markerCode: "T4_TOTAL",
          valueNumeric: "2.300",
          unit: "µg/dL",
          measuredAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, -30), "11:00"),
          metaJson: { source: "lab_report" },
        },
        {
          petId: petBob.id,
          markerCode: "TSH",
          valueNumeric: "1.150",
          unit: "ng/mL",
          measuredAt: toBrasiliaTimestamp(addDaysYmd(todayYmd, -60), "11:00"),
          metaJson: { source: "lab_report" },
        },
      ]);
    }

    // 7. Caso Demo 5 — Luna (Gata, Exame draft_ai + Receita Pendente no Financeiro)
    const tutorJuliana = await ensureTutor({
      name: "Juliana Prado Martins",
      cpf: "502.711.340-88",
      phone: "24998556605",
      email: "juliana.prado@exemplo.com",
      city: "Volta Redonda",
      address: "Rua Jaime Martins, 67 - Jardim Paraíba, Volta Redonda - RJ",
      notes: "Combinou de pagar via Pix após envio dos exames.",
    });

    const petLuna = await ensurePet({
      tutorId: tutorJuliana.id,
      referringClinicId: clinicVr.id,
      referringVetName: "Dra. Mariana Costa",
      referringVetPhone: "24998770011",
      name: "Luna",
      species: "cat",
      breed: "SRD",
      sex: "female",
      neutered: true,
      birthDate: "2018-06-18",
      coatColor: "Tigrada cinza",
      dietNotes: "Ração seca + úmida para gatos adultos castrados.",
      allergies: null,
    });

    const lunaDay =
      addDaysYmd(todayYmd, -1).slice(0, 7) === currentYm
        ? addDaysYmd(todayYmd, -1)
        : todayYmd;

    const lunaAppt = await ensureAppointment({
      petId: petLuna.id,
      locationType: "clinic",
      clinicId: clinicVr.id,
      city: "Volta Redonda",
      addressOverride: null,
      scheduledAt: toBrasiliaTimestamp(lunaDay, "16:00"),
      durationMin: 60,
      visitType: "first_consult",
      status: "completed",
      nextReturnDate: addDaysYmd(todayYmd, 6),
      returnIntervalDays: 7,
      notes: "Triagem inicial de hiperglicemia felina; aguardando revisão de exame.",
    });

    // Conta a receber PENDENTE no Financeiro
    await ensureFinancialEntry({
      appointmentId: lunaAppt.id,
      clinicId: clinicVr.id,
      direction: "income",
      category: "consult",
      description: "[Demo] 1ª Consulta (A receber Pix) — Luna",
      amountCents: 30000,
      status: "pending",
      competenceDate: lunaDay,
      dueDate: addDaysYmd(todayYmd, 2),
    });

    // Laudo em estado draft_ai pronto para demonstrar conferência humana lado a lado!
    const existingLunaReport = await db
      .select({ id: labReports.id })
      .from(labReports)
      .where(eq(labReports.petId, petLuna.id))
      .limit(1);

    if (existingLunaReport.length === 0) {
      const savedPdf = await savePrivateLabFile({
        petId: petLuna.id,
        buffer: buildDemoLabPdfBuffer(petLuna.name),
      });

      const aiDraft: AiLabExtractionResultDTO = {
        labName: "Lab Vet Sul Diagnósticos",
        examDate: lunaDay,
        summaryNotes:
          "Valores extraídos automaticamente aguardando conferência clínica da médica veterinária.",
        markers: [
          {
            markerCode: "GLUCOSE",
            valueNumeric: 312,
            unit: "mg/dL",
            confidence: "high",
            sourceExcerpt: "Glicemia Sérica: 312 mg/dL (Ref. felinos: 70-150)",
          },
          {
            markerCode: "FRUCTOSAMINE",
            valueNumeric: 495,
            unit: "µmol/L",
            confidence: "high",
            sourceExcerpt: "Frutosamina: 495 umol/L (Ref.: 190-365)",
          },
          {
            markerCode: "ALT",
            valueNumeric: 88,
            unit: "U/L",
            confidence: "medium",
            sourceExcerpt: "ALT / TGP: 88 U/L",
          },
        ],
      };

      const [createdReport] = await db
        .insert(labReports)
        .values({
          petId: petLuna.id,
          appointmentId: lunaAppt.id,
          labName: "Lab Vet Sul Diagnósticos",
          examDate: lunaDay,
          fileUrl: savedPdf.storageKey,
          aiRawJson: aiDraft,
          status: "draft_ai",
          verifiedAt: null,
        })
        .returning();

      await db.insert(labMarkers).values(
        aiDraft.markers.map((m) => ({
          labReportId: createdReport.id,
          petId: petLuna.id,
          markerCode: m.markerCode,
          valueNumeric: m.valueNumeric.toFixed(3),
          unit: m.unit,
          measuredAt: toBrasiliaTimestamp(lunaDay, "16:00"),
          metaJson: { source: "lab_report", confidence: m.confidence },
        })),
      );
      console.log("[seed-demo] Created draft_ai lab report with private PDF for Luna.");
    }

    console.log("[seed-demo] Demonstration data verified/created successfully.");
  } finally {
    await queryClient.end();
  }
}

seedDemo()
  .then(() => {
    console.log("[seed-demo] Completed.");
  })
  .catch((err) => {
    console.error("[seed-demo] Failed:", err);
    process.exitCode = 1;
  });
