import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/security/audit";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  findSessionUserByRawToken,
  revokeSessionByToken,
} from "@/lib/security/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  let userId: string | null = null;
  let sessionId: string | null = null;

  if (rawToken) {
    const existing = await findSessionUserByRawToken(rawToken);
    if (existing) {
      userId = existing.userId;
      sessionId = existing.sessionId;
    }
    await revokeSessionByToken(rawToken);
  }

  await recordAuditLog({
    userId,
    action: "auth.logout",
    entityType: "session",
    entityId: sessionId,
    req,
  });

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(response);
  return response;
}
