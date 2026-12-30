import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { settings } from "@/db/schema";
import {
  CertificateError,
  InvalidCertificatePinError,
  inspectPfxCertificate,
} from "@/lib/pdf/pades-signer";
import { recordAuditLog } from "@/lib/security/audit";
import { decryptSecret } from "@/lib/security/crypto";
import {
  sealPfxPasswordWithQuickPin,
  validateQuickPinStrength,
} from "@/lib/security/pin-vault";
import {
  checkCertPinRateLimit,
  recordCertPinFailure,
  resetCertPinRateLimit,
} from "@/lib/security/rate-limit";
import { getClientIp, unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const setQuickPinSchema = z
  .object({
    pfxPassword: z
      .string({ required_error: "Informe a senha original do arquivo .pfx." })
      .min(1, "Informe a senha original do arquivo .pfx.")
      .max(128, "Senha do certificado muito longa."),
    quickPin: z
      .string({ required_error: "Informe o novo PIN rápido." })
      .min(6, "O PIN rápido deve ter pelo menos 6 dígitos ou caracteres.")
      .max(32, "O PIN rápido deve ter no máximo 32 caracteres."),
    confirmQuickPin: z
      .string({ required_error: "Confirme o novo PIN rápido." })
      .min(6, "Confirme o novo PIN rápido.")
      .max(32, "Confirmação do PIN muito longa."),
  })
  .refine((data) => data.quickPin === data.confirmQuickPin, {
    path: ["confirmQuickPin"],
    message: "A confirmação do PIN rápido não confere.",
  });

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const clientIp = getClientIp(req) ?? "unknown";
  const rateKey = `cert-pin-setup:${session.user.id}:${clientIp}`;
  const status = checkCertPinRateLimit(rateKey);
  if (!status.allowed) {
    return NextResponse.json(
      {
        error:
          "Muitas tentativas incorretas. Aguarde alguns minutos antes de tentar novamente.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(status.retryAfterSeconds) },
      },
    );
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = setQuickPinSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const { pfxPassword, quickPin } = parsed.data;
  const strength = validateQuickPinStrength(quickPin);
  if (!strength.ok) {
    return NextResponse.json({ error: strength.error }, { status: 400 });
  }

  const [settingsRow] = await db.select().from(settings).limit(1);
  if (!settingsRow?.certPfxEnc) {
    return NextResponse.json(
      {
        error:
          "Nenhum certificado e-CPF A1 configurado. Envie o arquivo .pfx antes de criar um PIN rápido.",
      },
      { status: 400 },
    );
  }

  let pfxBuffer: Buffer;
  try {
    const pfxBase64 = decryptSecret(settingsRow.certPfxEnc);
    pfxBuffer = Buffer.from(pfxBase64, "base64");
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível descriptografar o certificado armazenado. Reenvie o arquivo .pfx em Configurações.",
      },
      { status: 500 },
    );
  }

  try {
    const certInfo = inspectPfxCertificate(pfxBuffer, pfxPassword);
    if (certInfo.isExpired) {
      return NextResponse.json(
        {
          error:
            "Este certificado e-CPF A1 está vencido. Envie um novo certificado válido.",
        },
        { status: 400 },
      );
    }
  } catch (err) {
    if (err instanceof InvalidCertificatePinError) {
      const failStatus = recordCertPinFailure(rateKey);
      await recordAuditLog({
        userId: session.user.id,
        action: "certificate.quick_pin_setup_failed",
        entityType: "settings",
        entityId: settingsRow.id,
        metadata: { remainingAttempts: failStatus.remaining },
        req,
      });

      if (!failStatus.allowed) {
        return NextResponse.json(
          {
            error:
              "Muitas tentativas incorretas. Aguarde 15 minutos antes de tentar novamente.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(failStatus.retryAfterSeconds) },
          },
        );
      }

      const remainingHint =
        failStatus.remaining <= 2
          ? ` (${failStatus.remaining} tentativa${failStatus.remaining === 1 ? "" : "s"} restante${failStatus.remaining === 1 ? "" : "s"})`
          : "";
      return NextResponse.json(
        {
          error: `A senha original do arquivo .pfx está incorreta.${remainingHint}`,
        },
        { status: 400 },
      );
    }

    if (err instanceof CertificateError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  // Envelopa a senha longa com Argon2id(quickPin) + AES-256-GCM + APP_ENCRYPTION_KEY.
  // O PIN rápido NUNCA é salvo em banco ou logs.
  const certPinEnvelopeEnc = sealPfxPasswordWithQuickPin(pfxPassword, quickPin);

  await db
    .update(settings)
    .set({
      certPinEnvelopeEnc,
      updatedAt: new Date(),
    })
    .where(eq(settings.id, settingsRow.id));

  resetCertPinRateLimit(rateKey);

  await recordAuditLog({
    userId: session.user.id,
    action: "certificate.quick_pin_configured",
    entityType: "settings",
    entityId: settingsRow.id,
    req,
  });

  return NextResponse.json({ hasQuickPin: true }, { status: 200 });
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const [existing] = await db
    .select({ id: settings.id })
    .from(settings)
    .limit(1);

  if (existing) {
    await db
      .update(settings)
      .set({
        certPinEnvelopeEnc: null,
        updatedAt: new Date(),
      })
      .where(eq(settings.id, existing.id));
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "certificate.quick_pin_removed",
    entityType: "settings",
    entityId: existing?.id ?? "settings",
    req,
  });

  return NextResponse.json({ hasQuickPin: false }, { status: 200 });
}
