import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { updateClinicSchema } from "@/lib/validators/clinics";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toClinicDTO } from "@/app/api/_lib/mappers";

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

  const [clinic] = await db
    .select()
    .from(partnerClinics)
    .where(eq(partnerClinics.id, parsedId.data))
    .limit(1);

  if (!clinic) {
    return NextResponse.json(
      { error: "Clínica não encontrada." },
      { status: 404 },
    );
  }

  return NextResponse.json({ clinic: toClinicDTO(clinic) }, { status: 200 });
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

  const parsed = updateClinicSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const d = parsed.data;
  const updateValues: Partial<typeof partnerClinics.$inferInsert> = {};
  if (d.name !== undefined) updateValues.name = d.name;
  if (d.city !== undefined) updateValues.city = d.city;
  if (d.address !== undefined) updateValues.address = d.address;
  if (d.whatsapp !== undefined) updateValues.whatsapp = d.whatsapp;
  if (d.financeContact !== undefined) {
    updateValues.financeContact = d.financeContact;
  }
  if (d.defaultRoomFeeCents !== undefined) {
    updateValues.defaultRoomFeeCents = d.defaultRoomFeeCents;
  }
  if (d.notes !== undefined) updateValues.notes = d.notes;
  if (d.isActive !== undefined) updateValues.isActive = d.isActive;

  const [updated] = await db
    .update(partnerClinics)
    .set(updateValues)
    .where(eq(partnerClinics.id, parsedId.data))
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Clínica não encontrada." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "clinic.updated",
    entityType: "partner_clinic",
    entityId: updated.id,
    metadata: {
      updatedFields: Object.keys(updateValues),
      isActive: updated.isActive,
    },
    req,
  });

  return NextResponse.json({ clinic: toClinicDTO(updated) }, { status: 200 });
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

  const [deactivated] = await db
    .update(partnerClinics)
    .set({ isActive: false })
    .where(eq(partnerClinics.id, parsedId.data))
    .returning();

  if (!deactivated) {
    return NextResponse.json(
      { error: "Clínica não encontrada." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "clinic.deactivated",
    entityType: "partner_clinic",
    entityId: deactivated.id,
    metadata: { name: deactivated.name },
    req,
  });

  return NextResponse.json(
    { ok: true, clinic: toClinicDTO(deactivated) },
    { status: 200 },
  );
}
