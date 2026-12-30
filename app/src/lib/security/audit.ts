import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { getRequestMeta } from "@/lib/security/request";

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|pin|pfx|hash|authorization|cookie/i;

function sanitizeMetadata(
  value: unknown,
  depth = 0,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  if (depth > 4) {
    return {};
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (val === undefined) {
      continue;
    }
    if (val === null || typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      out[key] = typeof val === "string" ? val.slice(0, 500) : val;
    } else if (Array.isArray(val)) {
      out[key] = val.slice(0, 50).map((item) =>
        typeof item === "object" && item !== null
          ? sanitizeMetadata(item, depth + 1)
          : item,
      );
    } else if (typeof val === "object") {
      out[key] = sanitizeMetadata(val, depth + 1);
    }
  }
  return out;
}

export interface AuditLogInput {
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  req?: Request | Headers | null;
}

/**
 * Records a sensitive action in `audit_logs`.
 * Automatically strips secret/token/password/PIN fields from metadata.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    const meta = getRequestMeta(input.req);
    const sanitizedMetadata = sanitizeMetadata(input.metadata ?? null);

    await db.insert(auditLogs).values({
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadataJson: sanitizedMetadata,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  } catch (err) {
    console.error(
      "[audit] Failed to persist audit log for action:",
      input.action,
      err instanceof Error ? err.message : "unknown error",
    );
  }
}
