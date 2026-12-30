import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { petAttachments, pets } from "@/db/schema";
import type { PetAttachmentDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  MAX_LAB_FILE_BYTES,
  UnsafeStoragePathError,
  deletePrivateAttachmentFile,
  savePrivateAttachmentFile,
} from "@/lib/storage/private-files";
import {
  createPetAttachmentMetaSchema,
  petAttachmentCategorySchema,
} from "@/lib/validators/attachments";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function toPetAttachmentDTO(
  row: typeof petAttachments.$inferSelect,
): PetAttachmentDTO {
  return {
    id: row.id,
    petId: row.petId,
    category: row.category,
    title: row.title,
    notes: row.notes ?? null,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    capturedAt: row.capturedAt ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function readFormString(formData: FormData, key: string): string | null {
  const val = formData.get(key);
  return typeof val === "string" ? val : null;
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

  const rawCategory =
    req.nextUrl.searchParams.get("category")?.trim() || undefined;
  let categoryFilter: "imaging_report" | "clinical_photo" | "other" | undefined;
  if (rawCategory !== undefined) {
    const parsedCategory = petAttachmentCategorySchema.safeParse(rawCategory);
    if (!parsedCategory.success) {
      return validationErrorResponse(parsedCategory.error);
    }
    categoryFilter = parsedCategory.data;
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

  const whereClause = categoryFilter
    ? and(
        eq(petAttachments.petId, petId),
        eq(petAttachments.category, categoryFilter),
      )
    : eq(petAttachments.petId, petId);

  const rows = await db
    .select()
    .from(petAttachments)
    .where(whereClause)
    .orderBy(
      sql`COALESCE(${petAttachments.capturedAt}::timestamptz, ${petAttachments.createdAt}) DESC`,
      desc(petAttachments.createdAt),
    );

  return NextResponse.json(
    { attachments: rows.map(toPetAttachmentDTO) },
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

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Não foi possível ler o formulário multipart enviado." },
      { status: 400 },
    );
  }

  const rawCategory = readFormString(formData, "category");
  const parsedMeta = createPetAttachmentMetaSchema.safeParse({
    category: rawCategory?.trim() ? rawCategory : undefined,
    title: readFormString(formData, "title") ?? undefined,
    notes: readFormString(formData, "notes"),
    capturedAt: readFormString(formData, "capturedAt"),
  });

  if (!parsedMeta.success) {
    return validationErrorResponse(parsedMeta.error);
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return NextResponse.json(
      { error: "Envie um arquivo válido (PDF, PNG, JPEG ou WEBP)." },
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
  let stored;
  try {
    stored = await savePrivateAttachmentFile({ petId, buffer });
  } catch (err) {
    if (
      err instanceof InvalidLabFileError ||
      err instanceof UnsafeStoragePathError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  let created: typeof petAttachments.$inferSelect;
  try {
    const [inserted] = await db
      .insert(petAttachments)
      .values({
        petId,
        category: parsedMeta.data.category,
        title: parsedMeta.data.title,
        notes: parsedMeta.data.notes ?? null,
        fileUrl: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        capturedAt: parsedMeta.data.capturedAt ?? null,
      })
      .returning();
    created = inserted;
  } catch (err) {
    await deletePrivateAttachmentFile(stored.storageKey).catch(() => undefined);
    throw err;
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "pet_attachment.uploaded",
    entityType: "pet_attachment",
    entityId: created.id,
    metadata: {
      category: created.category,
      mimeType: created.mimeType,
      sizeBytes: created.sizeBytes,
    },
    req,
  });

  return NextResponse.json(
    { attachment: toPetAttachmentDTO(created) },
    { status: 201 },
  );
}
