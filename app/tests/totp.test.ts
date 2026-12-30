import { describe, expect, it } from "vitest";
import {
  base32Decode,
  buildOtpAuthUri,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "@/lib/security/totp";

describe("TOTP 2FA (RFC 6238)", () => {
  it("gera segredo Base32 válido de 160 bits", () => {
    const secret = generateTotpSecret();

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret).length).toBe(20);
  });

  it("gera URI otpauth:// padronizada", () => {
    const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    const uri = buildOtpAuthUri(
      "andreza@endocrinovet.com.br",
      "Endocrino Vet",
      secret,
    );

    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    const parsed = new URL(uri);
    expect(parsed.searchParams.get("secret")).toBe(secret);
    expect(parsed.searchParams.get("issuer")).toBe("Endocrino Vet");
    expect(parsed.searchParams.get("algorithm")).toBe("SHA1");
    expect(parsed.searchParams.get("digits")).toBe("6");
    expect(parsed.searchParams.get("period")).toBe("30");
  });

  it("gera e verifica código de 6 dígitos no tempo atual", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_700_000_000_000;
    const code = generateTotpCode(secret, nowMs);

    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, nowMs)).toBe(true);
    expect(verifyTotpCode(secret, ` ${code.slice(0, 3)} ${code.slice(3)} `, nowMs)).toBe(
      true,
    );
  });

  it("aceita janela de tolerância de ±1 step (30s)", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_700_000_010_000;

    const prevStepCode = generateTotpCode(secret, nowMs - 30_000);
    const nextStepCode = generateTotpCode(secret, nowMs + 30_000);

    expect(verifyTotpCode(secret, prevStepCode, nowMs)).toBe(true);
    expect(verifyTotpCode(secret, nextStepCode, nowMs)).toBe(true);
  });

  it("rejeita códigos inválidos ou expirados fora da janela ±1 step", () => {
    const secret = generateTotpSecret();
    const nowMs = 1_700_000_010_000;

    const expiredCode = generateTotpCode(secret, nowMs - 60_000);
    const farFutureCode = generateTotpCode(secret, nowMs + 60_000);
    const currentCode = generateTotpCode(secret, nowMs);
    const wrongCode = currentCode === "000000" ? "000001" : "000000";

    expect(verifyTotpCode(secret, expiredCode, nowMs)).toBe(false);
    expect(verifyTotpCode(secret, farFutureCode, nowMs)).toBe(false);
    expect(verifyTotpCode(secret, wrongCode, nowMs)).toBe(false);
    expect(verifyTotpCode(secret, "12345", nowMs)).toBe(false);
    expect(verifyTotpCode(secret, "abcdef", nowMs)).toBe(false);
    expect(verifyTotpCode("INVALID!SECRET", currentCode, nowMs)).toBe(false);
  });
});
