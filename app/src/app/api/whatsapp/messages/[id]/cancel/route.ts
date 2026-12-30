import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { whatsappMessages } from "@/db/schema";
import { toWhatsappMessageDTO } from "@/lib/whatsapp/dispatcher";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return validationErrorResponse(parsedId.error);
  }

  const [existing] = await db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      { error: "Mensagem não encontrada." },
      { status: 404 },
    );
  }

  if (existing.status === "sent") {
    return NextResponse.json(
      { error: "Não é possível cancelar uma mensagem já enviada." },
      { status: 409 },
    );
  }

  // Preserva dedupe_key para que o cron não recrie o item descartado/pulado
  const [updated] = await db
    .update(whatsappMessages)
    .set({
      status: "cancelled",
      updatedAt: new Date(),
    })
    .where(eq(whatsappMessages.id, existing.id))
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "whatsapp.message_cancelled",
    entityType: "whatsapp_message",
    entityId: updated.id,
    metadata: {
      kind: updated.kind,
      previousStatus: existing.status,
    },
    req,
  });

  return NextResponse.json(
    { ok: true, message: toWhatsappMessageDTO(updated) },
    { status: 200 },
  );
}
