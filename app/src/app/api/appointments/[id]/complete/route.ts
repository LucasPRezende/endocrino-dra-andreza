import { NextResponse, type NextRequest } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  financialEntries,
  partnerClinics,
  pets,
  tutors,
} from "@/db/schema";
import type { AppointmentDTO, FinancialEntryDTO } from "@/lib/api-types";
import {
  buildCompletionFinancialEntries,
  calculateNextReturnDate,
  getBrasiliaDateYmd,
} from "@/lib/finance-rules";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { completeAppointmentSchema } from "@/lib/validators/schedule";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { getAppointmentDTOById } from "../../_lib";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = completeAppointmentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  const appointmentId = parsedId.data;

  try {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          appointment: appointments,
          petName: pets.name,
          tutorName: tutors.name,
          clinicName: partnerClinics.name,
          clinicDefaultRoomFeeCents: partnerClinics.defaultRoomFeeCents,
        })
        .from(appointments)
        .innerJoin(pets, eq(appointments.petId, pets.id))
        .innerJoin(tutors, eq(pets.tutorId, tutors.id))
        .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
        .where(eq(appointments.id, appointmentId))
        .limit(1);

      if (!row) {
        throw new HttpError(404, "Agendamento não encontrado.");
      }

      const existing = row.appointment;
      if (existing.status === "completed") {
        throw new HttpError(409, "Este atendimento já foi concluído.");
      }
      if (existing.status === "cancelled") {
        throw new HttpError(
          409,
          "Não é possível concluir um atendimento cancelado.",
        );
      }

      const competenceDate = getBrasiliaDateYmd(existing.scheduledAt);
      const effectiveIntervalDays =
        data.returnIntervalDays !== undefined
          ? data.returnIntervalDays
          : existing.returnIntervalDays;

      let nextReturnDate: string | null;
      if (data.nextReturnDate !== undefined) {
        nextReturnDate = data.nextReturnDate;
      } else if (
        data.returnIntervalDays !== undefined &&
        data.returnIntervalDays !== null
      ) {
        nextReturnDate = calculateNextReturnDate(
          competenceDate,
          data.returnIntervalDays,
        );
      } else if (existing.nextReturnDate) {
        nextReturnDate = existing.nextReturnDate;
      } else if (existing.returnIntervalDays !== null) {
        nextReturnDate = calculateNextReturnDate(
          competenceDate,
          existing.returnIntervalDays,
        );
      } else {
        nextReturnDate = null;
      }

      const effectiveRoomFeeCents =
        existing.locationType === "clinic"
          ? (data.roomFeeCents ?? row.clinicDefaultRoomFeeCents ?? 0)
          : 0;

      const now = new Date();
      const plannedEntries = buildCompletionFinancialEntries({
        appointmentId: existing.id,
        petName: row.petName,
        tutorName: row.tutorName,
        visitType: existing.visitType,
        locationType: existing.locationType,
        clinicId: existing.clinicId ?? null,
        clinicName: row.clinicName ?? null,
        competenceDate,
        consultAmountCents: data.consultAmountCents,
        paymentStatus: data.paymentStatus,
        paymentMethod: data.paymentMethod ?? null,
        paidAt: data.paymentStatus === "paid" ? now : null,
        roomFeeCents: effectiveRoomFeeCents,
        waiveRoomFee: data.waiveRoomFee,
        travelFeeCents: data.travelFeeCents,
        fuelCents: data.fuelCents,
        supplyCents: data.supplyCents,
      });

      const [updatedAppt] = await tx
        .update(appointments)
        .set({
          status: "completed",
          nextReturnDate,
          returnIntervalDays: effectiveIntervalDays,
          notes: data.notes !== undefined ? data.notes : existing.notes,
        })
        .where(
          and(
            eq(appointments.id, appointmentId),
            ne(appointments.status, "completed"),
          ),
        )
        .returning({ id: appointments.id });

      if (!updatedAppt) {
        throw new HttpError(409, "Este atendimento já foi concluído.");
      }

      const insertedEntries =
        plannedEntries.length > 0
          ? await tx
              .insert(financialEntries)
              .values(
                plannedEntries.map((entry) => ({
                  appointmentId: entry.appointmentId,
                  clinicId: entry.clinicId,
                  direction: entry.direction,
                  category: entry.category,
                  description: entry.description,
                  amountCents: entry.amountCents,
                  status: entry.status,
                  competenceDate: entry.competenceDate,
                  dueDate: entry.dueDate,
                  paidAt: entry.paidAt,
                  paymentMethod: entry.paymentMethod,
                })),
              )
              .returning()
          : [];

      const appointmentDto = await getAppointmentDTOById(appointmentId, tx);
      if (!appointmentDto) {
        throw new HttpError(404, "Agendamento não encontrado após atualização.");
      }

      const financialEntryDtos: FinancialEntryDTO[] = insertedEntries.map(
        (entry) => ({
          id: entry.id,
          appointmentId: entry.appointmentId ?? null,
          clinicId: entry.clinicId ?? null,
          clinicName: entry.clinicId ? (row.clinicName ?? null) : null,
          settlementId: entry.settlementId ?? null,
          direction: entry.direction,
          category: entry.category,
          description: entry.description,
          amountCents: entry.amountCents,
          status: entry.status,
          competenceDate: entry.competenceDate,
          dueDate: entry.dueDate ?? null,
          paidAt: entry.paidAt ? entry.paidAt.toISOString() : null,
          paymentMethod: entry.paymentMethod ?? null,
          createdAt: entry.createdAt.toISOString(),
        }),
      );

      return {
        appointment: appointmentDto as AppointmentDTO,
        financialEntries: financialEntryDtos,
        effectiveRoomFeeCents,
        nextReturnDate,
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "appointment.completed",
      entityType: "appointment",
      entityId: appointmentId,
      metadata: {
        consultAmountCents: data.consultAmountCents,
        paymentStatus: data.paymentStatus,
        roomFeeCents: result.effectiveRoomFeeCents,
        waiveRoomFee: data.waiveRoomFee,
        travelFeeCents: data.travelFeeCents,
        fuelCents: data.fuelCents,
        supplyCents: data.supplyCents,
        nextReturnDate: result.nextReturnDate,
        financialEntriesCreated: result.financialEntries.length,
      },
      req,
    });

    return NextResponse.json(
      {
        appointment: result.appointment,
        financialEntries: result.financialEntries,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
