import type { NextResponse } from "next/server";
import { NextResponse as NextResp } from "next/server";
import { requireSession, type AuthenticatedSession } from "@/lib/security/session";

export interface RequestMetadata {
  ipAddress: string | null;
  userAgent: string | null;
}

function resolveHeaders(source?: Request | Headers | null): Headers | null {
  if (!source) return null;
  if (source instanceof Headers) return source;
  return source.headers;
}

export function getClientIp(source?: Request | Headers | null): string | null {
  const headers = resolveHeaders(source);
  if (!headers) return null;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 128);
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 128);
  }

  return null;
}

export function getUserAgent(source?: Request | Headers | null): string | null {
  const headers = resolveHeaders(source);
  if (!headers) return null;
  const ua = headers.get("user-agent")?.trim();
  return ua ? ua.slice(0, 512) : null;
}

export function getRequestMeta(
  source?: Request | Headers | null,
): RequestMetadata {
  return {
    ipAddress: getClientIp(source),
    userAgent: getUserAgent(source),
  };
}

export function unauthorizedResponse(): NextResponse {
  return NextResp.json({ error: "Não autenticado" }, { status: 401 });
}

export async function requireAuthenticatedSession(): Promise<
  | { session: AuthenticatedSession; response?: never }
  | { session?: never; response: NextResponse }
> {
  const session = await requireSession();
  if (!session) {
    return { response: unauthorizedResponse() };
  }
  return { session };
}
