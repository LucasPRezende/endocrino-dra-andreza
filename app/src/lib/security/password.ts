import * as crypto from "node:crypto";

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

function getArgon2Sync(): Argon2SyncFn {
  const cryptoWithArgon2 = crypto as unknown as {
    argon2Sync?: Argon2SyncFn;
  };
  if (typeof cryptoWithArgon2.argon2Sync !== "function") {
    throw new Error("node:crypto.argon2Sync is required (Node.js 24+).");
  }
  return cryptoWithArgon2.argon2Sync;
}

/**
 * Hashes a password with native Node 24 Argon2id.
 * Format: $argon2id$m=65536,t=3,p=1$<salt_b64>$<hash_b64>
 */
export function hashPassword(password: string): string {
  if (!password) {
    throw new Error("Password must not be empty.");
  }

  const argon2Sync = getArgon2Sync();
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism: ARGON2_PARALLELISM,
    tagLength: ARGON2_TAG_LENGTH,
    memory: ARGON2_MEMORY_KIB,
    passes: ARGON2_PASSES,
  });

  return `$argon2id$m=${ARGON2_MEMORY_KIB},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

/**
 * Verifies a password against a stored Argon2id hash using timing-safe comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 5 || parts[0] !== "" || parts[1] !== "argon2id") {
    return false;
  }

  const paramParts = parts[2].split(",");
  if (paramParts.length !== 3) {
    return false;
  }

  const params: Record<string, number> = {};
  for (const part of paramParts) {
    const [k, v] = part.split("=");
    if (!k || !v || !/^\d+$/.test(v)) {
      return false;
    }
    params[k] = Number.parseInt(v, 10);
  }

  const memory = params.m;
  const passes = params.t;
  const parallelism = params.p;
  if (
    !Number.isSafeInteger(memory) ||
    memory < 8 ||
    !Number.isSafeInteger(passes) ||
    passes < 1 ||
    !Number.isSafeInteger(parallelism) ||
    parallelism < 1
  ) {
    return false;
  }

  const salt = Buffer.from(parts[3], "base64");
  const expectedHash = Buffer.from(parts[4], "base64");
  if (salt.length === 0 || expectedHash.length === 0) {
    return false;
  }

  try {
    const argon2Sync = getArgon2Sync();
    const computed = argon2Sync("argon2id", {
      message: password,
      nonce: salt,
      parallelism,
      tagLength: expectedHash.length,
      memory,
      passes,
    });

    if (computed.length !== expectedHash.length) {
      return false;
    }

    return crypto.timingSafeEqual(computed, expectedHash);
  } catch {
    return false;
  }
}
