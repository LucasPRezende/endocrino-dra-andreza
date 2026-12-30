import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { deletePrivateDocumentPdf } from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { toDocumentDTO } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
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

  return NextResponse.json({ document: toDocumentDTO(doc) }, { status: 200 });
}

export async function DELETE(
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

  const [deleted] = await db
    .delete(documents)
    .where(eq(documents.id, safeDocId))
    .returning();

  if (!deleted) {
    return NextResponse.json(
      { error: "Documento não encontrado." },
      { status: 404 },
    );
  }

  if (deleted.pdfUrl) {
    await deletePrivateDocumentPdf(deleted.pdfUrl).catch((err) => {
      console.error(
        "[storage] Falha ao remover PDF original do documento excluído:",
        err instanceof Error ? err.message : "unknown error",
      );
    });
  }

  if (deleted.signedPdfUrl) {
    await deletePrivateDocumentPdf(deleted.signedPdfUrl).catch((err) => {
      console.error(
        "[storage] Falha ao remover PDF assinado do documento excluído:",
        err instanceof Error ? err.message : "unknown error",
      );
    });
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "document.deleted",
    entityType: "document",
    entityId: deleted.id,
    metadata: {
      petId: deleted.petId,
      docCode: deleted.docCode,
      docType: deleted.docType,
      hadPdf: Boolean(deleted.pdfUrl),
      hadSignedPdf: Boolean(deleted.signedPdfUrl),
    },
    req,
  });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
