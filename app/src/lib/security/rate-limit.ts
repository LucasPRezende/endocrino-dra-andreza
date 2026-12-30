export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  blockDurationMs: number;
  cleanupIntervalMs?: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

interface RateLimitEntry {
  failures: number;
  windowExpiresAt: number;
  blockedUntil: number | null;
}

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_BLOCK_MS = 15 * 60 * 1000;
const DEFAULT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

export class MemoryRateLimiter {
  private readonly store = new Map<string, RateLimitEntry>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly blockDurationMs: number;
  private readonly cleanupIntervalMs: number;
  private lastCleanupAt = 0;

  constructor(config?: Partial<RateLimitConfig>) {
    this.maxAttempts = config?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.windowMs = config?.windowMs ?? DEFAULT_WINDOW_MS;
    this.blockDurationMs = config?.blockDurationMs ?? DEFAULT_BLOCK_MS;
    this.cleanupIntervalMs =
      config?.cleanupIntervalMs ?? DEFAULT_CLEANUP_INTERVAL_MS;
  }

  private maybeCleanup(nowMs: number): void {
    if (nowMs - this.lastCleanupAt < this.cleanupIntervalMs) {
      return;
    }
    this.cleanup(nowMs);
  }

  cleanup(nowMs: number = Date.now()): void {
    this.lastCleanupAt = nowMs;
    for (const [key, entry] of this.store.entries()) {
      const effectiveExpiry = entry.blockedUntil ?? entry.windowExpiresAt;
      if (nowMs >= effectiveExpiry) {
        this.store.delete(key);
      }
    }
  }

  check(key: string, nowMs: number = Date.now()): RateLimitStatus {
    this.maybeCleanup(nowMs);
    const entry = this.store.get(key);
    if (!entry) {
      return {
        allowed: true,
        remaining: this.maxAttempts,
        retryAfterSeconds: 0,
        resetAt: nowMs + this.windowMs,
      };
    }

    if (entry.blockedUntil !== null) {
      if (nowMs < entry.blockedUntil) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((entry.blockedUntil - nowMs) / 1000),
          ),
          resetAt: entry.blockedUntil,
        };
      }
      this.store.delete(key);
      return {
        allowed: true,
        remaining: this.maxAttempts,
        retryAfterSeconds: 0,
        resetAt: nowMs + this.windowMs,
      };
    }

    if (nowMs >= entry.windowExpiresAt) {
      this.store.delete(key);
      return {
        allowed: true,
        remaining: this.maxAttempts,
        retryAfterSeconds: 0,
        resetAt: nowMs + this.windowMs,
      };
    }

    const remaining = Math.max(0, this.maxAttempts - entry.failures);
    return {
      allowed: remaining > 0,
      remaining,
      retryAfterSeconds:
        remaining > 0
          ? 0
          : Math.max(1, Math.ceil((entry.windowExpiresAt - nowMs) / 1000)),
      resetAt: entry.windowExpiresAt,
    };
  }

  recordFailure(key: string, nowMs: number = Date.now()): RateLimitStatus {
    this.maybeCleanup(nowMs);
    let entry = this.store.get(key);

    if (
      !entry ||
      (entry.blockedUntil !== null && nowMs >= entry.blockedUntil) ||
      (entry.blockedUntil === null && nowMs >= entry.windowExpiresAt)
    ) {
      entry = {
        failures: 0,
        windowExpiresAt: nowMs + this.windowMs,
        blockedUntil: null,
      };
    }

    if (entry.blockedUntil !== null && nowMs < entry.blockedUntil) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((entry.blockedUntil - nowMs) / 1000),
        ),
        resetAt: entry.blockedUntil,
      };
    }

    entry.failures += 1;
    if (entry.failures >= this.maxAttempts) {
      entry.blockedUntil = nowMs + this.blockDurationMs;
      entry.windowExpiresAt = entry.blockedUntil;
      this.store.set(key, entry);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((entry.blockedUntil - nowMs) / 1000),
        ),
        resetAt: entry.blockedUntil,
      };
    }

    this.store.set(key, entry);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxAttempts - entry.failures),
      retryAfterSeconds: 0,
      resetAt: entry.windowExpiresAt,
    };
  }

  reset(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}

const globalForRateLimit = globalThis as unknown as {
  loginRateLimiter: MemoryRateLimiter | undefined;
  certPinRateLimiter: MemoryRateLimiter | undefined;
};

const defaultLoginRateLimiter =
  globalForRateLimit.loginRateLimiter ?? new MemoryRateLimiter();

const defaultCertPinRateLimiter =
  globalForRateLimit.certPinRateLimiter ??
  new MemoryRateLimiter({
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    blockDurationMs: 15 * 60 * 1000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.loginRateLimiter = defaultLoginRateLimiter;
  globalForRateLimit.certPinRateLimiter = defaultCertPinRateLimiter;
}

export function checkRateLimit(key: string, nowMs?: number): RateLimitStatus {
  return defaultLoginRateLimiter.check(key, nowMs);
}

export function recordFailedAttempt(
  key: string,
  nowMs?: number,
): RateLimitStatus {
  return defaultLoginRateLimiter.recordFailure(key, nowMs);
}

export function resetRateLimit(key: string): void {
  defaultLoginRateLimiter.reset(key);
}

export function checkCertPinRateLimit(
  key: string,
  nowMs?: number,
): RateLimitStatus {
  return defaultCertPinRateLimiter.check(key, nowMs);
}

export function recordCertPinFailure(
  key: string,
  nowMs?: number,
): RateLimitStatus {
  return defaultCertPinRateLimiter.recordFailure(key, nowMs);
}

export function resetCertPinRateLimit(key: string): void {
  defaultCertPinRateLimiter.reset(key);
}
