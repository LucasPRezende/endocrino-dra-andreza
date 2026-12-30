import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets, tutors } from "@/db/schema";
import {
  calculateNextReturnDate,
  getBrasiliaDateYmd,
} from "@/lib/finance-rules";
import { sendAppointmentMessageViaWhatsApp } from "@/lib/whatsapp/dispatcher";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  appointmentListQuerySchema,
  createAppointmentSchema,
} from "@/lib/validators/schedule";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { getAppointmentDTOById, listAppointmentsDTO } from "./_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = appointmentListQuerySchema.safeParse({
    date: sp.get("date") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    status: sp.get("status") ?? undefined,
    clinicId: sp.get("clinicId") ?? undefined,
    petId: sp.get("petId") ?? undefined,
    locationType: sp.get("locationType") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const items = await listAppointmentsDTO(parsedQuery.data);
  return NextResponse.json({ appointments: items }, { status: 200 });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createAppointmentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;

  const [existingPet] = await db
    .select({
      id: pets.id,
      name: pets.name,
      deceasedAt: pets.deceasedAt,
      tutorWaOptOut: tutors.waOptOut,
    })
    .from(pets)
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .where(eq(pets.id, data.petId))
    .limit(1);

  if (!existingPet) {
    return NextResponse.json(
      { error: "Paciente informado não encontrado." },
      { status: 404 },
    );
  }

  const effectiveClinicId =
    data.locationType === "clinic" ? (data.clinicId ?? null) : null;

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

  const scheduledDate = new Date(data.scheduledAt);
  const computedNextReturnDate =
    data.nextReturnDate ??
    (data.returnIntervalDays !== undefined && data.returnIntervalDays !== null
      ? calculateNextReturnDate(
          getBrasiliaDateYmd(scheduledDate),
          data.returnIntervalDays,
        )
      : null);

  const [created] = await db
    .insert(appointments)
    .values({
      petId: data.petId,
      locationType: data.locationType,
      clinicId: effectiveClinicId,
      city: data.city,
      addressOverride: data.addressOverride ?? null,
      scheduledAt: scheduledDate,
      durationMin: data.durationMin,
      visitType: data.visitType,
      status: data.status ?? "scheduled",
      nextReturnDate: computedNextReturnDate,
      returnIntervalDays: data.returnIntervalDays ?? null,
      notes: data.notes ?? null,
    })
    .returning();

  const appointment = await getAppointmentDTOById(created.id);

  await recordAuditLog({
    userId: session.user.id,
    action: "appointment.created",
    entityType: "appointment",
    entityId: created.id,
    metadata: {
      petId: created.petId,
      locationType: created.locationType,
      clinicId: created.clinicId,
      visitType: created.visitType,
      scheduledAt: created.scheduledAt.toISOString(),
    },
    req,
  });

  let whatsappDelivery:
    | { attempted: boolean; ok: boolean; error?: string }
    | undefined;

  if (
    data.sendWhatsAppConfirmation &&
    !existingPet.deceasedAt &&
    !existingPet.tutorWaOptOut
  ) {
    try {
      const sendRes = await sendAppointmentMessageViaWhatsApp({
        appointmentId: created.id,
        kind: "appointment_scheduled",
        userId: session.user.id,
        req,
      });
      whatsappDelivery = {
        attempted: true,
        ok: sendRes.ok,
        ...(sendRes.ok ? {} : { error: sendRes.error }),
      };
    } catch (err) {
      whatsappDelivery = {
        attempted: true,
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Não foi possível enviar a confirmação no WhatsApp.",
      };
    }
  }

  return NextResponse.json(
    { appointment, ...(whatsappDelivery ? { whatsappDelivery } : {}) },
    { status: 201 },
  );
}
