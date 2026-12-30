import { NextResponse, type NextRequest } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { prescriptionTemplates } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createTemplateSchema,
  documentTypeSchema,
} from "@/lib/validators/documents";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toPrescriptionTemplateDTO } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const rawDocType = req.nextUrl.searchParams.get("docType")?.trim();
  let docTypeFilter: ReturnType<typeof documentTypeSchema.parse> | undefined;
  if (rawDocType) {
    const parsedDocType = documentTypeSchema.safeParse(rawDocType);
    if (!parsedDocType.success) {
      return validationErrorResponse(parsedDocType.error);
    }
    docTypeFilter = parsedDocType.data;
  }

  const rows = docTypeFilter
    ? await db
        .select()
        .from(prescriptionTemplates)
        .where(eq(prescriptionTemplates.docType, docTypeFilter))
        .orderBy(
          desc(prescriptionTemplates.usageCount),
          asc(prescriptionTemplates.title),
        )
    : await db
        .select()
        .from(prescriptionTemplates)
        .orderBy(
          desc(prescriptionTemplates.usageCount),
          asc(prescriptionTemplates.title),
        );

  return NextResponse.json(
    { templates: rows.map(toPrescriptionTemplateDTO) },
    { status: 200 },
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createTemplateSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;

  const [created] = await db
    .insert(prescriptionTemplates)
    .values({
      title: input.title,
      docType: input.docType,
      conditionTag: input.conditionTag ?? null,
      itemsJson: input.itemsJson,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "prescription_template.created",
    entityType: "prescription_template",
    entityId: created.id,
    metadata: {
      title: created.title,
      docType: created.docType,
      conditionTag: created.conditionTag,
    },
    req,
  });

  return NextResponse.json(
    { template: toPrescriptionTemplateDTO(created) },
    { status: 201 },
  );
}
