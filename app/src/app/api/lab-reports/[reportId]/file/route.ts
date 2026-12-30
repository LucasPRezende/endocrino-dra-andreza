import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labReports } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  readPrivateLabFile,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function GET(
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

  const [report] = await db
    .select({
      id: labReports.id,
      petId: labReports.petId,
      fileUrl: labReports.fileUrl,
    })
    .from(labReports)
    .where(eq(labReports.id, safeReportId))
    .limit(1);

  if (!report || !report.fileUrl) {
    return NextResponse.json(
      { error: "Arquivo do laudo não encontrado." },
      { status: 404 },
    );
  }

  try {
    const file = await readPrivateLabFile(report.fileUrl);

    await recordAuditLog({
      userId: session.user.id,
      action: "lab_report.file_accessed",
      entityType: "lab_report",
      entityId: report.id,
      metadata: {
        petId: report.petId,
        mimeType: file.mimeType,
      },
      req,
    });

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "ENOENT"
    ) {
      return NextResponse.json(
        { error: "Arquivo do laudo não encontrado no armazenamento." },
        { status: 404 },
      );
    }
    if (
      err instanceof InvalidLabFileError ||
      err instanceof UnsafeStoragePathError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
