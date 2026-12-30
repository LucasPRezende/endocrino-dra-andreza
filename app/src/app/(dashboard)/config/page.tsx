"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSignature,
  KeyRound,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import type { SettingsDTO } from "@/lib/api-types";
import { WhatsappConfigCard } from "@/components/WhatsappConfigCard";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
} from "@/components/ui-helpers";

export const dynamic = "force-dynamic";

interface ProfileFormState {
  vetName: string;
  crmv: string;
  mapaRegistration: string;
  cpfCnpj: string;
  phone: string;
  email: string;
  defaultReturnDays: string;
}

interface TotpSetupState {
  secret: string;
  otpauthUri: string;
}

function extractTotpSetup(raw: unknown): TotpSetupState {
  const root =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const nested =
    root.totp && typeof root.totp === "object" && !Array.isArray(root.totp)
      ? (root.totp as Record<string, unknown>)
      : root.data && typeof root.data === "object" && !Array.isArray(root.data)
        ? (root.data as Record<string, unknown>)
        : root;

  const secret =
    typeof nested.secret === "string"
      ? nested.secret
      : typeof root.secret === "string"
        ? root.secret
        : "";

  const otpauthUri =
    typeof nested.otpauthUri === "string"
      ? nested.otpauthUri
      : typeof nested.otpAuthUri === "string"
        ? nested.otpAuthUri
        : typeof nested.uri === "string"
          ? nested.uri
          : typeof root.otpauthUri === "string"
            ? root.otpauthUri
            : typeof root.otpAuthUri === "string"
              ? root.otpAuthUri
              : "";

  return { secret, otpauthUri };
}

