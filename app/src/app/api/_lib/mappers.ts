import { eq } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics, pets, tutors } from "@/db/schema";
import type {
  PartnerClinicDTO,
  PetDetailDTO,
  PetListItemDTO,
  TutorDTO,
} from "@/lib/api-types";

export type ClinicRow = typeof partnerClinics.$inferSelect;
export type TutorRow = typeof tutors.$inferSelect;
export type PetRow = typeof pets.$inferSelect;

export function toClinicDTO(row: ClinicRow): PartnerClinicDTO {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    address: row.address ?? null,
    whatsapp: row.whatsapp ?? null,
    financeContact: row.financeContact ?? null,
    defaultRoomFeeCents: row.defaultRoomFeeCents,
    notes: row.notes ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toTutorDTO(row: TutorRow): TutorDTO {
  return {
    id: row.id,
    name: row.name,
    cpf: row.cpf ?? null,
    rg: row.rg ?? null,
    birthDate: row.birthDate ?? null,
    phone: row.phone,
    email: row.email ?? null,
    city: row.city ?? null,
    address: row.address ?? null,
    notes: row.notes ?? null,
    waOptOut: Boolean(row.waOptOut),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toPetListItemDTO(input: {
  pet: PetRow;
  tutorName: string;
  tutorPhone: string;
  tutorCpf?: string | null;
  tutorCity?: string | null;
  referringClinicName: string | null;
}): PetListItemDTO {
  const {
    pet,
    tutorName,
    tutorPhone,
    tutorCpf,
    tutorCity,
    referringClinicName,
  } = input;
  return {
    id: pet.id,
    tutorId: pet.tutorId,
    tutorName,
    tutorPhone,
    tutorCpf: tutorCpf ?? null,
    tutorCity: tutorCity ?? null,
    name: pet.name,
    species: pet.species,
    breed: pet.breed ?? null,
    sex: pet.sex,
    neutered: pet.neutered,
    birthDate: pet.birthDate ?? null,
    deceasedAt: pet.deceasedAt ?? null,
    referringClinicId: pet.referringClinicId ?? null,
    referringClinicName: referringClinicName ?? null,
    createdAt: pet.createdAt.toISOString(),
  };
}

export function toPetDetailDTO(input: {
  pet: PetRow;
  tutor: TutorRow;
  referringClinic: ClinicRow | null;
}): PetDetailDTO {
  const { pet, tutor, referringClinic } = input;
  return {
    id: pet.id,
    tutorId: pet.tutorId,
    tutor: toTutorDTO(tutor),
    referringClinicId: pet.referringClinicId ?? null,
    referringClinic: referringClinic ? toClinicDTO(referringClinic) : null,
    referringVetName: pet.referringVetName ?? null,
    referringVetPhone: pet.referringVetPhone ?? null,
    name: pet.name,
    species: pet.species,
    breed: pet.breed ?? null,
    sex: pet.sex,
    neutered: pet.neutered,
    birthDate: pet.birthDate ?? null,
    deceasedAt: pet.deceasedAt ?? null,
    microchip: pet.microchip ?? null,
    coatColor: pet.coatColor ?? null,
    dietNotes: pet.dietNotes ?? null,
    allergies: pet.allergies ?? null,
    chronicConditions: pet.chronicConditions ?? null,
    internalNotes: pet.internalNotes ?? null,
    size: pet.size ?? null,
    temperament: pet.temperament ?? null,
    healthPlanName: pet.healthPlanName ?? null,
    healthPlanNumber: pet.healthPlanNumber ?? null,
    createdAt: pet.createdAt.toISOString(),
  };
}

export async function getPetDetailById(
  petId: string,
): Promise<PetDetailDTO | null> {
  const rows = await db
    .select({
      pet: pets,
      tutor: tutors,
      referringClinic: partnerClinics,
    })
    .from(pets)
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
    .where(eq(pets.id, petId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return toPetDetailDTO({
    pet: row.pet,
    tutor: row.tutor,
    referringClinic: row.referringClinic ?? null,
  });
}
