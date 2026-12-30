import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets } from "@/db/schema";
import {
  calculateNextReturnDate,
  getBrasiliaDateYmd,
} from "@/lib/finance-rules";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updateAppointmentSchema } from "@/lib/validators/schedule";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { getAppointmentDTOById } from "../_lib";

export const dynamic = "force-dynamic";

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

  const appointment = await getAppointmentDTOById(parsedId.data);
  if (!appointment) {
    return NextResponse.json(
      { error: "Agendamento não encontrado." },
      { status: 404 },
    );
  }

  return NextResponse.json({ appointment }, { status: 200 });
}

export async function PATCH(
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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = updateAppointmentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const [existing] = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Agendamento não encontrado." },
      { status: 404 },
    );
  }

  const d = parsed.data;

  if (existing.status === "completed" && d.status && d.status !== "completed") {
    return NextResponse.json(
      { error: "Atendimento concluído não pode ter seu status revertido." },
      { status: 409 },
    );
  }

  if (existing.status !== "completed" && d.status === "completed") {
    return NextResponse.json(
      {
        error:
          "Use o fluxo de conclusão de atendimento (/complete) para finalizar e lançar o financeiro.",
      },
      { status: 400 },
    );
  }

  if (d.petId !== undefined && d.petId !== existing.petId) {
    const [existingPet] = await db
      .select({ id: pets.id })
      .from(pets)
      .where(eq(pets.id, d.petId))
      .limit(1);

    if (!existingPet) {
      return NextResponse.json(
        { error: "Paciente informado não encontrado." },
        { status: 404 },
      );
    }
  }

  const effectiveLocationType = d.locationType ?? existing.locationType;
  const effectiveClinicId =
    effectiveLocationType === "home"
      ? null
      : d.clinicId !== undefined
        ? d.clinicId
        : existing.clinicId;

  if (effectiveLocationType === "clinic" && !effectiveClinicId) {
    return NextResponse.json(
      { error: "Selecione a clínica parceira para atendimento em clínica." },
      { status: 400 },
    );
  }

  if (effectiveClinicId) {
    const [existingClinic] = await db
      .select({ id: partnerClinics.id })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, effectiveClinicId))
      .limit(1);

    if (!existingClinic) {
      return NextResponse.json(
        { error: "Clínica parceira informada não encontrada." },
        { status: 404 },
      );
    }
  }

  const updateValues: Partial<typeof appointments.$inferInsert> = {};
  if (d.petId !== undefined) updateValues.petId = d.petId;
  if (d.locationType !== undefined) {
    updateValues.locationType = d.locationType;
    if (d.locationType === "home") {
      updateValues.clinicId = null;
    }
  }
  if (d.clinicId !== undefined && effectiveLocationType === "clinic") {
    updateValues.clinicId = d.clinicId;
  }
  if (d.city !== undefined) updateValues.city = d.city;
  if (d.addressOverride !== undefined) {
    updateValues.addressOverride = d.addressOverride;
  }
  if (d.scheduledAt !== undefined) {
    updateValues.scheduledAt = new Date(d.scheduledAt);
  }
  if (d.durationMin !== undefined) updateValues.durationMin = d.durationMin;
  if (d.visitType !== undefined) updateValues.visitType = d.visitType;
  if (d.status !== undefined) updateValues.status = d.status;
  if (d.notes !== undefined) updateValues.notes = d.notes;
  if (d.returnIntervalDays !== undefined) {
    updateValues.returnIntervalDays = d.returnIntervalDays;
  }

  if (d.nextReturnDate !== undefined) {
    updateValues.nextReturnDate = d.nextReturnDate;
  } else if (
    d.returnIntervalDays !== undefined &&
    d.returnIntervalDays !== null
  ) {
    const baseScheduled = updateValues.scheduledAt ?? existing.scheduledAt;
    updateValues.nextReturnDate = calculateNextReturnDate(
      getBrasiliaDateYmd(baseScheduled),
      d.returnIntervalDays,
    );
  }

  await db
    .update(appointments)
    .set(updateValues)
    .where(eq(appointments.id, parsedId.data));

  const updatedDto = await getAppointmentDTOById(parsedId.data);

  await recordAuditLog({
    userId: session.user.id,
    action: "appointment.updated",
    entityType: "appointment",
    entityId: parsedId.data,
    metadata: {
      updatedFields: Object.keys(updateValues),
      status: updatedDto?.status,
    },
    req,
  });

  return NextResponse.json({ appointment: updatedDto }, { status: 200 });
}

export async function DELETE(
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

  const [existing] = await db
    .select({
      id: appointments.id,
      status: appointments.status,
      petId: appointments.petId,
    })
    .from(appointments)
    .where(eq(appointments.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Agendamento não encontrado." },
      { status: 404 },
    );
  }

  if (existing.status === "completed") {
    return NextResponse.json(
      {
        error:
          "Atendimento concluído não pode ser excluído para preservar a trilha financeira.",
      },
      { status: 409 },
    );
  }

  await db.delete(appointments).where(eq(appointments.id, parsedId.data));

  await recordAuditLog({
    userId: session.user.id,
    action: "appointment.deleted",
    entityType: "appointment",
    entityId: existing.id,
    metadata: {
      petId: existing.petId,
      previousStatus: existing.status,
    },
    req,
  });

  return NextResponse.json({ ok: true, id: existing.id }, { status: 200 });
}
