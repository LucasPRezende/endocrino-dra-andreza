import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { documents, settings } from "@/db/schema";
import {
  CertificateError,
  InvalidCertificatePinError,
  signPdfBufferWithPfx,
} from "@/lib/pdf/pades-signer";
import { recordAuditLog } from "@/lib/security/audit";
import { decryptSecret } from "@/lib/security/crypto";
import { unsealPfxPasswordWithQuickPin } from "@/lib/security/pin-vault";
import {
  checkCertPinRateLimit,
  recordCertPinFailure,
  resetCertPinRateLimit,
} from "@/lib/security/rate-limit";
import { getClientIp, unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  readPrivateDocumentPdf,
  savePrivateDocumentPdf,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toDocumentDTO } from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

const signA1BodySchema = z.object({
  pin: z
    .string({ required_error: "Informe a senha (PIN) do certificado." })
    .min(1, "Informe a senha (PIN) do certificado.")
    .max(128, "Senha do certificado muito longa."),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { docId } = await context.params;
  const parsedId = uuidParamSchema.safeParse(docId);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }
  const safeDocId = parsedId.data;

  const clientIp = getClientIp(req) ?? "unknown";
  const rateKey = `sign-a1:${session.user.id}:${clientIp}`;
  const rateStatus = checkCertPinRateLimit(rateKey);
  if (!rateStatus.allowed) {
    return NextResponse.json(
      {
        error:
          "Muitas tentativas incorretas de PIN. Aguarde 15 minutos antes de tentar assinar novamente.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
      },
    );
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }
  const parsedBody = signA1BodySchema.safeParse(bodyResult.data);
  if (!parsedBody.success) {
    return validationErrorResponse(parsedBody.error);
  }
  const { pin } = parsedBody.data;

  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, safeDocId))
    .limit(1);

  if (!doc) {
    return NextResponse.json(
      { error: "Documento não encontrado." },
      { status: 404 },
    );
  }

  if (!doc.pdfUrl) {
    return NextResponse.json(
      { error: "O PDF original deste documento não está disponível para assinatura." },
      { status: 400 },
    );
  }

  const [settingsRow] = await db.select().from(settings).limit(1);
  if (!settingsRow?.certPfxEnc) {
    return NextResponse.json(
      {
        error:
          "Nenhum certificado e-CPF A1 configurado. Cadastre o arquivo .pfx em Configurações antes de assinar.",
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

  let usedQuickPin = false;
  let effectivePfxPassword = pin;
  if (settingsRow.certPinEnvelopeEnc) {
    const unsealed = unsealPfxPasswordWithQuickPin(
      settingsRow.certPinEnvelopeEnc,
      pin,
    );
    if (unsealed !== null) {
      effectivePfxPassword = unsealed;
      usedQuickPin = true;
    }
  }

  try {
    const originalFile = await readPrivateDocumentPdf(doc.pdfUrl);

    const { signedPdfBuffer, certInfo, sha256Hex } = await signPdfBufferWithPfx({
      originalPdfBuffer: originalFile.buffer,
      pfxBuffer,
      pin: effectivePfxPassword,
      docCode: doc.docCode,
      vetName: settingsRow.vetName || "Andreza Moreira",
      crmv: settingsRow.crmv || "CRMV-RJ Nº 17386",
      mapaRegistration: settingsRow.mapaRegistration || "MV00480272022",
      contactInfo: settingsRow.email || settingsRow.crmv,
      location:
        typeof (doc.payloadJson as Record<string, unknown> | null)?.city === "string"
          ? `${(doc.payloadJson as Record<string, unknown>).city} - RJ, Brasil`
          : "Volta Redonda - RJ, Brasil",
    });

    resetCertPinRateLimit(rateKey);

    const saved = await savePrivateDocumentPdf({
      petId: doc.petId,
      docCode: doc.docCode,
      variant: "signed",
      buffer: signedPdfBuffer,
    });

    const signedAt = new Date();
    const [updated] = await db
      .update(documents)
      .set({
        signedPdfUrl: saved.storageKey,
        signatureMode: "icp_a1",
        signedAt,
      })
      .where(eq(documents.id, doc.id))
      .returning();

    // Auditoria sem registrar PIN ou bytes do certificado
    await recordAuditLog({
      userId: session.user.id,
      action: "document.signed_icp_a1",
      entityType: "document",
      entityId: updated.id,
      metadata: {
        petId: updated.petId,
        docCode: updated.docCode,
        certSubject: certInfo.subjectSummary,
        issuerName: certInfo.issuerName,
        sha256Hex,
        usedQuickPin,
      },
      req,
    });

    return NextResponse.json({ document: toDocumentDTO(updated) }, { status: 200 });
  } catch (err) {
    if (err instanceof InvalidCertificatePinError) {
      const failStatus = recordCertPinFailure(rateKey);
      await recordAuditLog({
        userId: session.user.id,
        action: "document.sign_pin_failed",
        entityType: "document",
        entityId: doc.id,
        metadata: {
          docCode: doc.docCode,
          hasQuickPin: Boolean(settingsRow.certPinEnvelopeEnc),
          remainingAttempts: failStatus.remaining,
        },
        req,
      });

      if (!failStatus.allowed) {
        return NextResponse.json(
          {
            error:
              "Muitas tentativas incorretas de PIN. Aguarde 15 minutos antes de tentar novamente.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(failStatus.retryAfterSeconds) },
          },
        );
      }

      const hint =
        failStatus.remaining <= 2
          ? ` (${failStatus.remaining} tentativa${failStatus.remaining === 1 ? "" : "s"} restante${failStatus.remaining === 1 ? "" : "s"})`
          : "";
      const baseMsg = settingsRow.certPinEnvelopeEnc
        ? "PIN rápido ou senha do certificado incorreto(a)."
        : "Senha (PIN) do certificado incorreta.";
      return NextResponse.json({ error: `${baseMsg}${hint}` }, { status: 400 });
    }
    if (err instanceof CertificateError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (
      err instanceof InvalidLabFileError ||
      err instanceof UnsafeStoragePathError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
