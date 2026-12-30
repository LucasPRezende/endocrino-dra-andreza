"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  XCircle,
} from "lucide-react";
import type {
  WhatsappConnectionStatusDTO,
  WhatsappMessageDTO,
  WhatsappMessageKind,
  WhatsappMessageStatus,
  WhatsappQueueRunSummaryDTO,
} from "@/lib/api-types";
import { ApiError, apiFetch } from "@/components/ui-helpers";

interface WhatsappReviewQueuePanelProps {
  onCountChange?: (pendingCount: number) => void;
  onToast?: (message: string) => void;
}

const KIND_LABELS: Record<WhatsappMessageKind, string> = {
  appointment_scheduled: "Confirmação ao agendar",
  appointment_reminder: "Lembrete D-1",
  return_reminder: "Lembrete de retorno",
  document_share: "Envio de documento",
  payment_receipt: "Recibo de pagamento",
  clinic_settlement: "Fechamento de clínica",
  manual_test: "Teste manual",
};

const STATUS_META: Record<
  WhatsappMessageStatus,
  { label: string; className: string }
> = {
  pending_review: {
    label: "Aguardando revisão",
    className: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  },
  queued: {
    label: "Na fila",
    className: "bg-[#F3ECF6] text-[#512462] ring-1 ring-[#512462]/15",
  },
  sent: {
    label: "Enviado",
    className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
  failed: {
    label: "Falhou",
    className: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  },
  cancelled: {
    label: "Pulado / Cancelado",
    className: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
  },
  skipped: {
    label: "Ignorado",
    className: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
  },
};

function formatDateTimeBr(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function WhatsappReviewQueuePanel({
  onCountChange,
  onToast,
}: WhatsappReviewQueuePanelProps) {
  const [messages, setMessages] = useState<WhatsappMessageDTO[]>([]);
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
  const [waStatus, setWaStatus] = useState<WhatsappConnectionStatusDTO | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [runningQueue, setRunningQueue] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [msgsRes, statusRes] = await Promise.all([
        apiFetch<{
          messages: WhatsappMessageDTO[];
          pendingReviewCount: number;
        }>("/api/whatsapp/messages?limit=40"),
        apiFetch<{ status: WhatsappConnectionStatusDTO }>(
          "/api/whatsapp/status",
        ),
      ]);
      setMessages(msgsRes.messages);
      setWaStatus(statusRes.status);
      onCountChange?.(msgsRes.pendingReviewCount);
      setDraftTexts((prev) => {
        const next: Record<string, string> = { ...prev };
        for (const msg of msgsRes.messages) {
          if (msg.status === "pending_review" && !(msg.id in next)) {
            next[msg.id] = msg.bodyText;
          }
        }
        return next;
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar a fila de WhatsApp.",
      );
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRunQueue() {
    setRunningQueue(true);
    setError(null);
    try {
      const res = await apiFetch<{ summary: WhatsappQueueRunSummaryDTO }>(
        "/api/whatsapp/run-queue",
        { method: "POST" },
      );
      const s = res.summary;
      onToast?.(
        `Fila atualizada: ${s.reviewCreated} para revisão, ${s.sentCount} enviado(s), ${s.failedCount} falha(s).`,
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar a fila agora.",
      );
    } finally {
      setRunningQueue(false);
    }
  }

  async function handleApprove(msg: WhatsappMessageDTO) {
    setBusyId(msg.id);
    setError(null);
    try {
      const bodyText = draftTexts[msg.id] ?? msg.bodyText;
      await apiFetch(`/api/whatsapp/messages/${msg.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ bodyText }),
      });
      onToast?.(`Mensagem enviada para ${msg.recipientName}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Não foi possível enviar para ${msg.recipientName}.`,
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(msg: WhatsappMessageDTO) {
    setBusyId(msg.id);
    setError(null);
    try {
      await apiFetch(`/api/whatsapp/messages/${msg.id}/cancel`, {
        method: "POST",
      });
      onToast?.(`Lembrete para ${msg.recipientName} pulado.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível pular este item.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetry(msg: WhatsappMessageDTO) {
    setBusyId(msg.id);
    setError(null);
    try {
      await apiFetch(`/api/whatsapp/messages/${msg.id}/retry`, {
        method: "POST",
      });
      onToast?.(`Reenviado com sucesso para ${msg.recipientName}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao reenviar esta mensagem.",
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  const pendingItems = messages.filter((m) => m.status === "pending_review");
  const historyItems = messages.filter((m) => m.status !== "pending_review");

  async function handleSendAllPending() {
    if (pendingItems.length === 0 || sendingAll) return;
    setSendingAll(true);
    setError(null);
    let sentOk = 0;
    let failed = 0;

    for (const msg of pendingItems) {
      try {
        const bodyText = draftTexts[msg.id] ?? msg.bodyText;
        await apiFetch(`/api/whatsapp/messages/${msg.id}/approve`, {
          method: "POST",
          body: JSON.stringify({ bodyText }),
        });
        sentOk += 1;
      } catch {
        failed += 1;
      }
    }

    onToast?.(
      `Disparo da fila concluído: ${sentOk} enviado(s)${failed > 0 ? `, ${failed} falha(s)` : ""}.`,
    );
    await loadData();
    setSendingAll(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-heading text-base font-bold text-[#1E293B]">
            Fila de Revisão & Histórico de WhatsApp
          </h3>
          <p className="text-xs text-slate-500">
            Revise e edite lembretes antes de disparar. Evolution API:{" "}
            {waStatus?.connected ? (
              <strong className="text-emerald-700">Conectado</strong>
            ) : (
              <strong className="text-rose-700">
                Desconectado (configure em Configurações)
              </strong>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRunQueue()}
            disabled={runningQueue}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#1E293B] hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${runningQueue ? "animate-spin" : ""}`}
            />
            Atualizar fila agora
          </button>
          {pendingItems.length > 0 && waStatus?.connected && (
            <button
              type="button"
              onClick={() => void handleSendAllPending()}
              disabled={sendingAll}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
            >
              {sendingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Enviar todos ({pendingItems.length})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#512462]" />
          Carregando fila de mensagens...
        </div>
      ) : (
        <>
          {/* Fila Pendente de Revisão */}
          <div className="space-y-3">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#512462]">
              <Clock className="h-3.5 w-3.5" />
              Aguardando sua revisão ({pendingItems.length})
            </h4>

            {pendingItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] px-4 py-6 text-center text-xs text-slate-500">
                <CheckCircle2 className="mx-auto mb-1.5 h-5 w-5 text-emerald-500" />
                Nenhuma mensagem pendente de revisão no momento.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingItems.map((msg) => (
                  <article
                    key={msg.id}
                    className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-[#F3ECF6] px-2.5 py-0.5 font-semibold text-[#512462]">
                          {KIND_LABELS[msg.kind]}
                        </span>
                        <strong className="text-[#1E293B]">
                          {msg.recipientName}
                        </strong>
                        <span className="text-slate-500">
                          {msg.recipientPhone}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTimeBr(msg.createdAt)}
                      </span>
                    </div>

                    <textarea
                      rows={3}
                      value={draftTexts[msg.id] ?? msg.bodyText}
                      onChange={(e) =>
                        setDraftTexts((prev) => ({
                          ...prev,
                          [msg.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#1E293B] outline-none focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15"
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === msg.id || sendingAll}
                        onClick={() => void handleCancel(msg)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Pular
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyId === msg.id ||
                          sendingAll ||
                          !waStatus?.connected
                        }
                        onClick={() => void handleApprove(msg)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-50"
                      >
                        {busyId === msg.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Enviar agora
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Histórico Recente */}
          <div className="space-y-2.5 pt-2">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              <MessageCircle className="h-3.5 w-3.5" />
              Histórico recente ({historyItems.length})
            </h4>

            {historyItems.length === 0 ? (
              <p className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] px-4 py-4 text-center text-xs text-slate-500">
                Nenhum envio registrado ainda.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white">
                {historyItems.map((msg) => {
                  const meta = STATUS_META[msg.status];
                  return (
                    <div
                      key={msg.id}
                      className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                          <span className="font-semibold text-[#1E293B]">
                            {msg.recipientName}
                          </span>
                          <span className="text-slate-400">
                            {KIND_LABELS[msg.kind]}
                          </span>
                          {msg.mediaFilename && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#F3ECF6] px-1.5 py-0.5 text-[10px] font-medium text-[#512462]">
                              <FileText className="h-3 w-3" />
                              {msg.mediaFilename}
                            </span>
                          )}
                        </div>
                        {msg.errorMessage && (
                          <p className="text-[11px] text-rose-600">
                            {msg.errorMessage}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          {formatDateTimeBr(msg.sentAt ?? msg.createdAt)}
                        </span>
                        {msg.status === "failed" && waStatus?.connected && (
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => void handleRetry(msg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            {busyId === msg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Tentar novamente
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
