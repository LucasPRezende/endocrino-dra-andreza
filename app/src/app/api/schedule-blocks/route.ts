import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq, gte, ilike, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { partnerClinics, scheduleBlocks } from "@/db/schema";
import type { ScheduleBlockDTO } from "@/lib/api-types";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createScheduleBlockSchema,
  scheduleBlockListQuerySchema,
} from "@/lib/validators/schedule";
import {
  escapeLikePattern,
  parseJsonBody,
  validationErrorResponse,
} from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

function toScheduleBlockDTO(
  row: typeof scheduleBlocks.$inferSelect,
  clinicName: string | null,
): ScheduleBlockDTO {
  return {
    id: row.id,
    blockDate: row.blockDate,
    startTime: row.startTime,
    endTime: row.endTime,
    city: row.city,
    locationType: row.locationType,
    clinicId: row.clinicId ?? null,
    clinicName: clinicName ?? null,
    notes: row.notes ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = scheduleBlockListQuerySchema.safeParse({
    date: sp.get("date") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    city: sp.get("city") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const { date, from, to, city } = parsedQuery.data;
  const conditions: SQL[] = [];

  if (date) {
    conditions.push(eq(scheduleBlocks.blockDate, date));
  } else {
    if (from) {
      conditions.push(gte(scheduleBlocks.blockDate, from));
    }
    if (to) {
      conditions.push(lte(scheduleBlocks.blockDate, to));
    }
  }

  if (city) {
    conditions.push(ilike(scheduleBlocks.city, escapeLikePattern(city)));
  }

  const rows = await db
    .select({
      block: scheduleBlocks,
      clinicName: partnerClinics.name,
    })
    .from(scheduleBlocks)
    .leftJoin(partnerClinics, eq(scheduleBlocks.clinicId, partnerClinics.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(scheduleBlocks.blockDate), asc(scheduleBlocks.startTime));

  return NextResponse.json(
    {
      scheduleBlocks: rows.map((r) =>
        toScheduleBlockDTO(r.block, r.clinicName ?? null),
      ),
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

  const parsed = createScheduleBlockSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  let clinicName: string | null = null;
  const effectiveClinicId =
    data.locationType === "clinic" ? (data.clinicId ?? null) : null;

  if (effectiveClinicId) {
    const [clinic] = await db
      .select({ id: partnerClinics.id, name: partnerClinics.name })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, effectiveClinicId))
      .limit(1);

    if (!clinic) {
      return NextResponse.json(
        { error: "Clínica parceira não encontrada." },
        { status: 404 },
      );
    }
    clinicName = clinic.name;
  }

  const [created] = await db
    .insert(scheduleBlocks)
    .values({
      blockDate: data.blockDate,
      startTime: data.startTime,
      endTime: data.endTime,
      city: data.city,
      locationType: data.locationType,
      clinicId: effectiveClinicId,
      notes: data.notes ?? null,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "schedule_block.created",
    entityType: "schedule_block",
    entityId: created.id,
    metadata: {
      blockDate: created.blockDate,
      city: created.city,
      locationType: created.locationType,
      clinicId: created.clinicId,
    },
    req,
  });

  return NextResponse.json(
    { scheduleBlock: toScheduleBlockDTO(created, clinicName) },
    { status: 201 },
  );
}
