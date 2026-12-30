import * as crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { AuthUserDTO } from "@/lib/api-types";
import type { RequestMetadata } from "@/lib/security/request";

export const SESSION_COOKIE_NAME = "endocrino_session";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const SESSION_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export interface AuthenticatedSession {
  sessionId: string;
  user: AuthUserDTO;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createSession(
  userId: string,
  reqMeta?: RequestMetadata,
): Promise<{
  rawToken: string;
  session: { id: string; expiresAt: Date; lastActivityAt: Date };
}> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const [created] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash,
      ipAddress: reqMeta?.ipAddress ?? null,
      userAgent: reqMeta?.userAgent ?? null,
      expiresAt,
      lastActivityAt: now,
    })
    .returning({
      id: sessions.id,
      expiresAt: sessions.expiresAt,
      lastActivityAt: sessions.lastActivityAt,
    });

  return {
    rawToken,
    session: created,
  };
}

export function setSessionCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date,
): void {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function findSessionUserByRawToken(
  rawToken: string,
): Promise<{ sessionId: string; userId: string } | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      userId: sessions.userId,
    })
    .from(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  return row ?? null;
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function getSessionFromCookies(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      lastActivityAt: sessions.lastActivityAt,
      userId: users.id,
      email: users.email,
      name: users.name,
      crmv: users.crmv,
      role: users.role,
      totpEnabled: users.totpEnabled,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  const nowMs = Date.now();
  const expired = nowMs >= row.expiresAt.getTime();
  const idleTimedOut =
    nowMs - row.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS;

  if (!row.isActive || expired || idleTimedOut) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }

  if (nowMs - row.lastActivityAt.getTime() >= SESSION_TOUCH_INTERVAL_MS) {
    await db
      .update(sessions)
      .set({ lastActivityAt: new Date(nowMs) })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    sessionId: row.sessionId,
    user: {
      id: row.userId,
      email: row.email,
      name: row.name,
      crmv: row.crmv,
      role: row.role,
      totpEnabled: row.totpEnabled,
    },
  };
}

export async function requireSession(): Promise<AuthenticatedSession | null> {
  return getSessionFromCookies();
}
