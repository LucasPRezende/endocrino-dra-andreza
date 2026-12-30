import { NextResponse, type NextRequest } from "next/server";
import { runWhatsAppAutomationCycle } from "@/lib/whatsapp/dispatcher";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  try {
    const summary = await runWhatsAppAutomationCycle({
      trigger: "manual",
      userId: session.user.id,
      req,
    });
    return NextResponse.json({ summary }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro ao atualizar fila de mensagens WhatsApp.",
      },
      { status: 500 },
    );
  }
}
