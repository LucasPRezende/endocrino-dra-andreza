import { NextResponse, type NextRequest } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appointments, labMarkers, labReports, pets } from "@/db/schema";
import type { AiLabExtractionResultDTO, LabMarkerDTO } from "@/lib/api-types";
import {
  AiConfigError,
  AiExtractionError,
  extractLabReportWithGemini,
} from "@/lib/ai/lab-extractor";
import { MARKER_DEFINITION_BY_CODE } from "@/lib/clinical-domain";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  MAX_LAB_FILE_BYTES,
  UnsafeStoragePathError,
  deletePrivateLabFile,
  savePrivateLabFile,
  type LabFileMimeType,
} from "@/lib/storage/private-files";
import { createLabReportSchema } from "@/lib/validators/clinical";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import {
  getLabReportDTOById,
  resolveMarkerMeasuredAt,
  toLabMarkerDTO,
  toLabReportDTO,
} from "@/app/api/lab-reports/_lib";

export const dynamic = "force-dynamic";

function readFormString(formData: FormData, key: string): string | null {
  const val = formData.get(key);
  return typeof val === "string" ? val : null;
}

function readFormBoolean(formData: FormData, key: string): boolean {
  const val = formData.get(key);
  if (typeof val !== "string") return false;
  const normalized = val.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "on";
}

