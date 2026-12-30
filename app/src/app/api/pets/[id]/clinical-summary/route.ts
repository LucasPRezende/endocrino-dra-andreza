import { NextResponse, type NextRequest } from "next/server";
import { and, count, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicalNotes,
  documents,
  labMarkers,
  labReports,
  pets,
} from "@/db/schema";
import {
  AiConfigError,
  AiExtractionError,
  generateClinicalHistorySummaryWithGemini,
} from "@/lib/ai/clinical-summary";
import type {
  DocumentType,
  LabOrderPayload,
  ReferralReportPayload,
  RxCompoundedPayload,
  RxControlledPayload,
  RxSimplePayload,
} from "@/lib/api-types";
import { formatPetAgeFromBirthDate } from "@/lib/cfmv-terms";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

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

function readIssueDate(payloadJson: unknown, fallback: Date): string {
  if (
    payloadJson &&
    typeof payloadJson === "object" &&
    !Array.isArray(payloadJson)
  ) {
    const raw = (payloadJson as Record<string, unknown>).issueDate;
    if (typeof raw === "string") {
      const clean = raw.trim().slice(0, 10);
      if (isValidIsoYmd(clean)) {
        return clean;
      }
    }
  }
  return fallback.toISOString().slice(0, 10);
}

/**
 * Extrai apenas o conteúdo clínico objetivo do documento (sem nomes de
 * Responsável Legal, CPF, RG, telefone, e-mail ou endereço).
 */
function extractClinicalDocumentExcerpt(
  docType: DocumentType,
  payloadJson: unknown,
): string | null {
  if (
    !payloadJson ||
    typeof payloadJson !== "object" ||
    Array.isArray(payloadJson)
  ) {
    return null;
  }

  if (docType === "rx_simple" || docType === "rx_controlled") {
    const payload = payloadJson as Partial<RxSimplePayload | RxControlledPayload>;
    const items = Array.isArray(payload.items) ? payload.items : [];
    const lines = items
      .slice(0, 8)
      .map((item) => {
        const drug = typeof item?.drugName === "string" ? item.drugName.trim() : "";
        const pres =
          typeof item?.presentation === "string" ? item.presentation.trim() : "";
        const dosage =
          typeof item?.dosageInstructions === "string"
            ? item.dosageInstructions.trim()
            : "";
        return [drug, pres ? `(${pres})` : "", dosage ? `- ${dosage}` : ""]
          .filter(Boolean)
          .join(" ");
      })
      .filter(Boolean);

    if (lines.length > 0) {
      return lines.join("; ");
    }
    if (typeof payload.freeTextBody === "string" && payload.freeTextBody.trim()) {
      return payload.freeTextBody.trim().slice(0, 320);
    }
    return null;
  }

  if (docType === "rx_compounded") {
    const payload = payloadJson as Partial<RxCompoundedPayload>;
    const formulas = Array.isArray(payload.formulas) ? payload.formulas : [];
    const lines = formulas
      .slice(0, 6)
      .map((f) => {
        const active =
          typeof f?.activeIngredient === "string"
            ? f.activeIngredient.trim()
            : "";
        const conc =
          typeof f?.concentration === "string" ? f.concentration.trim() : "";
        const pos = typeof f?.posology === "string" ? f.posology.trim() : "";
        return [active, conc, pos ? `- ${pos}` : ""].filter(Boolean).join(" ");
      })
      .filter(Boolean);

    return lines.length > 0 ? lines.join("; ") : null;
  }

  if (docType === "lab_order") {
    const payload = payloadJson as Partial<LabOrderPayload>;
    const parts: string[] = [];
    if (
      typeof payload.clinicalIndication === "string" &&
      payload.clinicalIndication.trim()
    ) {
      parts.push(`Indicação: ${payload.clinicalIndication.trim()}`);
    }
    const examNames: string[] = [];
    if (Array.isArray(payload.selectedExams)) {
      for (const e of payload.selectedExams) {
        if (typeof e?.name === "string" && e.name.trim()) {
          examNames.push(e.name.trim());
        }
      }
    }
    if (Array.isArray(payload.customExams)) {
      for (const e of payload.customExams) {
        if (typeof e === "string" && e.trim()) {
          examNames.push(e.trim());
        }
      }
    }
    if (examNames.length > 0) {
      parts.push(`Exames: ${examNames.slice(0, 10).join(", ")}`);
    }
    return parts.length > 0 ? parts.join(" | ") : null;
  }

  if (docType === "referral_report") {
    const payload = payloadJson as Partial<ReferralReportPayload>;
    const parts: string[] = [];
    if (
      typeof payload.currentDiagnosis === "string" &&
      payload.currentDiagnosis.trim()
    ) {
      parts.push(`Diagnóstico: ${payload.currentDiagnosis.trim()}`);
    }
    if (
      typeof payload.referralReason === "string" &&
      payload.referralReason.trim()
    ) {
      parts.push(`Motivo: ${payload.referralReason.trim()}`);
    }
    if (
      typeof payload.activeMedications === "string" &&
      payload.activeMedications.trim()
    ) {
      parts.push(`Medicações: ${payload.activeMedications.trim()}`);
    }
    if (
      typeof payload.clinicalAlerts === "string" &&
      payload.clinicalAlerts.trim()
    ) {
      parts.push(`Alertas: ${payload.clinicalAlerts.trim()}`);
    }
    return parts.length > 0 ? parts.join(" | ") : null;
  }

  return null;
}

