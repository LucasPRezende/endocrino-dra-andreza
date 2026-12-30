import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/security/session", () => ({
  requireSession: vi.fn(),
}));

import { requireSession } from "@/lib/security/session";
import { GET as getWhatsappStatus } from "@/app/api/whatsapp/status/route";
import { POST as postWhatsappConnect } from "@/app/api/whatsapp/connect/route";
import { POST as postWhatsappTest } from "@/app/api/whatsapp/test/route";
import { POST as postWhatsappSend } from "@/app/api/whatsapp/send/route";
import { GET as getWhatsappMessages } from "@/app/api/whatsapp/messages/route";
import { POST as postWhatsappApprove } from "@/app/api/whatsapp/messages/[id]/approve/route";
import { POST as postWhatsappCancel } from "@/app/api/whatsapp/messages/[id]/cancel/route";
import { POST as postWhatsappRetry } from "@/app/api/whatsapp/messages/[id]/retry/route";
import { POST as postWhatsappRunQueue } from "@/app/api/whatsapp/run-queue/route";
import { POST as postWhatsappCron } from "@/app/api/whatsapp/cron/route";

import {
  DEFAULT_WA_AUTOMATION_CONFIG,
  buildAppointmentReminderDedupeKey,
  buildReturnReminderDedupeKey,
  isReturnDateEligibleForAutomation,
  isWithinAllowedSendWindow,
  mergeWaAutomationConfig,
  normalizeBrazilPhoneForEvolution,
  sanitizePdfFilename,
} from "@/lib/whatsapp/automation-domain";
import { createEvolutionClient } from "@/lib/whatsapp/evolution-client";
import {
  sendWhatsappSchema,
  waAutomationConfigSchema,
} from "@/lib/validators/whatsapp";
import { createTutorSchema } from "@/lib/validators/tutors";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";

