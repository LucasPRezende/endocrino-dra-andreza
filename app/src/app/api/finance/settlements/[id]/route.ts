import { NextResponse, type NextRequest } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  clinicSettlements,
  financialEntries,
  partnerClinics,
} from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { uuidParamSchema } from "@/lib/validators/common";
import { updateSettlementSchema } from "@/lib/validators/finance";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toClinicSettlementDTO } from "../../_lib";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function PATCH(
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

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = updateSettlementSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const settlementId = parsedId.data;
  const { status } = parsed.data;

  try {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          settlement: clinicSettlements,
          clinic: partnerClinics,
        })
        .from(clinicSettlements)
        .innerJoin(
          partnerClinics,
          eq(clinicSettlements.clinicId, partnerClinics.id),
        )
        .where(eq(clinicSettlements.id, settlementId))
        .limit(1);

      if (!row) {
        throw new HttpError(404, "Fechamento mensal não encontrado.");
      }

      const now = new Date();
      const nextPaidAt =
        status === "paid" ? (row.settlement.paidAt ?? now) : null;

      const [updated] = await tx
        .update(clinicSettlements)
        .set({
          status,
          paidAt: nextPaidAt,
        })
        .where(eq(clinicSettlements.id, settlementId))
        .returning();

      if (status === "paid") {
        await tx
          .update(financialEntries)
          .set({
            status: "paid",
            paidAt: nextPaidAt,
          })
          .where(
            and(
              eq(financialEntries.settlementId, settlementId),
              ne(financialEntries.status, "waived"),
            ),
          );
      } else {
        await tx
          .update(financialEntries)
          .set({
            status: "pending",
            paidAt: null,
          })
          .where(
            and(
              eq(financialEntries.settlementId, settlementId),
              ne(financialEntries.status, "waived"),
            ),
          );
      }

      return {
        previousStatus: row.settlement.status,
        settlement: toClinicSettlementDTO({
          settlement: updated,
          clinic: row.clinic,
        }),
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "clinic_settlement.status_updated",
      entityType: "clinic_settlement",
      entityId: settlementId,
      metadata: {
        previousStatus: result.previousStatus,
        newStatus: result.settlement.status,
        totalAmountCents: result.settlement.totalAmountCents,
        paidAt: result.settlement.paidAt,
      },
      req,
    });

    return NextResponse.json(
      { settlement: result.settlement },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
