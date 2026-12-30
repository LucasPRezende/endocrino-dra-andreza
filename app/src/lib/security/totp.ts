import * as crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_STEP_SECONDS = 30;
const DEFAULT_DIGITS = 6;

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(encoded: string): Buffer {
  const cleaned = encoded
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/=+$/, "");

  if (!cleaned) {
    throw new Error("Segredo Base32 vazio.");
  }

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error("Caractere Base32 inválido.");
    }
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Generates a 160-bit random Base32 secret suitable for RFC 6238 TOTP.
 */
export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function buildOtpAuthUri(
  email: string,
  issuer: string,
  secret: string,
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  const params = new URLSearchParams({
    secret: secret.trim().toUpperCase(),
    issuer,
    algorithm: "SHA1",
    digits: String(DEFAULT_DIGITS),
    period: String(DEFAULT_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

function hotpForCounter(
  key: Buffer,
  counter: number,
  digits = DEFAULT_DIGITS,
): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, "0");
}

/**
 * Generates a 6-digit RFC 6238 TOTP code (HMAC-SHA1, 30s period).
 */
export function generateTotpCode(
  secret: string,
  nowMs: number = Date.now(),
): string {
  const key = base32Decode(secret);
  const counter = Math.floor(nowMs / 1000 / DEFAULT_STEP_SECONDS);
  return hotpForCounter(key, counter, DEFAULT_DIGITS);
}

/**
 * Verifies a 6-digit TOTP code with ±1 time-step tolerance using timing-safe comparison.
 */
export function verifyTotpCode(
  secret: string,
  code: string,
  nowMs: number = Date.now(),
  window = 1,
): boolean {
  const normalized = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  let key: Buffer;
  try {
    key = base32Decode(secret);
  } catch {
    return false;
  }

  const currentCounter = Math.floor(nowMs / 1000 / DEFAULT_STEP_SECONDS);
  const inputBuf = Buffer.from(normalized, "utf8");
  let matched = false;

  for (let offset = -window; offset <= window; offset += 1) {
    const stepCounter = currentCounter + offset;
    if (stepCounter < 0) continue;
    const expected = hotpForCounter(key, stepCounter, DEFAULT_DIGITS);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (
      expectedBuf.length === inputBuf.length &&
      crypto.timingSafeEqual(expectedBuf, inputBuf)
    ) {
      matched = true;
    }
  }

  return matched;
}
