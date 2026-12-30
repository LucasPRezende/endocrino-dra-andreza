import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, documents, financialEntries } from "@/db/schema";
import type { PaymentReceiptItem, PaymentReceiptPayload } from "@/lib/api-types";
import { centsToBrlInWords } from "@/lib/documents-domain";
import { getBrasiliaDateYmd } from "@/lib/finance-rules";
import { renderDocumentPdfBuffer } from "@/lib/pdf/render-documents";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  InvalidLabFileError,
  UnsafeStoragePathError,
  deletePrivateDocumentPdf,
  savePrivateDocumentPdf,
} from "@/lib/storage/private-files";
import { uuidParamSchema } from "@/lib/validators/common";
import { createReceiptFromEntrySchema } from "@/lib/validators/documents";
import { validationErrorResponse } from "@/app/api/_lib/http";
import {
  generateNextDocCode,
  loadIssuerSnapshot,
  loadPetDocumentContext,
  toDocumentDTO,
} from "@/app/api/documents/_lib";

export const dynamic = "force-dynamic";

async function parseOptionalJsonObject(req: NextRequest): Promise<
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse }
> {
  const rawText = await req.text();
  if (!rawText.trim()) {
    return { ok: true, data: {} };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Corpo da requisição JSON inválido." },
          { status: 400 },
        ),
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "JSON malformado no corpo da requisição." },
        { status: 400 },
      ),
    };
  }
}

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
  const entryId = parsedId.data;

  const bodyResult = await parseOptionalJsonObject(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createReceiptFromEntrySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }
  const input = parsed.data;

  const [entry] = await db
    .select()
    .from(financialEntries)
    .where(eq(financialEntries.id, entryId))
    .limit(1);

  if (!entry) {
    return NextResponse.json(
      { error: "Lançamento financeiro não encontrado." },
      { status: 404 },
    );
  }

  if (entry.direction !== "income" || entry.status !== "paid") {
    return NextResponse.json(
      {
        error:
          "Recibos só podem ser emitidos para lançamentos de receita com status pago.",
      },
      { status: 400 },
    );
  }

  let linkedAppointment: typeof appointments.$inferSelect | null = null;
  if (entry.appointmentId) {
    const [appt] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, entry.appointmentId))
      .limit(1);
    linkedAppointment = appt ?? null;
  }

  const targetPetId = linkedAppointment?.petId ?? input.petId ?? null;
  if (!targetPetId) {
    return NextResponse.json(
      {
        error:
          "Informe o paciente (petId) para emitir o recibo deste lançamento sem atendimento vinculado.",
      },
      { status: 400 },
    );
  }

  const petContext = await loadPetDocumentContext(targetPetId);
  if (!petContext) {
    return NextResponse.json(
      { error: "Paciente não encontrado." },
      { status: 404 },
    );
  }

  let sourceEntries: Array<typeof financialEntries.$inferSelect> = [entry];
  if (input.consolidateAppointment && entry.appointmentId) {
    const consolidated = await db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.appointmentId, entry.appointmentId),
          eq(financialEntries.direction, "income"),
          eq(financialEntries.status, "paid"),
        ),
      )
      .orderBy(asc(financialEntries.createdAt));

    if (consolidated.length > 0) {
      sourceEntries = consolidated;
    }
  }

  const items: PaymentReceiptItem[] = sourceEntries.map((item) => ({
    description: item.description,
    amountCents: item.amountCents,
  }));

  const totalAmountCents = items.reduce(
    (sum, item) => sum + item.amountCents,
    0,
  );
  const amountInWords = centsToBrlInWords(totalAmountCents);

  const issueDate = entry.paidAt
    ? getBrasiliaDateYmd(entry.paidAt)
    : getBrasiliaDateYmd();
  const issueYear = Number.parseInt(issueDate.slice(0, 4), 10);
  const city =
    linkedAppointment?.city ?? petContext.tutor.city ?? "Volta Redonda";
  const payerName = input.payerName ?? petContext.tutor.name;
  const payerCpf =
    input.payerCpf !== undefined ? input.payerCpf : petContext.tutor.cpf;
  const paymentMethod =
    input.paymentMethod ?? entry.paymentMethod ?? "PIX / Transferência";

  const payload: PaymentReceiptPayload = {
    docType: "payment_receipt",
    issueDate,
    city,
    payerName,
    payerCpf: payerCpf ?? null,
    petName: petContext.pet.name,
    items,
    totalAmountCents,
    amountInWords,
    paymentMethod,
    notes: input.notes,
  };

  const title = `Recibo de Pagamento — ${petContext.pet.name}`;
  const issuer = await loadIssuerSnapshot();

  let savedStorageKey: string | null = null;

  try {
    const insertedRow = await db.transaction(async (tx) => {
      const docCode = await generateNextDocCode(
        tx,
        "payment_receipt",
        issueYear,
      );

      const pdfBuffer = await renderDocumentPdfBuffer({
        docCode,
        title,
        payload,
        issuer,
        patient: petContext.patient,
        legalGuardian: petContext.legalGuardian,
      });

      const saved = await savePrivateDocumentPdf({
        petId: targetPetId,
        docCode,
        variant: "original",
        buffer: pdfBuffer,
      });
      savedStorageKey = saved.storageKey;

      const [created] = await tx
        .insert(documents)
        .values({
          docCode,
          appointmentId: entry.appointmentId,
          financialEntryId: entry.id,
          petId: targetPetId,
          docType: "payment_receipt",
          title,
          payloadJson: payload,
          pdfUrl: saved.storageKey,
          signatureMode: "unsigned",
        })
        .returning();

      return created;
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "document.receipt_issued",
      entityType: "document",
      entityId: insertedRow.id,
      metadata: {
        financialEntryId: entry.id,
        petId: targetPetId,
        docCode: insertedRow.docCode,
        totalAmountCents,
        consolidatedCount: items.length,
      },
      req,
    });

    return NextResponse.json(
      { document: toDocumentDTO(insertedRow) },
      { status: 201 },
    );
  } catch (err) {
    if (savedStorageKey) {
      await deletePrivateDocumentPdf(savedStorageKey).catch(() => {});
    }
    if (
      err instanceof InvalidLabFileError ||
      err instanceof UnsafeStoragePathError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
