import { NextResponse, type NextRequest } from "next/server";
import { desc, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics, pets, tutors } from "@/db/schema";
import type { PetListItemDTO, TutorWithPetsDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createTutorSchema,
  tutorListQuerySchema,
} from "@/lib/validators/tutors";
import {
  escapeLikePattern,
  parseJsonBody,
  validationErrorResponse,
} from "@/app/api/_lib/http";
import { toPetListItemDTO, toTutorDTO } from "@/app/api/_lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = tutorListQuerySchema.safeParse({
    search: sp.get("search") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const { search } = parsedQuery.data;
  const whereClause = search
    ? (() => {
        const pattern = `%${escapeLikePattern(search)}%`;
        return or(
          ilike(tutors.name, pattern),
          ilike(tutors.phone, pattern),
          ilike(tutors.city, pattern),
          ilike(tutors.email, pattern),
        );
      })()
    : undefined;

  const tutorRows = await db
    .select()
    .from(tutors)
    .where(whereClause)
    .orderBy(desc(tutors.createdAt));

  if (tutorRows.length === 0) {
    return NextResponse.json({ tutors: [] }, { status: 200 });
  }

  const tutorIds = tutorRows.map((t) => t.id);
  const tutorById = new Map(tutorRows.map((t) => [t.id, t]));

  const petRows = await db
    .select({
      pet: pets,
      referringClinicName: partnerClinics.name,
    })
    .from(pets)
    .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
    .where(inArray(pets.tutorId, tutorIds))
    .orderBy(desc(pets.createdAt));

  const petsByTutor = new Map<string, PetListItemDTO[]>();
  for (const row of petRows) {
    const tutor = tutorById.get(row.pet.tutorId);
    if (!tutor) continue;
    const list = petsByTutor.get(row.pet.tutorId) ?? [];
    list.push(
      toPetListItemDTO({
        pet: row.pet,
        tutorName: tutor.name,
        tutorPhone: tutor.phone,
        referringClinicName: row.referringClinicName ?? null,
      }),
    );
    petsByTutor.set(row.pet.tutorId, list);
  }

  const result: TutorWithPetsDTO[] = tutorRows.map((tutor) => ({
    ...toTutorDTO(tutor),
    pets: petsByTutor.get(tutor.id) ?? [],
  }));

  return NextResponse.json({ tutors: result }, { status: 200 });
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

  const parsed = createTutorSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  const [created] = await db
    .insert(tutors)
    .values({
      name: data.name,
      phone: data.phone,
      cpf: data.cpf ?? null,
      rg: data.rg ?? null,
      birthDate: data.birthDate ?? null,
      email: data.email ?? null,
      city: data.city ?? null,
      address: data.address ?? null,
      notes: data.notes ?? null,
      waOptOut: data.waOptOut ?? false,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "tutor.created",
    entityType: "tutor",
    entityId: created.id,
    metadata: {
      name: created.name,
      city: created.city,
    },
    req,
  });

  return NextResponse.json({ tutor: toTutorDTO(created) }, { status: 201 });
}
