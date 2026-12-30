import { NextResponse, type NextRequest } from "next/server";
import { and, eq, gte, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  clinicSettlements,
  financialEntries,
  partnerClinics,
} from "@/db/schema";
import {
  getBrasiliaMonthRange,
  getCurrentBrasiliaYm,
} from "@/lib/finance-rules";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createSettlementSchema,
  settlementsQuerySchema,
} from "@/lib/validators/finance";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import {
  getSettlementPreviewsByMonth,
  toClinicSettlementDTO,
} from "../_lib";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = settlementsQuerySchema.safeParse({
    month: sp.get("month") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const periodYm = parsedQuery.data.month ?? getCurrentBrasiliaYm();
  const previews = await getSettlementPreviewsByMonth(periodYm);

  return NextResponse.json({ periodYm, previews }, { status: 200 });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = createSettlementSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const { clinicId, periodYm } = parsed.data;
  const { startYmd, endYmd } = getBrasiliaMonthRange(periodYm);

  try {
    const result = await db.transaction(async (tx) => {
      const [clinic] = await tx
        .select()
        .from(partnerClinics)
        .where(eq(partnerClinics.id, clinicId))
        .limit(1);

      if (!clinic) {
        throw new HttpError(404, "Clínica parceira não encontrada.");
      }

      const [existing] = await tx
        .select()
        .from(clinicSettlements)
        .where(
          and(
            eq(clinicSettlements.clinicId, clinicId),
            eq(clinicSettlements.periodYm, periodYm),
          ),
        )
        .limit(1);

      if (existing?.status === "paid") {
        throw new HttpError(
          409,
          "O repasse desta clínica neste mês já foi marcado como pago e não pode ser regenerado.",
        );
      }

      const billableEntries = await tx
        .select({
          id: financialEntries.id,
          amountCents: financialEntries.amountCents,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.clinicId, clinicId),
            eq(financialEntries.category, "room_fee"),
            gte(financialEntries.competenceDate, startYmd),
            lte(financialEntries.competenceDate, endYmd),
            ne(financialEntries.status, "waived"),
          ),
        );

      const totalConsultsCount = billableEntries.length;
      const totalAmountCents = billableEntries.reduce(
        (sum, e) => sum + e.amountCents,
        0,
      );

      let settlementRow: typeof clinicSettlements.$inferSelect;
      let createdNew = false;

      if (existing) {
        const [updated] = await tx
          .update(clinicSettlements)
          .set({
            totalConsultsCount,
            totalAmountCents,
            pdfUrl: `/api/finance/settlements/${existing.id}/statement`,
          })
          .where(eq(clinicSettlements.id, existing.id))
          .returning();
        settlementRow = updated;
      } else {
        createdNew = true;
        const [inserted] = await tx
          .insert(clinicSettlements)
          .values({
            clinicId,
            periodYm,
            totalConsultsCount,
            totalAmountCents,
            status: "open",
          })
          .returning();

        const [withPdfUrl] = await tx
          .update(clinicSettlements)
          .set({
            pdfUrl: `/api/finance/settlements/${inserted.id}/statement`,
          })
          .where(eq(clinicSettlements.id, inserted.id))
          .returning();
        settlementRow = withPdfUrl;
      }

      // Garante que lançamentos isentos não fiquem vinculados ao repasse
      await tx
        .update(financialEntries)
        .set({ settlementId: null })
        .where(
          and(
            eq(financialEntries.clinicId, clinicId),
            eq(financialEntries.category, "room_fee"),
            gte(financialEntries.competenceDate, startYmd),
            lte(financialEntries.competenceDate, endYmd),
            eq(financialEntries.status, "waived"),
          ),
        );

      if (billableEntries.length > 0) {
        await tx
          .update(financialEntries)
          .set({ settlementId: settlementRow.id })
          .where(
            and(
              eq(financialEntries.clinicId, clinicId),
              eq(financialEntries.category, "room_fee"),
              gte(financialEntries.competenceDate, startYmd),
              lte(financialEntries.competenceDate, endYmd),
              ne(financialEntries.status, "waived"),
            ),
          );
      }

      return {
        settlement: toClinicSettlementDTO({
          settlement: settlementRow,
          clinic,
        }),
        createdNew,
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "clinic_settlement.generated",
      entityType: "clinic_settlement",
      entityId: result.settlement.id,
      metadata: {
        clinicId,
        periodYm,
        totalConsultsCount: result.settlement.totalConsultsCount,
        totalAmountCents: result.settlement.totalAmountCents,
        createdNew: result.createdNew,
      },
      req,
    });

    return NextResponse.json(
      { settlement: result.settlement },
      { status: result.createdNew ? 201 : 200 },
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
