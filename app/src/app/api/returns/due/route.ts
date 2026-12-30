import { NextResponse, type NextRequest } from "next/server";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { returnsDueQuerySchema } from "@/lib/validators/schedule";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { getDueReturns } from "../_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = returnsDueQuerySchema.safeParse({
    daysAhead: sp.get("daysAhead") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const { daysAhead } = parsedQuery.data;
  const { returns, referenceDate } = await getDueReturns(daysAhead);

  return NextResponse.json(
    { returns, daysAhead, referenceDate },
    { status: 200 },
  );
}
