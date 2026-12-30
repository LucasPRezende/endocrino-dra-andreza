import { afterEach, describe, expect, it } from "vitest";
import {
  MemoryRateLimiter,
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
} from "@/lib/security/rate-limit";

const usedKeys: string[] = [];

function uniqueKey(prefix: string): string {
  const key = `${prefix}:${Math.random().toString(36).slice(2)}:${Date.now()}`;
  usedKeys.push(key);
  return key;
}

afterEach(() => {
  for (const key of usedKeys.splice(0, usedKeys.length)) {
    resetRateLimit(key);
  }
});

describe("rate-limit de autenticação", () => {
  it("permite até 5 tentativas e bloqueia exatamente na 5ª falha", () => {
    const key = uniqueKey("127.0.0.1:andreza@vet.br");
    const t0 = 1_700_000_000_000;

    expect(checkRateLimit(key, t0)).toMatchObject({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const status = recordFailedAttempt(key, t0 + attempt * 1000);
      expect(status.allowed).toBe(true);
      expect(status.remaining).toBe(5 - attempt);
      expect(status.retryAfterSeconds).toBe(0);
    }

    const fifthFailure = recordFailedAttempt(key, t0 + 5000);
    expect(fifthFailure.allowed).toBe(false);
    expect(fifthFailure.remaining).toBe(0);
    expect(fifthFailure.retryAfterSeconds).toBeGreaterThan(0);

    const blockedCheck = checkRateLimit(key, t0 + 10_000);
    expect(blockedCheck.allowed).toBe(false);
    expect(blockedCheck.remaining).toBe(0);
  });

  it("limpa o contador com resetRateLimit após sucesso", () => {
    const key = uniqueKey("127.0.0.1:reset@vet.br");
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      recordFailedAttempt(key, t0 + i * 100);
    }
    expect(checkRateLimit(key, t0 + 1000).allowed).toBe(false);

    resetRateLimit(key);

    expect(checkRateLimit(key, t0 + 1000)).toMatchObject({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });
  });

  it("isola contadores por chave independente", () => {
    const keyA = uniqueKey("10.0.0.1:a@vet.br");
    const keyB = uniqueKey("10.0.0.2:b@vet.br");
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      recordFailedAttempt(keyA, t0 + i * 100);
    }

    expect(checkRateLimit(keyA, t0 + 1000).allowed).toBe(false);
    expect(checkRateLimit(keyB, t0 + 1000)).toMatchObject({
      allowed: true,
      remaining: 5,
    });
  });

  it("desbloqueia automaticamente após expirar blockDurationMs", () => {
    const limiter = new MemoryRateLimiter({
      maxAttempts: 5,
      windowMs: 60_000,
      blockDurationMs: 120_000,
    });
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      limiter.recordFailure("ip:user", t0);
    }

    expect(limiter.check("ip:user", t0 + 119_999).allowed).toBe(false);
    expect(limiter.check("ip:user", t0 + 120_000)).toMatchObject({
      allowed: true,
      remaining: 5,
    });
  });
});
