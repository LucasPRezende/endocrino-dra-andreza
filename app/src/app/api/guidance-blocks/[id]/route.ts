import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { guidanceBlocks } from "@/db/schema";
import type { GuidanceBlockDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updateGuidanceBlockSchema } from "@/lib/validators/guidance-blocks";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function toGuidanceBlockDTO(
  row: typeof guidanceBlocks.$inferSelect,
): GuidanceBlockDTO {
  return {
    id: row.id,
    title: row.title,
    categoryTag: row.categoryTag ?? null,
    bodyText: row.bodyText,
    isDefault: row.isDefault,
    usageCount: row.usageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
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
  const blockId = parsedId.data;

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = updateGuidanceBlockSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;
  const updates: Partial<typeof guidanceBlocks.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.title !== undefined) updates.title = input.title;
  if (input.categoryTag !== undefined) updates.categoryTag = input.categoryTag;
  if (input.bodyText !== undefined) updates.bodyText = input.bodyText;
  if (input.isDefault !== undefined) updates.isDefault = input.isDefault;

  const [updated] = await db
    .update(guidanceBlocks)
    .set(updates)
    .where(eq(guidanceBlocks.id, blockId))
    .returning();

  if (!updated) {
    return NextResponse.json(
      { error: "Bloco de orientação não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "guidance_block.updated",
    entityType: "guidance_block",
    entityId: updated.id,
    metadata: {
      title: updated.title,
      categoryTag: updated.categoryTag,
      updatedFields: Object.keys(updates).filter((k) => k !== "updatedAt"),
    },
    req,
  });

  return NextResponse.json(
    { block: toGuidanceBlockDTO(updated) },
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
  const blockId = parsedId.data;

  const [deleted] = await db
    .delete(guidanceBlocks)
    .where(eq(guidanceBlocks.id, blockId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Bloco de orientação não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "guidance_block.deleted",
    entityType: "guidance_block",
    entityId: deleted.id,
    metadata: {
      title: deleted.title,
      categoryTag: deleted.categoryTag,
    },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
