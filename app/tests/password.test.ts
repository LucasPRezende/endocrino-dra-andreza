import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/security/password";

describe("password hashing (Argon2id)", () => {
  it("gera hash no formato $argon2id$m=65536,t=3,p=1$<salt>$<hash> e valida senha correta", () => {
    const password = "SenhaForte!2026#Endocrino";
    const hash = hashPassword(password);

    expect(hash).toMatch(
      /^\$argon2id\$m=65536,t=3,p=1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/,
    );
    expect(verifyPassword(password, hash)).toBe(true);
  });

  it("rejeita senha incorreta", () => {
    const hash = hashPassword("SenhaCorreta#123");

    expect(verifyPassword("SenhaErrada#123", hash)).toBe(false);
    expect(verifyPassword("", hash)).toBe(false);
  });

  it("gera salts diferentes para a mesma senha", () => {
    const password = "MesmaSenhaSegura!99";
    const hash1 = hashPassword(password);
    const hash2 = hashPassword(password);

    expect(hash1).not.toBe(hash2);

    const salt1 = hash1.split("$")[3];
    const salt2 = hash2.split("$")[3];
    expect(salt1).toBeTruthy();
    expect(salt2).toBeTruthy();
    expect(salt1).not.toBe(salt2);

    expect(verifyPassword(password, hash1)).toBe(true);
    expect(verifyPassword(password, hash2)).toBe(true);
  });

  it("rejeita senha vazia ao gerar hash", () => {
    expect(() => hashPassword("")).toThrow();
  });

  it("rejeita formatos de hash inválidos ou corrompidos", () => {
    const validHash = hashPassword("Teste#123");
    const parts = validHash.split("$");

    expect(verifyPassword("Teste#123", "")).toBe(false);
    expect(verifyPassword("Teste#123", "hash-sem-formato")).toBe(false);
    expect(verifyPassword("Teste#123", `$bcrypt$${parts[2]}$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", `$argon2id$m=65536,t=3$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", `$argon2id$m=abc,t=3,p=1$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", `$argon2id$m=4,t=3,p=1$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", `$argon2id$m=65536,t=0,p=1$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", `$argon2id$m=65536,t=3,p=0$${parts[3]}$${parts[4]}`)).toBe(false);
    expect(verifyPassword("Teste#123", "$argon2id$m=65536,t=3,p=1$$")).toBe(false);
  });
});
