import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getEvolutionConfig } from "@/lib/env";
import { runWhatsAppAutomationCycle } from "@/lib/whatsapp/dispatcher";

export const dynamic = "force-dynamic";

function secretsMatchConstantTime(provided: string, expected: string): boolean {
  const hashA = createHash("sha256").update(provided, "utf8").digest();
  const hashB = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(hashA, hashB);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const { cronSecret } = getEvolutionConfig();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "WHATSAPP_CRON_SECRET não configurado no servidor." },
      { status: 503 },
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const provided = match?.[1]?.trim() ?? "";

  if (!provided || !secretsMatchConstantTime(provided, cronSecret)) {
    return NextResponse.json(
      { error: "Não autorizado." },
      { status: 401 },
    );
  }

  try {
    const summary = await runWhatsAppAutomationCycle({
      trigger: "cron",
      req,
    });
    return NextResponse.json({ ok: true, summary }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Erro ao executar rotina automática de WhatsApp.",
      },
      { status: 500 },
    );
  }
}
