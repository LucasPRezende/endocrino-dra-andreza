import { NextResponse, type NextRequest } from "next/server";
import {
  WhatsAppDispatchError,
  dispatchStoredWhatsappMessage,
} from "@/lib/whatsapp/dispatcher";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { approveWhatsappMessageSchema } from "@/lib/validators/whatsapp";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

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

  let bodyTextOverride: string | undefined;
  const rawContentType = req.headers.get("content-type") ?? "";
  if (rawContentType.includes("application/json")) {
    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }
    const parsedBody = approveWhatsappMessageSchema.safeParse(bodyResult.data);
    if (!parsedBody.success) {
      return validationErrorResponse(parsedBody.error);
    }
    bodyTextOverride = parsedBody.data.bodyText;
  }

  try {
    const result = await dispatchStoredWhatsappMessage({
      messageId: parsedId.data,
      bodyTextOverride,
      allowedStatuses: ["pending_review", "queued"],
      userId: session.user.id,
      req,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: result.message,
          error: result.error ?? "Falha ao disparar mensagem aprovada.",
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
      { error: "Erro inesperado ao aprovar e enviar mensagem." },
      { status: 500 },
    );
  }
}
