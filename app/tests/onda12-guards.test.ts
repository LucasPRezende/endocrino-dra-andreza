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

import { GET as globalSearch } from "@/app/api/search/route";
import {
  GET as listGuidanceBlocks,
  POST as createGuidanceBlock,
} from "@/app/api/guidance-blocks/route";
import {
  DELETE as deleteGuidanceBlock,
  PATCH as updateGuidanceBlock,
} from "@/app/api/guidance-blocks/[id]/route";

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("guards 401 nas API routes da Onda 1 + Onda 2 (busca global e blocos de orientação)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("GET /api/search?q=mel retorna 401 sem sessão", async () => {
    const res = await globalSearch(makeRequest("/api/search?q=mel", "GET"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("GET /api/guidance-blocks retorna 401 sem sessão", async () => {
    const res = await listGuidanceBlocks(
      makeRequest("/api/guidance-blocks", "GET"),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("POST /api/guidance-blocks retorna 401 sem sessão", async () => {
    const res = await createGuidanceBlock(
      makeRequest("/api/guidance-blocks", "POST", {
        title: "Bloco Teste",
        bodyText: "Conteúdo de orientação clínica.",
      }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("PATCH /api/guidance-blocks/[id] retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await updateGuidanceBlock(
      makeRequest(`/api/guidance-blocks/${ZERO_UUID}`, "PATCH", {
        title: "Bloco Atualizado",
      }),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });

  it("DELETE /api/guidance-blocks/[id] retorna 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: ZERO_UUID }) };
    const res = await deleteGuidanceBlock(
      makeRequest(`/api/guidance-blocks/${ZERO_UUID}`, "DELETE"),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Não autenticado" });
    expect(requireSessionMock).toHaveBeenCalledTimes(1);
  });
});
