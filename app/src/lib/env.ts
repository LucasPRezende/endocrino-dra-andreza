import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória."),
  APP_ENCRYPTION_KEY: z
    .string()
    .trim()
    .regex(
      /^[0-9a-fA-F]{64,}$/,
      "APP_ENCRYPTION_KEY deve conter ao menos 64 caracteres hexadecimais (32 bytes).",
    ),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET deve ter ao menos 32 caracteres."),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  STORAGE_ROOT: z.string().trim().min(1).default("./data/uploads"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;
let cachedSnapshot: string | null = null;

function currentEnvSnapshot(): string {
  return JSON.stringify([
    process.env.DATABASE_URL ?? "",
    process.env.APP_ENCRYPTION_KEY ?? "",
    process.env.SESSION_SECRET ?? "",
    process.env.NODE_ENV ?? "",
    process.env.STORAGE_ROOT ?? "",
  ]);
}

/**
 * Lazy-validated environment configuration.
 * Invalidates automatically if process.env changes (useful in unit tests)
 * and avoids throwing at module import time during `next build`.
 */
export function getEnv(): AppEnv {
  const snapshot = currentEnvSnapshot();
  if (cachedEnv && cachedSnapshot === snapshot) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    APP_ENCRYPTION_KEY: process.env.APP_ENCRYPTION_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
    NODE_ENV: process.env.NODE_ENV,
    STORAGE_ROOT: process.env.STORAGE_ROOT,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Configuração de ambiente inválida: ${details}`);
  }

  cachedEnv = parsed.data;
  cachedSnapshot = snapshot;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
  cachedSnapshot = null;
}

export function getGeminiConfig(): { apiKey: string | null; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  return { apiKey, model };
}

export interface EvolutionEnvConfig {
  baseUrl: string | null;
  apiKey: string | null;
  instanceName: string | null;
  cronSecret: string | null;
  isConfigured: boolean;
}

export function getEvolutionConfig(): EvolutionEnvConfig {
  const rawBaseUrl = process.env.EVOLUTION_API_BASE_URL?.trim() || null;
  const baseUrl = rawBaseUrl ? rawBaseUrl.replace(/\/+$/, "") : null;
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() || null;
  const instanceName = process.env.EVOLUTION_INSTANCE_NAME?.trim() || null;
  const cronSecret = process.env.WHATSAPP_CRON_SECRET?.trim() || null;
  const isConfigured = Boolean(baseUrl && apiKey && instanceName);

  return {
    baseUrl,
    apiKey,
    instanceName,
    cronSecret,
    isConfigured,
  };
}
