import { NextResponse, type NextRequest } from "next/server";
import { defaultEvolutionClient } from "@/lib/whatsapp/evolution-client";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  try {
    const result = await defaultEvolutionClient.connectInstanceQr();
    await recordAuditLog({
      userId: session.user.id,
      action: "whatsapp.connect_qr_requested",
      entityType: "whatsapp_instance",
      metadata: {
        alreadyConnected: result.alreadyConnected,
        hasQr: Boolean(result.qrBase64),
      },
      req,
    });
    return NextResponse.json({ connect: result }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível gerar o QR Code da Evolution API.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
