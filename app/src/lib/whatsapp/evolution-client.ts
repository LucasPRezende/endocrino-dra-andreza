import type {
  WhatsappConnectionStatusDTO,
  WhatsappConnectQrDTO,
} from "@/lib/api-types";
import { type EvolutionEnvConfig, getEvolutionConfig } from "@/lib/env";
import {
  normalizeBrazilPhoneForEvolution,
  sanitizePdfFilename,
} from "@/lib/whatsapp/automation-domain";

export interface EvolutionSendResult {
  ok: boolean;
  providerMessageId: string | null;
  providerRemoteJid: string | null;
  error?: string;
}

export interface EvolutionClientOptions {
  config?: EvolutionEnvConfig;
  fetchImpl?: typeof fetch;
}

export interface EvolutionClient {
  getConnectionState: () => Promise<WhatsappConnectionStatusDTO>;
  connectInstanceQr: () => Promise<WhatsappConnectQrDTO>;
  sendTextMessage: (input: {
    phone: string;
    text: string;
  }) => Promise<EvolutionSendResult>;
  sendPdfDocument: (input: {
    phone: string;
    caption?: string;
    fileName: string;
    pdfBuffer: Buffer;
  }) => Promise<EvolutionSendResult>;
}

function sanitizeErrorMessage(
  rawMessage: string,
  config: EvolutionEnvConfig,
): string {
  let message = rawMessage.trim() || "Erro desconhecido na Evolution API.";
  if (config.apiKey && config.apiKey.length >= 4) {
    message = message.split(config.apiKey).join("[redacted]");
  }
  if (config.baseUrl && config.baseUrl.length >= 8) {
    message = message.split(config.baseUrl).join("[evolution]");
  }
  return message.slice(0, 280);
}

function extractApiErrorDetail(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const record = payload as Record<string, unknown>;

  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  if (Array.isArray(record.message) && record.message.length > 0) {
    const first = record.message.find((item) => typeof item === "string");
    if (typeof first === "string" && first.trim()) {
      return first;
    }
  }
  if (typeof record.error === "string" && record.error.trim()) {
    return record.error;
  }
  const responseObj =
    record.response && typeof record.response === "object"
      ? (record.response as Record<string, unknown>)
      : null;
  if (responseObj) {
    if (typeof responseObj.message === "string" && responseObj.message.trim()) {
      return responseObj.message;
    }
    if (
      Array.isArray(responseObj.message) &&
      typeof responseObj.message[0] === "string"
    ) {
      return responseObj.message[0];
    }
  }
  return fallback;
}

function normalizeState(
  raw: unknown,
): "open" | "connecting" | "close" | "unknown" {
  if (typeof raw !== "string") return "unknown";
  const lower = raw.trim().toLowerCase();
  if (lower === "open" || lower === "connected") return "open";
  if (lower === "connecting") return "connecting";
  if (lower === "close" || lower === "closed" || lower === "disconnected") {
    return "close";
  }
  return "unknown";
}

function normalizeQrDataUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) {
    return trimmed;
  }
  return `data:image/png;base64,${trimmed}`;
}

