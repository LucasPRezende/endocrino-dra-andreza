import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings, users } from "@/db/schema";
import type { SettingsDTO, WaTemplatesDTO } from "@/lib/api-types";
import { DEFAULT_WA_TEMPLATES } from "@/lib/documents-domain";
import { mergeWaAutomationConfig } from "@/lib/whatsapp/automation-domain";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { updateSettingsSchema } from "@/lib/validators/documents";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function mergeWaTemplates(raw: unknown): WaTemplatesDTO {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  return {
    confirm:
      typeof obj.confirm === "string" && obj.confirm.trim()
        ? obj.confirm
        : DEFAULT_WA_TEMPLATES.confirm,
    return_reminder:
      typeof obj.return_reminder === "string" && obj.return_reminder.trim()
        ? obj.return_reminder
        : DEFAULT_WA_TEMPLATES.return_reminder,
    clinic_settlement:
      typeof obj.clinic_settlement === "string" && obj.clinic_settlement.trim()
        ? obj.clinic_settlement
        : DEFAULT_WA_TEMPLATES.clinic_settlement,
    document_share:
      typeof obj.document_share === "string" && obj.document_share.trim()
        ? obj.document_share
        : DEFAULT_WA_TEMPLATES.document_share,
    payment_receipt:
      typeof obj.payment_receipt === "string" && obj.payment_receipt.trim()
        ? obj.payment_receipt
        : DEFAULT_WA_TEMPLATES.payment_receipt,
  };
}

function toSettingsDTO(
  row: typeof settings.$inferSelect,
  totpEnabled: boolean,
): SettingsDTO {
  return {
    id: row.id,
    vetName: row.vetName,
    crmv: row.crmv,
    mapaRegistration: row.mapaRegistration ?? null,
    cpfCnpj: row.cpfCnpj ?? null,
    phone: row.phone,
    email: row.email,
    defaultReturnDays: row.defaultReturnDays,
    waTemplatesJson: mergeWaTemplates(row.waTemplatesJson),
    waAutomationJson: mergeWaAutomationConfig(row.waAutomationJson),
    hasCertificate: Boolean(row.certPfxEnc),
    hasQuickPin: Boolean(row.certPinEnvelopeEnc),
    certSubject: row.certSubject ?? null,
    certValidUntil: row.certValidUntil
      ? row.certValidUntil.toISOString()
      : null,
    totpEnabled,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function getUserTotpEnabled(
  userId: string,
  fallback: boolean,
): Promise<boolean> {
  const [userRow] = await db
    .select({ totpEnabled: users.totpEnabled })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return userRow ? userRow.totpEnabled : fallback;
}

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  let [row] = await db.select().from(settings).limit(1);

  if (!row) {
    const [created] = await db
      .insert(settings)
      .values({
        vetName: session.user.name || "Andreza Moreira",
        crmv: session.user.crmv || "CRMV-RJ Nº 17386",
        mapaRegistration: "MV00480272022",
        phone: "(24) 99999-9999",
        email: session.user.email,
        defaultReturnDays: 30,
        waTemplatesJson: DEFAULT_WA_TEMPLATES,
      })
      .returning();
    row = created;
  }

  const totpEnabled = await getUserTotpEnabled(
    session.user.id,
    session.user.totpEnabled,
  );

  return NextResponse.json(
    { settings: toSettingsDTO(row, totpEnabled) },
    { status: 200 },
  );
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = updateSettingsSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;
  const now = new Date();
  const [existing] = await db
    .select({ id: settings.id })
    .from(settings)
    .limit(1);

  let updatedRow: typeof settings.$inferSelect;
  if (existing) {
    const [updated] = await db
      .update(settings)
      .set({
        vetName: input.vetName,
        crmv: input.crmv,
        ...(input.mapaRegistration !== undefined
          ? { mapaRegistration: input.mapaRegistration }
          : {}),
        cpfCnpj: input.cpfCnpj ?? null,
        phone: input.phone,
        email: input.email,
        defaultReturnDays: input.defaultReturnDays,
        waTemplatesJson: input.waTemplatesJson,
        ...(input.waAutomationJson !== undefined
          ? { waAutomationJson: input.waAutomationJson }
          : {}),
        updatedAt: now,
      })
      .where(eq(settings.id, existing.id))
      .returning();
    updatedRow = updated;
  } else {
    const [inserted] = await db
      .insert(settings)
      .values({
        vetName: input.vetName,
        crmv: input.crmv,
        mapaRegistration:
          input.mapaRegistration !== undefined
            ? input.mapaRegistration
            : "MV00480272022",
        cpfCnpj: input.cpfCnpj ?? null,
        phone: input.phone,
        email: input.email,
        defaultReturnDays: input.defaultReturnDays,
        waTemplatesJson: input.waTemplatesJson,
        waAutomationJson: mergeWaAutomationConfig(input.waAutomationJson),
        updatedAt: now,
      })
      .returning();
    updatedRow = inserted;
  }

  const totpEnabled = await getUserTotpEnabled(
    session.user.id,
    session.user.totpEnabled,
  );

  await recordAuditLog({
    userId: session.user.id,
    action: "settings.updated",
    entityType: "settings",
    entityId: updatedRow.id,
    metadata: {
      vetName: updatedRow.vetName,
      crmv: updatedRow.crmv,
      mapaRegistration: updatedRow.mapaRegistration ?? null,
      defaultReturnDays: updatedRow.defaultReturnDays,
    },
    req,
  });

  return NextResponse.json(
    { settings: toSettingsDTO(updatedRow, totpEnabled) },
    { status: 200 },
  );
}
