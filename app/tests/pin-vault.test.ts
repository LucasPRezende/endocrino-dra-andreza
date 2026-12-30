import forge from "node-forge";
import { describe, expect, it } from "vitest";
import {
  sealPfxPasswordWithQuickPin,
  unsealPfxPasswordWithQuickPin,
  validateQuickPinStrength,
} from "@/lib/security/pin-vault";
import { signPdfBufferWithPfx } from "@/lib/pdf/pades-signer";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";

const TEST_MASTER_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function makeTestPfx(pin: string): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "02";
  const now = Date.now();
  cert.validity.notBefore = new Date(now - 86_400_000);
  cert.validity.notAfter = new Date(now + 365 * 86_400_000);
  const attrs = [
    { name: "commonName", value: "ANDREZA TESTE PIN:12345678900" },
    { name: "countryName", value: "BR" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], pin, {
    algorithm: "3des",
  });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary");
}

describe("cofre de PIN rápido (Argon2id + duplo AES-256-GCM)", () => {
  it("rejeita PINs curtos, repetidos e sequências óbvias e aceita PINs fortes", () => {
    expect(validateQuickPinStrength("12345").ok).toBe(false);
    expect(validateQuickPinStrength("000000").ok).toBe(false);
    expect(validateQuickPinStrength("111111").ok).toBe(false);
    expect(validateQuickPinStrength("123456").ok).toBe(false);
    expect(validateQuickPinStrength("654321").ok).toBe(false);
    expect(validateQuickPinStrength("234567").ok).toBe(false);
    expect(validateQuickPinStrength("123123").ok).toBe(false);

    expect(validateQuickPinStrength("849205").ok).toBe(true);
    expect(validateQuickPinStrength("vet2026!").ok).toBe(true);
    expect(validateQuickPinStrength("492817").ok).toBe(true);
  });

  it("sela e destranca senha longa do .pfx sem expor segredos em texto puro", () => {
    const pfxPassword = "SenhaMuitoLongaDaSaiberID#2026!XyZ";
    const quickPin = "849205";

    const envelope = sealPfxPasswordWithQuickPin(
      pfxPassword,
      quickPin,
      TEST_MASTER_KEY,
    );

    expect(envelope.startsWith("v1:")).toBe(true);
    expect(envelope).not.toContain(pfxPassword);
    expect(envelope).not.toContain(quickPin);

    expect(
      unsealPfxPasswordWithQuickPin(envelope, quickPin, TEST_MASTER_KEY),
    ).toBe(pfxPassword);
    expect(
      unsealPfxPasswordWithQuickPin(envelope, "999888", TEST_MASTER_KEY),
    ).toBeNull();
    expect(
      unsealPfxPasswordWithQuickPin(
        envelope.slice(0, -2) + "AA",
        quickPin,
        TEST_MASTER_KEY,
      ),
    ).toBeNull();
  });

  it("destranca senha longa com PIN rápido e assina PDF PAdES real", async () => {
    const longPfxPassword = "CertificadoRealSuperLongo!2026";
    const quickPin = "492817";
    const pfxBuffer = makeTestPfx(longPfxPassword);

    const envelope = sealPfxPasswordWithQuickPin(
      longPfxPassword,
      quickPin,
      TEST_MASTER_KEY,
    );
    const unlocked = unsealPfxPasswordWithQuickPin(
      envelope,
      quickPin,
      TEST_MASTER_KEY,
    );
    expect(unlocked).toBe(longPfxPassword);

    const originalPdf = await renderDocumentPdfBuffer({
      docCode: "RX-2026-0777",
      title: "Receita Teste PIN Rápido",
      issuer: {
        vetName: "Andreza Moreira",
        crmv: "CRMV-RJ Nº 17386",
        mapaRegistration: "MV00480272022",
        phone: "(22) 98857-6830",
        email: "andreza.moreiras.vet@gmail.com",
      },
      patient: { name: "Mel", species: "dog", sex: "female" },
      legalGuardian: { name: "Carla Mendes" },
      payload: {
        docType: "rx_simple",
        issueDate: "2026-12-21",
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

    const { signedPdfBuffer } = await signPdfBufferWithPfx({
      originalPdfBuffer: originalPdf,
      pfxBuffer,
      pin: unlocked!,
      docCode: "RX-2026-0777",
      vetName: "Andreza Moreira",
      crmv: "CRMV-RJ Nº 17386",
      mapaRegistration: "MV00480272022",
    });

    expect(signedPdfBuffer.toString("latin1")).toContain("adbe.pkcs7.detached");
  }, 15000);
});
