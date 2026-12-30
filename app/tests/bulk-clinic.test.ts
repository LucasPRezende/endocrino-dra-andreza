import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/security/session", () => ({
  SESSION_COOKIE_NAME: "endocrino_session",
  requireSession: requireSessionMock,
}));

vi.mock("@/db", () => ({
  db: {},
}));

import { POST as bulkAssignClinic } from "@/app/api/pets/bulk-clinic/route";
import {
  bulkAssignClinicSchema,
  petListQuerySchema,
  updatePetSchema,
} from "@/lib/validators/pets";

const PET_ID_1 = "11111111-1111-4111-8111-111111111111";
const PET_ID_2 = "22222222-2222-4222-8222-222222222222";
const CLINIC_ID = "33333333-3333-4333-8333-333333333333";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("vínculo rápido e em lote de clínicas parceiras", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("POST /api/pets/bulk-clinic retorna 401 sem sessão", async () => {
    const res = await bulkAssignClinic(
      makeRequest("/api/pets/bulk-clinic", "POST", {
        petIds: [PET_ID_1],
        referringClinicId: CLINIC_ID,
      }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  describe("bulkAssignClinicSchema", () => {
    it("aceita lote válido com clínica e syncPastUnassignedAppointments", () => {
      const parsed = bulkAssignClinicSchema.safeParse({
        petIds: [PET_ID_1, PET_ID_2],
        referringClinicId: CLINIC_ID,
        syncPastUnassignedAppointments: true,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.petIds).toEqual([PET_ID_1, PET_ID_2]);
        expect(parsed.data.referringClinicId).toBe(CLINIC_ID);
        expect(parsed.data.syncPastUnassignedAppointments).toBe(true);
      }
    });

    it("aceita referringClinicId nulo para desvincular e usa default false no sync", () => {
      const parsed = bulkAssignClinicSchema.safeParse({
        petIds: [PET_ID_1],
        referringClinicId: null,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.referringClinicId).toBeNull();
        expect(parsed.data.syncPastUnassignedAppointments).toBe(false);
      }
    });

    it("rejeita lista vazia, UUID inválido ou mais de 200 pacientes", () => {
      expect(
        bulkAssignClinicSchema.safeParse({
          petIds: [],
          referringClinicId: CLINIC_ID,
        }).success,
      ).toBe(false);

      expect(
        bulkAssignClinicSchema.safeParse({
          petIds: ["not-a-uuid"],
          referringClinicId: CLINIC_ID,
        }).success,
      ).toBe(false);

      const tooMany = Array.from({ length: 201 }, () => PET_ID_1);
      expect(
        bulkAssignClinicSchema.safeParse({
          petIds: tooMany,
          referringClinicId: CLINIC_ID,
        }).success,
      ).toBe(false);
    });
  });

  describe("petListQuerySchema (clinicId)", () => {
    it("aceita undefined, 'unassigned' e UUID válido", () => {
      expect(petListQuerySchema.safeParse({}).success).toBe(true);
      expect(
        petListQuerySchema.safeParse({ clinicId: "unassigned" }).success,
      ).toBe(true);
      expect(petListQuerySchema.safeParse({ clinicId: CLINIC_ID }).success).toBe(
        true,
      );
    });

    it("rejeita clinicId inválido", () => {
      expect(petListQuerySchema.safeParse({ clinicId: "abc" }).success).toBe(
        false,
      );
    });
  });

  describe("updatePetSchema (syncPastUnassignedAppointments)", () => {
    it("aceita referringClinicId acompanhado de syncPastUnassignedAppointments", () => {
      const parsed = updatePetSchema.safeParse({
        referringClinicId: CLINIC_ID,
        syncPastUnassignedAppointments: true,
      });
      expect(parsed.success).toBe(true);
    });

    it("rejeita syncPastUnassignedAppointments enviado isoladamente", () => {
      const parsed = updatePetSchema.safeParse({
        syncPastUnassignedAppointments: true,
      });
      expect(parsed.success).toBe(false);
    });
  });
});
