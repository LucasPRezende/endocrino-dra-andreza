import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scheduleBlocks } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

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
    .delete(scheduleBlocks)
    .where(eq(scheduleBlocks.id, parsedId.data))
    .returning({
      id: scheduleBlocks.id,
      blockDate: scheduleBlocks.blockDate,
      city: scheduleBlocks.city,
    });

  if (!deleted) {
    return NextResponse.json(
      { error: "Bloco de agenda não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "schedule_block.deleted",
    entityType: "schedule_block",
    entityId: deleted.id,
    metadata: {
      blockDate: deleted.blockDate,
      city: deleted.city,
    },
    req,
  });

  return NextResponse.json({ ok: true, id: deleted.id }, { status: 200 });
}
