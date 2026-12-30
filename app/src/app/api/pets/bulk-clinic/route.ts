import { NextResponse, type NextRequest } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appointments, partnerClinics, pets } from "@/db/schema";
import { recordAuditLog } from "@/lib/security/audit";
import { unauthorizedResponse } from "@/lib/security/request";
import { requireSession } from "@/lib/security/session";
import { bulkAssignClinicSchema } from "@/lib/validators/pets";
import { parseJsonBody, validationErrorResponse } from "@/app/api/_lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await requireSession();
  if (!session) {
    return unauthorizedResponse();
  }

  const bodyResult = await parseJsonBody(req);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsed = bulkAssignClinicSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const data = parsed.data;
  const uniquePetIds = Array.from(new Set(data.petIds));
  const targetClinicId = data.referringClinicId ?? null;

  let referringClinicName: string | null = null;
  if (targetClinicId !== null) {
    const [existingClinic] = await db
      .select({ id: partnerClinics.id, name: partnerClinics.name })
      .from(partnerClinics)
      .where(eq(partnerClinics.id, targetClinicId))
      .limit(1);

    if (!existingClinic) {
      return NextResponse.json(
        { error: "Clínica parceira não encontrada." },
        { status: 404 },
      );
    }
    referringClinicName = existingClinic.name;
  }

  const { updatedPetsCount, updatedAppointmentsCount } = await db.transaction(
    async (tx) => {
      const updatedPets = await tx
        .update(pets)
        .set({ referringClinicId: targetClinicId })
        .where(inArray(pets.id, uniquePetIds))
        .returning({ id: pets.id });

      let apptsUpdated = 0;
      if (
        data.syncPastUnassignedAppointments &&
        targetClinicId !== null &&
        updatedPets.length > 0
      ) {
        const updatedPetIds = updatedPets.map((row) => row.id);
        const updatedAppointments = await tx
          .update(appointments)
          .set({ clinicId: targetClinicId })
          .where(
            and(
              inArray(appointments.petId, updatedPetIds),
              eq(appointments.locationType, "clinic"),
              isNull(appointments.clinicId),
            ),
          )
          .returning({ id: appointments.id });
        apptsUpdated = updatedAppointments.length;
      }

      return {
        updatedPetsCount: updatedPets.length,
        updatedAppointmentsCount: apptsUpdated,
      };
    },
  );

  await recordAuditLog({
    userId: session.user.id,
    action: "pets.bulk_assign_clinic",
    entityType: "partner_clinic",
    entityId: targetClinicId ?? "unassigned",
    metadata: {
      updatedPetsCount,
      updatedAppointmentsCount,
      syncPastUnassignedAppointments: data.syncPastUnassignedAppointments,
    },
    req,
  });

  return NextResponse.json(
    {
      updatedPetsCount,
      updatedAppointmentsCount,
      referringClinicId: targetClinicId,
      referringClinicName,
    },
    { status: 200 },
  );
}
