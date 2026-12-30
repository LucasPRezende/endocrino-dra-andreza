import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock, clearSessionCookieMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn().mockResolvedValue(null),
  clearSessionCookieMock: vi.fn(),
}));

vi.mock("@/lib/security/session", () => ({
  SESSION_COOKIE_NAME: "endocrino_session",
  requireSession: requireSessionMock,
  clearSessionCookie: clearSessionCookieMock,
}));

vi.mock("@/db", () => ({
  db: {},
}));

import { GET as getAuthMe } from "@/app/api/auth/me/route";
import { GET as getDashboardSummary } from "@/app/api/dashboard/summary/route";
import {
  GET as getClinics,
  POST as postClinic,
} from "@/app/api/clinics/route";
import {
  DELETE as deleteClinicById,
  GET as getClinicById,
  PATCH as patchClinicById,
} from "@/app/api/clinics/[id]/route";
import { GET as getTutors, POST as postTutor } from "@/app/api/tutors/route";
import {
  DELETE as deleteTutorById,
  GET as getTutorById,
  PATCH as patchTutorById,
} from "@/app/api/tutors/[id]/route";
import { GET as getPets, POST as postPet } from "@/app/api/pets/route";
import {
  DELETE as deletePetById,
  GET as getPetById,
  PATCH as patchPetById,
} from "@/app/api/pets/[id]/route";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function makeIdContext(id = SAMPLE_ID): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("guards 401 nas API routes protegidas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("GET /api/auth/me retorna 401 e limpa cookie sem sessão", async () => {
    const res = await getAuthMe();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
    expect(clearSessionCookieMock).toHaveBeenCalledWith(res);
  });

  it("GET /api/dashboard/summary retorna 401 sem sessão", async () => {
    const res = await getDashboardSummary();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("/api/clinics GET e POST retornam 401 sem sessão", async () => {
    const getRes = await getClinics(makeRequest("/api/clinics", "GET"));
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toEqual({ error: "Não autenticado" });

    const postRes = await postClinic(
      makeRequest("/api/clinics", "POST", {
        name: "Clínica",
        city: "Volta Redonda",
        defaultRoomFeeCents: 6000,
      }),
    );
    expect(postRes.status).toBe(401);
    expect(await postRes.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/clinics/[id] GET, PATCH e DELETE retornam 401 sem sessão", async () => {
    const getRes = await getClinicById(
      makeRequest(`/api/clinics/${SAMPLE_ID}`, "GET"),
      makeIdContext(),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await patchClinicById(
      makeRequest(`/api/clinics/${SAMPLE_ID}`, "PATCH", { name: "Nova" }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteClinicById(
      makeRequest(`/api/clinics/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });

  it("/api/tutors GET e POST retornam 401 sem sessão", async () => {
    const getRes = await getTutors(makeRequest("/api/tutors", "GET"));
    expect(getRes.status).toBe(401);

    const postRes = await postTutor(
      makeRequest("/api/tutors", "POST", {
        name: "Tutor",
        phone: "24999990000",
      }),
    );
    expect(postRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/tutors/[id] GET, PATCH e DELETE retornam 401 sem sessão", async () => {
    const getRes = await getTutorById(
      makeRequest(`/api/tutors/${SAMPLE_ID}`, "GET"),
      makeIdContext(),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await patchTutorById(
      makeRequest(`/api/tutors/${SAMPLE_ID}`, "PATCH", { name: "Tutor 2" }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteTutorById(
      makeRequest(`/api/tutors/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });

  it("/api/pets GET e POST retornam 401 sem sessão", async () => {
    const getRes = await getPets(makeRequest("/api/pets", "GET"));
    expect(getRes.status).toBe(401);

    const postRes = await postPet(
      makeRequest("/api/pets", "POST", {
        tutorId: SAMPLE_ID,
        name: "Rex",
        species: "dog",
      }),
    );
    expect(postRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/pets/[id] GET, PATCH e DELETE retornam 401 sem sessão", async () => {
    const getRes = await getPetById(
      makeRequest(`/api/pets/${SAMPLE_ID}`, "GET"),
      makeIdContext(),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await patchPetById(
      makeRequest(`/api/pets/${SAMPLE_ID}`, "PATCH", { name: "Rex II" }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deletePetById(
      makeRequest(`/api/pets/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });
});
