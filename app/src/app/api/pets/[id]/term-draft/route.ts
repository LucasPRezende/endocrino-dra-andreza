import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicalNotes,
  documents,
  partnerClinics,
} from "@/db/schema";
import type {
  ConsentTermKind,
  LabOrderPayload,
  RxCompoundedPayload,
  RxControlledPayload,
  RxSimplePayload,
  TermDraftDTO,
} from "@/lib/api-types";
import {
  CFMV_TERMS_CATALOG,
  formatPetAgeFromBirthDate,
} from "@/lib/cfmv-terms";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { loadPetDocumentContext } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

function extractExamOrderSummary(doc: typeof documents.$inferSelect): string | null {
  if (
    !doc.payloadJson ||
    typeof doc.payloadJson !== "object" ||
    Array.isArray(doc.payloadJson)
  ) {
    return null;
  }

  const payload = doc.payloadJson as Partial<LabOrderPayload>;
  const names: string[] = [];

  for (const exam of payload.selectedExams ?? []) {
    if (exam?.name?.trim()) names.push(exam.name.trim());
  }
  for (const custom of payload.customExams ?? []) {
    if (typeof custom === "string" && custom.trim()) names.push(custom.trim());
  }

  if (names.length === 0) return null;
  return `Realização dos exames solicitados (${doc.docCode}): ${names.join("; ")}.`;
}

