import { NextResponse, type NextRequest } from "next/server";
import {
  WhatsAppDispatchError,
  loadSettingsForWhatsApp,
  sendDirectWhatsAppMessage,
} from "@/lib/whatsapp/dispatcher";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { testWhatsappSchema } from "@/lib/validators/whatsapp";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = testWhatsappSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const appSettings = await loadSettingsForWhatsApp();
  const targetPhone = parsed.data.phone ?? appSettings.phone ?? "";
  const messageText =
    parsed.data.message ||
    "Teste de integração Evolution API realizado com sucesso pelo sistema da Médica Veterinária Andreza Moreira · CRMV-RJ 17386.";

  try {
    const result = await sendDirectWhatsAppMessage({
      kind: "manual_test",
      recipientRole: "vet_test",
      recipientName: session.user.name || "Andreza Moreira",
      recipientPhone: targetPhone,
      bodyText: messageText,
      userId: session.user.id,
      req,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: result.message,
          error: result.error ?? "Falha ao enviar mensagem de teste.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      { ok: true, message: result.message },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof WhatsAppDispatchError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Erro inesperado ao enviar mensagem de teste." },
      { status: 500 },
    );
  }
}