describe("WhatsApp Automation — Guards de Autenticação & Cron", () => {
  const originalCronSecret = process.env.WHATSAPP_CRON_SECRET;

  beforeEach(() => {
    vi.mocked(requireSession).mockResolvedValue(null);
  });

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.WHATSAPP_CRON_SECRET;
    } else {
      process.env.WHATSAPP_CRON_SECRET = originalCronSecret;
    }
    vi.restoreAllMocks();
  });

  it("retorna 401 sem sessão em todas as rotas de usuário", async () => {
    const req = new NextRequest("http://localhost:3000/api/whatsapp/status");
    const postReq = new NextRequest("http://localhost:3000/api/whatsapp/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const ctx = { params: Promise.resolve({ id: SAMPLE_UUID }) };

    const responses = await Promise.all([
      getWhatsappStatus(),
      postWhatsappConnect(postReq),
      postWhatsappTest(postReq),
      postWhatsappSend(postReq),
      getWhatsappMessages(req),
      postWhatsappApprove(postReq, ctx),
      postWhatsappCancel(postReq, ctx),
      postWhatsappRetry(postReq, ctx),
      postWhatsappRunQueue(postReq),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it("POST /api/whatsapp/cron retorna 503 sem segredo configurado e 401 com token inválido", async () => {
    delete process.env.WHATSAPP_CRON_SECRET;
    const reqMissing = new NextRequest(
      "http://localhost:3000/api/whatsapp/cron",
      { method: "POST" },
    );
    expect((await postWhatsappCron(reqMissing)).status).toBe(503);

    process.env.WHATSAPP_CRON_SECRET = "super-secret-cron-token-12345";
    const reqNoAuth = new NextRequest(
      "http://localhost:3000/api/whatsapp/cron",
      { method: "POST" },
    );
    expect((await postWhatsappCron(reqNoAuth)).status).toBe(401);

    const reqWrongAuth = new NextRequest(
      "http://localhost:3000/api/whatsapp/cron",
      {
        method: "POST",
        headers: { authorization: "Bearer wrong-token" },
      },
    );
    expect((await postWhatsappCron(reqWrongAuth)).status).toBe(401);
  });
});

describe("WhatsApp Automation — Regras de Domínio", () => {
  it("normaliza telefones brasileiros e rejeita placeholders/inválidos", () => {
    expect(normalizeBrazilPhoneForEvolution("(24) 99988-7766")).toBe(
      "5524999887766",
    );
    expect(normalizeBrazilPhoneForEvolution("024999887766")).toBe(
      "5524999887766",
    );
    expect(normalizeBrazilPhoneForEvolution("+55 24 3344-5566")).toBe(
      "552433445566",
    );
    expect(normalizeBrazilPhoneForEvolution("Não informado")).toBeNull();
    expect(normalizeBrazilPhoneForEvolution("sem telefone")).toBeNull();
    expect(normalizeBrazilPhoneForEvolution("12345")).toBeNull();
    expect(normalizeBrazilPhoneForEvolution("99999999999")).toBeNull();
    expect(normalizeBrazilPhoneForEvolution("")).toBeNull();
  });

  it("respeita janela segura (08h-20h BRT) e pausa de domingo", () => {
    const config = DEFAULT_WA_AUTOMATION_CONFIG;

    // 2026-12-30 (quarta) 10:00 BRT = 13:00 UTC
    expect(
      isWithinAllowedSendWindow(config, new Date("2026-12-30T13:00:00Z"))
        .allowed,
    ).toBe(true);

    // 2026-12-30 07:30 BRT = 10:30 UTC (antes das 08h)
    expect(
      isWithinAllowedSendWindow(config, new Date("2026-12-30T10:30:00Z"))
        .allowed,
    ).toBe(false);

    // 2026-12-30 20:00 BRT = 23:00 UTC (limite atingido)
    expect(
      isWithinAllowedSendWindow(config, new Date("2026-12-30T23:00:00Z"))
        .allowed,
    ).toBe(false);

    // 2026-12-27 (domingo) 10:00 BRT = 13:00 UTC
    expect(
      isWithinAllowedSendWindow(config, new Date("2026-12-27T13:00:00Z"))
        .allowed,
    ).toBe(false);

    expect(
      isWithinAllowedSendWindow(
        { ...config, sendOnSundays: true },
        new Date("2026-12-27T13:00:00Z"),
      ).allowed,
    ).toBe(true);
  });

  it("aplica trava de histórico nos retornos (nunca enfileira atrasados antigos)", () => {
    expect(
      isReturnDateEligibleForAutomation("2026-12-29", "2026-12-30", 7),
    ).toBe(false);
    expect(
      isReturnDateEligibleForAutomation("2025-01-10", "2026-12-30", 7),
    ).toBe(false);
    expect(
      isReturnDateEligibleForAutomation("2026-12-30", "2026-12-30", 7),
    ).toBe(true);
    expect(
      isReturnDateEligibleForAutomation("2027-01-06", "2026-12-30", 7),
    ).toBe(true);
    expect(
      isReturnDateEligibleForAutomation("2027-01-07", "2026-12-30", 7),
    ).toBe(false);
  });

  it("gera chaves de deduplicação determinísticas e nomes de PDF seguros", () => {
    expect(buildAppointmentReminderDedupeKey(SAMPLE_UUID, "2026-12-31")).toBe(
      `appt_d1:${SAMPLE_UUID}:2026-12-31`,
    );
    expect(buildReturnReminderDedupeKey(SAMPLE_UUID, "2027-01-05")).toBe(
      `ret_due:${SAMPLE_UUID}:2027-01-05`,
    );
    expect(sanitizePdfFilename("EXT-2026-0001 Clínica São José.pdf")).toBe(
      "EXT-2026-0001-Clinica-Sao-Jose.pdf",
    );
    expect(mergeWaAutomationConfig({ quietHoursEnd: 22, quietHoursStart: 8 }))
      .toMatchObject({
        quietHoursEnd: 8,
        quietHoursStart: 20,
      });
  });
});

describe("Evolution API v2.4.0-rc2 Client", () => {
  const testConfig = {
    baseUrl: "https://evo.example.com",
    apiKey: "secret-evo-key-99999",
    instanceName: "andreza_vet",
    cronSecret: "cron-secret",
    isConfigured: true,
  };

  it("consulta connectionState e mascara segredos em caso de erro", async () => {
    const mockFetchOk = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ instance: { instanceName: "andreza_vet", state: "open" } }),
        { status: 200 },
      ),
    );
    const clientOk = createEvolutionClient({
      config: testConfig,
      fetchImpl: mockFetchOk,
    });
    const status = await clientOk.getConnectionState();
    expect(status.connected).toBe(true);
    expect(status.state).toBe("open");
    expect(mockFetchOk).toHaveBeenCalledWith(
      "https://evo.example.com/instance/connectionState/andreza_vet",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ apikey: "secret-evo-key-99999" }),
      }),
    );

    const mockFetchErr = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: "Unauthorized for secret-evo-key-99999 at https://evo.example.com",
        }),
        { status: 401 },
      ),
    );
    const clientErr = createEvolutionClient({
      config: testConfig,
      fetchImpl: mockFetchErr,
    });
    const errStatus = await clientErr.getConnectionState();
    expect(errStatus.connected).toBe(false);
    expect(errStatus.error).not.toContain("secret-evo-key-99999");
    expect(errStatus.error).not.toContain("https://evo.example.com");
  });

  it("normaliza base64 de QR Code em connectInstanceQr", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ base64: "iVBORw0KGgo=", pairingCode: "1234-5678" }),
        { status: 200 },
      ),
    );
    const client = createEvolutionClient({
      config: testConfig,
      fetchImpl: mockFetch,
    });
    const qr = await client.connectInstanceQr();
    expect(qr.alreadyConnected).toBe(false);
    expect(qr.qrBase64).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(qr.pairingCode).toBe("1234-5678");
  });

  it("sendTextMessage envia payload esperado para v2.4", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          key: { id: "MSG-123", remoteJid: "5524999887766@s.whatsapp.net" },
        }),
        { status: 201 },
      ),
    );
    const client = createEvolutionClient({
      config: testConfig,
      fetchImpl: mockFetch,
    });
    const res = await client.sendTextMessage({
      phone: "(24) 99988-7766",
      text: "Olá!",
    });

    expect(res).toEqual({
      ok: true,
      providerMessageId: "MSG-123",
      providerRemoteJid: "5524999887766@s.whatsapp.net",
    });

    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(
      "https://evo.example.com/message/sendText/andreza_vet",
    );
    expect(JSON.parse(String(calledInit.body))).toEqual({
      number: "5524999887766",
      text: "Olá!",
      linkPreview: false,
    });
  });

  it("sendPdfDocument envia Base64 puro sem prefixo data: em sendMedia", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\nhello", "utf8");
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          key: { id: "PDF-456", remoteJid: "5524999887766@s.whatsapp.net" },
        }),
        { status: 201 },
      ),
    );
    const client = createEvolutionClient({
      config: testConfig,
      fetchImpl: mockFetch,
    });
    const res = await client.sendPdfDocument({
      phone: "(24) 99988-7766",
      caption: "Segue receita",
      fileName: "RX-2026-0001-assinado.pdf",
      pdfBuffer,
    });

    expect(res.ok).toBe(true);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(
      "https://evo.example.com/message/sendMedia/andreza_vet",
    );
    const parsedBody = JSON.parse(String(calledInit.body)) as Record<
      string,
      unknown
    >;
    expect(parsedBody.mediatype).toBe("document");
    expect(parsedBody.mimetype).toBe("application/pdf");
    expect(parsedBody.fileName).toBe("RX-2026-0001-assinado.pdf");
    expect(parsedBody.caption).toBe("Segue receita");
    expect(parsedBody.media).toBe(pdfBuffer.toString("base64"));
    expect(String(parsedBody.media)).not.toContain("data:");
  });
});

describe("WhatsApp Automation — Validators Zod", () => {
  it("rejeita janela segura invertida e valida payloads discriminados", () => {
    expect(
      waAutomationConfigSchema.safeParse({
        ...DEFAULT_WA_AUTOMATION_CONFIG,
        quietHoursEnd: 20,
        quietHoursStart: 8,
      }).success,
    ).toBe(false);

    expect(
      waAutomationConfigSchema.safeParse(DEFAULT_WA_AUTOMATION_CONFIG).success,
    ).toBe(true);

    expect(
      sendWhatsappSchema.safeParse({
        type: "document_pdf",
        documentId: SAMPLE_UUID,
        recipientTarget: "clinic",
      }).success,
    ).toBe(true);

    expect(
      createTutorSchema.safeParse({
        name: "Maria Teste",
        phone: "(24) 99988-7766",
        waOptOut: true,
      }).success,
    ).toBe(true);
  });
});