function extractMedsSummary(
  rxDocs: Array<typeof documents.$inferSelect>,
): string | null {
  const lines: string[] = [];

  const latestSimple = rxDocs.find((d) => d.docType === "rx_simple");
  if (
    latestSimple?.payloadJson &&
    typeof latestSimple.payloadJson === "object" &&
    "items" in latestSimple.payloadJson
  ) {
    const payload = latestSimple.payloadJson as RxSimplePayload;
    for (const item of payload.items ?? []) {
      if (item?.drugName?.trim()) {
        lines.push(`${item.drugName.trim()} (${item.presentation?.trim() || item.route})`);
      }
    }
  }

  const latestCompounded = rxDocs.find((d) => d.docType === "rx_compounded");
  if (
    latestCompounded?.payloadJson &&
    typeof latestCompounded.payloadJson === "object" &&
    "formulas" in latestCompounded.payloadJson
  ) {
    const payload = latestCompounded.payloadJson as RxCompoundedPayload;
    for (const formula of payload.formulas ?? []) {
      if (formula?.activeIngredient?.trim()) {
        lines.push(
          `${formula.activeIngredient.trim()} ${formula.concentration?.trim() || ""}`.trim(),
        );
      }
    }
  }

  const latestControlled = rxDocs.find((d) => d.docType === "rx_controlled");
  if (
    latestControlled?.payloadJson &&
    typeof latestControlled.payloadJson === "object" &&
    "items" in latestControlled.payloadJson
  ) {
    const payload = latestControlled.payloadJson as RxControlledPayload;
    for (const item of payload.items ?? []) {
      if (item?.drugName?.trim()) {
        lines.push(
          `${item.drugName.trim()} (${item.presentation?.trim() || item.route})`,
        );
      }
    }
  }

  if (lines.length === 0) return null;
  return lines.join(", ");
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const petId = parsedId.data;

  const petContext = await loadPetDocumentContext(petId);
  if (!petContext) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const [latestApptRows, latestNoteRows, labOrderRows, rxRows] =
    await Promise.all([
      db
        .select({
          city: appointments.city,
          locationType: appointments.locationType,
          clinicName: partnerClinics.name,
        })
        .from(appointments)
        .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
        .where(eq(appointments.petId, petId))
        .orderBy(desc(appointments.scheduledAt))
        .limit(1),
      db
        .select({
          weightKg: clinicalNotes.weightKg,
          diagnosisTags: clinicalNotes.diagnosisTags,
          assessmentText: clinicalNotes.assessmentText,
          planText: clinicalNotes.planText,
        })
        .from(clinicalNotes)
        .where(eq(clinicalNotes.petId, petId))
        .orderBy(desc(clinicalNotes.updatedAt))
        .limit(1),
      db
        .select()
        .from(documents)
        .where(
          and(eq(documents.petId, petId), eq(documents.docType, "lab_order")),
        )
        .orderBy(desc(documents.createdAt))
        .limit(1),
      db
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.petId, petId),
            inArray(documents.docType, [
              "rx_simple",
              "rx_compounded",
              "rx_controlled",
            ]),
          ),
        )
        .orderBy(desc(documents.createdAt))
        .limit(10),
    ]);

  const latestAppt = latestApptRows[0] ?? null;
  const latestNote = latestNoteRows[0] ?? null;
  const latestLabOrder = labOrderRows[0] ?? null;

  const serviceLocation = latestAppt
    ? latestAppt.locationType === "clinic" && latestAppt.clinicName?.trim()
      ? latestAppt.clinicName.trim()
      : "Atendimento Domiciliar"
    : petContext.referringClinic?.name?.trim() || "Atendimento Domiciliar";

  const city =
    latestAppt?.city?.trim() ||
    petContext.tutor.city?.trim() ||
    "Volta Redonda";

  const petAgeText = formatPetAgeFromBirthDate(petContext.pet.birthDate);
  const suggestedProcedures: Partial<Record<ConsentTermKind, string>> = {};
  const sources: string[] = [];

  if (latestLabOrder) {
    const examText = extractExamOrderSummary(latestLabOrder);
    if (examText) {
      suggestedProcedures.tcle_exams = examText;
      sources.push(`pedido ${latestLabOrder.docCode}`);
    }
  }

  const medsSummary = extractMedsSummary(rxRows);
  const planSnippet = latestNote?.planText?.trim() || null;
  const diagnosisTags = (latestNote?.diagnosisTags ?? [])
    .map((t) => t.trim())
    .filter(Boolean);
  const diagnosisSummary =
    diagnosisTags.length > 0
      ? diagnosisTags.join(", ")
      : latestNote?.assessmentText?.trim() || null;

  if (medsSummary || planSnippet) {
    const parts: string[] = [];
    if (medsSummary) {
      parts.push(`Terapia medicamentosa em curso/proposta: ${medsSummary}.`);
    }
    if (planSnippet) {
      parts.push(`Conduta clínica: ${planSnippet}`);
    }
    suggestedProcedures.tcle_risk_therapy = parts.join(" ");
    if (medsSummary) sources.push("última receita");
  }

  if (medsSummary && /trilostan/i.test(medsSummary)) {
    const trilostaneEntry = medsSummary
      .split(",")
      .map((s) => s.trim())
      .find((s) => /trilostan/i.test(s));
    const baseText = CFMV_TERMS_CATALOG.tcle_trilostane.defaultProcedureText;
    suggestedProcedures.tcle_trilostane = trilostaneEntry
      ? `${baseText}\n\nPrescrição registrada em prontuário: ${trilostaneEntry}.`
      : baseText;
  }

  if (diagnosisSummary) {
    suggestedProcedures.tcle_hospitalization = `Internação veterinária para estabilização e monitorização clínica relacionada a: ${diagnosisSummary}.`;
    suggestedProcedures.tcle_anesthesia = `Sedação / anestesia veterinária para procedimento diagnóstico ou terapêutico em paciente com histórico de: ${diagnosisSummary}.`;
    suggestedProcedures.tcle_surgery = `Procedimento cirúrgico veterinário indicado após avaliação clínica (quadro: ${diagnosisSummary}).`;
    sources.push("última avaliação clínica");
  }

  const obsParts: string[] = [];
  if (petContext.pet.allergies?.trim()) {
    obsParts.push(
      `Alergias / restrições relatadas: ${petContext.pet.allergies.trim()}.`,
    );
  }
  if (latestNote?.weightKg !== null && latestNote?.weightKg !== undefined) {
    const w = String(latestNote.weightKg).replace(".", ",");
    obsParts.push(`Peso registrado em prontuário: ${w} kg.`);
  }

  const draft: TermDraftDTO = {
    petId,
    serviceLocation,
    city,
    petAgeText,
    suggestedProcedures,
    suggestedObservations: obsParts.join(" "),
    sourceSummary:
      sources.length > 0
        ? `Dados puxados automaticamente do prontuário (${sources.join(", ")}).`
        : null,
  };

  return NextResponse.json({ draft }, { status: 200 });
}
