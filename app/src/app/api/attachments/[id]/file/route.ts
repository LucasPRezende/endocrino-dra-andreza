import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { petAttachments } from "@/db/schema";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  readPrivateLabFile,
  type LabFileExtension,
  type LabFileMimeType,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const MIME_TO_EXT: Record<LabFileMimeType, LabFileExtension> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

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
  const safeId = parsedId.data;

  const [row] = await db
    .select({
      id: petAttachments.id,
      fileUrl: petAttachments.fileUrl,
      mimeType: petAttachments.mimeType,
    })
    .from(petAttachments)
    .where(eq(petAttachments.id, safeId))
    .limit(1);

  if (!row) {
    return NextResponse.json(
      { error: "Anexo clínico não encontrado." },
      { status: 404 },
    );
  }

  try {
    const file = await readPrivateLabFile(row.fileUrl);
    const ext = MIME_TO_EXT[file.mimeType];
    const safeFilename = `anexo-${safeId}.${ext}`;

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${safeFilename}"`,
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
        { error: "Arquivo do anexo não encontrado no armazenamento." },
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