export async function POST(
  req: NextRequest,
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

  // Seleciona estritamente atributos clínicos anonimizados (nunca nome do pet,
  // internalNotes ou qualquer dado do Responsável Legal).
  const [pet] = await db
    .select({
      id: pets.id,
      species: pets.species,
      breed: pets.breed,
      sex: pets.sex,
      neutered: pets.neutered,
      birthDate: pets.birthDate,
      chronicConditions: pets.chronicConditions,
      allergies: pets.allergies,
      size: pets.size,
      temperament: pets.temperament,
    })
    .from(pets)
    .where(eq(pets.id, petId))
    .limit(1);

  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const [
    apptRows,
    weightRows,
    verifiedMarkerRows,
    verifiedReportCountRows,
    clinicalDocRows,
  ] = await Promise.all([
    db
      .select({
        scheduledAt: appointments.scheduledAt,
        visitType: appointments.visitType,
        weightKg: clinicalNotes.weightKg,
        bcs1To9: clinicalNotes.bcs1To9,
        systolicBp: clinicalNotes.systolicBp,
        diagnosisTags: clinicalNotes.diagnosisTags,
        assessmentText: clinicalNotes.assessmentText,
        planText: clinicalNotes.planText,
      })
      .from(appointments)
      .leftJoin(clinicalNotes, eq(clinicalNotes.appointmentId, appointments.id))
      .where(
        and(
          eq(appointments.petId, petId),
          ne(appointments.status, "cancelled"),
          ne(appointments.status, "no_show"),
        ),
      )
      .orderBy(desc(appointments.scheduledAt)),
    db
      .select({
        measuredAt: labMarkers.measuredAt,
        valueNumeric: labMarkers.valueNumeric,
      })
      .from(labMarkers)
      .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
      .where(
        and(
          eq(labMarkers.petId, petId),
          eq(labMarkers.markerCode, "WEIGHT"),
          or(
            isNull(labMarkers.labReportId),
            ne(labReports.status, "draft_ai"),
          ),
        ),
      )
      .orderBy(desc(labMarkers.measuredAt)),
    db
      .select({
        measuredAt: labMarkers.measuredAt,
        markerCode: labMarkers.markerCode,
        valueNumeric: labMarkers.valueNumeric,
        unit: labMarkers.unit,
      })
      .from(labMarkers)
      .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
      .where(
        and(
          eq(labMarkers.petId, petId),
          ne(labMarkers.markerCode, "WEIGHT"),
          or(
            isNull(labMarkers.labReportId),
            ne(labReports.status, "draft_ai"),
          ),
        ),
      )
      .orderBy(desc(labMarkers.measuredAt)),
    db
      .select({ value: count() })
      .from(labReports)
      .where(
        and(
          eq(labReports.petId, petId),
          ne(labReports.status, "draft_ai"),
        ),
      ),
    db
      .select({
        docType: documents.docType,
        title: documents.title,
        payloadJson: documents.payloadJson,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(
        and(
          eq(documents.petId, petId),
          inArray(documents.docType, [
            "rx_simple",
            "rx_compounded",
            "rx_controlled",
            "lab_order",
            "referral_report",
          ]),
        ),
      )
      .orderBy(desc(documents.createdAt)),
  ]);

  const appointmentsInput = apptRows.map((a) => ({
    date: a.scheduledAt.toISOString().slice(0, 10),
    visitType: a.visitType,
    weightKg:
      a.weightKg !== null && Number.isFinite(Number.parseFloat(a.weightKg))
        ? Number.parseFloat(a.weightKg)
        : null,
    bcs1To9: a.bcs1To9 ?? null,
    systolicBp: a.systolicBp ?? null,
    diagnosisTags: a.diagnosisTags ?? [],
    assessmentText: a.assessmentText ?? null,
    planText: a.planText ?? null,
  }));

  const weightInput = weightRows
    .map((w) => ({
      date: w.measuredAt.toISOString().slice(0, 10),
      valueKg: Number(w.valueNumeric),
    }))
    .filter((w) => Number.isFinite(w.valueKg));

  const verifiedLabMarkersInput = verifiedMarkerRows
    .map((m) => ({
      date: m.measuredAt.toISOString().slice(0, 10),
      markerCode: m.markerCode,
      valueNumeric: Number(m.valueNumeric),
      unit: m.unit,
    }))
    .filter((m) => Number.isFinite(m.valueNumeric));

  const documentsInput = clinicalDocRows.map((d) => ({
    issueDate: readIssueDate(d.payloadJson, d.createdAt),
    docType: d.docType,
    title: d.title,
    clinicalExcerpt: extractClinicalDocumentExcerpt(
      d.docType as DocumentType,
      d.payloadJson,
    ),
  }));

  const verifiedLabReportsCount = Number(
    verifiedReportCountRows[0]?.value ?? 0,
  );

  let summary;
  try {
    summary = await generateClinicalHistorySummaryWithGemini({
      patient: {
        species: pet.species,
        breed: pet.breed ?? null,
        sex: pet.sex,
        neutered: pet.neutered,
        approxAgeText: formatPetAgeFromBirthDate(pet.birthDate),
        chronicConditions: pet.chronicConditions ?? null,
        allergies: pet.allergies ?? null,
        size: pet.size ?? null,
        temperament: pet.temperament ?? null,
      },
      appointments: appointmentsInput,
      weightMarkers: weightInput,
      verifiedLabMarkers: verifiedLabMarkersInput,
      documents: documentsInput,
      verifiedLabReportsCount,
    });
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiExtractionError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Falha ao gerar o resumo clínico com IA." },
      { status: 502 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "pet.clinical_summary_generated",
    entityType: "pet",
    entityId: petId,
    metadata: {
      appointmentsCount: appointmentsInput.length,
      documentsCount: documentsInput.length,
      verifiedLabReportsCount,
      verifiedLabMarkersCount: verifiedLabMarkersInput.length,
      weightRecordsCount: weightInput.length,
    },
    req,
  });

  return NextResponse.json({ summary }, { status: 200 });
}
