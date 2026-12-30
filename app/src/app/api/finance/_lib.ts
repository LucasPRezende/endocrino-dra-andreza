import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  clinicSettlements,
  financialEntries,
  partnerClinics,
} from "@/db/schema";
import type {
  ClinicSettlementDTO,
  ClinicSettlementPreviewDTO,
  FinancialEntryDTO,
} from "@/lib/api-types";
import { getBrasiliaMonthRange } from "@/lib/finance-rules";

export function toFinancialEntryDTO(
  row: typeof financialEntries.$inferSelect,
  clinicName: string | null,
): FinancialEntryDTO {
  return {
    id: row.id,
    appointmentId: row.appointmentId ?? null,
    clinicId: row.clinicId ?? null,
    clinicName: clinicName ?? null,
    settlementId: row.settlementId ?? null,
    direction: row.direction,
    category: row.category,
    description: row.description,
    amountCents: row.amountCents,
    status: row.status,
    competenceDate: row.competenceDate,
    dueDate: row.dueDate ?? null,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    paymentMethod: row.paymentMethod ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toClinicSettlementDTO(input: {
  settlement: typeof clinicSettlements.$inferSelect;
  clinic: Pick<
    typeof partnerClinics.$inferSelect,
    "name" | "city" | "whatsapp" | "financeContact"
  >;
}): ClinicSettlementDTO {
  const { settlement, clinic } = input;
  return {
    id: settlement.id,
    clinicId: settlement.clinicId,
    clinicName: clinic.name,
    clinicCity: clinic.city,
    clinicWhatsapp: clinic.whatsapp ?? null,
    clinicFinanceContact: clinic.financeContact ?? null,
    periodYm: settlement.periodYm,
    totalConsultsCount: settlement.totalConsultsCount,
    totalAmountCents: settlement.totalAmountCents,
    status: settlement.status,
    pdfUrl: settlement.pdfUrl ?? null,
    paidAt: settlement.paidAt ? settlement.paidAt.toISOString() : null,
    createdAt: settlement.createdAt.toISOString(),
  };
}

export async function getSettlementPreviewsByMonth(
  periodYm: string,
): Promise<ClinicSettlementPreviewDTO[]> {
  const { startYmd, endYmd } = getBrasiliaMonthRange(periodYm);

  const [roomFeeRows, settlementRows] = await Promise.all([
    db
      .select({
        entry: financialEntries,
        clinicName: partnerClinics.name,
      })
      .from(financialEntries)
      .leftJoin(partnerClinics, eq(financialEntries.clinicId, partnerClinics.id))
      .where(
        and(
          eq(financialEntries.category, "room_fee"),
          gte(financialEntries.competenceDate, startYmd),
          lte(financialEntries.competenceDate, endYmd),
        ),
      )
      .orderBy(
        asc(financialEntries.competenceDate),
        asc(financialEntries.createdAt),
      ),
    db
      .select({
        settlement: clinicSettlements,
        clinic: partnerClinics,
      })
      .from(clinicSettlements)
      .innerJoin(
        partnerClinics,
        eq(clinicSettlements.clinicId, partnerClinics.id),
      )
      .where(eq(clinicSettlements.periodYm, periodYm)),
  ]);

  const clinicIds = new Set<string>();
  for (const r of roomFeeRows) {
    if (r.entry.clinicId) {
      clinicIds.add(r.entry.clinicId);
    }
  }
  for (const s of settlementRows) {
    clinicIds.add(s.settlement.clinicId);
  }

  if (clinicIds.size === 0) {
    return [];
  }

  const clinicList = await db
    .select()
    .from(partnerClinics)
    .where(inArray(partnerClinics.id, Array.from(clinicIds)))
    .orderBy(asc(partnerClinics.name));

  const settlementByClinic = new Map<string, ClinicSettlementDTO>();
  for (const s of settlementRows) {
    settlementByClinic.set(
      s.settlement.clinicId,
      toClinicSettlementDTO({ settlement: s.settlement, clinic: s.clinic }),
    );
  }

  const entriesByClinic = new Map<string, FinancialEntryDTO[]>();
  for (const r of roomFeeRows) {
    if (!r.entry.clinicId) continue;
    const list = entriesByClinic.get(r.entry.clinicId) ?? [];
    list.push(toFinancialEntryDTO(r.entry, r.clinicName ?? null));
    entriesByClinic.set(r.entry.clinicId, list);
  }

  return clinicList.map((clinic) => {
    const entries = entriesByClinic.get(clinic.id) ?? [];
    const billableEntries = entries.filter((e) => e.status !== "waived");
    const waivedCount = entries.length - billableEntries.length;
    const totalAmountCents = billableEntries.reduce(
      (sum, e) => sum + e.amountCents,
      0,
    );

    return {
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicCity: clinic.city,
      clinicWhatsapp: clinic.whatsapp ?? null,
      clinicFinanceContact: clinic.financeContact ?? null,
      periodYm,
      settlement: settlementByClinic.get(clinic.id) ?? null,
      consultsCount: billableEntries.length,
      waivedCount,
      totalAmountCents,
      entries,
    };
  });
}
