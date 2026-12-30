import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { labMarkers, labReports } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ markerId: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { markerId } = await context.params;
  const parsedId = uuidParamSchema.safeParse(markerId);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const safeMarkerId = parsedId.data;

  const [existing] = await db
    .select({
      marker: labMarkers,
      reportStatus: labReports.status,
    })
    .from(labMarkers)
    .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
    .where(eq(labMarkers.id, safeMarkerId))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Medição clínica não encontrada." },
      { status: 404 },
    );
  }

  if (existing.marker.labReportId && existing.reportStatus === "verified") {
    return NextResponse.json(
      {
        error:
          "Marcadores vinculados a um laudo validado devem ser ajustados pela revisão do laudo.",
      },
      { status: 409 },
    );
  }

  const [deleted] = await db
    .delete(labMarkers)
    .where(eq(labMarkers.id, safeMarkerId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Medição clínica não encontrada." },
      { status: 404 },
    );
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_marker.deleted",
    entityType: "lab_marker",
    entityId: deleted.id,
    metadata: {
      petId: deleted.petId,
      markerCode: deleted.markerCode,
      labReportId: deleted.labReportId,
    },
    req,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
