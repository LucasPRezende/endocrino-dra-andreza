import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  MAX_LAB_FILE_BYTES,
  UnsafeStoragePathError,
  savePrivateDocumentPdf,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { toDocumentDTO } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

const signatureModeUploadSchema = z
  .enum(["govbr_manual", "icp_a1"], {
    errorMap: () => ({ message: "Modo de assinatura inválido." }),
  })
  .default("govbr_manual");

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { docId } = await context.params;
  const parsedId = uuidParamSchema.safeParse(docId);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const safeDocId = parsedId.data;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Corpo multipart/form-data inválido." },
      { status: 400 },
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof Blob) || fileEntry.size === 0) {
    return NextResponse.json(
      { error: "Envie um arquivo PDF assinado não vazio no campo 'file'." },
      { status: 400 },
    );
  }

  if (fileEntry.size > MAX_LAB_FILE_BYTES) {
    return NextResponse.json(
      { error: "O arquivo PDF excede o limite máximo de 10 MB." },
      { status: 400 },
    );
  }

  const rawSignatureMode = formData.get("signatureMode");
  const parsedMode = signatureModeUploadSchema.safeParse(
    typeof rawSignatureMode === "string" && rawSignatureMode.trim()
      ? rawSignatureMode.trim()
      : undefined,
  );
  if (!parsedMode.success) {
    return validationErrorResponse(parsedMode.error);
  }
  const signatureMode = parsedMode.data;

  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, safeDocId))
    .limit(1);

  if (!doc) {
    return NextResponse.json(
      { error: "Documento não encontrado." },
      { status: 404 },
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());

  try {
    const saved = await savePrivateDocumentPdf({
      petId: doc.petId,
      docCode: doc.docCode,
      variant: "signed",
      buffer,
    });

    const [updated] = await db
      .update(documents)
      .set({
        signedPdfUrl: saved.storageKey,
        signatureMode,
        signedAt: new Date(),
      })
      .where(eq(documents.id, doc.id))
      .returning();

    await recordAuditLog({
      userId: session.user.id,
      action: "document.signed_uploaded",
      entityType: "document",
      entityId: updated.id,
      metadata: {
        petId: updated.petId,
        docCode: updated.docCode,
        signatureMode,
        sizeBytes: saved.sizeBytes,
      },
      req,
    });

    return NextResponse.json(
      { document: toDocumentDTO(updated) },
      { status: 200 },
    );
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
