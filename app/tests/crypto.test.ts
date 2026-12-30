import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/lib/env";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";

const VALID_KEY_HEX =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const WRONG_KEY_HEX =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

const originalEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

afterEach(() => {
  process.env.DATABASE_URL = originalEnv.DATABASE_URL;
  process.env.APP_ENCRYPTION_KEY = originalEnv.APP_ENCRYPTION_KEY;
  process.env.SESSION_SECRET = originalEnv.SESSION_SECRET;
  resetEnvCache();
});

describe("crypto (AES-256-GCM)", () => {
  it("realiza round-trip encryptSecret / decryptSecret preservando UTF-8", () => {
    const plaintext = "JBSWY3DPEHPK3PXP-segredo-ção-veterinária-123";
    const encrypted = encryptSecret(plaintext, VALID_KEY_HEX);

    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted.split(":")).toHaveLength(4);
    expect(decryptSecret(encrypted, VALID_KEY_HEX)).toBe(plaintext);
  });

  it("utiliza APP_ENCRYPTION_KEY do ambiente quando keyHex é omitido", () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/endocrino";
    process.env.APP_ENCRYPTION_KEY = VALID_KEY_HEX;
    process.env.SESSION_SECRET = "a".repeat(32);
    resetEnvCache();

    const encrypted = encryptSecret("segredo-ambiente");
    expect(decryptSecret(encrypted)).toBe("segredo-ambiente");
  });

  it("gera IVs aleatórios diferentes para o mesmo texto puro", () => {
    const plaintext = "MESMO_SEGREDO_TOTP";
    const payload1 = encryptSecret(plaintext, VALID_KEY_HEX);
    const payload2 = encryptSecret(plaintext, VALID_KEY_HEX);

    expect(payload1).not.toBe(payload2);

    const iv1 = payload1.split(":")[1];
    const iv2 = payload2.split(":")[1];
    expect(iv1).not.toBe(iv2);
  });

  it("rejeita payload adulterado (falha de auth tag)", () => {
    const encrypted = encryptSecret("segredo-integro", VALID_KEY_HEX);
    const parts = encrypted.split(":");

    const cipherBytes = Buffer.from(parts[3], "base64");
    cipherBytes[0] ^= 0xff;
    const tamperedCipher = [
      parts[0],
      parts[1],
      parts[2],
      cipherBytes.toString("base64"),
    ].join(":");

    expect(() => decryptSecret(tamperedCipher, VALID_KEY_HEX)).toThrow();

    const tagBytes = Buffer.from(parts[2], "base64");
    tagBytes[0] ^= 0xff;
    const tamperedTag = [
      parts[0],
      parts[1],
      tagBytes.toString("base64"),
      parts[3],
    ].join(":");

    expect(() => decryptSecret(tamperedTag, VALID_KEY_HEX)).toThrow();
  });

  it("rejeita descriptografia com chave incorreta", () => {
    const encrypted = encryptSecret("certificado-a1-secreto", VALID_KEY_HEX);

    expect(() => decryptSecret(encrypted, WRONG_KEY_HEX)).toThrow();
  });

  it("rejeita formatos de payload ou chave inválidos", () => {
    expect(() => encryptSecret("teste", "chave-curta")).toThrow();
    expect(() => decryptSecret("", VALID_KEY_HEX)).toThrow();
    expect(() => decryptSecret("v2:a:b:c", VALID_KEY_HEX)).toThrow();
    expect(() => decryptSecret("v1:short:short:short", VALID_KEY_HEX)).toThrow();
  });
});
