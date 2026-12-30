import * as crypto from "node:crypto";
import forge from "node-forge";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";
import { P12Signer } from "@signpdf/signer-p12";
import signpdf from "@signpdf/signpdf";

export const MAX_PFX_BYTES = 512 * 1024;
export const PADES_SIGNATURE_LENGTH = 16384;

export class CertificateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CertificateError";
  }
}

export class InvalidCertificateFileError extends CertificateError {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCertificateFileError";
  }
}

export class InvalidCertificatePinError extends CertificateError {
  constructor(message = "Senha (PIN) do certificado incorreta.") {
    super(message);
    this.name = "InvalidCertificatePinError";
  }
}

export class ExpiredCertificateError extends CertificateError {
  constructor(message = "O certificado digital e-CPF A1 está vencido.") {
    super(message);
    this.name = "ExpiredCertificateError";
  }
}

export interface PfxCertificateInfo {
  commonName: string;
  subjectSummary: string;
  issuerName: string;
  serialNumber: string;
  validFrom: Date;
  validUntil: Date;
  isExpired: boolean;
}

export interface SignPdfWithPfxInput {
  originalPdfBuffer: Buffer;
  pfxBuffer: Buffer;
  pin: string;
  docCode: string;
  vetName: string;
  crmv: string;
  mapaRegistration?: string | null;
  location?: string;
  contactInfo?: string;
  reason?: string;
  signingTime?: Date;
}

export interface SignPdfWithPfxResult {
  signedPdfBuffer: Buffer;
  certInfo: PfxCertificateInfo;
  sha256Hex: string;
}

/**
 * Normaliza strings para o encoding WinAnsi (StandardFonts Helvetica do pdf-lib).
 */
function toWinAnsiSafe(raw: string): string {
  return raw
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "|")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function getAttrValue(
  attrs: Array<{ shortName?: string; name?: string; value?: unknown }>,
  key: string,
): string | null {
  const found = attrs.find((a) => a.shortName === key || a.name === key);
  if (!found || typeof found.value !== "string") return null;
  const trimmed = found.value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatBrasiliaDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.day}/${map.month}/${map.year} ${map.hour}:${map.minute}:${map.second}`;
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 3))}...`;
}

/**
 * Valida estrutura PKCS#12 (.pfx / .p12), senha (PIN), presença de chave privada
 * correspondente e extrai metadados X.509 sem persistir nada em disco ou logs.
 */
export function inspectPfxCertificate(
  pfxBuffer: Buffer,
  pin: string,
  now: Date = new Date(),
): PfxCertificateInfo {
  if (!Buffer.isBuffer(pfxBuffer) || pfxBuffer.length === 0) {
    throw new InvalidCertificateFileError("Arquivo de certificado (.pfx/.p12) vazio ou inválido.");
  }

  if (pfxBuffer.length > MAX_PFX_BYTES) {
    throw new InvalidCertificateFileError("O arquivo de certificado excede o limite máximo de 512 KB.");
  }

  if (typeof pin !== "string" || pin.length === 0) {
    throw new InvalidCertificatePinError("Informe a senha (PIN) do certificado digital.");
  }

  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const derBuffer = forge.util.createBuffer(pfxBuffer.toString("binary"));
    const asn1 = forge.asn1.fromDer(derBuffer);
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, pin);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/mac|password|pkcs#12|decrypt|invalid/i.test(msg)) {
      throw new InvalidCertificatePinError();
    }
    throw new InvalidCertificateFileError(
      "Não foi possível ler o arquivo .pfx/.p12. Verifique se o arquivo é um certificado e-CPF A1 válido.",
    );
  }

  const shroudedBags =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] ?? [];
  const plainKeyBags =
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [];
  const keyBags = [...shroudedBags, ...plainKeyBags];

  if (keyBags.length === 0 || !keyBags[0]?.key) {
    throw new InvalidCertificateFileError(
      "O arquivo .pfx não contém uma chave privada válida para assinatura.",
    );
  }

  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ??
    [];
  if (certBags.length === 0) {
    throw new InvalidCertificateFileError(
      "O arquivo .pfx não contém o certificado público X.509.",
    );
  }

  const privateKey = keyBags[0].key as forge.pki.rsa.PrivateKey;
  let leafCert: forge.pki.Certificate | undefined;

  for (const bag of certBags) {
    const cert = bag.cert;
    if (!cert) continue;
    const pubKey = cert.publicKey as forge.pki.rsa.PublicKey;
    if (
      pubKey?.n &&
      pubKey?.e &&
      privateKey?.n &&
      privateKey?.e &&
      privateKey.n.compareTo(pubKey.n) === 0 &&
      privateKey.e.compareTo(pubKey.e) === 0
    ) {
      leafCert = cert;
      break;
    }
  }

  if (!leafCert) {
    throw new InvalidCertificateFileError(
      "Nenhum certificado no arquivo .pfx corresponde à chave privada.",
    );
  }

  const subjectAttrs = leafCert.subject.attributes;
  const issuerAttrs = leafCert.issuer.attributes;

  const commonName =
    getAttrValue(subjectAttrs, "CN") ||
    getAttrValue(subjectAttrs, "commonName") ||
    "Certificado Digital ICP-Brasil";
  const org = getAttrValue(subjectAttrs, "O") || getAttrValue(subjectAttrs, "organizationName");
  const issuerName =
    getAttrValue(issuerAttrs, "CN") ||
    getAttrValue(issuerAttrs, "commonName") ||
    getAttrValue(issuerAttrs, "O") ||
    "ICP-Brasil";

  const subjectSummary = org ? `${commonName} (${org})` : commonName;
  const validFrom = new Date(leafCert.validity.notBefore.getTime());
  const validUntil = new Date(leafCert.validity.notAfter.getTime());
  const isExpired = validUntil.getTime() < now.getTime();

  return {
    commonName,
    subjectSummary,
    issuerName,
    serialNumber: leafCert.serialNumber,
    validFrom,
    validUntil,
    isExpired,
  };
}

