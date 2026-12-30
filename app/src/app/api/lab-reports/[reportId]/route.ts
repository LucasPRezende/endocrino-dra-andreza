import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labReports } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { deletePrivateLabFile } from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ reportId: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { reportId } = await context.params;
  const parsedId = uuidParamSchema.safeParse(reportId);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const safeReportId = parsedId.data;

  const [deleted] = await db
    .delete(labReports)
    .where(eq(labReports.id, safeReportId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Laudo laboratorial não encontrado." },
      { status: 404 },
    );
  }

  if (deleted.fileUrl) {
    await deletePrivateLabFile(deleted.fileUrl).catch((err) => {
      console.error(
        "[storage] Falha ao remover arquivo privado de laudo excluído:",
        err instanceof Error ? err.message : "unknown error",
      );
    });
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_report.deleted",
    entityType: "lab_report",
    entityId: deleted.id,
    metadata: {
      petId: deleted.petId,
      status: deleted.status,
      hadFile: Boolean(deleted.fileUrl),
    },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
