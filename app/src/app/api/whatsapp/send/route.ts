import { NextResponse, type NextRequest } from "next/server";
import {
  WhatsAppDispatchError,
  sendAppointmentMessageViaWhatsApp,
  sendDocumentViaWhatsApp,
  sendReturnReminderViaWhatsApp,
  sendSettlementViaWhatsApp,
} from "@/lib/whatsapp/dispatcher";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { sendWhatsappSchema } from "@/lib/validators/whatsapp";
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

  const parsed = sendWhatsappSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const input = parsed.data;

  try {
    let result;
    if (input.type === "appointment_confirm") {
      result = await sendAppointmentMessageViaWhatsApp({
        appointmentId: input.appointmentId,
        kind: "appointment_reminder",
        customMessage: input.customMessage,
        userId: session.user.id,
        req,
      });
    } else if (input.type === "return_reminder") {
      result = await sendReturnReminderViaWhatsApp({
        appointmentId: input.appointmentId,
        customMessage: input.customMessage,
        userId: session.user.id,
        req,
      });
    } else if (input.type === "document_pdf") {
      result = await sendDocumentViaWhatsApp({
        documentId: input.documentId,
        recipientTarget: input.recipientTarget,
        customPhone: input.customPhone,
        customMessage: input.customMessage,
        userId: session.user.id,
        req,
      });
    } else if (input.type === "payment_receipt_pdf") {
      result = await sendDocumentViaWhatsApp({
        documentId: input.documentId,
        recipientTarget: "guardian",
        customMessage: input.customMessage,
        userId: session.user.id,
        req,
      });
    } else {
      result = await sendSettlementViaWhatsApp({
        settlementId: input.settlementId,
        customMessage: input.customMessage,
        userId: session.user.id,
        req,
      });
    }

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: result.message,
          error: result.error ?? "Não foi possível enviar pelo WhatsApp.",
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
      {
        error:
          err instanceof Error
            ? err.message
            : "Erro inesperado ao enviar mensagem no WhatsApp.",
      },
      { status: 500 },
    );
  }
}
