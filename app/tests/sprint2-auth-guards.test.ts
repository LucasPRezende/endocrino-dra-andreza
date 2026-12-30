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
  GET as getScheduleBlocks,
  POST as postScheduleBlock,
} from "@/app/api/schedule-blocks/route";
import { DELETE as deleteScheduleBlockById } from "@/app/api/schedule-blocks/[id]/route";
import {
  GET as getAppointments,
  POST as postAppointment,
} from "@/app/api/appointments/route";
import {
  DELETE as deleteAppointmentById,
  GET as getAppointmentById,
  PATCH as patchAppointmentById,
} from "@/app/api/appointments/[id]/route";
import { POST as completeAppointment } from "@/app/api/appointments/[id]/complete/route";
import { GET as getDueReturns } from "@/app/api/returns/due/route";
import {
  GET as getFinanceEntries,
  POST as postFinanceEntry,
} from "@/app/api/finance/entries/route";
import {
  DELETE as deleteFinanceEntryById,
  PATCH as patchFinanceEntryById,
} from "@/app/api/finance/entries/[id]/route";
import {
  GET as getSettlements,
  POST as postSettlement,
} from "@/app/api/finance/settlements/route";
import { PATCH as patchSettlementById } from "@/app/api/finance/settlements/[id]/route";
import { GET as getSettlementStatement } from "@/app/api/finance/settlements/[id]/statement/route";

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

describe("guards 401 nas API routes da Sprint 2", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("/api/schedule-blocks GET e POST e /api/schedule-blocks/[id] DELETE retornam 401 sem sessão", async () => {
    const getRes = await getScheduleBlocks(
      makeRequest("/api/schedule-blocks", "GET"),
    );
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toEqual({ error: "Não autenticado" });

    const postRes = await postScheduleBlock(
      makeRequest("/api/schedule-blocks", "POST", {
        blockDate: "2026-05-20",
        startTime: "08:00",
        endTime: "12:00",
        city: "Volta Redonda",
        locationType: "home",
      }),
    );
    expect(postRes.status).toBe(401);

    const deleteRes = await deleteScheduleBlockById(
      makeRequest(`/api/schedule-blocks/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });

  it("/api/appointments GET e POST retornam 401 sem sessão", async () => {
    const getRes = await getAppointments(makeRequest("/api/appointments", "GET"));
    expect(getRes.status).toBe(401);

    const postRes = await postAppointment(
      makeRequest("/api/appointments", "POST", {
        petId: SAMPLE_ID,
        locationType: "home",
        city: "Volta Redonda",
        scheduledAt: "2026-05-20T14:00:00-03:00",
        visitType: "first_consult",
      }),
    );
    expect(postRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/appointments/[id] GET, PATCH, DELETE e /complete POST retornam 401 sem sessão", async () => {
    const getRes = await getAppointmentById(
      makeRequest(`/api/appointments/${SAMPLE_ID}`, "GET"),
      makeIdContext(),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await patchAppointmentById(
      makeRequest(`/api/appointments/${SAMPLE_ID}`, "PATCH", {
        status: "confirmed",
      }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteAppointmentById(
      makeRequest(`/api/appointments/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);

    const completeRes = await completeAppointment(
      makeRequest(`/api/appointments/${SAMPLE_ID}/complete`, "POST", {
        consultAmountCents: 35000,
        paymentStatus: "paid",
      }),
      makeIdContext(),
    );
    expect(completeRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });

  it("/api/returns/due GET retorna 401 sem sessão", async () => {
    const res = await getDueReturns(makeRequest("/api/returns/due", "GET"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("/api/finance/entries GET, POST e /api/finance/entries/[id] PATCH, DELETE retornam 401 sem sessão", async () => {
    const getRes = await getFinanceEntries(
      makeRequest("/api/finance/entries", "GET"),
    );
    expect(getRes.status).toBe(401);

    const postRes = await postFinanceEntry(
      makeRequest("/api/finance/entries", "POST", {
        direction: "expense",
        category: "fuel",
        description: "Combustível",
        amountCents: 5000,
        competenceDate: "2026-05-15",
      }),
    );
    expect(postRes.status).toBe(401);

    const patchRes = await patchFinanceEntryById(
      makeRequest(`/api/finance/entries/${SAMPLE_ID}`, "PATCH", {
        status: "paid",
      }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteFinanceEntryById(
      makeRequest(`/api/finance/entries/${SAMPLE_ID}`, "DELETE"),
      makeIdContext(),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });

  it("/api/finance/settlements GET, POST, /[id] PATCH e /[id]/statement GET retornam 401 sem sessão", async () => {
    const getRes = await getSettlements(
      makeRequest("/api/finance/settlements", "GET"),
    );
    expect(getRes.status).toBe(401);

    const postRes = await postSettlement(
      makeRequest("/api/finance/settlements", "POST", {
        clinicId: SAMPLE_ID,
        periodYm: "2026-05",
      }),
    );
    expect(postRes.status).toBe(401);

    const patchRes = await patchSettlementById(
      makeRequest(`/api/finance/settlements/${SAMPLE_ID}`, "PATCH", {
        status: "sent",
      }),
      makeIdContext(),
    );
    expect(patchRes.status).toBe(401);

    const statementRes = await getSettlementStatement(
      makeRequest(`/api/finance/settlements/${SAMPLE_ID}/statement`, "GET"),
      makeIdContext(),
    );
    expect(statementRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });
});
