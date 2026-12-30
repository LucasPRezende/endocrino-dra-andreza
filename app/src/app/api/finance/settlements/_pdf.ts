import { asc, eq, like } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicSettlements,
  financialEntries,
  partnerClinics,
  pets,
  tutors,
} from "@/db/schema";
import { formatDocumentCode } from "@/lib/documents-domain";
import { getBrasiliaDateYmd } from "@/lib/finance-rules";
import {
  type SettlementEntryLine,
  renderSettlementPdfBuffer,
} from "@/lib/pdf/render-settlement";
import { loadIssuerSnapshot } from "@/app/api/documents/_lib";

export interface GeneratedSettlementPdf {
  settlement: typeof clinicSettlements.$inferSelect;
  clinic: typeof partnerClinics.$inferSelect;
  docCode: string;
  pdfBuffer: Buffer;
}

/**
 * Gera o buffer PDF A4 do demonstrativo de repasse mensal de uma clínica parceira.
 */
export async function generateSettlementPdfById(
  settlementId: string,
): Promise<GeneratedSettlementPdf | null> {
  const [row] = await db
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
    return null;
  }

  const { settlement, clinic } = row;

  const entryRows = await db
    .select({
      entry: financialEntries,
      visitType: appointments.visitType,
      petName: pets.name,
      tutorName: tutors.name,
    })
    .from(financialEntries)
    .leftJoin(appointments, eq(financialEntries.appointmentId, appointments.id))
    .leftJoin(pets, eq(appointments.petId, pets.id))
    .leftJoin(tutors, eq(pets.tutorId, tutors.id))
    .where(eq(financialEntries.settlementId, settlementId))
    .orderBy(
      asc(financialEntries.competenceDate),
      asc(financialEntries.createdAt),
    );

  const parsedYear = Number.parseInt(settlement.periodYm.slice(0, 4), 10);
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 9999
      ? parsedYear
      : Number.parseInt(getBrasiliaDateYmd().slice(0, 4), 10);

  const yearSettlements = await db
    .select({ id: clinicSettlements.id })
    .from(clinicSettlements)
    .where(like(clinicSettlements.periodYm, `${year}-%`))
    .orderBy(asc(clinicSettlements.createdAt), asc(clinicSettlements.id));

  const indexInYear = yearSettlements.findIndex((s) => s.id === settlement.id);
  const seq = indexInYear >= 0 ? indexInYear + 1 : 1;
  const docCode = formatDocumentCode("clinic_settlement_pdf", year, seq);

  const issuer = await loadIssuerSnapshot();
  const entries: SettlementEntryLine[] = entryRows.map((item) => ({
    competenceDate: item.entry.competenceDate,
    petName: item.petName ?? null,
    tutorName: item.tutorName ?? null,
    visitType: item.visitType ?? null,
    entryStatus: item.entry.status,
    description: item.entry.description,
    amountCents: item.entry.amountCents,
  }));

  const pdfBuffer = await renderSettlementPdfBuffer({
    docCode,
    issuer,
    clinic: {
      name: clinic.name,
      city: clinic.city,
      address: clinic.address,
      financeContact: clinic.financeContact,
      whatsapp: clinic.whatsapp,
    },
    periodYm: settlement.periodYm,
    status: settlement.status,
    totalConsultsCount: settlement.totalConsultsCount,
    totalAmountCents: settlement.totalAmountCents,
    paidAt: settlement.paidAt ? settlement.paidAt.toISOString() : null,
    generatedDateIso: getBrasiliaDateYmd(),
    entries,
  });

  return {
    settlement,
    clinic,
    docCode,
    pdfBuffer,
  };
}