/**
 * Aplica carimbo visual PAdES no rodapé da última página e assina o PDF
 * com certificado e-CPF A1 (.pfx / .p12) em conformidade PKCS#7 detached / SHA-256.
 */
export async function signPdfBufferWithPfx(
  input: SignPdfWithPfxInput,
): Promise<SignPdfWithPfxResult> {
  if (!Buffer.isBuffer(input.originalPdfBuffer) || input.originalPdfBuffer.length === 0) {
    throw new InvalidCertificateFileError("PDF original vazio ou inválido para assinatura.");
  }

  const signingTime = input.signingTime ?? new Date();
  const certInfo = inspectPfxCertificate(input.pfxBuffer, input.pin, signingTime);

  if (certInfo.isExpired) {
    throw new ExpiredCertificateError(
      `O certificado digital venceu em ${formatBrasiliaDateTime(certInfo.validUntil)}.`,
    );
  }

  const pdfDoc = await PDFDocument.load(input.originalPdfBuffer);
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new InvalidCertificateFileError("PDF original não possui páginas.");
  }

  const lastPage = pages[pages.length - 1];
  const { width: pageWidth } = lastPage.getSize();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const boxX = 36;
  const boxY = 33.5;
  const boxWidth = pageWidth - 72;
  const boxHeight = 40.5;

  // Sobrepõe visualmente o bloco PAdES reservado no rodapé da última página
  lastPage.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxWidth,
    height: boxHeight,
    color: rgb(0.973, 0.988, 0.980), // #F8FCFA
    borderColor: rgb(0.655, 0.953, 0.816), // #A7F3D0
    borderWidth: 1,
  });

  // Barra lateral roxa discreta alinhada à identidade visual editorial
  lastPage.drawRectangle({
    x: boxX,
    y: boxY,
    width: 3,
    height: boxHeight,
    color: rgb(0.318, 0.141, 0.384), // #512462
  });

  const mapaCode = input.mapaRegistration?.trim();
  const displayVetLabel = /^M[eé]dica\s+Veterin[aá]ria/i.test(input.vetName.trim())
    ? input.vetName.trim()
    : `Medica Veterinaria ${input.vetName.trim()}`;

  const line1 = toWinAnsiSafe(
    truncateText(`ASSINADO DIGITALMENTE (ICP-BRASIL / PAdES) - ${certInfo.commonName}`, 95),
  );
  const line2 = toWinAnsiSafe(
    truncateText(
      `${displayVetLabel} - ${input.crmv}${mapaCode ? ` | MAPA: ${mapaCode}` : ""} | ${formatBrasiliaDateTime(signingTime)} (Brasilia)`,
      118,
    ),
  );
  const line3 = toWinAnsiSafe(
    truncateText(
      `Documento: ${input.docCode} | Emissor: ${certInfo.issuerName} | Validacao oficial: validar.iti.gov.br`,
      118,
    ),
  );

  lastPage.drawText(line1, {
    x: boxX + 9,
    y: boxY + 27,
    size: 7.3,
    font: fontBold,
    color: rgb(0.024, 0.373, 0.275), // #065F46
  });

  lastPage.drawText(line2, {
    x: boxX + 9,
    y: boxY + 16,
    size: 6.6,
    font: fontRegular,
    color: rgb(0.118, 0.161, 0.231), // #1E293B
  });

  lastPage.drawText(line3, {
    x: boxX + 9,
    y: boxY + 6.5,
    size: 6.3,
    font: fontRegular,
    color: rgb(0.278, 0.333, 0.412), // #475569
  });

  pdflibAddPlaceholder({
    pdfDoc,
    pdfPage: lastPage,
    reason: toWinAnsiSafe(
      input.reason ?? `Assinatura digital veterinaria - ${input.docCode}`,
    ),
    contactInfo: toWinAnsiSafe(input.contactInfo ?? input.crmv),
    name: toWinAnsiSafe(certInfo.commonName),
    location: toWinAnsiSafe(input.location ?? "Volta Redonda - RJ, Brasil"),
    signingTime,
    signatureLength: PADES_SIGNATURE_LENGTH,
    widgetRect: [boxX, boxY, boxX + boxWidth, boxY + boxHeight],
    appName: "Andreza Moreira - Medicina Veterinaria",
  });

  const pdfWithPlaceholder = Buffer.from(
    await pdfDoc.save({ useObjectStreams: false }),
  );

  const signer = new P12Signer(input.pfxBuffer, {
    passphrase: input.pin,
    asn1StrictParsing: false,
  });

  const signedPdfBuffer = await signpdf.sign(
    pdfWithPlaceholder,
    signer,
    signingTime,
  );

  const sha256Hex = crypto
    .createHash("sha256")
    .update(signedPdfBuffer)
    .digest("hex");

  return {
    signedPdfBuffer,
    certInfo,
    sha256Hex,
  };
}
