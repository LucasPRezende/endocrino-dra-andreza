import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labMarkers, labReports } from "@/db/schema";
import { MARKER_DEFINITION_BY_CODE } from "@/lib/clinical-domain";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { verifyLabReportSchema } from "@/lib/validators/clinical";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import {
  getLabReportDTOById,
  resolveMarkerMeasuredAt,
} from "@/app/api/lab-reports/_lib";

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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = verifyLabReportSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }
  const d = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(labReports)
      .where(eq(labReports.id, safeReportId))
      .limit(1);

    if (!existing) {
      return null;
    }

    const effectiveLabName =
      d.labName !== undefined ? d.labName : existing.labName;
    const effectiveExamDate =
      d.examDate !== undefined ? d.examDate : existing.examDate;

    await tx
      .update(labReports)
      .set({
        status: "verified",
        verifiedAt: new Date(),
        labName: effectiveLabName,
        examDate: effectiveExamDate,
      })
      .where(eq(labReports.id, safeReportId));

    await tx
      .delete(labMarkers)
      .where(eq(labMarkers.labReportId, safeReportId));

    if (d.markers.length > 0) {
      await tx.insert(labMarkers).values(
        d.markers.map((m) => ({
          labReportId: safeReportId,
          petId: existing.petId,
          markerCode: m.markerCode,
          valueNumeric: m.valueNumeric.toFixed(3),
          unit: m.unit ?? MARKER_DEFINITION_BY_CODE[m.markerCode].unit,
          measuredAt: resolveMarkerMeasuredAt(m.measuredAt, effectiveExamDate),
          metaJson: m.metaJson ?? { source: "lab_report" },
        })),
      );
    }

    return getLabReportDTOById(safeReportId, tx);
  });

  if (!result) {
    return NextResponse.json(
      { error: "Laudo laboratorial não encontrado." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_report.verified",
    entityType: "lab_report",
    entityId: safeReportId,
    metadata: {
      petId: result.petId,
      markersCount: result.markers.length,
    },
    req,
  });

  return NextResponse.json({ report: result }, { status: 200 });
}
