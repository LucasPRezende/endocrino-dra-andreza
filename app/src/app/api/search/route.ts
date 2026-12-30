import { NextResponse, type NextRequest } from "next/server";
import { asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { pets, tutors } from "@/db/schema";
import type { GlobalSearchResponseDTO } from "@/lib/api-types";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { escapeLikePattern } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

const MAX_SEARCH_LENGTH = 100;
const SEARCH_RESULT_LIMIT = 8;

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const rawQuery = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (rawQuery.length < 2) {
    const empty: GlobalSearchResponseDTO = { pets: [], tutors: [] };
    return NextResponse.json(empty, { status: 200 });
  }

  const q = rawQuery.slice(0, MAX_SEARCH_LENGTH);
  const pattern = `%${escapeLikePattern(q)}%`;

  const [petRows, tutorRows] = await Promise.all([
    db
      .select({
        id: pets.id,
        name: pets.name,
        species: pets.species,
        breed: pets.breed,
        tutorId: pets.tutorId,
        tutorName: tutors.name,
        deceasedAt: pets.deceasedAt,
      })
      .from(pets)
      .innerJoin(tutors, eq(pets.tutorId, tutors.id))
      .where(
        or(
          ilike(pets.name, pattern),
          ilike(pets.breed, pattern),
          ilike(tutors.name, pattern),
        ),
      )
      .orderBy(asc(pets.name))
      .limit(SEARCH_RESULT_LIMIT),
    db
      .select({
        id: tutors.id,
        name: tutors.name,
        phone: tutors.phone,
        cpf: tutors.cpf,
        city: tutors.city,
      })
      .from(tutors)
      .where(
        or(
          ilike(tutors.name, pattern),
          ilike(tutors.phone, pattern),
          ilike(tutors.cpf, pattern),
          ilike(tutors.city, pattern),
        ),
      )
      .orderBy(asc(tutors.name))
      .limit(SEARCH_RESULT_LIMIT),
  ]);

  const response: GlobalSearchResponseDTO = {
    pets: petRows.map((row) => ({
      id: row.id,
      name: row.name,
      species: row.species,
      breed: row.breed ?? null,
      tutorId: row.tutorId,
      tutorName: row.tutorName,
      deceasedAt: row.deceasedAt ?? null,
    })),
    tutors: tutorRows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      cpf: row.cpf ?? null,
      city: row.city ?? null,
    })),
  };

  return NextResponse.json(response, { status: 200 });
}
