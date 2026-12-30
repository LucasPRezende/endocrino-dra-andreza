import { NextResponse, type NextRequest } from "next/server";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { validationErrorResponse } from "@/app/api/_lib/http";
import { generateSettlementPdfById } from "../../_pdf";

export const dynamic = "force-dynamic";

export async function GET(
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
  const settlementId = parsedId.data;

  const generated = await generateSettlementPdfById(settlementId);
  if (!generated) {
    return NextResponse.json(
      { error: "Demonstrativo de repasse não encontrado." },
      { status: 404 },
    );
  }

  const { settlement, clinic, docCode, pdfBuffer } = generated;

  await recordAuditLog({
    userId: session.user.id,
    action: "clinic_settlement.pdf_exported",
    entityType: "clinic_settlement",
    entityId: settlementId,
    metadata: {
      clinicId: clinic.id,
      periodYm: settlement.periodYm,
      docCode,
    },
    req,
  });

  const downloadParam = req.nextUrl.searchParams.get("download")?.trim();
  const isDownload = downloadParam === "1" || downloadParam === "true";
  const disposition = isDownload ? "attachment" : "inline";

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${docCode}.pdf"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
