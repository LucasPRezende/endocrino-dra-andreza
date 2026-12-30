import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { labMarkers, labReports } from "@/db/schema";
import type {
  AiLabExtractionResultDTO,
  LabMarkerDTO,
  LabReportDTO,
} from "@/lib/api-types";
import { isMarkerCode } from "@/lib/clinical-domain";
import { getMimeTypeFromStorageKey } from "@/lib/storage/private-files";
import { parseBrasiliaDateTime } from "@/lib/validators/clinical";

export type LabReportRow = typeof labReports.$inferSelect;
export type LabMarkerRow = typeof labMarkers.$inferSelect;

type DbExecutor = Pick<typeof db, "select">;

export function toLabMarkerDTO(row: LabMarkerRow): LabMarkerDTO {
  const numericValue = Number.parseFloat(row.valueNumeric);
  return {
    id: row.id,
    labReportId: row.labReportId ?? null,
    petId: row.petId,
    markerCode: isMarkerCode(row.markerCode) ? row.markerCode : "GLUCOSE",
    valueNumeric: Number.isFinite(numericValue) ? numericValue : 0,
    unit: row.unit,
    measuredAt: row.measuredAt.toISOString(),
    metaJson:
      row.metaJson && typeof row.metaJson === "object"
        ? (row.metaJson as Record<string, unknown>)
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toLabReportDTO(
  row: LabReportRow,
  markers: LabMarkerDTO[],
): LabReportDTO {
  return {
    id: row.id,
    petId: row.petId,
    appointmentId: row.appointmentId ?? null,
    labName: row.labName ?? null,
    examDate: row.examDate ?? null,
    hasFile: Boolean(row.fileUrl),
    fileMimeType: getMimeTypeFromStorageKey(row.fileUrl),
    aiRawJson:
      row.status === "draft_ai" &&
      row.aiRawJson &&
      typeof row.aiRawJson === "object"
        ? (row.aiRawJson as AiLabExtractionResultDTO)
        : null,
    status: row.status,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    markers,
  };
}

export async function getLabReportDTOById(
  reportId: string,
  executor: DbExecutor = db,
): Promise<LabReportDTO | null> {
  const [reportRow] = await executor
    .select()
    .from(labReports)
    .where(eq(labReports.id, reportId))
    .limit(1);

  if (!reportRow) {
    return null;
  }

  const markerRows =
    reportRow.status === "draft_ai"
      ? []
      : await executor
          .select()
          .from(labMarkers)
          .where(eq(labMarkers.labReportId, reportId))
          .orderBy(asc(labMarkers.measuredAt), asc(labMarkers.createdAt));

  return toLabReportDTO(reportRow, markerRows.map(toLabMarkerDTO));
}

export function resolveMarkerMeasuredAt(
  measuredAtRaw: string | undefined,
  examDateRaw: string | null | undefined,
): Date {
  if (measuredAtRaw) {
    const parsed = parseBrasiliaDateTime(measuredAtRaw);
    if (parsed) return parsed;
  }
  if (examDateRaw) {
    const parsed = parseBrasiliaDateTime(examDateRaw);
    if (parsed) return parsed;
  }
  return new Date();
}
