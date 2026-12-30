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
import { updateFinancialEntrySchema } from "@/lib/validators/finance";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toFinancialEntryDTO } from "../../_lib";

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

  const parsed = updateFinancialEntrySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const d = parsed.data;
  const entryId = parsedId.data;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(financialEntries)
        .where(eq(financialEntries.id, entryId))
        .limit(1);

      if (!existing) {
        throw new HttpError(404, "Lançamento financeiro não encontrado.");
      }

      if (existing.settlementId) {
        const [settlement] = await tx
          .select()
          .from(clinicSettlements)
          .where(eq(clinicSettlements.id, existing.settlementId))
          .limit(1);

        if (settlement?.status === "paid") {
          throw new HttpError(
            409,
            "Lançamento vinculado a repasse já pago não pode ser alterado.",
          );
        }

        if (
          (d.clinicId !== undefined && d.clinicId !== existing.clinicId) ||
          (d.category !== undefined && d.category !== existing.category) ||
          (d.direction !== undefined && d.direction !== existing.direction)
        ) {
          throw new HttpError(
            409,
            "Não é possível alterar clínica, direção ou categoria de um lançamento vinculado a repasse.",
          );
        }
      }

      if (d.clinicId) {
        const [clinic] = await tx
          .select({ id: partnerClinics.id })
          .from(partnerClinics)
          .where(eq(partnerClinics.id, d.clinicId))
          .limit(1);

        if (!clinic) {
          throw new HttpError(404, "Clínica parceira não encontrada.");
        }
      }

      const updateValues: Partial<typeof financialEntries.$inferInsert> = {};
      if (d.clinicId !== undefined) updateValues.clinicId = d.clinicId;
      if (d.direction !== undefined) updateValues.direction = d.direction;
      if (d.category !== undefined) updateValues.category = d.category;
      if (d.description !== undefined) updateValues.description = d.description;
      if (d.amountCents !== undefined) updateValues.amountCents = d.amountCents;
      if (d.competenceDate !== undefined) {
        updateValues.competenceDate = d.competenceDate;
      }
      if (d.dueDate !== undefined) updateValues.dueDate = d.dueDate;
      if (d.paymentMethod !== undefined) {
        updateValues.paymentMethod = d.paymentMethod;
      }

      if (d.status !== undefined) {
        updateValues.status = d.status;
        if (d.status === "paid") {
          updateValues.paidAt = d.paidAt
            ? new Date(d.paidAt)
            : (existing.paidAt ?? new Date());
        } else {
          updateValues.paidAt = null;
        }
        if (d.status === "waived" && existing.settlementId) {
          updateValues.settlementId = null;
        }
      } else if (d.paidAt !== undefined) {
        updateValues.paidAt = d.paidAt ? new Date(d.paidAt) : null;
      }

      const [updated] = await tx
        .update(financialEntries)
        .set(updateValues)
        .where(eq(financialEntries.id, entryId))
        .returning();

      if (existing.settlementId) {
        const remainingEntries = await tx
          .select({ amountCents: financialEntries.amountCents })
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.settlementId, existing.settlementId),
              ne(financialEntries.status, "waived"),
            ),
          );

        const totalConsultsCount = remainingEntries.length;
        const totalAmountCents = remainingEntries.reduce(
          (sum, item) => sum + item.amountCents,
          0,
        );

        await tx
          .update(clinicSettlements)
          .set({ totalConsultsCount, totalAmountCents })
          .where(eq(clinicSettlements.id, existing.settlementId));
      }

      let clinicName: string | null = null;
      if (updated.clinicId) {
        const [clinic] = await tx
          .select({ name: partnerClinics.name })
          .from(partnerClinics)
          .where(eq(partnerClinics.id, updated.clinicId))
          .limit(1);
        clinicName = clinic?.name ?? null;
      }

      return {
        dto: toFinancialEntryDTO(updated, clinicName),
        updatedFields: Object.keys(updateValues),
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "finance_entry.updated",
      entityType: "financial_entry",
      entityId: entryId,
      metadata: {
        updatedFields: result.updatedFields,
        status: result.dto.status,
        amountCents: result.dto.amountCents,
      },
      req,
    });

    return NextResponse.json({ entry: result.dto }, { status: 200 });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

export async function DELETE(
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

  try {
    const deletedMeta = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(financialEntries)
        .where(eq(financialEntries.id, entryId))
        .limit(1);

      if (!existing) {
        throw new HttpError(404, "Lançamento financeiro não encontrado.");
      }

      if (existing.settlementId) {
        const [settlement] = await tx
          .select()
          .from(clinicSettlements)
          .where(eq(clinicSettlements.id, existing.settlementId))
          .limit(1);

        if (settlement?.status === "paid") {
          throw new HttpError(
            409,
            "Lançamento vinculado a repasse já pago não pode ser excluído.",
          );
        }
      }

      await tx
        .delete(financialEntries)
        .where(eq(financialEntries.id, entryId));

      if (existing.settlementId) {
        const remainingEntries = await tx
          .select({ amountCents: financialEntries.amountCents })
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.settlementId, existing.settlementId),
              ne(financialEntries.status, "waived"),
            ),
          );

        await tx
          .update(clinicSettlements)
          .set({
            totalConsultsCount: remainingEntries.length,
            totalAmountCents: remainingEntries.reduce(
              (sum, item) => sum + item.amountCents,
              0,
            ),
          })
          .where(eq(clinicSettlements.id, existing.settlementId));
      }

      return {
        id: existing.id,
        direction: existing.direction,
        category: existing.category,
        amountCents: existing.amountCents,
      };
    });

    await recordAuditLog({
      userId: session.user.id,
      action: "finance_entry.deleted",
      entityType: "financial_entry",
      entityId: deletedMeta.id,
      metadata: {
        direction: deletedMeta.direction,
        category: deletedMeta.category,
        amountCents: deletedMeta.amountCents,
      },
      req,
    });

    return NextResponse.json(
      { ok: true, id: deletedMeta.id },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
