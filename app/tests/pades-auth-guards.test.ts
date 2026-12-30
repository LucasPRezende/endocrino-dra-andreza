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
  DELETE as deleteCertificate,
  POST as uploadCertificate,
} from "@/app/api/settings/certificate/route";
import {
  DELETE as deleteQuickPin,
  POST as setQuickPin,
} from "@/app/api/settings/certificate/pin/route";
import { GET as getTermDraft } from "@/app/api/pets/[id]/term-draft/route";
import { POST as signDocumentA1 } from "@/app/api/documents/[docId]/sign-a1/route";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("guards 401 nas API routes de certificado e assinatura A1", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("/api/settings/certificate POST e DELETE retornam 401 sem sessão", async () => {
    const postRes = await uploadCertificate(
      makeRequest("/api/settings/certificate", "POST"),
    );
    expect(postRes.status).toBe(401);
    expect(await postRes.json()).toEqual({ error: "Não autenticado" });

    const deleteRes = await deleteCertificate(
      makeRequest("/api/settings/certificate", "DELETE"),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/documents/[docId]/sign-a1 POST retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ docId: SAMPLE_ID }) };
    const res = await signDocumentA1(
      makeRequest(`/api/documents/${SAMPLE_ID}/sign-a1`, "POST", {
        pin: "123456",
      }),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("/api/settings/certificate/pin POST e DELETE retornam 401 sem sessão", async () => {
    const postRes = await setQuickPin(
      makeRequest("/api/settings/certificate/pin", "POST", {
        pfxPassword: "senha",
        quickPin: "849205",
        confirmQuickPin: "849205",
      }),
    );
    expect(postRes.status).toBe(401);

    const deleteRes = await deleteQuickPin(
      makeRequest("/api/settings/certificate/pin", "DELETE"),
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/pets/[id]/term-draft GET retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };
    const res = await getTermDraft(
      makeRequest(`/api/pets/${SAMPLE_ID}/term-draft`, "GET"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });
});
