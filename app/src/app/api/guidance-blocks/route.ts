import { NextResponse, type NextRequest } from "next/server";
import { and, asc, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { guidanceBlocks } from "@/db/schema";
import type { GuidanceBlockDTO } from "@/lib/api-types";
import { ensureDefaultGuidanceBlocks } from "@/lib/guidance-blocks";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { createGuidanceBlockSchema } from "@/lib/validators/guidance-blocks";
import {
  escapeLikePattern,
  parseJsonBody,
  validationErrorResponse,
} from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function toGuidanceBlockDTO(
  row: typeof guidanceBlocks.$inferSelect,
): GuidanceBlockDTO {
  return {
    id: row.id,
    title: row.title,
    categoryTag: row.categoryTag ?? null,
    bodyText: row.bodyText,
    isDefault: row.isDefault,
    usageCount: row.usageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  await ensureDefaultGuidanceBlocks();

  const sp = req.nextUrl.searchParams;
  const category = sp.get("category")?.trim().slice(0, 80);
  const search = sp.get("search")?.trim().slice(0, 120);

  const conditions: SQL[] = [];

  if (category) {
    conditions.push(eq(guidanceBlocks.categoryTag, category));
  }

  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`;
    const searchCondition = or(
      ilike(guidanceBlocks.title, pattern),
      ilike(guidanceBlocks.bodyText, pattern),
      ilike(guidanceBlocks.categoryTag, pattern),
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const rows = await db
    .select()
    .from(guidanceBlocks)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(guidanceBlocks.usageCount), asc(guidanceBlocks.title));

  return NextResponse.json(
    { blocks: rows.map(toGuidanceBlockDTO) },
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

  const parsed = createGuidanceBlockSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;
  const [created] = await db
    .insert(guidanceBlocks)
    .values({
      title: input.title,
      categoryTag: input.categoryTag ?? null,
      bodyText: input.bodyText,
      isDefault: input.isDefault ?? false,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "guidance_block.created",
    entityType: "guidance_block",
    entityId: created.id,
    metadata: {
      title: created.title,
      categoryTag: created.categoryTag,
      isDefault: created.isDefault,
    },
    req,
  });

  return NextResponse.json(
    { block: toGuidanceBlockDTO(created) },
    { status: 201 },
  );
}
