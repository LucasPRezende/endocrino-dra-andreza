import { NextResponse, type NextRequest } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets, tutors } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updatePetSchema } from "@/lib/validators/pets";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { getPetDetailById } from "@/app/api/_lib/mappers";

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

  const pet = await getPetDetailById(parsedId.data);
  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  return NextResponse.json({ pet }, { status: 200 });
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

  const parsed = updatePetSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const d = parsed.data;

  if (d.tutorId !== undefined) {
    const [existingTutor] = await db
      .select({ id: tutors.id })
      .from(tutors)
      .where(eq(tutors.id, d.tutorId))
      .limit(1);

    if (!existingTutor) {
      return NextResponse.json(
        { error: "Responsável legal informado não encontrado." },
        { status: 404 },
      );
    }
  }

  if (d.referringClinicId !== undefined && d.referringClinicId !== null) {
    const [existingClinic] = await db
      .select({ id: partnerClinics.id })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, d.referringClinicId))
      .limit(1);

    if (!existingClinic) {
      return NextResponse.json(
        { error: "Clínica encaminhadora não encontrada." },
        { status: 404 },
      );
    }
  }

  const updateValues: Partial<typeof pets.$inferInsert> = {};
  if (d.tutorId !== undefined) updateValues.tutorId = d.tutorId;
  if (d.name !== undefined) updateValues.name = d.name;
  if (d.species !== undefined) updateValues.species = d.species;
  if (d.sex !== undefined) updateValues.sex = d.sex;
  if (d.neutered !== undefined) updateValues.neutered = d.neutered;
  if (d.birthDate !== undefined) updateValues.birthDate = d.birthDate;
  if (d.deceasedAt !== undefined) updateValues.deceasedAt = d.deceasedAt;
  if (d.referringClinicId !== undefined) {
    updateValues.referringClinicId = d.referringClinicId;
  }
  if (d.referringVetName !== undefined) {
    updateValues.referringVetName = d.referringVetName;
  }
  if (d.referringVetPhone !== undefined) {
    updateValues.referringVetPhone = d.referringVetPhone;
  }
  if (d.breed !== undefined) updateValues.breed = d.breed;
  if (d.microchip !== undefined) updateValues.microchip = d.microchip;
  if (d.coatColor !== undefined) updateValues.coatColor = d.coatColor;
  if (d.dietNotes !== undefined) updateValues.dietNotes = d.dietNotes;
  if (d.allergies !== undefined) updateValues.allergies = d.allergies;
  if (d.chronicConditions !== undefined) {
    updateValues.chronicConditions = d.chronicConditions;
  }
  if (d.internalNotes !== undefined) {
    updateValues.internalNotes = d.internalNotes;
  }
  if (d.size !== undefined) updateValues.size = d.size;
  if (d.temperament !== undefined) updateValues.temperament = d.temperament;
  if (d.healthPlanName !== undefined) {
    updateValues.healthPlanName = d.healthPlanName;
  }
  if (d.healthPlanNumber !== undefined) {
    updateValues.healthPlanNumber = d.healthPlanNumber;
  }

  const [updated] = await db
    .update(pets)
    .set(updateValues)
    .where(eq(pets.id, parsedId.data))
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  let updatedAppointmentsCount = 0;
  if (d.syncPastUnassignedAppointments && d.referringClinicId) {
    const updatedAppointments = await db
      .update(appointments)
      .set({ clinicId: d.referringClinicId })
      .where(
        and(
          eq(appointments.petId, parsedId.data),
          eq(appointments.locationType, "clinic"),
          isNull(appointments.clinicId),
        ),
      )
      .returning({ id: appointments.id });
    updatedAppointmentsCount = updatedAppointments.length;
  }

  const detail = await getPetDetailById(updated.id);

  await recordAuditLog({
    userId: session.user.id,
    action: "pet.updated",
    entityType: "pet",
    entityId: updated.id,
    metadata: {
      updatedFields: Object.keys(updateValues),
      deceasedAtChanged: d.deceasedAt !== undefined,
      updatedAppointmentsCount,
    },
    req,
  });

  return NextResponse.json(
    { pet: detail, updatedAppointmentsCount },
    { status: 200 },
  );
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

  const [deleted] = await db
    .delete(pets)
    .where(eq(pets.id, parsedId.data))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "pet.deleted",
    entityType: "pet",
    entityId: deleted.id,
    metadata: { name: deleted.name, species: deleted.species },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
