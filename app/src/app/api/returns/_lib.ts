import { and, desc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets, tutors } from "@/db/schema";
import type { ReturnDueDTO } from "@/lib/api-types";
import {
  calculateNextReturnDate,
  diffDaysYmd,
  getBrasiliaDateYmd,
  getBrasiliaDayRange,
} from "@/lib/finance-rules";

export async function getDueReturns(daysAhead = 14): Promise<{
  returns: ReturnDueDTO[];
  referenceDate: string;
}> {
  const todayYmd = getBrasiliaDateYmd();
  const limitYmd = calculateNextReturnDate(todayYmd, daysAhead);
  const { startAt: todayStartAt } = getBrasiliaDayRange(todayYmd);

  const [returnRows, activeOrCompletedRows] = await Promise.all([
    db
      .select({
        appointmentId: appointments.id,
        petId: appointments.petId,
        petName: pets.name,
        petSpecies: pets.species,
        tutorId: tutors.id,
        tutorName: tutors.name,
        tutorPhone: tutors.phone,
        scheduledAt: appointments.scheduledAt,
        visitType: appointments.visitType,
        nextReturnDate: appointments.nextReturnDate,
        clinicId: appointments.clinicId,
        clinicName: partnerClinics.name,
        city: appointments.city,
      })
      .from(appointments)
      .innerJoin(pets, eq(appointments.petId, pets.id))
      .innerJoin(tutors, eq(pets.tutorId, tutors.id))
      .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
      .where(
        and(
          isNull(pets.deceasedAt),
          isNotNull(appointments.nextReturnDate),
          ne(appointments.status, "cancelled"),
          ne(appointments.status, "no_show"),
        ),
      )
      .orderBy(desc(appointments.scheduledAt)),
    db
      .select({
        petId: appointments.petId,
        status: appointments.status,
        scheduledAt: appointments.scheduledAt,
      })
      .from(appointments)
      .where(inArray(appointments.status, ["scheduled", "confirmed", "completed"])),
  ]);

  // Guarda apenas o agendamento com nextReturnDate mais recente por pet
  const latestReturnByPet = new Map<string, (typeof returnRows)[number]>();
  for (const row of returnRows) {
    if (!latestReturnByPet.has(row.petId)) {
      latestReturnByPet.set(row.petId, row);
    }
  }

  // Indexa agendamentos ativos (scheduled/confirmed >= hoje) e concluídos posteriores por pet
  const petEvents = new Map<
    string,
    Array<{ status: "scheduled" | "confirmed" | "completed"; scheduledAt: Date }>
  >();
  for (const ev of activeOrCompletedRows) {
    if (
      ev.status !== "scheduled" &&
      ev.status !== "confirmed" &&
      ev.status !== "completed"
    ) {
      continue;
    }
    const list = petEvents.get(ev.petId) ?? [];
    list.push({ status: ev.status, scheduledAt: ev.scheduledAt });
    petEvents.set(ev.petId, list);
  }

  const due: ReturnDueDTO[] = [];

  for (const row of latestReturnByPet.values()) {
    const nextReturnDate = row.nextReturnDate;
    if (!nextReturnDate || nextReturnDate > limitYmd) {
      continue;
    }

    const events = petEvents.get(row.petId) ?? [];
    const hasFollowUp = events.some((ev) => {
      if (ev.scheduledAt.getTime() <= row.scheduledAt.getTime()) {
        return false;
      }
      if (ev.status === "completed") {
        return true;
      }
      // scheduled ou confirmed futuro (a partir de hoje em Brasília)
      return ev.scheduledAt.getTime() >= todayStartAt.getTime();
    });

    if (hasFollowUp) {
      continue;
    }

    const daysRemaining = diffDaysYmd(nextReturnDate, todayYmd);
    due.push({
      appointmentId: row.appointmentId,
      petId: row.petId,
      petName: row.petName,
      petSpecies: row.petSpecies,
      tutorId: row.tutorId,
      tutorName: row.tutorName,
      tutorPhone: row.tutorPhone,
      lastVisitAt: row.scheduledAt.toISOString(),
      visitType: row.visitType,
      nextReturnDate,
      daysRemaining,
      isOverdue: daysRemaining < 0,
      clinicId: row.clinicId ?? null,
      clinicName: row.clinicName ?? null,
      city: row.city,
    });
  }

  due.sort((a, b) => a.nextReturnDate.localeCompare(b.nextReturnDate));

  return { returns: due, referenceDate: todayYmd };
}