export default function ConfigPage() {
  const [settings, setSettings] = useState<SettingsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Card 1: Perfil Profissional & Timbrado A4
  const [profileForm, setProfileForm] = useState<ProfileFormState>({
    vetName: "",
    crmv: "",
    mapaRegistration: "",
    cpfCnpj: "",
    phone: "",
    email: "",
    defaultReturnDays: "30",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Card 2: Certificado Digital e-CPF A1 (.pfx)
  const [certFormOpen, setCertFormOpen] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPin, setCertPin] = useState("");
  const [showCertPin, setShowCertPin] = useState(false);
  const [certBusy, setCertBusy] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [confirmRemoveCert, setConfirmRemoveCert] = useState(false);

  // Sub-card: PIN Rápido de Assinatura (cofre Argon2id + AES-256-GCM)
  const [quickPinFormOpen, setQuickPinFormOpen] = useState(false);
  const [quickPinPfxPassword, setQuickPinPfxPassword] = useState("");
  const [quickPinValue, setQuickPinValue] = useState("");
  const [quickPinConfirm, setQuickPinConfirm] = useState("");
  const [showQuickPinFields, setShowQuickPinFields] = useState(false);
  const [quickPinBusy, setQuickPinBusy] = useState(false);
  const [quickPinError, setQuickPinError] = useState<string | null>(null);

  // Card 3: Segurança & 2FA (TOTP)
  const [totpSetup, setTotpSetup] = useState<TotpSetupState | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [disablePanelOpen, setDisablePanelOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"secret" | "uri" | null>(null);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4500);
  }

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>("/api/settings");
      const loaded = unwrapItem<SettingsDTO>(raw, ["settings"]);
      setSettings(loaded);
      setProfileForm({
        vetName: loaded.vetName ?? "",
        crmv: loaded.crmv ?? "",
        mapaRegistration: loaded.mapaRegistration ?? "",
        cpfCnpj: loaded.cpfCnpj ?? "",
        phone: loaded.phone ?? "",
        email: loaded.email ?? "",
        defaultReturnDays: String(loaded.defaultReturnDays ?? 30),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar as configurações do sistema.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSaveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setProfileError(null);

    const vetName = profileForm.vetName.trim();
    const crmv = profileForm.crmv.trim();
    const phone = profileForm.phone.trim();
    const email = profileForm.email.trim();
    const parsedDays = Number.parseInt(profileForm.defaultReturnDays, 10);

    if (!vetName || !crmv || !phone || !email) {
      setProfileError(
        "Preencha nome profissional, CRMV, telefone e e-mail para o timbrado A4.",
      );
      return;
    }

    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      setProfileError(
        "O prazo padrão de retorno deve ser um número inteiro entre 1 e 365 dias.",
      );
      return;
    }

    setSavingProfile(true);
    try {
      const res = await apiFetch<unknown>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          vetName,
          crmv,
          mapaRegistration: profileForm.mapaRegistration.trim() || null,
          cpfCnpj: profileForm.cpfCnpj.trim() || null,
          phone,
          email,
          defaultReturnDays: parsedDays,
          waTemplatesJson: settings.waTemplatesJson,
        }),
      });
      const updated = unwrapItem<SettingsDTO>(res, ["settings"]);
      setSettings(updated);
      showToast("Perfil profissional e dados do timbrado A4 atualizados.");
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o perfil profissional.",
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUploadCertificate(event: React.FormEvent) {
    event.preventDefault();
    setCertError(null);
    if (!certFile) {
      setCertError("Selecione o arquivo .pfx ou .p12 do seu e-CPF A1.");
      return;
    }
    if (!certPin) {
      setCertError("Informe a senha (PIN) do certificado para validá-lo.");
      return;
    }

    setCertBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", certFile);
      formData.append("pin", certPin);

      const response = await fetch("/api/settings/certificate", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            certificate?: {
              hasCertificate: boolean;
              certSubject: string;
              certValidUntil: string;
            };
          }
        | null;

      if (!response.ok) {
        setCertError(
          payload?.error ||
            "Não foi possível validar o arquivo .pfx com a senha informada.",
        );
        return;
      }

      if (payload?.certificate) {
        setSettings((prev) =>
          prev
            ? {
                ...prev,
                hasCertificate: true,
                hasQuickPin: false,
                certSubject: payload.certificate!.certSubject,
                certValidUntil: payload.certificate!.certValidUntil,
              }
            : prev,
        );
      }
      setQuickPinFormOpen(false);
      setQuickPinPfxPassword("");
      setQuickPinValue("");
      setQuickPinConfirm("");
      setQuickPinError(null);
      setCertFile(null);
      setCertPin("");
      setShowCertPin(false);
      setCertFormOpen(false);
      showToast(
        "Certificado e-CPF A1 validado e salvo com criptografia AES-256-GCM!",
      );
    } catch (err) {
      setCertError(
        err instanceof Error
          ? err.message
          : "Erro de comunicação ao enviar o certificado.",
      );
    } finally {
      setCertBusy(false);
    }
  }

  async function handleRemoveCertificate() {
    setCertBusy(true);
    setCertError(null);
    try {
      const response = await fetch("/api/settings/certificate", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (!response.ok) {
        setCertError(
          payload?.error || "Não foi possível remover o certificado.",
        );
        return;
      }

      setSettings((prev) =>
        prev
          ? {
              ...prev,
              hasCertificate: false,
              hasQuickPin: false,
              certSubject: null,
              certValidUntil: null,
            }
          : prev,
      );
      setQuickPinFormOpen(false);
      setQuickPinPfxPassword("");
      setQuickPinValue("");
      setQuickPinConfirm("");
      setQuickPinError(null);
      setConfirmRemoveCert(false);
      setCertFormOpen(false);
      showToast("Certificado e-CPF A1 removido do sistema com sucesso.");
    } catch (err) {
      setCertError(
        err instanceof Error
          ? err.message
          : "Erro de comunicação ao remover o certificado.",
      );
    } finally {
      setCertBusy(false);
    }
  }

  async function handleSaveQuickPin(event: React.FormEvent) {
    event.preventDefault();
    setQuickPinError(null);

    if (!quickPinPfxPassword) {
      setQuickPinError("Informe a senha original do arquivo .pfx.");
      return;
    }
    if (quickPinValue.length < 6) {
      setQuickPinError(
        "O PIN rápido deve ter pelo menos 6 dígitos ou caracteres.",
      );
      return;
    }
    if (quickPinValue !== quickPinConfirm) {
      setQuickPinError("A confirmação do PIN rápido não confere.");
      return;
    }

    setQuickPinBusy(true);
    try {
      const response = await fetch("/api/settings/certificate/pin", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pfxPassword: quickPinPfxPassword,
          quickPin: quickPinValue,
          confirmQuickPin: quickPinConfirm,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { hasQuickPin?: boolean; error?: string }
        | null;

      if (!response.ok) {
        setQuickPinError(
          payload?.error || "Não foi possível ativar o PIN rápido.",
        );
        return;
      }

      setSettings((prev) => (prev ? { ...prev, hasQuickPin: true } : prev));
      setQuickPinFormOpen(false);
      setQuickPinPfxPassword("");
      setQuickPinValue("");
      setQuickPinConfirm("");
      setShowQuickPinFields(false);
      showToast(
        "PIN rápido ativado! Agora você pode assinar digitando apenas seu PIN curto.",
      );
    } catch (err) {
      setQuickPinError(
        err instanceof Error
          ? err.message
          : "Erro de comunicação ao configurar o PIN rápido.",
      );
    } finally {
      setQuickPinBusy(false);
    }
  }

  async function handleRemoveQuickPin() {
    setQuickPinBusy(true);
    setQuickPinError(null);
    try {
      const response = await fetch("/api/settings/certificate/pin", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) {
        setQuickPinError(
          payload?.error || "Não foi possível remover o PIN rápido.",
        );
        return;
      }
      setSettings((prev) => (prev ? { ...prev, hasQuickPin: false } : prev));
      setQuickPinFormOpen(false);
      showToast(
        "PIN rápido removido. A assinatura volta a solicitar a senha original do .pfx.",
      );
    } catch (err) {
      setQuickPinError(
        err instanceof Error
          ? err.message
          : "Erro de comunicação ao remover o PIN rápido.",
      );
    } finally {
      setQuickPinBusy(false);
    }
  }

  async function handleCopy(text: string, which: "secret" | "uri") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(which);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === which ? null : prev));
      }, 2500);
    } catch {
      setTotpError(
        "Não foi possível copiar automaticamente. Selecione o texto manualmente.",
      );
    }
  }

  async function handleStartTotpSetup() {
    setTotpBusy(true);
    setTotpError(null);
    try {
      const raw = await apiFetch<unknown>("/api/auth/totp", {
        method: "POST",
        body: JSON.stringify({ action: "setup" }),
      });
      const setup = extractTotpSetup(raw);
      if (!setup.secret) {
        throw new Error(
          "O servidor não retornou a chave Base32 de configuração.",
        );
      }
      setTotpSetup(setup);
      setTotpCode("");
    } catch (err) {
      setTotpError(
        err instanceof Error
          ? err.message
          : "Não foi possível iniciar a configuração do 2FA.",
      );
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleEnableTotp(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = totpCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleaned)) {
      setTotpError("Informe o código de 6 dígitos gerado pelo aplicativo.");
      return;
    }

    setTotpBusy(true);
    setTotpError(null);
    try {
      await apiFetch<unknown>("/api/auth/totp", {
        method: "POST",
        body: JSON.stringify({ action: "enable", code: cleaned }),
      });
      setTotpSetup(null);
      setTotpCode("");
      setSettings((prev) => (prev ? { ...prev, totpEnabled: true } : prev));
      showToast("Autenticação em 2 Etapas (2FA) ativada com sucesso.");
    } catch (err) {
      setTotpError(
        err instanceof Error
          ? err.message
          : "Código TOTP inválido ou expirado. Tente novamente.",
      );
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleDisableTotp(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = disableCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleaned)) {
      setTotpError("Informe o código de 6 dígitos atual para desativar o 2FA.");
      return;
    }

    setTotpBusy(true);
    setTotpError(null);
    try {
      await apiFetch<unknown>("/api/auth/totp", {
        method: "POST",
        body: JSON.stringify({ action: "disable", code: cleaned }),
      });
      setDisablePanelOpen(false);
      setDisableCode("");
      setSettings((prev) => (prev ? { ...prev, totpEnabled: false } : prev));
      showToast("Autenticação em 2 Etapas (2FA) desativada.");
    } catch (err) {
      setTotpError(
        err instanceof Error
          ? err.message
          : "Não foi possível desativar o 2FA. Verifique o código informado.",
      );
    } finally {
      setTotpBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-[#1E293B]">
          Configurações
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Dados profissionais do timbrado A4, status da assinatura digital
          ICP-Brasil e segurança da conta com autenticação em 2 etapas (2FA).
        </p>
      </div>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-2xs"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-52 animate-pulse rounded-2xl border border-[#512462]/10 bg-white p-6"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* CARD 1: PERFIL PROFISSIONAL & TIMBRADO A4 */}
          <section className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                    Perfil Profissional & Timbrado A4
                  </h2>
                  <p className="text-xs text-slate-500">
                    Esses dados compõem o cabeçalho e rodapé oficiais das
                    receitas, pedidos de exame, laudos e recibos entregues aos
                    Responsáveis Legais.
                  </p>
                </div>
              </div>
              {settings?.updatedAt && (
                <span className="text-[11px] font-medium text-slate-400">
                  Atualizado em {formatDateBr(settings.updatedAt)}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              {profileError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cfg-vet-name"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Nome Profissional *
                  </label>
                  <input
                    id="cfg-vet-name"
                    type="text"
                    required
                    value={profileForm.vetName}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        vetName: e.target.value,
                      }))
                    }
                    placeholder="Andreza Moreira"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-crmv"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Registro CRMV *
                  </label>
                  <input
                    id="cfg-crmv"
                    type="text"
                    required
                    value={profileForm.crmv}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        crmv: e.target.value,
                      }))
                    }
                    placeholder="CRMV-RJ Nº 17386"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-mapa"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Cadastro MAPA (SIPEAGRO)
                  </label>
                  <input
                    id="cfg-mapa"
                    type="text"
                    value={profileForm.mapaRegistration}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        mapaRegistration: e.target.value,
                      }))
                    }
                    placeholder="MV00480272022"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-cpf-cnpj"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    CPF ou CNPJ (para recibos e timbrado)
                  </label>
                  <input
                    id="cfg-cpf-cnpj"
                    type="text"
                    value={profileForm.cpfCnpj}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        cpfCnpj: e.target.value,
                      }))
                    }
                    placeholder="000.000.000-00 ou 00.000.000/0001-00"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-phone"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Telefone / WhatsApp Profissional *
                  </label>
                  <input
                    id="cfg-phone"
                    type="text"
                    required
                    value={profileForm.phone}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                    placeholder="(24) 99999-9999"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-email"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    E-mail Profissional *
                  </label>
                  <input
                    id="cfg-email"
                    type="email"
                    required
                    value={profileForm.email}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        email: e.target.value,
                      }))
                    }
                    placeholder="andreza.moreiras.vet@gmail.com"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-return-days"
                    className="block text-xs font-semibold text-[#1E293B]"
                  >
                    Prazo Padrão para Retorno (dias) *
                  </label>
                  <input
                    id="cfg-return-days"
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={profileForm.defaultReturnDays}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        defaultReturnDays: e.target.value,
                      }))
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile || !settings}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3B1848] disabled:opacity-60 sm:w-auto"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingProfile ? "Salvando..." : "Salvar Perfil Profissional"}
                  </span>
                </button>
              </div>
            </form>
          </section>

          {/* CARD 1.5: WHATSAPP AUTOMÁTICO (EVOLUTION API) */}
          {settings && (
            <WhatsappConfigCard
              settings={settings}
              onSettingsUpdated={(updated) => setSettings(updated)}
              onToast={showToast}
            />
          )}

          {/* CARD 2: ASSINATURA DIGITAL & CERTIFICADO ICP-BRASIL */}
          <section className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#10B981]">
                  <FileSignature className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                    Assinatura Digital & Certificado ICP-Brasil
                  </h2>
                  <p className="text-xs text-slate-500">
                    Fluxo operacional para validade jurídica de receitas, pedidos
                    de exames, laudos e recibos junto aos Responsáveis Legais e
                    farmácias.
                  </p>
                </div>
              </div>

              {settings?.hasCertificate ? (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  e-CPF A1 ICP-Brasil Ativo
                </span>
              ) : (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
                  <FileSignature className="h-3.5 w-3.5" />
                  Aguardando Certificado A1 (.pfx)
                </span>
              )}
            </div>

            {certError && (
              <div
                role="alert"
                className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{certError}</span>
              </div>
            )}

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/45 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-bold text-[#512462]">
                    Assinatura em 1 Clique (e-CPF A1 .pfx)
                  </h3>
                  {settings?.hasCertificate &&
                    settings.certValidUntil &&
                    (() => {
                      const daysLeft = Math.ceil(
                        (new Date(settings.certValidUntil).getTime() - Date.now()) /
                          (1000 * 60 * 60 * 24),
                      );
                      if (daysLeft < 0) {
                        return (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            Vencido
                          </span>
                        );
                      }
                      if (daysLeft <= 30) {
                        return (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Vence em {daysLeft}d
                          </span>
                        );
                      }
                      return (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Válido
                        </span>
                      );
                    })()}
                </div>

                {settings?.hasCertificate && !certFormOpen ? (
                  <div className="mt-3 space-y-2 text-xs text-slate-700">
                    <div className="rounded-xl border border-emerald-200 bg-white p-3">
                      <p className="break-words">
                        <span className="font-semibold text-[#1E293B]">
                          Titular:
                        </span>{" "}
                        {settings.certSubject || "Certificado ICP-Brasil A1"}
                      </p>
                      {settings.certValidUntil && (
                        <p className="mt-1">
                          <span className="font-semibold text-[#1E293B]">
                            Validade:
                          </span>{" "}
                          {formatDateBr(settings.certValidUntil)}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-emerald-700">
                        Armazenado criptografado com AES-256-GCM · PIN solicitado
                        apenas no momento de assinar.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCertError(null);
                          setCertFormOpen(true);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Substituir Certificado
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveCert(true)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover Certificado
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleUploadCertificate}
                    className="mt-3 space-y-3"
                  >
                    <div>
                      <label
                        htmlFor="cfg-pfx-file"
                        className="block text-xs font-semibold text-[#1E293B]"
                      >
                        Arquivo do certificado (.pfx ou .p12) *
                      </label>
                      <input
                        id="cfg-pfx-file"
                        type="file"
                        accept=".pfx,.p12,application/x-pkcs12"
                        onChange={(e) => {
                          setCertFile(e.target.files?.[0] ?? null);
                          setCertError(null);
                        }}
                        className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#F3ECF6] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#512462] hover:file:bg-[#e5d6ed]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cfg-pfx-pin"
                        className="block text-xs font-semibold text-[#1E293B]"
                      >
                        Senha (PIN) do certificado *
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="cfg-pfx-pin"
                          type={showCertPin ? "text" : "password"}
                          value={certPin}
                          onChange={(e) => setCertPin(e.target.value)}
                          placeholder="Digitada apenas para validar (não é salva)"
                          autoComplete="off"
                          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-3.5 text-sm text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCertPin((prev) => !prev)}
                          aria-label={showCertPin ? "Ocultar PIN" : "Mostrar PIN"}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-[#512462]"
                        >
                          {showCertPin ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={certBusy}
                        className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B1848] disabled:opacity-60"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {certBusy
                          ? "Validando..."
                          : settings?.hasCertificate
                            ? "Validar e Substituir"
                            : "Validar e Salvar Certificado"}
                      </button>
                      {settings?.hasCertificate && (
                        <button
                          type="button"
                          onClick={() => {
                            setCertFormOpen(false);
                            setCertFile(null);
                            setCertPin("");
                            setCertError(null);
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4">
                <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                  Segurança &amp; Validade Jurídica
                </h3>
                <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600">
                  <li>
                    <strong className="font-semibold text-[#1E293B]">
                      Criptografia forte:
                    </strong>{" "}
                    o arquivo <code className="font-mono text-[11px]">.pfx</code>{" "}
                    é salvo exclusivamente no banco com{" "}
                    <strong className="font-semibold text-[#1E293B]">
                      AES-256-GCM
                    </strong>{" "}
                    (nunca em pastas públicas).
                  </li>
                  <li>
                    <strong className="font-semibold text-[#1E293B]">
                      PIN nunca é armazenado:
                    </strong>{" "}
                    ele é usado somente na memória durante a assinatura e
                    descartado imediatamente em seguida.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#1E293B]">
                      Validação oficial:
                    </strong>{" "}
                    todos os PDFs assinados podem ser conferidos em{" "}
                    <a
                      href="https://validar.iti.gov.br"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#512462] underline underline-offset-2"
                    >
                      validar.iti.gov.br
                    </a>{" "}
                    e no BRy Verifica.
                  </li>
                  <li>
                    <strong className="font-semibold text-[#1E293B]">
                      Alternativa manual:
                    </strong>{" "}
                    você também pode continuar anexando PDFs assinados
                    externamente (Gov.br ou A3 em nuvem) na aba{" "}
                    <em>Documentos</em>.
                  </li>
                </ul>
              </div>
            </div>

            {/* Sub-card: PIN Rápido de Assinatura (cofre Argon2id + AES-256-GCM) */}
            {settings?.hasCertificate && (
              <div className="mt-4 rounded-2xl border border-[#512462]/15 bg-[#FAF7FC] p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                      <KeyRound className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                        PIN Rápido de Assinatura
                      </h3>
                      <p className="text-xs text-slate-600">
                        Se a senha do seu arquivo{" "}
                        <code className="font-mono text-[11px]">.pfx</code> for
                        longa, cadastre um PIN curto (6+ dígitos/caracteres)
                        protegido com{" "}
                        <strong className="font-semibold text-[#1E293B]">
                          Argon2id + AES-256-GCM
                        </strong>{" "}
                        (o PIN nunca é salvo).
                      </p>
                    </div>
                  </div>
                  {settings.hasQuickPin ? (
                    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      PIN Rápido Ativo
                    </span>
                  ) : (
                    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                      Usando senha do .pfx
                    </span>
                  )}
                </div>

                {quickPinError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{quickPinError}</span>
                  </div>
                )}

                {!quickPinFormOpen ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickPinError(null);
                        setQuickPinFormOpen(true);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B1848]"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {settings.hasQuickPin
                        ? "Alterar PIN Rápido"
                        : "Configurar PIN Rápido"}
                    </button>
                    {settings.hasQuickPin && (
                      <button
                        type="button"
                        disabled={quickPinBusy}
                        onClick={() => void handleRemoveQuickPin()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover PIN Rápido
                      </button>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={handleSaveQuickPin}
                    className="mt-4 space-y-3 border-t border-[#512462]/10 pt-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="cfg-qp-pfx"
                          className="block text-xs font-semibold text-[#1E293B]"
                        >
                          Senha original do .pfx *
                        </label>
                        <input
                          id="cfg-qp-pfx"
                          type={showQuickPinFields ? "text" : "password"}
                          required
                          autoComplete="off"
                          value={quickPinPfxPassword}
                          onChange={(e) =>
                            setQuickPinPfxPassword(e.target.value)
                          }
                          placeholder="Validada 1 única vez"
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cfg-qp-new"
                          className="block text-xs font-semibold text-[#1E293B]"
                        >
                          Novo PIN rápido (6+ chars) *
                        </label>
                        <input
                          id="cfg-qp-new"
                          type={showQuickPinFields ? "text" : "password"}
                          required
                          minLength={6}
                          maxLength={32}
                          autoComplete="new-password"
                          value={quickPinValue}
                          onChange={(e) => setQuickPinValue(e.target.value)}
                          placeholder="Ex.: 849205"
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cfg-qp-confirm"
                          className="block text-xs font-semibold text-[#1E293B]"
                        >
                          Confirmar PIN rápido *
                        </label>
                        <input
                          id="cfg-qp-confirm"
                          type={showQuickPinFields ? "text" : "password"}
                          required
                          minLength={6}
                          maxLength={32}
                          autoComplete="new-password"
                          value={quickPinConfirm}
                          onChange={(e) => setQuickPinConfirm(e.target.value)}
                          placeholder="Repita o PIN"
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#1E293B] focus:border-[#512462] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQuickPinFields((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#512462]"
                      >
                        {showQuickPinFields ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        {showQuickPinFields ? "Ocultar campos" : "Mostrar campos"}
                      </button>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={quickPinBusy}
                          onClick={() => {
                            setQuickPinFormOpen(false);
                            setQuickPinPfxPassword("");
                            setQuickPinValue("");
                            setQuickPinConfirm("");
                            setQuickPinError(null);
                          }}
                          className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={quickPinBusy}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0ea271] disabled:opacity-60"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          {quickPinBusy ? "Ativando..." : "Salvar PIN Rápido"}
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Proteção contra força bruta: após 5 tentativas incorretas,
                      a assinatura bloqueia automaticamente por 15 minutos e
                      registra alerta em auditoria. Evite sequências óbvias como
                      123456 ou 000000.
                    </p>
                  </form>
                )}
              </div>
            )}

            {confirmRemoveCert && (
              <div
                role="dialog"
                aria-modal="true"
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
              >
                <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
                  <h3 className="font-heading text-lg font-bold text-[#1E293B]">
                    Remover certificado e-CPF A1?
                  </h3>
                  <p className="mt-2 text-sm text-slate-600">
                    Os documentos já assinados permanecerão salvos no histórico
                    dos pacientes, mas será necessário enviar o{" "}
                    <code className="font-mono text-xs">.pfx</code> novamente
                    para voltar a assinar em 1 clique.
                  </p>
                  <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveCert(false)}
                      disabled={certBusy}
                      className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCertificate()}
                      disabled={certBusy}
                      className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {certBusy ? "Removendo..." : "Confirmar Remoção"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* CARD 3: SEGURANÇA DA CONTA & 2FA (TOTP) */}
          <section className="rounded-2xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    settings?.totpEnabled
                      ? "bg-emerald-50 text-[#10B981]"
                      : "bg-[#F3ECF6] text-[#512462]"
                  }`}
                >
                  {settings?.totpEnabled ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <Lock className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                    Segurança da Conta &amp; 2FA (TOTP)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Proteja o acesso aos prontuários e dados financeiros com
                    código temporário de 6 dígitos (Google Authenticator, Authy
                    ou 1Password).
                  </p>
                </div>
              </div>

              {settings?.totpEnabled ? (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  2FA Ativo
                </span>
              ) : (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  2FA Desativado
                </span>
              )}
            </div>

            {totpError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{totpError}</span>
              </div>
            )}

            {/* Estado: 2FA Desativado */}
            {!settings?.totpEnabled && (
              <div className="mt-5 space-y-4">
                {!totpSetup ? (
                  <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-[#FAFAFA] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#1E293B]">
                        Ative a verificação em duas etapas no seu login
                      </p>
                      <p className="text-xs text-slate-600">
                        Após informar seu e-mail e senha, o sistema solicitará o
                        código de 6 dígitos gerado no seu celular.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleStartTotpSetup}
                      disabled={totpBusy}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3B1848] disabled:opacity-60"
                    >
                      <Smartphone className="h-4 w-4" />
                      <span>
                        {totpBusy
                          ? "Gerando chave..."
                          : "Configurar Autenticação em 2 Etapas (2FA)"}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-2xl border border-[#512462]/20 bg-[#F3ECF6]/40 p-5">
                    <div>
                      <h3 className="font-heading text-sm font-bold text-[#512462]">
                        Passo 1 — Adicione a chave no seu aplicativo
                        autenticador
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Copie a chave manual Base32 abaixo ou abra o link{" "}
                        <code className="font-mono text-[11px]">otpauth://</code>{" "}
                        diretamente no celular.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-600 uppercase">
                          Chave Manual (Base32)
                        </span>
                        <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                          <code className="flex-1 overflow-x-auto rounded-xl border border-[#512462]/15 bg-white px-3.5 py-2.5 font-mono text-sm font-bold tracking-wider text-[#1E293B]">
                            {totpSetup.secret}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(totpSetup.secret, "secret")
                            }
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3.5 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                          >
                            {copiedKey === "secret" ? (
                              <>
                                <Check className="h-4 w-4 text-[#10B981]" />
                                <span>Copiada!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-4 w-4" />
                                <span>Copiar Chave</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {totpSetup.otpauthUri && (
                        <div>
                          <span className="block text-[11px] font-semibold text-slate-600 uppercase">
                            Link / URI otpauth://
                          </span>
                          <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                            <a
                              href={totpSetup.otpauthUri}
                              className="inline-flex min-h-[44px] flex-1 items-center gap-2 truncate rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-[#512462] underline-offset-2 hover:underline"
                            >
                              <ExternalLink className="h-4 w-4 shrink-0" />
                              <span className="truncate font-mono">
                                {totpSetup.otpauthUri}
                              </span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(totpSetup.otpauthUri, "uri")
                              }
                              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {copiedKey === "uri" ? (
                                <>
                                  <Check className="h-4 w-4 text-[#10B981]" />
                                  <span>URI Copiada!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-4 w-4" />
                                  <span>Copiar URI</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleEnableTotp}
                      className="border-t border-[#512462]/15 pt-4"
                    >
                      <h3 className="font-heading text-sm font-bold text-[#512462]">
                        Passo 2 — Confirme com o código de 6 dígitos
                      </h3>
                      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          value={totpCode}
                          onChange={(e) =>
                            setTotpCode(e.target.value.replace(/\D/g, ""))
                          }
                          placeholder="000000"
                          aria-label="Código TOTP de 6 dígitos"
                          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-4 text-center font-mono text-base font-bold tracking-[0.35em] text-[#1E293B] focus:border-[#512462] focus:outline-none sm:w-44"
                        />
                        <button
                          type="submit"
                          disabled={totpBusy || totpCode.length !== 6}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-600 disabled:opacity-60"
                        >
                          <KeyRound className="h-4 w-4" />
                          <span>{totpBusy ? "Validando..." : "Ativar 2FA"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTotpSetup(null);
                            setTotpCode("");
                            setTotpError(null);
                          }}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* Estado: 2FA Ativo */}
            {settings?.totpEnabled && (
              <div className="mt-5 space-y-4">
                <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-900">
                        Sua conta está protegida com 2FA (TOTP)
                      </p>
                      <p className="text-xs text-emerald-800/80">
                        Todo novo login exigirá sua senha e o código temporário
                        de 6 dígitos do aplicativo autenticador.
                      </p>
                    </div>
                  </div>

                  {!disablePanelOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setDisablePanelOpen(true);
                        setTotpError(null);
                        setDisableCode("");
                      }}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Desativar 2FA
                    </button>
                  )}
                </div>

                {disablePanelOpen && (
                  <form
                    onSubmit={handleDisableTotp}
                    className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/50 p-4"
                  >
                    <p className="text-xs font-semibold text-rose-900">
                      Para confirmar a desativação do 2FA, digite o código de 6
                      dígitos atual do seu aplicativo autenticador:
                    </p>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        value={disableCode}
                        onChange={(e) =>
                          setDisableCode(e.target.value.replace(/\D/g, ""))
                        }
                        placeholder="000000"
                        aria-label="Código TOTP para desativar 2FA"
                        className="min-h-[44px] w-full rounded-xl border border-rose-200 bg-white px-4 text-center font-mono text-base font-bold tracking-[0.35em] text-[#1E293B] focus:border-rose-500 focus:outline-none sm:w-44"
                      />
                      <button
                        type="submit"
                        disabled={totpBusy || disableCode.length !== 6}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        {totpBusy
                          ? "Desativando..."
                          : "Confirmar Desativação"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDisablePanelOpen(false);
                          setDisableCode("");
                          setTotpError(null);
                        }}
                        className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
