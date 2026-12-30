import { NextResponse, type NextRequest } from "next/server";
import { and, asc, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  clinicListQuerySchema,
  createClinicSchema,
} from "@/lib/validators/clinics";
import {
  escapeLikePattern,
  parseJsonBody,
  validationErrorResponse,
} from "@/app/api/_lib/http";
import { toClinicDTO } from "@/app/api/_lib/mappers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = clinicListQuerySchema.safeParse({
    search: sp.get("search") ?? undefined,
    city: sp.get("city") ?? undefined,
    includeInactive: sp.get("includeInactive") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const { search, city, includeInactive } = parsedQuery.data;
  const conditions: SQL[] = [];

  if (!includeInactive) {
    conditions.push(eq(partnerClinics.isActive, true));
  }

  if (city) {
    conditions.push(ilike(partnerClinics.city, escapeLikePattern(city)));
  }

  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`;
    const searchCondition = or(
      ilike(partnerClinics.name, pattern),
      ilike(partnerClinics.city, pattern),
      ilike(partnerClinics.address, pattern),
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const rows = await db
    .select()
    .from(partnerClinics)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(partnerClinics.isActive), asc(partnerClinics.name));

  return NextResponse.json(
    { clinics: rows.map(toClinicDTO) },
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

  const parsed = createClinicSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  const [created] = await db
    .insert(partnerClinics)
    .values({
      name: data.name,
      city: data.city,
      address: data.address ?? null,
      whatsapp: data.whatsapp ?? null,
      financeContact: data.financeContact ?? null,
      defaultRoomFeeCents: data.defaultRoomFeeCents,
      notes: data.notes ?? null,
      isActive: data.isActive ?? true,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "clinic.created",
    entityType: "partner_clinic",
    entityId: created.id,
    metadata: {
      name: created.name,
      city: created.city,
      defaultRoomFeeCents: created.defaultRoomFeeCents,
    },
    req,
  });

  return NextResponse.json({ clinic: toClinicDTO(created) }, { status: 201 });
}
