import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  documents,
  guidanceBlocks,
  pets,
  prescriptionTemplates,
} from "@/db/schema";
import type { DocumentPayload } from "@/lib/api-types";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  deletePrivateDocumentPdf,
  savePrivateDocumentPdf,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import {
  createDocumentSchema,
  documentTypeSchema,
} from "@/lib/validators/documents";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import {
  generateNextControlledNumber,
  generateNextDocCode,
  loadIssuerSnapshot,
  loadPetDocumentContext,
  normalizeDocumentPayload,
  toDocumentDTO,
} from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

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

  const rawDocType = req.nextUrl.searchParams.get("docType")?.trim();
  let docTypeFilter: ReturnType<typeof documentTypeSchema.parse> | undefined;
  if (rawDocType) {
    const parsedDocType = documentTypeSchema.safeParse(rawDocType);
    if (!parsedDocType.success) {
      return validationErrorResponse(parsedDocType.error);
    }
    docTypeFilter = parsedDocType.data;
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

  const conditions = [eq(documents.petId, petId)];
  if (docTypeFilter) {
    conditions.push(eq(documents.docType, docTypeFilter));
  }

  const rows = await db
    .select()
    .from(documents)
    .where(and(...conditions))
    .orderBy(desc(documents.createdAt));

  return NextResponse.json(
    { documents: rows.map(toDocumentDTO) },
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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createDocumentSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;
  const petContext = await loadPetDocumentContext(petId);
  if (!petContext) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  const { title, payload } = normalizeDocumentPayload(input, petContext);
  const issueYear = Number.parseInt(payload.issueDate.slice(0, 4), 10);
  const issuer = await loadIssuerSnapshot();

  let savedStorageKey: string | null = null;

  try {
    const { insertedRow, controlNumber } = await db.transaction(async (tx) => {
      if (input.appointmentId) {
        const [appt] = await tx
          .select({ id: appointments.id, petId: appointments.petId })
          .from(appointments)
          .where(eq(appointments.id, input.appointmentId))
          .limit(1);

        if (!appt) {
          throw new HttpError(404, "Atendimento não encontrado.");
        }
        if (appt.petId !== petId) {
          throw new HttpError(
            400,
            "O atendimento informado não pertence a este paciente.",
          );
        }
      }

      const docCode = await generateNextDocCode(tx, payload.docType, issueYear);
      const effectivePayload: DocumentPayload =
        payload.docType === "rx_controlled"
          ? {
              ...payload,
              controlNumber: await generateNextControlledNumber(
                tx,
                issuer.mapaRegistration,
                issueYear,
              ),
            }
          : payload;

      const pdfBuffer = await renderDocumentPdfBuffer({
        docCode,
        title,
        payload: effectivePayload,
        issuer,
        patient: petContext.patient,
        legalGuardian: petContext.legalGuardian,
      });

      const saved = await savePrivateDocumentPdf({
        petId,
        docCode,
        variant: "original",
        buffer: pdfBuffer,
      });
      savedStorageKey = saved.storageKey;

      const [created] = await tx
        .insert(documents)
        .values({
          docCode,
          appointmentId: input.appointmentId ?? null,
          financialEntryId: null,
          petId,
          docType: effectivePayload.docType,
          title,
          payloadJson: effectivePayload,
          pdfUrl: saved.storageKey,
          signatureMode: "unsigned",
        })
        .returning();

      if (input.templateId) {
        await tx
          .update(prescriptionTemplates)
          .set({
            usageCount: sql`${prescriptionTemplates.usageCount} + 1`,
          })
          .where(eq(prescriptionTemplates.id, input.templateId));
      }

      if (
        (effectivePayload.docType === "rx_simple" ||
          effectivePayload.docType === "rx_compounded" ||
          effectivePayload.docType === "rx_controlled") &&
        effectivePayload.attachedGuidanceBlocks &&
        effectivePayload.attachedGuidanceBlocks.length > 0
      ) {
        const blockIds = Array.from(
          new Set(
            effectivePayload.attachedGuidanceBlocks
              .map((block) => block.id)
              .filter((blockId): blockId is string => Boolean(blockId)),
          ),
        );
        if (blockIds.length > 0) {
          await tx
            .update(guidanceBlocks)
            .set({
              usageCount: sql`${guidanceBlocks.usageCount} + 1`,
            })
            .where(inArray(guidanceBlocks.id, blockIds));
        }
      }

      return {
        insertedRow: created,
        controlNumber:
          effectivePayload.docType === "rx_controlled"
            ? effectivePayload.controlNumber
            : null,
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "document.created",
      entityType: "document",
      entityId: insertedRow.id,
      metadata: {
        petId,
        docCode: insertedRow.docCode,
        docType: insertedRow.docType,
        appointmentId: insertedRow.appointmentId,
        templateId: input.templateId ?? null,
        ...(payload.docType === "rx_controlled"
          ? {
              controlledCategory: payload.controlledCategory,
              continuousUse: payload.continuousUse,
              copiesCount: payload.copiesCount,
              controlNumber,
            }
          : {}),
      },
      req,
    });

    return NextResponse.json(
      { document: toDocumentDTO(insertedRow) },
      { status: 201 },
    );
  } catch (err) {
    if (savedStorageKey) {
      await deletePrivateDocumentPdf(savedStorageKey).catch(() => {});
    }
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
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
