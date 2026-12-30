import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  financialEntries,
  partnerClinics,
} from "@/db/schema";
import {
  calculateDreSummary,
  getBrasiliaMonthRange,
  getCurrentBrasiliaYm,
} from "@/lib/finance-rules";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import {
  createFinancialEntrySchema,
  financeEntriesQuerySchema,
} from "@/lib/validators/finance";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";
import { toFinancialEntryDTO } from "../_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const sp = req.nextUrl.searchParams;
  const parsedQuery = financeEntriesQuerySchema.safeParse({
    month: sp.get("month") ?? undefined,
    direction: sp.get("direction") ?? undefined,
    category: sp.get("category") ?? undefined,
    status: sp.get("status") ?? undefined,
    clinicId: sp.get("clinicId") ?? undefined,
  });

  if (!parsedQuery.success) {
    return validationErrorResponse(parsedQuery.error);
  }

  const query = parsedQuery.data;
  const periodYm = query.month ?? getCurrentBrasiliaYm();
  const { startYmd, endYmd } = getBrasiliaMonthRange(periodYm);

  const monthBaseConditions: SQL[] = [
    gte(financialEntries.competenceDate, startYmd),
    lte(financialEntries.competenceDate, endYmd),
  ];
  if (query.clinicId) {
    monthBaseConditions.push(eq(financialEntries.clinicId, query.clinicId));
  }

  const filteredConditions: SQL[] = [...monthBaseConditions];
  if (query.direction) {
    filteredConditions.push(eq(financialEntries.direction, query.direction));
  }
  if (query.category) {
    filteredConditions.push(eq(financialEntries.category, query.category));
  }
  if (query.status) {
    filteredConditions.push(eq(financialEntries.status, query.status));
  }

  const [monthEntriesForDre, filteredRows] = await Promise.all([
    db
      .select({
        direction: financialEntries.direction,
        category: financialEntries.category,
        amountCents: financialEntries.amountCents,
        status: financialEntries.status,
      })
      .from(financialEntries)
      .where(and(...monthBaseConditions)),
    db
      .select({
        entry: financialEntries,
        clinicName: partnerClinics.name,
      })
      .from(financialEntries)
      .leftJoin(partnerClinics, eq(financialEntries.clinicId, partnerClinics.id))
      .where(and(...filteredConditions))
      .orderBy(
        desc(financialEntries.competenceDate),
        desc(financialEntries.createdAt),
      ),
  ]);

  const dre = calculateDreSummary(periodYm, monthEntriesForDre);

  return NextResponse.json(
    {
      periodYm,
      entries: filteredRows.map((r) =>
        toFinancialEntryDTO(r.entry, r.clinicName ?? null),
      ),
      dre,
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

  const parsed = createFinancialEntrySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  let clinicName: string | null = null;

  if (data.clinicId) {
    const [clinic] = await db
      .select({ id: partnerClinics.id, name: partnerClinics.name })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, data.clinicId))
      .limit(1);

    if (!clinic) {
      return NextResponse.json(
        { error: "Clínica parceira não encontrada." },
        { status: 404 },
      );
    }
    clinicName = clinic.name;
  }

  if (data.appointmentId) {
    const [appt] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(eq(appointments.id, data.appointmentId))
      .limit(1);

    if (!appt) {
      return NextResponse.json(
        { error: "Agendamento vinculado não encontrado." },
        { status: 404 },
      );
    }
  }

  const paidAtValue =
    data.status === "paid"
      ? data.paidAt
        ? new Date(data.paidAt)
        : new Date()
      : null;

  const [created] = await db
    .insert(financialEntries)
    .values({
      appointmentId: data.appointmentId ?? null,
      clinicId: data.clinicId ?? null,
      direction: data.direction,
      category: data.category,
      description: data.description,
      amountCents: data.amountCents,
      status: data.status,
      competenceDate: data.competenceDate,
      dueDate: data.dueDate ?? null,
      paidAt: paidAtValue,
      paymentMethod: data.paymentMethod ?? null,
    })
    .returning();

  await recordAuditLog({
    userId: session.user.id,
    action: "finance_entry.created",
    entityType: "financial_entry",
    entityId: created.id,
    metadata: {
      direction: created.direction,
      category: created.category,
      amountCents: created.amountCents,
      status: created.status,
      competenceDate: created.competenceDate,
    },
    req,
  });

  return NextResponse.json(
    { entry: toFinancialEntryDTO(created, clinicName) },
    { status: 201 },
  );
}
