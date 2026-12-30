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

import {
  GET as getClinicalNotes,
  POST as postClinicalNote,
} from "@/app/api/pets/[id]/clinical-notes/route";
import {
  GET as getPetLabReports,
  POST as postPetLabReport,
} from "@/app/api/pets/[id]/lab-reports/route";
import { POST as extractLabReport } from "@/app/api/lab-reports/[reportId]/extract/route";
import { POST as verifyLabReport } from "@/app/api/lab-reports/[reportId]/verify/route";
import { GET as getLabReportFile } from "@/app/api/lab-reports/[reportId]/file/route";
import { DELETE as deleteLabReport } from "@/app/api/lab-reports/[reportId]/route";
import {
  GET as getPetMarkers,
  POST as postPetMarkers,
} from "@/app/api/pets/[id]/markers/route";
import { DELETE as deleteMarker } from "@/app/api/markers/[markerId]/route";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("guards 401 nas API routes clínicas da Sprint 3", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("/api/pets/[id]/clinical-notes GET e POST retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };

    const getRes = await getClinicalNotes(
      makeRequest(`/api/pets/${SAMPLE_ID}/clinical-notes`, "GET"),
      ctx,
    );
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toEqual({ error: "Não autenticado" });

    const postRes = await postClinicalNote(
      makeRequest(`/api/pets/${SAMPLE_ID}/clinical-notes`, "POST", {
        appointmentId: SAMPLE_ID,
      }),
      ctx,
    );
    expect(postRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/pets/[id]/lab-reports GET e POST retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };

    const getRes = await getPetLabReports(
      makeRequest(`/api/pets/${SAMPLE_ID}/lab-reports`, "GET"),
      ctx,
    );
    expect(getRes.status).toBe(401);

    const postRes = await postPetLabReport(
      makeRequest(`/api/pets/${SAMPLE_ID}/lab-reports`, "POST", {
        labName: "VetLab",
      }),
      ctx,
    );
    expect(postRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/lab-reports/[reportId] extract, verify, file e DELETE retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ reportId: SAMPLE_ID }) };

    const extractRes = await extractLabReport(
      makeRequest(`/api/lab-reports/${SAMPLE_ID}/extract`, "POST"),
      ctx,
    );
    expect(extractRes.status).toBe(401);

    const verifyRes = await verifyLabReport(
      makeRequest(`/api/lab-reports/${SAMPLE_ID}/verify`, "POST", {
        markers: [],
      }),
      ctx,
    );
    expect(verifyRes.status).toBe(401);

    const fileRes = await getLabReportFile(
      makeRequest(`/api/lab-reports/${SAMPLE_ID}/file`, "GET"),
      ctx,
    );
    expect(fileRes.status).toBe(401);

    const deleteRes = await deleteLabReport(
      makeRequest(`/api/lab-reports/${SAMPLE_ID}`, "DELETE"),
      ctx,
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });

  it("/api/pets/[id]/markers GET, POST e /api/markers/[markerId] DELETE retornam 401 sem sessão", async () => {
    const petCtx = { params: Promise.resolve({ id: SAMPLE_ID }) };
    const markerCtx = { params: Promise.resolve({ markerId: SAMPLE_ID }) };

    const getRes = await getPetMarkers(
      makeRequest(`/api/pets/${SAMPLE_ID}/markers`, "GET"),
      petCtx,
    );
    expect(getRes.status).toBe(401);

    const postRes = await postPetMarkers(
      makeRequest(`/api/pets/${SAMPLE_ID}/markers`, "POST", {
        markers: [
          {
            markerCode: "GLUCOSE",
            valueNumeric: 180,
            measuredAt: "2026-05-14T10:00",
          },
        ],
      }),
      petCtx,
    );
    expect(postRes.status).toBe(401);

    const deleteRes = await deleteMarker(
      makeRequest(`/api/markers/${SAMPLE_ID}`, "DELETE"),
      markerCtx,
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });
});