export function createEvolutionClient(
  options: EvolutionClientOptions = {},
): EvolutionClient {
  const resolveConfig = () => options.config ?? getEvolutionConfig();
  const getFetch = () => options.fetchImpl ?? fetch;

  async function safeJson(res: Response): Promise<unknown> {
    const text = await res.text().catch(() => "");
    if (!text.trim()) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { raw: text.slice(0, 200) };
    }
  }

  return {
    async getConnectionState(): Promise<WhatsappConnectionStatusDTO> {
      const config = resolveConfig();
      if (
        !config.isConfigured ||
        !config.baseUrl ||
        !config.apiKey ||
        !config.instanceName
      ) {
        return {
          configured: false,
          instanceName: null,
          state: "unknown",
          connected: false,
          error: "Evolution API não configurada no servidor.",
        };
      }

      const url = `${config.baseUrl}/instance/connectionState/${encodeURIComponent(config.instanceName)}`;
      try {
        const res = await getFetch()(url, {
          method: "GET",
          headers: {
            apikey: config.apiKey,
            Accept: "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });

        const payload = await safeJson(res);
        if (!res.ok) {
          return {
            configured: true,
            instanceName: config.instanceName,
            state: "unknown",
            connected: false,
            error: sanitizeErrorMessage(
              extractApiErrorDetail(payload, `HTTP ${res.status}`),
              config,
            ),
          };
        }

        const obj =
          payload && typeof payload === "object"
            ? (payload as Record<string, unknown>)
            : {};
        const instanceObj =
          obj.instance && typeof obj.instance === "object"
            ? (obj.instance as Record<string, unknown>)
            : obj;
        const state = normalizeState(instanceObj.state ?? obj.state);

        return {
          configured: true,
          instanceName: config.instanceName,
          state,
          connected: state === "open",
        };
      } catch (err) {
        return {
          configured: true,
          instanceName: config.instanceName,
          state: "unknown",
          connected: false,
          error: sanitizeErrorMessage(
            err instanceof Error
              ? err.message
              : "Falha ao consultar status do WhatsApp.",
            config,
          ),
        };
      }
    },

    async connectInstanceQr(): Promise<WhatsappConnectQrDTO> {
      const config = resolveConfig();
      if (
        !config.isConfigured ||
        !config.baseUrl ||
        !config.apiKey ||
        !config.instanceName
      ) {
        throw new Error("Evolution API não configurada no servidor.");
      }

      const url = `${config.baseUrl}/instance/connect/${encodeURIComponent(config.instanceName)}`;
      let res: Response;
      try {
        res = await getFetch()(url, {
          method: "GET",
          headers: {
            apikey: config.apiKey,
            Accept: "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
      } catch (err) {
        throw new Error(
          sanitizeErrorMessage(
            err instanceof Error
              ? err.message
              : "Não foi possível conectar à Evolution API.",
            config,
          ),
        );
      }

      const payload = await safeJson(res);
      if (!res.ok) {
        throw new Error(
          sanitizeErrorMessage(
            extractApiErrorDetail(payload, `Erro ao gerar QR Code (HTTP ${res.status}).`),
            config,
          ),
        );
      }

      const obj =
        payload && typeof payload === "object"
          ? (payload as Record<string, unknown>)
          : {};
      const instanceObj =
        obj.instance && typeof obj.instance === "object"
          ? (obj.instance as Record<string, unknown>)
          : null;
      const state = normalizeState(instanceObj?.state ?? obj.state);

      if (state === "open") {
        return {
          alreadyConnected: true,
          qrBase64: null,
          pairingCode: null,
          code: null,
        };
      }

      const qrBase64 = normalizeQrDataUrl(obj.base64 ?? obj.qrcode);
      const pairingCode =
        typeof obj.pairingCode === "string" && obj.pairingCode.trim()
          ? obj.pairingCode.trim()
          : null;
      const code =
        typeof obj.code === "string" && obj.code.trim()
          ? obj.code.trim()
          : null;

      return {
        alreadyConnected: false,
        qrBase64,
        pairingCode,
        code,
      };
    },

    async sendTextMessage(input): Promise<EvolutionSendResult> {
      const config = resolveConfig();
      if (
        !config.isConfigured ||
        !config.baseUrl ||
        !config.apiKey ||
        !config.instanceName
      ) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Evolution API não configurada no servidor.",
        };
      }

      const normalizedPhone = normalizeBrazilPhoneForEvolution(input.phone);
      if (!normalizedPhone) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Telefone do destinatário inválido para envio no WhatsApp.",
        };
      }

      const text = input.text.trim();
      if (!text) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Texto da mensagem está vazio.",
        };
      }

      const url = `${config.baseUrl}/message/sendText/${encodeURIComponent(config.instanceName)}`;
      try {
        const res = await getFetch()(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: config.apiKey,
            Accept: "application/json",
          },
          body: JSON.stringify({
            number: normalizedPhone,
            text,
            linkPreview: false,
          }),
          signal: AbortSignal.timeout(15_000),
        });

        const payload = await safeJson(res);
        if (!res.ok) {
          return {
            ok: false,
            providerMessageId: null,
            providerRemoteJid: null,
            error: sanitizeErrorMessage(
              extractApiErrorDetail(payload, `HTTP ${res.status}`),
              config,
            ),
          };
        }

        const obj =
          payload && typeof payload === "object"
            ? (payload as Record<string, unknown>)
            : {};
        const keyObj =
          obj.key && typeof obj.key === "object"
            ? (obj.key as Record<string, unknown>)
            : null;

        return {
          ok: true,
          providerMessageId:
            typeof keyObj?.id === "string" ? keyObj.id : null,
          providerRemoteJid:
            typeof keyObj?.remoteJid === "string" ? keyObj.remoteJid : null,
        };
      } catch (err) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: sanitizeErrorMessage(
            err instanceof Error
              ? err.message
              : "Falha ao enviar mensagem de texto.",
            config,
          ),
        };
      }
    },

    async sendPdfDocument(input): Promise<EvolutionSendResult> {
      const config = resolveConfig();
      if (
        !config.isConfigured ||
        !config.baseUrl ||
        !config.apiKey ||
        !config.instanceName
      ) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Evolution API não configurada no servidor.",
        };
      }

      const normalizedPhone = normalizeBrazilPhoneForEvolution(input.phone);
      if (!normalizedPhone) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Telefone do destinatário inválido para envio no WhatsApp.",
        };
      }

      if (!Buffer.isBuffer(input.pdfBuffer) || input.pdfBuffer.length === 0) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: "Arquivo PDF vazio ou inválido.",
        };
      }

      const fileName = sanitizePdfFilename(input.fileName);
      // Evolution API v2.4.0-rc2: enviar base64 puro (sem prefixo data:application/pdf;base64,)
      const rawBase64 = input.pdfBuffer.toString("base64");
      const url = `${config.baseUrl}/message/sendMedia/${encodeURIComponent(config.instanceName)}`;

      try {
        const res = await getFetch()(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: config.apiKey,
            Accept: "application/json",
          },
          body: JSON.stringify({
            number: normalizedPhone,
            mediatype: "document",
            mimetype: "application/pdf",
            caption: input.caption?.trim() ?? "",
            media: rawBase64,
            fileName,
          }),
          signal: AbortSignal.timeout(25_000),
        });

        const payload = await safeJson(res);
        if (!res.ok) {
          return {
            ok: false,
            providerMessageId: null,
            providerRemoteJid: null,
            error: sanitizeErrorMessage(
              extractApiErrorDetail(payload, `HTTP ${res.status}`),
              config,
            ),
          };
        }

        const obj =
          payload && typeof payload === "object"
            ? (payload as Record<string, unknown>)
            : {};
        const keyObj =
          obj.key && typeof obj.key === "object"
            ? (obj.key as Record<string, unknown>)
            : null;

        return {
          ok: true,
          providerMessageId:
            typeof keyObj?.id === "string" ? keyObj.id : null,
          providerRemoteJid:
            typeof keyObj?.remoteJid === "string" ? keyObj.remoteJid : null,
        };
      } catch (err) {
        return {
          ok: false,
          providerMessageId: null,
          providerRemoteJid: null,
          error: sanitizeErrorMessage(
            err instanceof Error ? err.message : "Falha ao enviar PDF.",
            config,
          ),
        };
      }
    },
  };
}

export const defaultEvolutionClient = createEvolutionClient();
