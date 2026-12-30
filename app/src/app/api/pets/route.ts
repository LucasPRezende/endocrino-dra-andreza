import { NextResponse, type NextRequest } from "next/server";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics, pets, tutors } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { createPetSchema, petListQuerySchema } from "@/lib/validators/pets";
import {
  escapeLikePattern,
  parseJsonBody,
  validationErrorResponse,
} from "@/app/api/_lib/http";
import { getPetDetailById, toPetListItemDTO } from "@/app/api/_lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = petListQuerySchema.safeParse({
    search: sp.get("search") ?? undefined,
    tutorId: sp.get("tutorId") ?? undefined,
    clinicId: sp.get("clinicId") ?? undefined,
    species: sp.get("species") ?? undefined,
    status: sp.get("status") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const { search, tutorId, clinicId, species, status } = parsedQuery.data;
  const conditions: SQL[] = [];
  const unassignedConditions: SQL[] = [isNull(pets.referringClinicId)];

  if (status === "active") {
    conditions.push(isNull(pets.deceasedAt));
    unassignedConditions.push(isNull(pets.deceasedAt));
  } else if (status === "deceased") {
    conditions.push(isNotNull(pets.deceasedAt));
    unassignedConditions.push(isNotNull(pets.deceasedAt));
  }

  if (tutorId) {
    conditions.push(eq(pets.tutorId, tutorId));
  }

  if (clinicId === "unassigned") {
    conditions.push(isNull(pets.referringClinicId));
  } else if (clinicId) {
    conditions.push(eq(pets.referringClinicId, clinicId));
  }

  if (species) {
    conditions.push(eq(pets.species, species));
  }

  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`;
    const searchCondition = or(
      ilike(pets.name, pattern),
      ilike(pets.breed, pattern),
      ilike(tutors.name, pattern),
      ilike(tutors.phone, pattern),
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const [rows, unassignedRows] = await Promise.all([
    db
      .select({
        pet: pets,
        tutorName: tutors.name,
        tutorPhone: tutors.phone,
        tutorCpf: tutors.cpf,
        tutorCity: tutors.city,
        referringClinicName: partnerClinics.name,
      })
      .from(pets)
      .innerJoin(tutors, eq(pets.tutorId, tutors.id))
      .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(pets.createdAt)),
    db
      .select({ total: count() })
      .from(pets)
      .where(and(...unassignedConditions)),
  ]);

  const unassignedCount = Number(unassignedRows[0]?.total ?? 0);

  return NextResponse.json(
    {
      pets: rows.map((row) =>
        toPetListItemDTO({
          pet: row.pet,
          tutorName: row.tutorName,
          tutorPhone: row.tutorPhone,
          tutorCpf: row.tutorCpf ?? null,
          tutorCity: row.tutorCity ?? null,
          referringClinicName: row.referringClinicName ?? null,
        }),
      ),
      unassignedCount,
    },
    { status: 200 },
  );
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

  const parsed = createPetSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;

  const [existingTutor] = await db
    .select({ id: tutors.id })
    .from(tutors)
    .where(eq(tutors.id, data.tutorId))
    .limit(1);

  if (!existingTutor) {
    return NextResponse.json(
      { error: "Responsável legal informado não encontrado." },
      { status: 404 },
    );
  }

  if (data.referringClinicId) {
    const [existingClinic] = await db
      .select({ id: partnerClinics.id })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, data.referringClinicId))
      .limit(1);

    if (!existingClinic) {
      return NextResponse.json(
        { error: "Clínica encaminhadora não encontrada." },
        { status: 404 },
      );
    }
  }

  const [created] = await db
    .insert(pets)
    .values({
      tutorId: data.tutorId,
      name: data.name,
      species: data.species,
      sex: data.sex,
      neutered: data.neutered,
      birthDate: data.birthDate ?? null,
      referringClinicId: data.referringClinicId ?? null,
      referringVetName: data.referringVetName ?? null,
      referringVetPhone: data.referringVetPhone ?? null,
      breed: data.breed ?? null,
      microchip: data.microchip ?? null,
      coatColor: data.coatColor ?? null,
      dietNotes: data.dietNotes ?? null,
      allergies: data.allergies ?? null,
      chronicConditions: data.chronicConditions ?? null,
      internalNotes: data.internalNotes ?? null,
      size: data.size ?? null,
      temperament: data.temperament ?? null,
      healthPlanName: data.healthPlanName ?? null,
      healthPlanNumber: data.healthPlanNumber ?? null,
    })
    .returning();

  const detail = await getPetDetailById(created.id);

  await recordAuditLog({
    userId: session.user.id,
    action: "pet.created",
    entityType: "pet",
    entityId: created.id,
    metadata: {
      name: created.name,
      species: created.species,
      tutorId: created.tutorId,
    },
    req,
  });

  return NextResponse.json({ pet: detail }, { status: 201 });
}
