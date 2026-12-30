import * as crypto from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";

interface Argon2Options {
  message: string | Buffer;
  nonce: Buffer;
  parallelism: number;
  tagLength: number;
  memory: number;
  passes: number;
}

type Argon2SyncFn = (algorithm: "argon2id", options: Argon2Options) => Buffer;

const ARGON2_MEMORY_KIB = 65536;
const ARGON2_PASSES = 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LENGTH = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const INNER_VERSION = "pinv1";

const TRIVIAL_PATTERNS = new Set([
  "123123",
  "112233",
  "102030",
  "111222",
  "000111",
  "121212",
  "321321",
  "654654",
  "123321",
  "012345",
  "543210",
  "987654",
  "abcdef",
  "fedcba",
  "qwerty",
  "senha1",
  "senha123",
  "password",
]);

function getArgon2Sync(): Argon2SyncFn {
  const cryptoWithArgon2 = crypto as unknown as {
    argon2Sync?: Argon2SyncFn;
  };
  if (typeof cryptoWithArgon2.argon2Sync !== "function") {
    throw new Error("node:crypto.argon2Sync é necessário (Node.js 24+).");
  }
  return cryptoWithArgon2.argon2Sync;
}

function isPureSequentialRun(value: string): boolean {
  if (value.length < 4) return false;
  let ascending = true;
  let descending = true;

  for (let i = 1; i < value.length; i += 1) {
    const diff = value.charCodeAt(i) - value.charCodeAt(i - 1);
    if (diff !== 1) ascending = false;
    if (diff !== -1) descending = false;
  }

  return ascending || descending;
}

/**
 * Valida força mínima do PIN rápido de assinatura digital.
 * Rejeita sequências óbvias, caracteres repetidos e tamanho menor que 6.
 */
export function validateQuickPinStrength(
  pin: string,
): { ok: true } | { ok: false; error: string } {
  if (typeof pin !== "string") {
    return { ok: false, error: "Informe um PIN rápido válido." };
  }

  if (pin.length < 6) {
    return {
      ok: false,
      error: "O PIN rápido deve ter pelo menos 6 dígitos ou caracteres.",
    };
  }

  if (pin.length > 32) {
    return {
      ok: false,
      error: "O PIN rápido deve ter no máximo 32 caracteres.",
    };
  }

  if (/^([\s\S])\1+$/.test(pin)) {
    return {
      ok: false,
      error: "Escolha um PIN mais seguro (não use todos os caracteres iguais).",
    };
  }

  const lower = pin.toLowerCase();
  if (isPureSequentialRun(lower) || TRIVIAL_PATTERNS.has(lower)) {
    return {
      ok: false,
      error:
        "Escolha um PIN mais seguro (evite sequências óbvias como 123456 ou 654321).",
    };
  }

  return { ok: true };
}

function deriveKeyFromPin(pin: string, salt: Buffer): Buffer {
  const argon2Sync = getArgon2Sync();
  return argon2Sync("argon2id", {
    message: pin,
    nonce: salt,
    parallelism: ARGON2_PARALLELISM,
    tagLength: ARGON2_TAG_LENGTH,
    memory: ARGON2_MEMORY_KIB,
    passes: ARGON2_PASSES,
  });
}

/**
 * Tranca a senha longa do certificado .pfx em dupla camada criptográfica:
 * 1) Interna: AES-256-GCM com chave derivada do PIN rápido via Argon2id (64 MB).
 * 2) Externa: AES-256-GCM com a APP_ENCRYPTION_KEY do servidor (encryptSecret).
 *
 * O PIN rápido NUNCA é armazenado no banco de dados nem gravado em logs.
 */
export function sealPfxPasswordWithQuickPin(
  pfxPassword: string,
  quickPin: string,
  masterKeyHex?: string,
): string {
  if (!pfxPassword || !quickPin) {
    throw new Error("Senha do certificado e PIN rápido são obrigatórios.");
  }

  const salt = crypto.randomBytes(SALT_BYTES);
  const key = deriveKeyFromPin(quickPin, salt);
  const iv = crypto.randomBytes(IV_BYTES);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_BYTES,
  });
  const ciphertext = Buffer.concat([
    cipher.update(pfxPassword, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const innerPayload = [
    INNER_VERSION,
    salt.toString("base64"),
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");

  // Limpa chave derivada da memória após uso
  key.fill(0);

  return encryptSecret(innerPayload, masterKeyHex);
}

/**
 * Destranca a senha longa do .pfx usando o PIN rápido digitado pelo usuário.
 * Retorna `null` caso o PIN esteja incorreto ou o envelope esteja adulterado.
 */
export function unsealPfxPasswordWithQuickPin(
  envelopeEnc: string,
  quickPin: string,
  masterKeyHex?: string,
): string | null {
  if (!envelopeEnc || !quickPin) {
    return null;
  }

  let innerPayload: string;
  try {
    innerPayload = decryptSecret(envelopeEnc, masterKeyHex);
  } catch {
    return null;
  }

  const parts = innerPayload.split(":");
  if (parts.length !== 5 || parts[0] !== INNER_VERSION) {
    return null;
  }

  const [, saltB64, ivB64, tagB64, ctB64] = parts;
  const salt = Buffer.from(saltB64, "base64");
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ctB64, "base64");

  if (
    salt.length !== SALT_BYTES ||
    iv.length !== IV_BYTES ||
    tag.length !== TAG_BYTES ||
    ciphertext.length === 0
  ) {
    return null;
  }

  const key = deriveKeyFromPin(quickPin, salt);
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    return null;
  } finally {
    key.fill(0);
  }
}
