import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { AuthUserDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { decryptSecret } from "@/lib/security/crypto";
import { verifyPassword } from "@/lib/security/password";
import {
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
} from "@/lib/security/rate-limit";
import { getRequestMeta } from "@/lib/security/request";
import { createSession, setSessionCookie } from "@/lib/security/session";
import { verifyTotpCode } from "@/lib/security/totp";
import { loginSchema } from "@/lib/validators/auth";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const DB_UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "57P01",
  "42P01",
]);

function extractErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") return record.code;
  if (record.cause && typeof record.cause === "object") {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") return causeCode;
  }
  return undefined;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = loginSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const { email, password, totpCode } = parsed.data;
  const reqMeta = getRequestMeta(req);
  const rateKey = `${reqMeta.ipAddress ?? "unknown"}:${email}`;

  const rateStatus = checkRateLimit(rateKey);
  if (!rateStatus.allowed) {
    return NextResponse.json(
      {
        error:
          "Muitas tentativas de login. Aguarde alguns minutos e tente novamente.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateStatus.retryAfterSeconds),
        },
      },
    );
  }

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      recordFailedAttempt(rateKey);
      await recordAuditLog({
        userId: user?.id ?? null,
        action: "auth.login_failed",
        entityType: "user",
        entityId: user?.id ?? null,
        metadata: {
          email,
          reason: !user
            ? "user_not_found"
            : !user.isActive
              ? "user_inactive"
              : "invalid_password",
        },
        req,
      });

      return NextResponse.json(
        { error: "E-mail ou senha incorretos." },
        { status: 401 },
      );
    }

    if (user.totpEnabled) {
      if (!totpCode) {
        return NextResponse.json(
          {
            error: "Código 2FA obrigatório",
            requiresTotp: true,
          },
          { status: 403 },
        );
      }

      if (!user.totpSecretEnc) {
        return NextResponse.json(
          { error: "Configuração 2FA indisponível para este usuário." },
          { status: 500 },
        );
      }

      let secret = "";
      try {
        secret = decryptSecret(user.totpSecretEnc);
      } catch {
        return NextResponse.json(
          { error: "Não foi possível validar o segredo 2FA." },
          { status: 500 },
        );
      }

      if (!verifyTotpCode(secret, totpCode)) {
        recordFailedAttempt(rateKey);
        await recordAuditLog({
          userId: user.id,
          action: "auth.login_failed",
          entityType: "user",
          entityId: user.id,
          metadata: {
            email,
            reason: "invalid_totp",
          },
          req,
        });

        return NextResponse.json(
          {
            error: "Código 2FA inválido.",
            requiresTotp: true,
          },
          { status: 401 },
        );
      }
    }

    const { rawToken, session } = await createSession(user.id, reqMeta);
    await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, user.id));

    resetRateLimit(rateKey);

    await recordAuditLog({
      userId: user.id,
      action: "auth.login_success",
      entityType: "session",
      entityId: session.id,
      metadata: { email },
      req,
    });

    const authUser: AuthUserDTO = {
      id: user.id,
      email: user.email,
      name: user.name,
      crmv: user.crmv,
      role: user.role,
      totpEnabled: user.totpEnabled,
    };

    const response = NextResponse.json({ user: authUser }, { status: 200 });
    setSessionCookie(response, rawToken, session.expiresAt);
    return response;
  } catch (err) {
    const code = extractErrorCode(err);
    console.error("[auth.login] Unexpected error:", code ?? "unknown");

    if (code && DB_UNAVAILABLE_CODES.has(code)) {
      const errorMessage =
        process.env.NODE_ENV === "production"
          ? "Serviço temporariamente indisponível. Tente novamente em instantes."
          : "Serviço temporariamente indisponível. Verifique se o banco de dados PostgreSQL está em execução e migrado.";
      return NextResponse.json({ error: errorMessage }, { status: 503 });
    }

    return NextResponse.json(
      { error: "Não foi possível realizar o login agora. Tente novamente." },
      { status: 500 },
    );
  }
}
