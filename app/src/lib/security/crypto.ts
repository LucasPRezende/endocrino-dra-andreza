import * as crypto from "node:crypto";
import { getEnv } from "@/lib/env";

const AES_ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const PAYLOAD_VERSION = "v1";

function resolveEncryptionKey(keyHex?: string): Buffer {
  const rawHex = (keyHex ?? getEnv().APP_ENCRYPTION_KEY).trim();
  if (!/^[0-9a-fA-F]{64,}$/.test(rawHex) || rawHex.length % 2 !== 0) {
    throw new Error(
      "Chave AES-256-GCM inválida: deve conter ao menos 64 caracteres hexadecimais.",
    );
  }
  return Buffer.from(rawHex.slice(0, 64), "hex");
}

/**
 * Encrypts a UTF-8 secret with AES-256-GCM (12-byte random IV, 16-byte auth tag).
 * Returns versioned payload: v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
 */
export function encryptSecret(plaintext: string, keyHex?: string): string {
  const key = resolveEncryptionKey(keyHex);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    PAYLOAD_VERSION,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

/**
 * Decrypts and authenticates an AES-256-GCM payload produced by `encryptSecret`.
 * Throws if payload format, auth tag, or key is invalid.
 */
export function decryptSecret(payload: string, keyHex?: string): string {
  if (!payload || typeof payload !== "string") {
    throw new Error("Payload criptografado inválido.");
  }

  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== PAYLOAD_VERSION) {
    throw new Error("Formato de payload criptografado não suportado.");
  }

  const [, ivB64, tagB64, ciphertextB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  if (
    iv.length !== IV_LENGTH_BYTES ||
    tag.length !== AUTH_TAG_LENGTH_BYTES ||
    ciphertext.length === 0
  ) {
    throw new Error("Componentes do payload criptografado inválidos.");
  }

  const key = resolveEncryptionKey(keyHex);
  const decipher = crypto.createDecipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
