import { and, asc, eq, gte, lt, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets, tutors } from "@/db/schema";
import type {
  AppointmentDTO,
  AppointmentStatus,
  LocationType,
} from "@/lib/api-types";
import { getBrasiliaDayRange } from "@/lib/finance-rules";

export type DbClient = typeof db;

export interface AppointmentJoinedRow {
  appointment: typeof appointments.$inferSelect;
  petName: string;
  petSpecies: "dog" | "cat";
  tutorId: string;
  tutorName: string;
  tutorPhone: string;
  tutorAddress: string | null;
  clinicName: string | null;
  clinicAddress: string | null;
  clinicDefaultRoomFeeCents: number | null;
}

export function toAppointmentDTO(row: AppointmentJoinedRow): AppointmentDTO {
  const { appointment } = row;
  return {
    id: appointment.id,
    petId: appointment.petId,
    petName: row.petName,
    petSpecies: row.petSpecies,
    tutorId: row.tutorId,
    tutorName: row.tutorName,
    tutorPhone: row.tutorPhone,
    tutorAddress: row.tutorAddress ?? null,
    locationType: appointment.locationType,
    clinicId: appointment.clinicId ?? null,
    clinicName: row.clinicName ?? null,
    clinicAddress: row.clinicAddress ?? null,
    clinicDefaultRoomFeeCents: row.clinicDefaultRoomFeeCents ?? null,
    city: appointment.city,
    addressOverride: appointment.addressOverride ?? null,
    scheduledAt: appointment.scheduledAt.toISOString(),
    durationMin: appointment.durationMin,
    visitType: appointment.visitType,
    status: appointment.status,
    nextReturnDate: appointment.nextReturnDate ?? null,
    returnIntervalDays: appointment.returnIntervalDays ?? null,
    notes: appointment.notes ?? null,
    createdAt: appointment.createdAt.toISOString(),
  };
}

export async function getAppointmentDTOById(
  id: string,
  client: Pick<DbClient, "select"> = db,
): Promise<AppointmentDTO | null> {
  const rows = await client
    .select({
      appointment: appointments,
      petName: pets.name,
      petSpecies: pets.species,
      tutorId: tutors.id,
      tutorName: tutors.name,
      tutorPhone: tutors.phone,
      tutorAddress: tutors.address,
      clinicName: partnerClinics.name,
      clinicAddress: partnerClinics.address,
      clinicDefaultRoomFeeCents: partnerClinics.defaultRoomFeeCents,
    })
    .from(appointments)
    .innerJoin(pets, eq(appointments.petId, pets.id))
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
    .where(eq(appointments.id, id))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return toAppointmentDTO(row);
}

export interface ListAppointmentsFilters {
  date?: string;
  from?: string;
  to?: string;
  status?: AppointmentStatus;
  clinicId?: string;
  petId?: string;
  locationType?: LocationType;
}

export async function listAppointmentsDTO(
  filters: ListAppointmentsFilters,
): Promise<AppointmentDTO[]> {
  const conditions: SQL[] = [];

  if (filters.date) {
    const { startAt, endAtExclusive } = getBrasiliaDayRange(filters.date);
    conditions.push(gte(appointments.scheduledAt, startAt));
    conditions.push(lt(appointments.scheduledAt, endAtExclusive));
  } else {
    if (filters.from) {
      const { startAt } = getBrasiliaDayRange(filters.from);
      conditions.push(gte(appointments.scheduledAt, startAt));
    }
    if (filters.to) {
      const { endAtExclusive } = getBrasiliaDayRange(filters.to);
      conditions.push(lt(appointments.scheduledAt, endAtExclusive));
    }
  }

  if (filters.status) {
    conditions.push(eq(appointments.status, filters.status));
  }
  if (filters.clinicId) {
    conditions.push(eq(appointments.clinicId, filters.clinicId));
  }
  if (filters.petId) {
    conditions.push(eq(appointments.petId, filters.petId));
  }
  if (filters.locationType) {
    conditions.push(eq(appointments.locationType, filters.locationType));
  }

  const rows = await db
    .select({
      appointment: appointments,
      petName: pets.name,
      petSpecies: pets.species,
      tutorId: tutors.id,
      tutorName: tutors.name,
      tutorPhone: tutors.phone,
      tutorAddress: tutors.address,
      clinicName: partnerClinics.name,
      clinicAddress: partnerClinics.address,
      clinicDefaultRoomFeeCents: partnerClinics.defaultRoomFeeCents,
    })
    .from(appointments)
    .innerJoin(pets, eq(appointments.petId, pets.id))
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(appointments.scheduledAt));

  return rows.map(toAppointmentDTO);
}
