import { NextResponse, type NextRequest } from "next/server";
import {
  WhatsAppDispatchError,
  dispatchStoredWhatsappMessage,
} from "@/lib/whatsapp/dispatcher";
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

  try {
    const result = await dispatchStoredWhatsappMessage({
      messageId: parsedId.data,
      allowedStatuses: ["failed"],
      userId: session.user.id,
      req,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: result.message,
          error: result.error ?? "Falha ao reenviar mensagem.",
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
      { error: "Erro inesperado ao reenviar mensagem." },
      { status: 500 },
    );
  }
}
