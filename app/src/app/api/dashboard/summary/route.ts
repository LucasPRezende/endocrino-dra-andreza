import { NextResponse } from "next/server";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  clinicSettlements,
  financialEntries,
  partnerClinics,
  pets,
  tutors,
  whatsappMessages,
} from "@/db/schema";
import type { DashboardSummaryDTO } from "@/lib/api-types";
import {
  calculateDreSummary,
  calculateNextReturnDate,
  getBrasiliaDateYmd,
  getBrasiliaMonthRange,
  getCurrentBrasiliaYm,
} from "@/lib/finance-rules";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { toClinicDTO, toPetListItemDTO } from "@/app/api/_lib/mappers";
import { listAppointmentsDTO } from "@/app/api/appointments/_lib";
import { getDueReturns } from "@/app/api/returns/_lib";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const todayYmd = getBrasiliaDateYmd();
  const tomorrowYmd = calculateNextReturnDate(todayYmd, 1);
  const currentYm = getCurrentBrasiliaYm();
  const { startYmd, endYmd } = getBrasiliaMonthRange(currentYm);

  const [
    [activeClinicsCountRow],
    [tutorsCountRow],
    [petsCountRow],
    recentPetRows,
    activeClinicRows,
    todayAppointments,
    tomorrowAppointments,
    dueReturnsResult,
    monthEntryRows,
    [openSettlementsCountRow],
    [pendingWhatsappReviewCountRow],
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(partnerClinics)
      .where(eq(partnerClinics.isActive, true)),
    db.select({ value: count() }).from(tutors),
    db.select({ value: count() }).from(pets).where(isNull(pets.deceasedAt)),
    db
      .select({
        pet: pets,
        tutorName: tutors.name,
        tutorPhone: tutors.phone,
        tutorCpf: tutors.cpf,
        referringClinicName: partnerClinics.name,
      })
      .from(pets)
      .innerJoin(tutors, eq(pets.tutorId, tutors.id))
      .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
      .where(isNull(pets.deceasedAt))
      .orderBy(desc(pets.createdAt))
      .limit(6),
    db
      .select()
      .from(partnerClinics)
      .where(eq(partnerClinics.isActive, true))
      .orderBy(asc(partnerClinics.name)),
    listAppointmentsDTO({ date: todayYmd }),
    listAppointmentsDTO({ date: tomorrowYmd }),
    getDueReturns(14),
    db
      .select({
        direction: financialEntries.direction,
        category: financialEntries.category,
        amountCents: financialEntries.amountCents,
        status: financialEntries.status,
      })
      .from(financialEntries)
      .where(
        and(
          gte(financialEntries.competenceDate, startYmd),
          lte(financialEntries.competenceDate, endYmd),
        ),
      ),
    db
      .select({ value: count() })
      .from(clinicSettlements)
      .where(inArray(clinicSettlements.status, ["open", "sent"])),
    db
      .select({ value: count() })
      .from(whatsappMessages)
      .where(eq(whatsappMessages.status, "pending_review")),
  ]);

  const dre = calculateDreSummary(currentYm, monthEntryRows);
  const activeTodayAppointments = todayAppointments.filter(
    (appt) => appt.status !== "cancelled",
  );

  const summary: DashboardSummaryDTO = {
    activeClinicsCount: Number(activeClinicsCountRow?.value ?? 0),
    tutorsCount: Number(tutorsCountRow?.value ?? 0),
    petsCount: Number(petsCountRow?.value ?? 0),
    todayAppointmentsCount: activeTodayAppointments.length,
    pendingReturnsCount: dueReturnsResult.returns.length,
    monthGrossRevenueCents: dre.grossRevenueCents,
    monthExpensesCents: dre.totalExpensesCents,
    monthNetProfitCents: dre.netProfitCents,
    openSettlementsCount: Number(openSettlementsCountRow?.value ?? 0),
    pendingWhatsappReviewCount: Number(
      pendingWhatsappReviewCountRow?.value ?? 0,
    ),
    recentPets: recentPetRows.map((row) =>
      toPetListItemDTO({
        pet: row.pet,
        tutorName: row.tutorName,
        tutorPhone: row.tutorPhone,
        tutorCpf: row.tutorCpf ?? null,
        referringClinicName: row.referringClinicName ?? null,
      }),
    ),
    activeClinics: activeClinicRows.map(toClinicDTO),
    todayAppointments,
    tomorrowAppointments,
    dueReturns: dueReturnsResult.returns,
  };

  return NextResponse.json(summary, { status: 200 });
}
