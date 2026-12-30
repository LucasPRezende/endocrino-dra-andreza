import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicalNotes,
  labMarkers,
  partnerClinics,
  pets,
} from "@/db/schema";
import type {
  AnamnesisChecklistDTO,
  ClinicalNoteDTO,
  McsStatus,
  VisitType,
} from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { upsertClinicalNoteSchema } from "@/lib/validators/clinical";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function toClinicalNoteDTO(row: {
  note: typeof clinicalNotes.$inferSelect;
  scheduledAt: Date;
  visitType: VisitType;
  clinicName: string | null;
  city: string;
}): ClinicalNoteDTO {
  const { note } = row;
  const parsedWeight =
    note.weightKg !== null ? Number.parseFloat(note.weightKg) : null;

  return {
    id: note.id,
    appointmentId: note.appointmentId,
    petId: note.petId,
    weightKg:
      parsedWeight !== null && Number.isFinite(parsedWeight)
        ? parsedWeight
        : null,
    bcs1To9: note.bcs1To9 ?? null,
    mcs: (note.mcs as McsStatus | null) ?? null,
    systolicBp: note.systolicBp ?? null,
    anamnesisJson:
      note.anamnesisJson && typeof note.anamnesisJson === "object"
        ? (note.anamnesisJson as AnamnesisChecklistDTO)
        : null,
    physicalExamText: note.physicalExamText ?? null,
    diagnosisTags: note.diagnosisTags ?? [],
    assessmentText: note.assessmentText ?? null,
    planText: note.planText ?? null,
    scheduledAt: row.scheduledAt.toISOString(),
    visitType: row.visitType,
    clinicName: row.clinicName ?? null,
    city: row.city,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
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

  const rows = await db
    .select({
      note: clinicalNotes,
      scheduledAt: appointments.scheduledAt,
      visitType: appointments.visitType,
      clinicName: partnerClinics.name,
      city: appointments.city,
    })
    .from(clinicalNotes)
    .innerJoin(appointments, eq(clinicalNotes.appointmentId, appointments.id))
    .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
    .where(eq(clinicalNotes.petId, petId))
    .orderBy(desc(appointments.scheduledAt), desc(clinicalNotes.updatedAt));

  return NextResponse.json(
    { clinicalNotes: rows.map(toClinicalNoteDTO) },
    { status: 200 },
  );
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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = upsertClinicalNoteSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const d = parsed.data;

  try {
    const clinicalNote = await db.transaction(async (tx) => {
      const [pet] = await tx
        .select({ id: pets.id })
        .from(pets)
        .where(eq(pets.id, petId))
        .limit(1);

      if (!pet) {
        throw new HttpError(404, "Paciente não encontrado.");
      }

      const [appointmentRow] = await tx
        .select({
          appointment: appointments,
          clinicName: partnerClinics.name,
        })
        .from(appointments)
        .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
        .where(eq(appointments.id, d.appointmentId))
        .limit(1);

      if (!appointmentRow) {
        throw new HttpError(404, "Atendimento não encontrado.");
      }

      if (appointmentRow.appointment.petId !== petId) {
        throw new HttpError(
          400,
          "O atendimento informado não pertence a este paciente.",
        );
      }

      const now = new Date();
      const weightStr =
        d.weightKg !== undefined && d.weightKg !== null
          ? d.weightKg.toFixed(2)
          : null;

      const [upserted] = await tx
        .insert(clinicalNotes)
        .values({
          appointmentId: d.appointmentId,
          petId,
          weightKg: weightStr,
          bcs1To9: d.bcs1To9 ?? null,
          mcs: d.mcs ?? null,
          systolicBp: d.systolicBp ?? null,
          anamnesisJson: d.anamnesisJson ?? null,
          physicalExamText: d.physicalExamText ?? null,
          diagnosisTags: d.diagnosisTags ?? [],
          assessmentText: d.assessmentText ?? null,
          planText: d.planText ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: clinicalNotes.appointmentId,
          set: {
            weightKg: weightStr,
            bcs1To9: d.bcs1To9 ?? null,
            mcs: d.mcs ?? null,
            systolicBp: d.systolicBp ?? null,
            anamnesisJson: d.anamnesisJson ?? null,
            physicalExamText: d.physicalExamText ?? null,
            diagnosisTags: d.diagnosisTags ?? [],
            assessmentText: d.assessmentText ?? null,
            planText: d.planText ?? null,
            updatedAt: now,
          },
        })
        .returning();

      // Sincroniza peso e PAS no histórico evolutivo sem duplicar pontos do mesmo atendimento.
      await tx
        .delete(labMarkers)
        .where(
          and(
            eq(labMarkers.petId, petId),
            isNull(labMarkers.labReportId),
            inArray(labMarkers.markerCode, ["WEIGHT", "SYSTOLIC_BP"]),
            sql`${labMarkers.metaJson}->>'appointmentId' = ${d.appointmentId}`,
          ),
        );

      const markersToInsert: Array<typeof labMarkers.$inferInsert> = [];
      const measuredAt = appointmentRow.appointment.scheduledAt;

      if (d.weightKg !== undefined && d.weightKg !== null) {
        markersToInsert.push({
          labReportId: null,
          petId,
          markerCode: "WEIGHT",
          valueNumeric: d.weightKg.toFixed(3),
          unit: "kg",
          measuredAt,
          metaJson: {
            appointmentId: d.appointmentId,
            source: "soap",
          },
        });
      }

      if (d.systolicBp !== undefined && d.systolicBp !== null) {
        markersToInsert.push({
          labReportId: null,
          petId,
          markerCode: "SYSTOLIC_BP",
          valueNumeric: String(d.systolicBp),
          unit: "mmHg",
          measuredAt,
          metaJson: {
            appointmentId: d.appointmentId,
            source: "soap",
          },
        });
      }

      if (markersToInsert.length > 0) {
        await tx.insert(labMarkers).values(markersToInsert);
      }

      return toClinicalNoteDTO({
        note: upserted,
        scheduledAt: appointmentRow.appointment.scheduledAt,
        visitType: appointmentRow.appointment.visitType,
        clinicName: appointmentRow.clinicName ?? null,
        city: appointmentRow.appointment.city,
      });
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "clinical_note.saved",
      entityType: "clinical_note",
      entityId: clinicalNote.id,
      metadata: {
        petId,
        appointmentId: clinicalNote.appointmentId,
        diagnosisTags: clinicalNote.diagnosisTags,
      },
      req,
    });

    return NextResponse.json({ clinicalNote }, { status: 200 });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
