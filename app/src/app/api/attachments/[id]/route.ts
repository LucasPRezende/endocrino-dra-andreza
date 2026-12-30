import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { petAttachments } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { deletePrivateAttachmentFile } from "@/lib/storage/private-files";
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
    .delete(petAttachments)
    .where(eq(petAttachments.id, parsedId.data))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Anexo clínico não encontrado." },
      { status: 404 },
    );
  }

  await deletePrivateAttachmentFile(deleted.fileUrl).catch((err) => {
    console.error(
      "[storage] Falha ao remover arquivo privado de anexo excluído:",
      err instanceof Error ? err.message : "unknown error",
    );
  });

  await recordAuditLog({
    userId: session.user.id,
    action: "pet_attachment.deleted",
    entityType: "pet_attachment",
    entityId: deleted.id,
    metadata: {
      category: deleted.category,
      mimeType: deleted.mimeType,
      sizeBytes: deleted.sizeBytes,
    },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
