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
  GET as getPetDocuments,
  POST as postPetDocument,
} from "@/app/api/pets/[id]/documents/route";
import { GET as getReferralDraft } from "@/app/api/pets/[id]/referral-draft/route";
import {
  DELETE as deleteDocument,
  GET as getDocument,
} from "@/app/api/documents/[docId]/route";
import { GET as getDocumentPdf } from "@/app/api/documents/[docId]/pdf/route";
import { POST as postSignedPdf } from "@/app/api/documents/[docId]/signed-pdf/route";
import { POST as postEntryReceipt } from "@/app/api/finance/entries/[id]/receipt/route";
import { GET as getSettlementPdf } from "@/app/api/finance/settlements/[id]/pdf/route";
import {
  GET as getTemplates,
  POST as postTemplate,
} from "@/app/api/templates/route";
import {
  DELETE as deleteTemplate,
  PATCH as patchTemplate,
} from "@/app/api/templates/[id]/route";
import {
  GET as getSettings,
  PATCH as patchSettings,
} from "@/app/api/settings/route";
import { POST as postTotp } from "@/app/api/auth/totp/route";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

function makeRequest(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("guards 401 nas API routes da Sprint 4", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSessionMock.mockResolvedValue(null);
  });

  it("/api/pets/[id]/documents GET/POST e /api/pets/[id]/referral-draft GET retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };

    const getRes = await getPetDocuments(
      makeRequest(`/api/pets/${SAMPLE_ID}/documents`, "GET"),
      ctx,
    );
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toEqual({ error: "Não autenticado" });

    const postRes = await postPetDocument(
      makeRequest(`/api/pets/${SAMPLE_ID}/documents`, "POST", {
        docType: "rx_simple",
      }),
      ctx,
    );
    expect(postRes.status).toBe(401);

    const draftRes = await getReferralDraft(
      makeRequest(`/api/pets/${SAMPLE_ID}/referral-draft`, "GET"),
      ctx,
    );
    expect(draftRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });

  it("/api/documents/[docId] GET/DELETE, /pdf GET e /signed-pdf POST retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ docId: SAMPLE_ID }) };

    const getRes = await getDocument(
      makeRequest(`/api/documents/${SAMPLE_ID}`, "GET"),
      ctx,
    );
    expect(getRes.status).toBe(401);
    expect(await getRes.json()).toEqual({ error: "Não autenticado" });

    const deleteRes = await deleteDocument(
      makeRequest(`/api/documents/${SAMPLE_ID}`, "DELETE"),
      ctx,
    );
    expect(deleteRes.status).toBe(401);

    const pdfRes = await getDocumentPdf(
      makeRequest(`/api/documents/${SAMPLE_ID}/pdf`, "GET"),
      ctx,
    );
    expect(pdfRes.status).toBe(401);

    const signedRes = await postSignedPdf(
      makeRequest(`/api/documents/${SAMPLE_ID}/signed-pdf`, "POST"),
      ctx,
    );
    expect(signedRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });

  it("/api/finance/entries/[id]/receipt POST e /api/finance/settlements/[id]/pdf GET retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };

    const receiptRes = await postEntryReceipt(
      makeRequest(`/api/finance/entries/${SAMPLE_ID}/receipt`, "POST", {}),
      ctx,
    );
    expect(receiptRes.status).toBe(401);

    const settlementPdfRes = await getSettlementPdf(
      makeRequest(`/api/finance/settlements/${SAMPLE_ID}/pdf`, "GET"),
      ctx,
    );
    expect(settlementPdfRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(2);
  });

  it("/api/templates GET/POST e /api/templates/[id] PATCH/DELETE retornam 401 sem sessão", async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID }) };

    const getRes = await getTemplates(makeRequest("/api/templates", "GET"));
    expect(getRes.status).toBe(401);

    const postRes = await postTemplate(
      makeRequest("/api/templates", "POST", { title: "Template" }),
    );
    expect(postRes.status).toBe(401);

    const patchRes = await patchTemplate(
      makeRequest(`/api/templates/${SAMPLE_ID}`, "PATCH", { title: "Novo" }),
      ctx,
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteTemplate(
      makeRequest(`/api/templates/${SAMPLE_ID}`, "DELETE"),
      ctx,
    );
    expect(deleteRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(4);
  });

  it("/api/settings GET/PATCH e /api/auth/totp POST retornam 401 sem sessão", async () => {
    const getSettingsRes = await getSettings();
    expect(getSettingsRes.status).toBe(401);

    const patchSettingsRes = await patchSettings(
      makeRequest("/api/settings", "PATCH", { vetName: "Andreza" }),
    );
    expect(patchSettingsRes.status).toBe(401);

    const totpRes = await postTotp(
      makeRequest("/api/auth/totp", "POST", { action: "setup" }),
    );
    expect(totpRes.status).toBe(401);
    expect(requireSessionMock).toHaveBeenCalledTimes(3);
  });
});