export async function GET(
  _req: NextRequest,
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

  const reportRows = await db
    .select()
    .from(labReports)
    .where(eq(labReports.petId, petId))
    .orderBy(desc(labReports.examDate), desc(labReports.createdAt));

  if (reportRows.length === 0) {
    return NextResponse.json({ labReports: [] }, { status: 200 });
  }

  const officialReportIds = reportRows
    .filter((r) => r.status !== "draft_ai")
    .map((r) => r.id);

  const markersByReportId = new Map<string, LabMarkerDTO[]>();

  if (officialReportIds.length > 0) {
    const markerRows = await db
      .select()
      .from(labMarkers)
      .where(inArray(labMarkers.labReportId, officialReportIds))
      .orderBy(asc(labMarkers.measuredAt), asc(labMarkers.createdAt));

    for (const markerRow of markerRows) {
      if (!markerRow.labReportId) continue;
      const dto = toLabMarkerDTO(markerRow);
      const list = markersByReportId.get(markerRow.labReportId) ?? [];
      list.push(dto);
      markersByReportId.set(markerRow.labReportId, list);
    }
  }

  const result = reportRows.map((row) =>
    toLabReportDTO(
      row,
      row.status === "draft_ai" ? [] : (markersByReportId.get(row.id) ?? []),
    ),
  );

  return NextResponse.json({ labReports: result }, { status: 200 });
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
    .select({ id: pets.id, species: pets.species })
    .from(pets)
    .where(eq(pets.id, petId))
    .limit(1);

  if (!pet) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Não foi possível ler o formulário multipart enviado." },
        { status: 400 },
      );
    }

    const parsed = createLabReportSchema.safeParse({
      appointmentId: readFormString(formData, "appointmentId"),
      labName: readFormString(formData, "labName"),
      examDate: readFormString(formData, "examDate"),
      extractWithAi: readFormBoolean(formData, "extractWithAi"),
    });

    if (!parsed.success) {
      return validationErrorResponse(parsed.error);
    }
    const d = parsed.data;

    if (d.appointmentId) {
      const [appt] = await db
        .select({ id: appointments.id, petId: appointments.petId })
        .from(appointments)
        .where(eq(appointments.id, d.appointmentId))
        .limit(1);

      if (!appt) {
        return NextResponse.json(
          { error: "Atendimento não encontrado." },
          { status: 404 },
        );
      }
      if (appt.petId !== petId) {
        return NextResponse.json(
          { error: "O atendimento informado não pertence a este paciente." },
          { status: 400 },
        );
      }
    }

    const fileEntry = formData.get("file");
    let savedFile: {
      storageKey: string;
      mimeType: LabFileMimeType;
      buffer: Buffer;
    } | null = null;

    if (fileEntry !== null) {
      if (!(fileEntry instanceof File) || fileEntry.size === 0) {
        return NextResponse.json(
          { error: "Arquivo enviado é inválido ou está vazio." },
          { status: 400 },
        );
      }

      if (fileEntry.size > MAX_LAB_FILE_BYTES) {
        return NextResponse.json(
          { error: "O arquivo excede o limite máximo de 10 MB." },
          { status: 413 },
        );
      }

      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      try {
        const stored = await savePrivateLabFile({ petId, buffer });
        savedFile = {
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          buffer,
        };
      } catch (err) {
        if (
          err instanceof InvalidLabFileError ||
          err instanceof UnsafeStoragePathError
        ) {
          return NextResponse.json({ error: err.message }, { status: 400 });
        }
        throw err;
      }
    }

    if (d.extractWithAi && !savedFile) {
      return NextResponse.json(
        { error: "Envie um arquivo PDF ou imagem para extração com IA." },
        { status: 400 },
      );
    }

    let extraction: AiLabExtractionResultDTO | null = null;

    if (d.extractWithAi && savedFile) {
      try {
        extraction = await extractLabReportWithGemini({
          fileBuffer: savedFile.buffer,
          mimeType: savedFile.mimeType,
          species: pet.species,
        });
      } catch (err) {
        await deletePrivateLabFile(savedFile.storageKey).catch(() => undefined);

        if (err instanceof AiConfigError) {
          return NextResponse.json({ error: err.message }, { status: 503 });
        }
        if (err instanceof AiExtractionError) {
          return NextResponse.json({ error: err.message }, { status: 502 });
        }
        return NextResponse.json(
          {
            error:
              "Falha ao processar o laudo na IA. Tente novamente ou cadastre manualmente.",
          },
          { status: 502 },
        );
      }
    }

    const [created] = await db
      .insert(labReports)
      .values({
        petId,
        appointmentId: d.appointmentId ?? null,
        labName: d.labName ?? extraction?.labName ?? null,
        examDate: d.examDate ?? extraction?.examDate ?? null,
        fileUrl: savedFile?.storageKey ?? null,
        aiRawJson: extraction,
        status: d.extractWithAi ? "draft_ai" : "manual",
        verifiedAt: null,
      })
      .returning();

    const dto = toLabReportDTO(created, []);

    await recordAuditLog({
      userId: session.user.id,
      action: "lab_report.created",
      entityType: "lab_report",
      entityId: created.id,
      metadata: {
        petId,
        status: created.status,
        hasFile: Boolean(created.fileUrl),
        extractWithAi: d.extractWithAi,
        aiMarkersCount: extraction?.markers.length ?? 0,
      },
      req,
    });

    return NextResponse.json({ labReport: dto }, { status: 201 });
  }

  // Cadastro manual via JSON (sem arquivo)
  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createLabReportSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }
  const d = parsed.data;

  if (d.extractWithAi) {
    return NextResponse.json(
      { error: "Envie um arquivo PDF ou imagem para extração com IA." },
      { status: 400 },
    );
  }

  if (d.appointmentId) {
    const [appt] = await db
      .select({ id: appointments.id, petId: appointments.petId })
      .from(appointments)
      .where(eq(appointments.id, d.appointmentId))
      .limit(1);

    if (!appt) {
      return NextResponse.json(
        { error: "Atendimento não encontrado." },
        { status: 404 },
      );
    }
    if (appt.petId !== petId) {
      return NextResponse.json(
        { error: "O atendimento informado não pertence a este paciente." },
        { status: 400 },
      );
    }
  }

  const createdId = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(labReports)
      .values({
        petId,
        appointmentId: d.appointmentId ?? null,
        labName: d.labName ?? null,
        examDate: d.examDate ?? null,
        fileUrl: null,
        aiRawJson: null,
        status: "manual",
        verifiedAt: null,
      })
      .returning();

    if (d.markers && d.markers.length > 0) {
      await tx.insert(labMarkers).values(
        d.markers.map((m) => ({
          labReportId: created.id,
          petId,
          markerCode: m.markerCode,
          valueNumeric: m.valueNumeric.toFixed(3),
          unit: m.unit ?? MARKER_DEFINITION_BY_CODE[m.markerCode].unit,
          measuredAt: resolveMarkerMeasuredAt(m.measuredAt, d.examDate ?? null),
          metaJson: m.metaJson ?? { source: "lab_report" },
        })),
      );
    }

    return created.id;
  });

  const dto = await getLabReportDTOById(createdId);

  await recordAuditLog({
    userId: session.user.id,
    action: "lab_report.created",
    entityType: "lab_report",
    entityId: createdId,
    metadata: {
      petId,
      status: "manual",
      hasFile: false,
      markersCount: d.markers?.length ?? 0,
    },
    req,
  });

  return NextResponse.json({ labReport: dto }, { status: 201 });
}
