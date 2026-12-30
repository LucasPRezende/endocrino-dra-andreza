import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labMarkers, labReports, pets } from "@/db/schema";
import {
  AiConfigError,
  AiExtractionError,
  extractLabReportWithGemini,
} from "@/lib/ai/lab-extractor";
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
import { toLabReportDTO } from "@/app/api/lab-reports/_lib";

export const dynamic = "force-dynamic";

export async function POST(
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

  const [row] = await db
    .select({
      report: labReports,
      species: pets.species,
    })
    .from(labReports)
    .innerJoin(pets, eq(labReports.petId, pets.id))
    .where(eq(labReports.id, safeReportId))
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "Laudo laboratorial não encontrado." },
      { status: 404 },
    );
  }

  if (!row.report.fileUrl) {
    return NextResponse.json(
      { error: "Este laudo não possui arquivo anexado para leitura por IA." },
      { status: 400 },
    );
  }

  let file: { buffer: Buffer; mimeType: "application/pdf" | "image/png" | "image/jpeg" | "image/webp" };
  try {
    file = await readPrivateLabFile(row.report.fileUrl);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "ENOENT"
    ) {
      return NextResponse.json(
        { error: "Arquivo original do laudo não encontrado no servidor." },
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

  let extraction;
  try {
    extraction = await extractLabReportWithGemini({
      fileBuffer: file.buffer,
      mimeType: file.mimeType,
      species: row.species,
    });
  } catch (err) {
    if (err instanceof AiConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AiExtractionError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Falha ao processar o laudo na IA." },
      { status: 502 },
    );
  }

  const updated = await db.transaction(async (tx) => {
    await tx
      .delete(labMarkers)
      .where(eq(labMarkers.labReportId, safeReportId));

    const [saved] = await tx
      .update(labReports)
      .set({
        aiRawJson: extraction,
        status: "draft_ai",
        verifiedAt: null,
        labName: row.report.labName ?? extraction.labName ?? null,
        examDate: row.report.examDate ?? extraction.examDate ?? null,
      })
      .where(eq(labReports.id, safeReportId))
      .returning();

    return saved;
  });

  const dto = toLabReportDTO(updated, []);

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_report.ai_extracted",
    entityType: "lab_report",
    entityId: safeReportId,
    metadata: {
      petId: updated.petId,
      markersCount: extraction.markers.length,
    },
    req,
  });

  return NextResponse.json({ report: dto }, { status: 200 });
}
