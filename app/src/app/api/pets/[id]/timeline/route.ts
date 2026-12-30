import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  appointments,
  clinicalNotes,
  documents,
  labMarkers,
  labReports,
  partnerClinics,
  petAttachments,
} from "@/db/schema";
import type {
  AppointmentStatus,
  DocumentType,
  LabReportStatus,
  PetAttachmentCategory,
  TimelineEventDTO,
  TimelineEventType,
  VisitType,
} from "@/lib/api-types";
import {
  DOCUMENT_TYPE_LABELS,
  isControlledRxDocument,
} from "@/lib/documents-domain";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { pets } from "@/db/schema";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const timelineTypeFilterSchema = z.enum(
  ["appointment", "document", "lab_report", "weight", "attachment"],
  {
    errorMap: () => ({
      message:
        "Filtro type inválido. Use 'appointment', 'document', 'lab_report', 'weight' ou 'attachment'.",
    }),
  },
);

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  first_consult: "1ª Consulta",
  return_free: "Retorno Gratuito",
  return_paid: "Retorno Pago",
  glycemic_curve: "Curva Glicêmica",
  test_procedure: "Teste / Procedimento",
};

const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Agendado",
  confirmed: "Confirmado",
  completed: "Concluído",
  cancelled: "Cancelado",
  no_show: "Faltou",
};

const LAB_STATUS_LABELS: Record<LabReportStatus, string> = {
  draft_ai: "Rascunho IA",
  verified: "Confirmado",
  manual: "Manual",
};

const ATTACHMENT_CATEGORY_LABELS: Record<PetAttachmentCategory, string> = {
  imaging_report: "Laudo de Imagem",
  clinical_photo: "Foto Clínica",
  other: "Outro Anexo",
};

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

function dateYmdToIsoNoon(
  ymd: string | null | undefined,
  fallback: Date,
): string {
  if (typeof ymd === "string") {
    const clean = ymd.trim().slice(0, 10);
    if (isValidIsoYmd(clean)) {
      return `${clean}T12:00:00.000Z`;
    }
  }
  return fallback.toISOString();
}

function readIssueDateFromPayload(payloadJson: unknown): string | null {
  if (
    !payloadJson ||
    typeof payloadJson !== "object" ||
    Array.isArray(payloadJson)
  ) {
    return null;
  }
  const raw = (payloadJson as Record<string, unknown>).issueDate;
  return typeof raw === "string" ? raw : null;
}

function formatWeightKg(value: number): string {
  return `${value.toFixed(2).replace(".", ",")} kg`;
}

