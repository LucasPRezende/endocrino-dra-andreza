import { NextResponse, type NextRequest } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics, pets, tutors } from "@/db/schema";
import type { TutorWithPetsDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updateTutorSchema } from "@/lib/validators/tutors";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toPetListItemDTO, toTutorDTO } from "@/app/api/_lib/mappers";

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

  const [tutor] = await db
    .select()
    .from(tutors)
    .where(eq(tutors.id, parsedId.data))
    .limit(1);

  if (!tutor) {
    return NextResponse.json(
      { error: "Responsável legal não encontrado." },
      { status: 404 },
    );
  }

  const petRows = await db
    .select({
      pet: pets,
      referringClinicName: partnerClinics.name,
    })
    .from(pets)
    .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
    .where(eq(pets.tutorId, tutor.id))
    .orderBy(desc(pets.createdAt));

  const dto: TutorWithPetsDTO = {
    ...toTutorDTO(tutor),
    pets: petRows.map((row) =>
      toPetListItemDTO({
        pet: row.pet,
        tutorName: tutor.name,
        tutorPhone: tutor.phone,
        referringClinicName: row.referringClinicName ?? null,
      }),
    ),
  };

  return NextResponse.json({ tutor: dto }, { status: 200 });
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

  const parsed = updateTutorSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const d = parsed.data;
  const updateValues: Partial<typeof tutors.$inferInsert> = {};
  if (d.name !== undefined) updateValues.name = d.name;
  if (d.phone !== undefined) updateValues.phone = d.phone;
  if (d.cpf !== undefined) updateValues.cpf = d.cpf;
  if (d.rg !== undefined) updateValues.rg = d.rg;
  if (d.birthDate !== undefined) updateValues.birthDate = d.birthDate;
  if (d.email !== undefined) updateValues.email = d.email;
  if (d.city !== undefined) updateValues.city = d.city;
  if (d.address !== undefined) updateValues.address = d.address;
  if (d.notes !== undefined) updateValues.notes = d.notes;
  if (d.waOptOut !== undefined) updateValues.waOptOut = d.waOptOut;

  const [updated] = await db
    .update(tutors)
    .set(updateValues)
    .where(eq(tutors.id, parsedId.data))
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Responsável legal não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "tutor.updated",
    entityType: "tutor",
    entityId: updated.id,
    metadata: { updatedFields: Object.keys(updateValues) },
    req,
  });

  return NextResponse.json({ tutor: toTutorDTO(updated) }, { status: 200 });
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
    .select()
    .from(tutors)
    .where(eq(tutors.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Responsável legal não encontrado." },
      { status: 404 },
    );
  }

  const [petCountRow] = await db
    .select({ value: count() })
    .from(pets)
    .where(eq(pets.tutorId, existing.id));

  if (Number(petCountRow?.value ?? 0) > 0) {
    return NextResponse.json(
      { error: "Não é possível excluir responsável legal que possui pets cadastrados." },
      { status: 409 },
    );
  }

  await db.delete(tutors).where(eq(tutors.id, existing.id));

  await recordAuditLog({
    userId: session.user.id,
    action: "tutor.deleted",
    entityType: "tutor",
    entityId: existing.id,
    metadata: { name: existing.name },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
