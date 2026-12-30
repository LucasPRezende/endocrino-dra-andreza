"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import type {
  SettingsDTO,
  WaAutomationConfigDTO,
  WaRuleMode,
  WhatsappConnectQrDTO,
  WhatsappConnectionStatusDTO,
} from "@/lib/api-types";
import { ApiError, apiFetch, unwrapItem } from "@/components/ui-helpers";

interface WhatsappConfigCardProps {
  settings: SettingsDTO;
  onSettingsUpdated: (updated: SettingsDTO) => void;
  onToast: (message: string) => void;
}

const RULE_MODE_OPTIONS: ReadonlyArray<{ value: WaRuleMode; label: string }> = [
  { value: "auto", label: "Automático direto" },
  { value: "review_queue", label: "Fila de revisão" },
  { value: "off", label: "Desativado" },
];

export function WhatsappConfigCard({
  settings,
  onSettingsUpdated,
  onToast,
}: WhatsappConfigCardProps) {
  const [status, setStatus] = useState<WhatsappConnectionStatusDTO | null>(
    null,
  );
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [qrState, setQrState] = useState<WhatsappConnectQrDTO | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const [testPhone, setTestPhone] = useState(settings.phone ?? "");
  const [sendingTest, setSendingTest] = useState(false);
  const [testSuccess, setTestSuccess] = useState<string | null>(null);

  const [automation, setAutomation] = useState<WaAutomationConfigDTO>(
    settings.waAutomationJson,
  );
  const [savingAutomation, setSavingAutomation] = useState(false);

  useEffect(() => {
    setAutomation(settings.waAutomationJson);
  }, [settings.waAutomationJson]);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    setCardError(null);
    try {
      const res = await apiFetch<{ status: WhatsappConnectionStatusDTO }>(
        "/api/whatsapp/status",
      );
      setStatus(res.status);
      if (res.status.connected) {
        setQrState(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setCardError(
        err instanceof Error
          ? err.message
          : "Não foi possível verificar a conexão do WhatsApp.",
      );
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  async function handleConnectQr() {
    setLoadingQr(true);
    setCardError(null);
    try {
      const res = await apiFetch<{ connect: WhatsappConnectQrDTO }>(
        "/api/whatsapp/connect",
        { method: "POST" },
      );
      if (res.connect.alreadyConnected) {
        setQrState(null);
        onToast("WhatsApp já está conectado e pronto para envio.");
        await fetchStatus();
      } else {
        setQrState(res.connect);
      }
    } catch (err) {
      setCardError(
        err instanceof Error
          ? err.message
          : "Não foi possível gerar o QR Code de pareamento.",
      );
    } finally {
      setLoadingQr(false);
    }
  }

  async function handleSendTest(event: React.FormEvent) {
    event.preventDefault();
    setSendingTest(true);
    setCardError(null);
    setTestSuccess(null);
    try {
      await apiFetch<{ ok: boolean }>("/api/whatsapp/test", {
        method: "POST",
        body: JSON.stringify({
          phone: testPhone.trim() || undefined,
        }),
      });
      setTestSuccess("Mensagem de teste enviada com sucesso!");
      onToast("Mensagem de teste enviada para o WhatsApp informado.");
    } catch (err) {
      setCardError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a mensagem de teste.",
      );
    } finally {
      setSendingTest(false);
    }
  }

  async function handleSaveAutomation(event: React.FormEvent) {
    event.preventDefault();
    setCardError(null);

    if (automation.quietHoursEnd >= automation.quietHoursStart) {
      setCardError(
        "O horário inicial da janela segura deve ser anterior ao horário limite.",
      );
      return;
    }

    setSavingAutomation(true);
    try {
      const res = await apiFetch<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          vetName: settings.vetName,
          crmv: settings.crmv,
          mapaRegistration: settings.mapaRegistration,
          cpfCnpj: settings.cpfCnpj,
          phone: settings.phone,
          email: settings.email,
          defaultReturnDays: settings.defaultReturnDays,
          waTemplatesJson: settings.waTemplatesJson,
          waAutomationJson: automation,
        }),
      });
      const updated = unwrapItem<SettingsDTO>(res, ["settings"]);
      onSettingsUpdated(updated);
      onToast("Regras de automação do WhatsApp salvas com sucesso.");
    } catch (err) {
      setCardError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar as regras de automação.",
      );
    } finally {
      setSavingAutomation(false);
    }
  }

  const statusBadge = (() => {
    if (loadingStatus) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Verificando...
        </span>
      );
    }
    if (!status?.configured) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
          <WifiOff className="h-3.5 w-3.5" />
          Não configurado
        </span>
      );
    }
    if (status.connected) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <Wifi className="h-3.5 w-3.5" />
          Conectado
        </span>
      );
    }
    if (status.state === "connecting") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462] ring-1 ring-[#512462]/20">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Aguardando pareamento
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
        <WifiOff className="h-3.5 w-3.5" />
        Desconectado
      </span>
    );
  })();

  return (
    <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E9F9F2] text-[#10B981]">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-heading text-lg font-bold text-[#1E293B]">
              WhatsApp Automático (Evolution API)
            </h2>
            <p className="text-xs text-slate-500">
              Envio automático de lembretes, fila de revisão de retornos e envio
              de receitas/recibos/extratos com PDF anexado em 1 clique.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusBadge}
          <button
            type="button"
            onClick={() => void fetchStatus()}
            disabled={loadingStatus}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#1E293B] hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingStatus ? "animate-spin" : ""}`}
            />
            Atualizar status
          </button>
        </div>
      </div>

      {cardError && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cardError}</span>
        </div>
      )}

      {testSuccess && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{testSuccess}</span>
        </div>
      )}

      {/* Conexão e QR Code */}
      <div className="mt-5 rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-xs text-slate-600">
            <p className="font-semibold text-[#1E293B]">
              Instância dedicada:{" "}
              <span className="font-mono text-[#512462]">
                {status?.instanceName || "Aguardando variáveis na VPS"}
              </span>
            </p>
            {!status?.configured && !loadingStatus && (
              <p className="text-amber-800">
                As variáveis <code>EVOLUTION_API_BASE_URL</code>,{" "}
                <code>EVOLUTION_API_KEY</code> e{" "}
                <code>EVOLUTION_INSTANCE_NAME</code> ainda não foram definidas
                no servidor. Enquanto isso, o botão manual <code>wa.me</code>{" "}
                continua funcionando normalmente.
              </p>
            )}
            {status?.configured && !status.connected && status.error && (
              <p className="text-rose-700">{status.error}</p>
            )}
          </div>

          {status?.configured && !status.connected && (
            <button
              type="button"
              onClick={() => void handleConnectQr()}
              disabled={loadingQr}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 text-xs font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
            >
              {loadingQr ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <QrCode className="h-4 w-4" />
              )}
              Conectar WhatsApp (Gerar QR Code)
            </button>
          )}
        </div>

        {qrState && !qrState.alreadyConnected && (
          <div className="mt-4 flex flex-col items-center gap-4 rounded-2xl border border-[#512462]/15 bg-white p-4 sm:flex-row sm:items-start">
            {qrState.qrBase64 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrState.qrBase64}
                alt="QR Code para conectar o WhatsApp"
                className="h-52 w-52 rounded-xl border border-slate-200 bg-white p-2 object-contain"
              />
            ) : (
              <div className="flex h-40 w-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                QR Code indisponível
              </div>
            )}
            <div className="space-y-2 text-xs text-slate-600">
              <p className="flex items-center gap-1.5 font-heading text-sm font-bold text-[#512462]">
                <Smartphone className="h-4 w-4" />
                Como parear pelo celular
              </p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>Abra o WhatsApp no celular da Andreza.</li>
                <li>
                  Toque em <strong>Dispositivos conectados</strong> →{" "}
                  <strong>Conectar dispositivo</strong>.
                </li>
                <li>Aponte a câmera para o QR Code ao lado.</li>
                <li>
                  Após confirmar no celular, clique em{" "}
                  <strong>Atualizar status</strong> acima.
                </li>
              </ol>
              {qrState.pairingCode && (
                <p className="rounded-xl bg-[#F3ECF6] px-3 py-2 text-[#512462]">
                  Código de pareamento:{" "}
                  <strong className="font-mono tracking-wider">
                    {qrState.pairingCode}
                  </strong>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Teste de envio */}
        {status?.configured && (
          <form
            onSubmit={handleSendTest}
            className="mt-4 flex flex-col gap-2 border-t border-slate-200/70 pt-4 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label
                htmlFor="wa-test-phone"
                className="mb-1 block text-xs font-semibold text-[#1E293B]"
              >
                Número para teste rápido
              </label>
              <input
                id="wa-test-phone"
                type="text"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="(24) 99999-9999"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/15"
              />
            </div>
            <button
              type="submit"
              disabled={sendingTest || !status.connected}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingTest ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Enviar mensagem de teste
            </button>
          </form>
        )}
      </div>

      {/* Regras de Automação */}
      <form onSubmit={handleSaveAutomation} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#1E293B]">
              Lembrete de Consulta (Véspera)
            </h3>
            <p className="text-[11px] text-slate-500">
              Envia confirmação para consultas agendadas para o dia seguinte
              (ignora canceladas, concluídas, óbito e quem optou por não
              receber).
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wa-appt-mode"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Modo
                </label>
                <select
                  id="wa-appt-mode"
                  value={automation.appointmentReminderMode}
                  onChange={(e) =>
                    setAutomation((prev) => ({
                      ...prev,
                      appointmentReminderMode: e.target.value as WaRuleMode,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                >
                  {RULE_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="wa-appt-hour"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Horário (Brasília)
                </label>
                <input
                  id="wa-appt-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={automation.appointmentReminderHour}
                  onChange={(e) =>
                    setAutomation((prev) => ({
                      ...prev,
                      appointmentReminderHour: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#1E293B]">
              Lembrete de Retorno
            </h3>
            <p className="text-[11px] text-slate-500">
              Possui trava de histórico: nunca dispara para atrasados antigos —
              somente retornos previstos entre hoje e a antecedência definida.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label
                  htmlFor="wa-ret-mode"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Modo
                </label>
                <select
                  id="wa-ret-mode"
                  value={automation.returnReminderMode}
                  onChange={(e) =>
                    setAutomation((prev) => ({
                      ...prev,
                      returnReminderMode: e.target.value as WaRuleMode,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                >
                  {RULE_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="wa-ret-days"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Antecedência (dias)
                </label>
                <input
                  id="wa-ret-days"
                  type="number"
                  min={1}
                  max={60}
                  value={automation.returnReminderDaysAhead}
                  onChange={(e) =>
                    setAutomation((prev) => ({
                      ...prev,
                      returnReminderDaysAhead: Number(e.target.value) || 7,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
              <div>
                <label
                  htmlFor="wa-ret-hour"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Hora
                </label>
                <input
                  id="wa-ret-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={automation.returnReminderHour}
                  onChange={(e) =>
                    setAutomation((prev) => ({
                      ...prev,
                      returnReminderHour: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Janela Segura */}
        <div className="rounded-2xl border border-slate-200/80 bg-[#FAFAFA] p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wa-window-start"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Permitir envios automáticos a partir de (h)
              </label>
              <input
                id="wa-window-start"
                type="number"
                min={0}
                max={22}
                value={automation.quietHoursEnd}
                onChange={(e) =>
                  setAutomation((prev) => ({
                    ...prev,
                    quietHoursEnd: Number(e.target.value) || 0,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
              />
            </div>
            <div>
              <label
                htmlFor="wa-window-end"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Parar envios automáticos às (h)
              </label>
              <input
                id="wa-window-end"
                type="number"
                min={1}
                max={23}
                value={automation.quietHoursStart}
                onChange={(e) =>
                  setAutomation((prev) => ({
                    ...prev,
                    quietHoursStart: Number(e.target.value) || 20,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={automation.sendOnSundays}
                onChange={(e) =>
                  setAutomation((prev) => ({
                    ...prev,
                    sendOnSundays: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              Permitir envios automáticos aos domingos
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={automation.defaultSendOnSchedule}
                onChange={(e) =>
                  setAutomation((prev) => ({
                    ...prev,
                    defaultSendOnSchedule: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              Pré-marcar envio de confirmação ao criar novo agendamento na
              agenda
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingAutomation}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#512462] px-5 text-xs font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
          >
            {savingAutomation ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Salvar automações
          </button>
        </div>
      </form>
    </section>
  );
}