export async function GET(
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

  const rawType = req.nextUrl.searchParams.get("type")?.trim() || undefined;
  let filterType: TimelineEventType | undefined;
  if (rawType !== undefined) {
    const parsedType = timelineTypeFilterSchema.safeParse(rawType);
    if (!parsedType.success) {
      return validationErrorResponse(parsedType.error);
    }
    filterType = parsedType.data;
  }

  const [pet] = await db
    .select({ id: pets.id })
    .from(pets)
    .where(eq(pets.id, petId))
    .limit(1);

  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const need = (t: TimelineEventType) => !filterType || filterType === t;

  const [apptRows, docRows, labRows, weightRows, attachmentRows] =
    await Promise.all([
      need("appointment")
        ? db
            .select({
              id: appointments.id,
              scheduledAt: appointments.scheduledAt,
              visitType: appointments.visitType,
              status: appointments.status,
              city: appointments.city,
              locationType: appointments.locationType,
              clinicName: partnerClinics.name,
              weightKg: clinicalNotes.weightKg,
              diagnosisTags: clinicalNotes.diagnosisTags,
            })
            .from(appointments)
            .leftJoin(
              clinicalNotes,
              eq(clinicalNotes.appointmentId, appointments.id),
            )
            .leftJoin(
              partnerClinics,
              eq(appointments.clinicId, partnerClinics.id),
            )
            .where(eq(appointments.petId, petId))
            .orderBy(desc(appointments.scheduledAt))
        : Promise.resolve([]),
      need("document")
        ? db
            .select({
              id: documents.id,
              docCode: documents.docCode,
              docType: documents.docType,
              title: documents.title,
              payloadJson: documents.payloadJson,
              pdfUrl: documents.pdfUrl,
              signedPdfUrl: documents.signedPdfUrl,
              signatureMode: documents.signatureMode,
              createdAt: documents.createdAt,
            })
            .from(documents)
            .where(eq(documents.petId, petId))
            .orderBy(desc(documents.createdAt))
        : Promise.resolve([]),
      need("lab_report")
        ? db
            .select({
              id: labReports.id,
              labName: labReports.labName,
              examDate: labReports.examDate,
              status: labReports.status,
              createdAt: labReports.createdAt,
            })
            .from(labReports)
            .where(eq(labReports.petId, petId))
            .orderBy(desc(labReports.examDate), desc(labReports.createdAt))
        : Promise.resolve([]),
      need("weight")
        ? db
            .select({
              id: labMarkers.id,
              valueNumeric: labMarkers.valueNumeric,
              measuredAt: labMarkers.measuredAt,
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
            .orderBy(desc(labMarkers.measuredAt))
        : Promise.resolve([]),
      need("attachment")
        ? db
            .select({
              id: petAttachments.id,
              category: petAttachments.category,
              title: petAttachments.title,
              notes: petAttachments.notes,
              mimeType: petAttachments.mimeType,
              capturedAt: petAttachments.capturedAt,
              createdAt: petAttachments.createdAt,
            })
            .from(petAttachments)
            .where(eq(petAttachments.petId, petId))
            .orderBy(desc(petAttachments.createdAt))
        : Promise.resolve([]),
    ]);

  const events: TimelineEventDTO[] = [];

  for (const row of apptRows) {
    const visitLabel = VISIT_TYPE_LABELS[row.visitType] ?? row.visitType;
    const statusLabel = APPOINTMENT_STATUS_LABELS[row.status] ?? row.status;
    const badges: string[] = [visitLabel, statusLabel];

    if (row.weightKg !== null) {
      const parsedWeight = Number.parseFloat(row.weightKg);
      if (Number.isFinite(parsedWeight)) {
        badges.push(formatWeightKg(parsedWeight));
      }
    }

    const locationLabel =
      row.locationType === "home"
        ? `Domiciliar · ${row.city}`
        : row.clinicName
          ? `${row.clinicName} · ${row.city}`
          : row.city;

    const tagsSummary =
      row.diagnosisTags && row.diagnosisTags.length > 0
        ? ` · ${row.diagnosisTags.slice(0, 3).join(", ")}`
        : "";

    events.push({
      id: `appt-${row.id}`,
      type: "appointment",
      occurredAt: row.scheduledAt.toISOString(),
      title: `Atendimento — ${visitLabel}`,
      subtitle: `${locationLabel}${tagsSummary}`,
      badges,
      linkTab: "soap",
    });
  }

  for (const row of docRows) {
    const docType = row.docType as DocumentType;
    const docLabel = DOCUMENT_TYPE_LABELS[docType] ?? docType;
    const isControlled = isControlledRxDocument({
      docType,
      title: row.title,
      payloadJson: row.payloadJson,
    });
    const badges: string[] = [docLabel];
    let subtitle = `${row.docCode} · ${docLabel}`;

    if (docType === "rx_controlled") {
      badges.push("Controle Especial");
      const rawPayload =
        row.payloadJson &&
        typeof row.payloadJson === "object" &&
        !Array.isArray(row.payloadJson)
          ? (row.payloadJson as Record<string, unknown>)
          : null;

      if (rawPayload?.continuousUse === true) {
        badges.push("Uso Contínuo (180d)");
      }
      if (rawPayload?.controlledCategory === "mapa_compounded") {
        badges.push("MAPA 837/2025");
      } else if (rawPayload?.controlledCategory === "human_pharmacy_c1_c5") {
        badges.push("Port. 344/98");
      }
      const controlNumber =
        typeof rawPayload?.controlNumber === "string"
          ? rawPayload.controlNumber.trim()
          : "";
      if (controlNumber) {
        subtitle = `${row.docCode} · Nº ${controlNumber} · ${docLabel}`;
      }
    } else if (isControlled) {
      badges.push("Controle Especial");
    }

    if (row.signatureMode === "icp_a1") {
      badges.push("Assinado ICP-Brasil");
    } else if (row.signatureMode === "govbr_manual") {
      badges.push("Assinado Gov.br");
    }

    const issueDate = readIssueDateFromPayload(row.payloadJson);
    events.push({
      id: `doc-${row.id}`,
      type: "document",
      occurredAt: dateYmdToIsoNoon(issueDate, row.createdAt),
      title: row.title,
      subtitle,
      badges,
      linkTab: "documents",
      documentId: row.id,
      isControlledRx: docType === "rx_controlled" ? true : isControlled,
      hasPdf: Boolean(row.pdfUrl),
      hasSignedPdf: Boolean(row.signedPdfUrl),
    });
  }

  for (const row of labRows) {
    const statusLabel = LAB_STATUS_LABELS[row.status] ?? row.status;
    events.push({
      id: `lab-${row.id}`,
      type: "lab_report",
      occurredAt: dateYmdToIsoNoon(row.examDate, row.createdAt),
      title: row.labName?.trim()
        ? `Laudo — ${row.labName.trim()}`
        : "Laudo Laboratorial",
      subtitle:
        row.status === "draft_ai"
          ? "Aguardando revisão humana antes de alimentar gráficos."
          : "Resultados oficiais registrados no prontuário.",
      badges: [statusLabel],
      linkTab: "exams",
    });
  }

  for (const row of weightRows) {
    const numeric = Number(row.valueNumeric);
    if (!Number.isFinite(numeric)) continue;
    const formatted = formatWeightKg(numeric);
    events.push({
      id: `weight-${row.id}`,
      type: "weight",
      occurredAt: row.measuredAt.toISOString(),
      title: "Registro de Peso",
      subtitle: `Peso corporal aferido: ${formatted}`,
      badges: [formatted],
      linkTab: "charts",
      valueLabel: formatted,
    });
  }

  for (const row of attachmentRows) {
    const categoryLabel =
      ATTACHMENT_CATEGORY_LABELS[row.category] ?? row.category;
    events.push({
      id: `att-${row.id}`,
      type: "attachment",
      occurredAt: dateYmdToIsoNoon(row.capturedAt, row.createdAt),
      title: row.title,
      subtitle: row.notes ?? categoryLabel,
      badges: [categoryLabel],
      linkTab: "attachments",
      attachmentId: row.id,
      attachmentMimeType: row.mimeType,
    });
  }

  events.sort(
    (a, b) =>
      new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );

  return NextResponse.json({ events }, { status: 200 });
}
