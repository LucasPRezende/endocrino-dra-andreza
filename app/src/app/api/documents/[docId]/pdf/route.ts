import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  readPrivateDocumentPdf,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const variantSchema = z.enum(["original", "signed"]).default("original");

export async function GET(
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

  const rawVariant = req.nextUrl.searchParams.get("variant")?.trim();
  const parsedVariant = variantSchema.safeParse(rawVariant || undefined);
  if (!parsedVariant.success) {
    return validationErrorResponse(parsedVariant.error);
  }
  const variant = parsedVariant.data;

  const downloadParam = req.nextUrl.searchParams.get("download")?.trim();
  const isDownload = downloadParam === "1" || downloadParam === "true";

  const [doc] = await db
    .select({
      id: documents.id,
      docCode: documents.docCode,
      pdfUrl: documents.pdfUrl,
      signedPdfUrl: documents.signedPdfUrl,
    })
    .from(documents)
    .where(eq(documents.id, safeDocId))
    .limit(1);

  if (!doc) {
    return NextResponse.json(
      { error: "Documento não encontrado." },
      { status: 404 },
    );
  }

  const storageKey = variant === "signed" ? doc.signedPdfUrl : doc.pdfUrl;
  if (!storageKey) {
    return NextResponse.json(
      {
        error:
          variant === "signed"
            ? "Versão assinada do PDF ainda não foi enviada."
            : "Arquivo PDF do documento não encontrado.",
      },
      { status: 404 },
    );
  }

  try {
    const file = await readPrivateDocumentPdf(storageKey);
    const filename = `${doc.docCode}${variant === "signed" ? "-assinado" : ""}.pdf`;
    const disposition = isDownload ? "attachment" : "inline";

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename}"`,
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
        { error: "Arquivo PDF não encontrado no armazenamento." },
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
