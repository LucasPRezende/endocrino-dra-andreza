import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { DEFAULT_WA_TEMPLATES } from "@/lib/documents-domain";
import {
  CertificateError,
  MAX_PFX_BYTES,
  inspectPfxCertificate,
} from "@/lib/pdf/pades-signer";
import { recordAuditLog } from "@/lib/security/audit";
import { encryptSecret } from "@/lib/security/crypto";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const pinSchema = z
  .string({ required_error: "Informe a senha (PIN) do certificado." })
  .min(1, "Informe a senha (PIN) do certificado.")
  .max(128, "Senha do certificado muito longa.");

const ALLOWED_EXTENSIONS = new Set(["pfx", "p12"]);

function hasAllowedExtension(filename: string | undefined): boolean {
  if (!filename) return true; // Blob sem nome explícito será validado pelo parser PKCS#12
  const parts = filename.toLowerCase().split(".");
  if (parts.length < 2) return false;
  return ALLOWED_EXTENSIONS.has(parts[parts.length - 1]);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Corpo multipart/form-data inválido." },
      { status: 400 },
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof Blob) || fileEntry.size === 0) {
    return NextResponse.json(
      { error: "Selecione um arquivo de certificado (.pfx ou .p12) válido." },
      { status: 400 },
    );
  }

  if (fileEntry.size > MAX_PFX_BYTES) {
    return NextResponse.json(
      { error: "O arquivo do certificado excede o limite máximo de 512 KB." },
      { status: 400 },
    );
  }

  const fileName = "name" in fileEntry && typeof fileEntry.name === "string"
    ? fileEntry.name
    : undefined;
  if (!hasAllowedExtension(fileName)) {
    return NextResponse.json(
      { error: "Formato não permitido. Envie apenas arquivo .pfx ou .p12." },
      { status: 400 },
    );
  }

  const rawPin = formData.get("pin");
  const parsedPin = pinSchema.safeParse(typeof rawPin === "string" ? rawPin : "");
  if (!parsedPin.success) {
    return validationErrorResponse(parsedPin.error);
  }
  const pin = parsedPin.data;

  const pfxBuffer = Buffer.from(await fileEntry.arrayBuffer());

  let certInfo;
  try {
    certInfo = inspectPfxCertificate(pfxBuffer, pin);
  } catch (err) {
    if (err instanceof CertificateError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  if (certInfo.isExpired) {
    return NextResponse.json(
      {
        error:
          "Este certificado e-CPF A1 está vencido e não pode ser cadastrado para assinatura.",
      },
      { status: 400 },
    );
  }

  // Criptografa exclusivamente o arquivo .pfx em repouso (AES-256-GCM).
  // O PIN NUNCA é persistido no banco de dados nem gravado em logs.
  const certPfxEnc = encryptSecret(pfxBuffer.toString("base64"));

  const [existing] = await db.select().from(settings).limit(1);
  if (existing) {
    await db
      .update(settings)
      .set({
        certPfxEnc,
        certSubject: certInfo.subjectSummary,
        certValidUntil: certInfo.validUntil,
        certPinEnvelopeEnc: null,
        updatedAt: new Date(),
      })
      .where(eq(settings.id, existing.id));
  } else {
    await db.insert(settings).values({
      vetName: session.user.name || "Andreza Moreira",
      crmv: session.user.crmv || "CRMV-RJ Nº 17386",
      mapaRegistration: "MV00480272022",
      phone: "(24) 99999-9999",
      email: session.user.email,
      defaultReturnDays: 30,
      waTemplatesJson: DEFAULT_WA_TEMPLATES,
      certPfxEnc,
      certSubject: certInfo.subjectSummary,
      certValidUntil: certInfo.validUntil,
    });
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "certificate.uploaded",
    entityType: "settings",
    entityId: existing?.id ?? "settings",
    metadata: {
      certSubject: certInfo.subjectSummary,
      issuerName: certInfo.issuerName,
      validUntil: certInfo.validUntil.toISOString(),
    },
    req,
  });

  return NextResponse.json(
    {
      certificate: {
        hasCertificate: true,
        certSubject: certInfo.subjectSummary,
        certValidUntil: certInfo.validUntil.toISOString(),
        issuerName: certInfo.issuerName,
      },
    },
    { status: 200 },
  );
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const [existing] = await db.select({ id: settings.id }).from(settings).limit(1);
  if (existing) {
    await db
      .update(settings)
      .set({
        certPfxEnc: null,
        certSubject: null,
        certValidUntil: null,
        certPinEnvelopeEnc: null,
        updatedAt: new Date(),
      })
      .where(eq(settings.id, existing.id));
  }

  await recordAuditLog({
    userId: session.user.id,
    action: "certificate.removed",
    entityType: "settings",
    entityId: existing?.id ?? "settings",
    req,
  });

  return NextResponse.json({ removed: true }, { status: 200 });
}
