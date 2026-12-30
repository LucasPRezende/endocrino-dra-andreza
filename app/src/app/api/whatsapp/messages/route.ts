import { NextResponse, type NextRequest } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { whatsappMessages } from "@/db/schema";
import { toWhatsappMessageDTO } from "@/lib/whatsapp/dispatcher";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { listWhatsappMessagesQuerySchema } from "@/lib/validators/whatsapp";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsed = listWhatsappMessagesQuerySchema.safeParse({
    status: sp.get("status") ?? undefined,
    kind: sp.get("kind") ?? undefined,
    limit: sp.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const conditions = [];
  if (parsed.data.status) {
    conditions.push(eq(whatsappMessages.status, parsed.data.status));
  }
  if (parsed.data.kind) {
    conditions.push(eq(whatsappMessages.kind, parsed.data.kind));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, [pendingCountRow]] = await Promise.all([
    db
      .select()
      .from(whatsappMessages)
      .where(whereClause)
      .orderBy(desc(whatsappMessages.createdAt))
      .limit(parsed.data.limit),
    db
      .select({ value: count() })
      .from(whatsappMessages)
      .where(eq(whatsappMessages.status, "pending_review")),
  ]);

  return NextResponse.json(
    {
      messages: rows.map(toWhatsappMessageDTO),
      pendingReviewCount: Number(pendingCountRow?.value ?? 0),
    },
    { status: 200 },
  );
}
