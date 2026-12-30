import forge from "node-forge";
import { describe, expect, it } from "vitest";
import {
  ExpiredCertificateError,
  InvalidCertificateFileError,
  InvalidCertificatePinError,
  inspectPfxCertificate,
  signPdfBufferWithPfx,
} from "@/lib/pdf/pades-signer";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";

function generateTestPfx(options: {
  commonName: string;
  pin: string;
  validFromOffsetDays?: number;
  validToOffsetDays?: number;
}): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  cert.validity.notBefore = new Date(now + (options.validFromOffsetDays ?? -1) * dayMs);
  cert.validity.notAfter = new Date(now + (options.validToOffsetDays ?? 365) * dayMs);

  const attrs = [
    { name: "commonName", value: options.commonName },
    { name: "organizationName", value: "ICP-Brasil Teste" },
    { name: "countryName", value: "BR" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], options.pin, {
    algorithm: "3des",
  });
  return Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");
}

describe("motor criptográfico PAdES (e-CPF A1 .pfx)", () => {
  it("valida certificado válido, extrai titular/validade e rejeita PIN errado ou arquivo corrompido", () => {
    const pin = "Teste@2026";
    const pfx = generateTestPfx({
      commonName: "ANDREZA MOREIRA:12345678900",
      pin,
    });

    const info = inspectPfxCertificate(pfx, pin);
    expect(info.commonName).toBe("ANDREZA MOREIRA:12345678900");
    expect(info.isExpired).toBe(false);
    expect(info.validUntil.getTime()).toBeGreaterThan(Date.now());

    expect(() => inspectPfxCertificate(pfx, "senha-errada")).toThrow(
      InvalidCertificatePinError,
    );
    expect(() => inspectPfxCertificate(Buffer.from("nao-eh-pfx"), pin)).toThrow(
      InvalidCertificateFileError,
    );
    expect(() => inspectPfxCertificate(Buffer.alloc(0), pin)).toThrow(
      InvalidCertificateFileError,
    );
  });

  it("detecta certificado vencido e bloqueia assinatura", async () => {
    const pin = "Vencido@2025";
    const expiredPfx = generateTestPfx({
      commonName: "ANDREZA MOREIRA VENCIDO",
      pin,
      validFromOffsetDays: -400,
      validToOffsetDays: -10,
    });

    const info = inspectPfxCertificate(expiredPfx, pin);
    expect(info.isExpired).toBe(true);

    const pdf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0099",
      title: "Receita Teste Vencido",
      issuer: {
        vetName: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
        mapaRegistration: "MV00480272022",
        phone: "(24) 99999-9999",
        email: "andreza.moreiras.vet@gmail.com",
      },
      patient: { name: "Mel", species: "dog", breed: "Poodle", sex: "female" },
      legalGuardian: { name: "Carla Mendes" },
      payload: {
        docType: "rx_simple",
        issueDate: "2026-12-20",
        city: "Volta Redonda",
        items: [
          {
            route: "Uso Oral (VO)",
            drugName: "Levotiroxina",
            presentation: "100 mcg",
            quantity: "1 caixa",
            dosageInstructions: "1 comprimido a cada 12h.",
          },
        ],
      },
    });

    await expect(
      signPdfBufferWithPfx({
        originalPdfBuffer: pdf,
        pfxBuffer: expiredPfx,
        pin,
        docCode: "RX-2026-0099",
        vetName: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
      }),
    ).rejects.toThrow(ExpiredCertificateError);
  });

  it("assina PDF real gerado pelo @react-pdf/renderer com /ByteRange, /SubFilter e /Contents", async () => {
    const pin = "Assina@2026";
    const validPfx = generateTestPfx({
      commonName: "ANDREZA MOREIRA:12345678900",
      pin,
    });

    const originalPdf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0100",
      title: "Receita Simples — Insulina",
      issuer: {
        vetName: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
        mapaRegistration: "MV00480272022",
        phone: "(24) 99999-9999",
        email: "andreza.moreiras.vet@gmail.com",
      },
      patient: { name: "Thor", species: "dog", breed: "SRD", sex: "male" },
      legalGuardian: { name: "Carlos Souza", cpf: "111.222.333-44" },
      payload: {
        docType: "rx_simple",
        issueDate: "2026-12-20",
        city: "Volta Redonda",
        items: [
          {
            route: "Uso Subcutâneo (SC)",
            drugName: "Insulina Glargina",
            presentation: "Caneta 100 UI/mL",
            quantity: "1 unidade",
            dosageInstructions: "Aplicar 3 UI SC a cada 12h após alimentação.",
          },
        ],
      },
    });

    const { signedPdfBuffer, certInfo, sha256Hex } = await signPdfBufferWithPfx({
      originalPdfBuffer: originalPdf,
      pfxBuffer: validPfx,
      pin,
      docCode: "RX-2026-0100",
      vetName: "Andreza Moreira",
      crmv: "CRMV-RJ Nº 17386",
      mapaRegistration: "MV00480272022",
      location: "Volta Redonda - RJ, Brasil",
    });

    expect(signedPdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(signedPdfBuffer.length).toBeGreaterThan(originalPdf.length);
    expect(certInfo.commonName).toBe("ANDREZA MOREIRA:12345678900");
    expect(sha256Hex).toMatch(/^[0-9a-f]{64}$/);

    const pdfLatin1 = signedPdfBuffer.toString("latin1");
    expect(pdfLatin1).toContain("/ByteRange");
    expect(pdfLatin1).toContain("/SubFilter");
    expect(pdfLatin1).toContain("/Contents");
    expect(pdfLatin1).toContain("adbe.pkcs7.detached");
  }, 15000);
});
