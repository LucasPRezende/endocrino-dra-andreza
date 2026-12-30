import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { labMarkers, labReports, pets } from "@/db/schema";
import type { LabMarkerDTO, MarkerCode } from "@/lib/api-types";
import {
  MARKER_DEFINITION_BY_CODE,
  summarizeGlycemicCurves,
} from "@/lib/clinical-domain";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createMarkersBatchSchema,
  markerCodeSchema,
  parseBrasiliaDateTime,
} from "@/lib/validators/clinical";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toLabMarkerDTO } from "@/app/api/lab-reports/_lib";

export const dynamic = "force-dynamic";

const markersQuerySchema = z
  .object({
    markerCode: markerCodeSchema.optional(),
    targetMin: z.coerce
      .number()
      .finite()
      .min(0)
      .max(1000)
      .default(100),
    targetMax: z.coerce
      .number()
      .finite()
      .min(0)
      .max(2000)
      .default(250),
  })
  .refine((q) => q.targetMax >= q.targetMin, {
    message: "targetMax deve ser maior ou igual a targetMin.",
    path: ["targetMax"],
  });

export async function GET(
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
  const petId = parsedId.data;

  const rawMarkerCode = req.nextUrl.searchParams.get("markerCode")?.trim();
  const rawTargetMin = req.nextUrl.searchParams.get("targetMin");
  const rawTargetMax = req.nextUrl.searchParams.get("targetMax");

  const parsedQuery = markersQuerySchema.safeParse({
    markerCode: rawMarkerCode || undefined,
    targetMin: rawTargetMin ?? undefined,
    targetMax: rawTargetMax ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const [pet] = await db
    .select({ id: pets.id })
    .from(pets)
    .where(eq(pets.id, petId))
    .limit(1);

  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const conditions = [
    eq(labMarkers.petId, petId),
    or(isNull(labMarkers.labReportId), ne(labReports.status, "draft_ai")),
  ];

  if (parsedQuery.data.markerCode) {
    conditions.push(eq(labMarkers.markerCode, parsedQuery.data.markerCode));
  }

  const rows = await db
    .select({ marker: labMarkers })
    .from(labMarkers)
    .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
    .where(and(...conditions))
    .orderBy(asc(labMarkers.measuredAt), asc(labMarkers.createdAt));

  const markers = rows.map((r) => toLabMarkerDTO(r.marker));
  const curves = summarizeGlycemicCurves(
    markers,
    parsedQuery.data.targetMin,
    parsedQuery.data.targetMax,
  );

  const latestByMarker: Partial<Record<MarkerCode, LabMarkerDTO>> = {};
  for (const marker of markers) {
    latestByMarker[marker.markerCode] = marker;
  }

  return NextResponse.json(
    { markers, curves, latestByMarker },
    { status: 200 },
  );
}

export async function POST(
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
  const petId = parsedId.data;

  const [pet] = await db
    .select({ id: pets.id })
    .from(pets)
    .where(eq(pets.id, petId))
    .limit(1);

  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createMarkersBatchSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }
  const { markers: points, sessionMeta } = parsed.data;

  const baseSessionMeta: Record<string, unknown> = {};
  if (sessionMeta) {
    baseSessionMeta.source = "glycemic_curve";
    if (sessionMeta.sessionDate) {
      baseSessionMeta.sessionDate = sessionMeta.sessionDate;
    }
    if (sessionMeta.insulinType) {
      baseSessionMeta.insulinType = sessionMeta.insulinType;
    }
    if (
      sessionMeta.insulinDoseUi !== undefined &&
      sessionMeta.insulinDoseUi !== null
    ) {
      baseSessionMeta.insulinDoseUi = sessionMeta.insulinDoseUi;
    }
    if (sessionMeta.feedingTime) {
      baseSessionMeta.feedingTime = sessionMeta.feedingTime;
    }
    if (sessionMeta.notes) {
      baseSessionMeta.notes = sessionMeta.notes;
    }
  } else {
    baseSessionMeta.source = "manual";
  }

  const { insertedRows, glucoseRows } = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(labMarkers)
      .values(
        points.map((point) => {
          const measuredAt =
            parseBrasiliaDateTime(point.measuredAt) ?? new Date();
          const mergedMeta = {
            ...baseSessionMeta,
            ...(point.metaJson ?? {}),
          };

          return {
            labReportId: null,
            petId,
            markerCode: point.markerCode,
            valueNumeric: point.valueNumeric.toFixed(3),
            unit:
              point.unit ?? MARKER_DEFINITION_BY_CODE[point.markerCode].unit,
            measuredAt,
            metaJson: mergedMeta,
          };
        }),
      )
      .returning();

    const glucose = await tx
      .select({ marker: labMarkers })
      .from(labMarkers)
      .leftJoin(labReports, eq(labMarkers.labReportId, labReports.id))
      .where(
        and(
          eq(labMarkers.petId, petId),
          eq(labMarkers.markerCode, "GLUCOSE"),
          or(
            isNull(labMarkers.labReportId),
            ne(labReports.status, "draft_ai"),
          ),
        ),
      )
      .orderBy(asc(labMarkers.measuredAt), asc(labMarkers.createdAt));

    return { insertedRows: inserted, glucoseRows: glucose };
  });

  const insertedDTOs = insertedRows.map(toLabMarkerDTO);
  const curves = summarizeGlycemicCurves(
    glucoseRows.map((r) => toLabMarkerDTO(r.marker)),
  );

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_marker.created",
    entityType: "lab_marker",
    entityId: insertedDTOs[0]?.id ?? null,
    metadata: {
      petId,
      count: insertedDTOs.length,
      markerCodes: Array.from(new Set(insertedDTOs.map((m) => m.markerCode))),
    },
    req,
  });

  return NextResponse.json(
    { markers: insertedDTOs, curves },
    { status: 201 },
  );
}
