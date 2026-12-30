import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { verifyPassword } from "@/lib/security/password";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from "@/lib/security/totp";
import { totpActionSchema } from "@/lib/validators/documents";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = totpActionSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!user || !user.isActive) {
    return unauthorizedResponse();
  }

  const input = parsed.data;

  switch (input.action) {
    case "setup": {
      const secret = generateTotpSecret();
      const totpSecretEnc = encryptSecret(secret);

      await db
        .update(users)
        .set({
          totpSecretEnc,
          totpEnabled: false,
        })
        .where(eq(users.id, user.id));

      const otpauthUrl = buildOtpAuthUri(user.email, "Endocrino Vet", secret);

      await recordAuditLog({
        userId: user.id,
        action: "auth.totp_setup",
        entityType: "user",
        entityId: user.id,
        req,
      });

      return NextResponse.json(
        {
          secret,
          otpauthUrl,
          totpEnabled: false,
        },
        { status: 200 },
      );
    }

    case "enable": {
      if (!user.totpSecretEnc) {
        return NextResponse.json(
          { error: "Inicie a configuração 2FA antes de ativar." },
          { status: 400 },
        );
      }

      let secret = "";
      try {
        secret = decryptSecret(user.totpSecretEnc);
      } catch {
        return NextResponse.json(
          { error: "Não foi possível ler o segredo 2FA armazenado." },
          { status: 500 },
        );
      }

      if (!verifyTotpCode(secret, input.code)) {
        return NextResponse.json(
          { error: "Código 2FA inválido ou expirado." },
          { status: 400 },
        );
      }

      await db
        .update(users)
        .set({ totpEnabled: true })
        .where(eq(users.id, user.id));

      await recordAuditLog({
        userId: user.id,
        action: "auth.totp_enabled",
        entityType: "user",
        entityId: user.id,
        req,
      });

      return NextResponse.json({ totpEnabled: true }, { status: 200 });
    }

    case "disable": {
      if (input.code !== undefined) {
        if (!user.totpSecretEnc) {
          return NextResponse.json(
            { error: "Autenticação 2FA não está configurada." },
            { status: 400 },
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

        if (!verifyTotpCode(secret, input.code)) {
          return NextResponse.json(
            { error: "Código 2FA inválido." },
            { status: 400 },
          );
        }
      }

      if (input.password !== undefined) {
        if (!verifyPassword(input.password, user.passwordHash)) {
          return NextResponse.json(
            { error: "Senha da conta incorreta." },
            { status: 400 },
          );
        }
      }

      await db
        .update(users)
        .set({
          totpEnabled: false,
          totpSecretEnc: null,
        })
        .where(eq(users.id, user.id));

      await recordAuditLog({
        userId: user.id,
        action: "auth.totp_disabled",
        entityType: "user",
        entityId: user.id,
        req,
      });

      return NextResponse.json({ totpEnabled: false }, { status: 200 });
    }
  }
}
