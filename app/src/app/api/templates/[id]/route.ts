import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { prescriptionTemplates } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updateTemplateSchema } from "@/lib/validators/documents";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toPrescriptionTemplateDTO } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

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
  const templateId = parsedId.data;

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = updateTemplateSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;
  const updates: Partial<typeof prescriptionTemplates.$inferInsert> = {};
  if (input.title !== undefined) updates.title = input.title;
  if (input.docType !== undefined) updates.docType = input.docType;
  if (input.conditionTag !== undefined) updates.conditionTag = input.conditionTag;
  if (input.itemsJson !== undefined) updates.itemsJson = input.itemsJson;

  const [updated] = await db
    .update(prescriptionTemplates)
    .set(updates)
    .where(eq(prescriptionTemplates.id, templateId))
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Template não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "prescription_template.updated",
    entityType: "prescription_template",
    entityId: updated.id,
    metadata: {
      title: updated.title,
      docType: updated.docType,
      updatedFields: Object.keys(updates),
    },
    req,
  });

  return NextResponse.json(
    { template: toPrescriptionTemplateDTO(updated) },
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
  const templateId = parsedId.data;

  const [deleted] = await db
    .delete(prescriptionTemplates)
    .where(eq(prescriptionTemplates.id, templateId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Template não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "prescription_template.deleted",
    entityType: "prescription_template",
    entityId: deleted.id,
    metadata: {
      title: deleted.title,
      docType: deleted.docType,
    },
    req,
  });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
