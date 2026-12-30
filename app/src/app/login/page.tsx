"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";

interface LoginResponse {
  requiresTotp?: boolean;
  error?: string;
  message?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hasTotp, setHasTotp] = useState(false);
  const [totpRequiredByServer, setTotpRequiredByServer] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showTotpInput = hasTotp || totpRequiredByServer;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Informe seu e-mail e sua senha para entrar.");
      return;
    }

    if (totpRequiredByServer && !totpCode.trim()) {
      setErrorMessage("Informe o código de 6 dígitos do aplicativo autenticador.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: { email: string; password: string; totpCode?: string } = {
        email: trimmedEmail,
        password,
      };
      const cleanedTotp = totpCode.replace(/\s+/g, "");
      if (showTotpInput && cleanedTotp) {
        payload.totpCode = cleanedTotp;
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });

      let data: LoginResponse = {};
      try {
        data = (await response.json()) as LoginResponse;
      } catch {
        data = {};
      }

      if (data.requiresTotp) {
        setTotpRequiredByServer(true);
        setHasTotp(true);
        if (!cleanedTotp) {
          setInfoMessage(
            "Verificação em duas etapas ativa. Digite o código de 6 dígitos do seu autenticador.",
          );
          return;
        }
      }

      if (!response.ok) {
        if (response.status === 429) {
          setErrorMessage(
            data.error ??
              "Muitas tentativas de acesso. Aguarde alguns minutos antes de tentar novamente.",
          );
        } else if (response.status === 401) {
          setErrorMessage(
            data.error ??
              (showTotpInput
                ? "E-mail, senha ou código 2FA inválidos."
                : "E-mail ou senha incorretos."),
          );
        } else {
          setErrorMessage(
            data.error ??
              data.message ??
              "Não foi possível realizar o login agora. Tente novamente.",
          );
        }
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setErrorMessage(
        "Erro de conexão com o servidor. Verifique sua internet e tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#FAFAFA] px-4 py-8">
      {/* Subtle brand aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#F3ECF6] opacity-90 blur-3xl"
      />

      <div className="relative w-full max-w-md">
        <div className="rounded-3xl border border-[#512462]/12 bg-white p-6 shadow-sm sm:p-8">
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            <div className="rounded-2xl bg-[#F3ECF6] p-3 ring-1 ring-[#512462]/15">
              <BrandMark className="h-10 w-10" />
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#F3ECF6] px-3 py-1 text-xs font-semibold text-[#512462]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              Acesso Restrito · Consultório Volante
            </span>
            <h1 className="font-heading mt-3 text-2xl font-bold tracking-tight text-[#1E293B]">
              Endocrino Vet
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Médica Veterinária Andreza Moreira · CRMV-RJ Nº 17386
            </p>
          </div>

          {/* Feedback messages */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && !errorMessage && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#512462]/20 bg-[#F3ECF6] px-3.5 py-3 text-sm text-[#512462]"
            >
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#512462]" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-[#1E293B]"
              >
                E-mail
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="andreza@endocrinovet.com.br"
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-base text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/20 focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-[#1E293B]"
              >
                Senha
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-11 pl-10 text-base text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/20 focus:outline-none sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#512462]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Optional 2FA checkbox */}
            <div className="pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={showTotpInput}
                  disabled={totpRequiredByServer}
                  onChange={(e) => setHasTotp(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
                />
                <span>Tenho código 2FA (TOTP)</span>
              </label>
            </div>

            {/* Expandable 2FA field */}
            {showTotpInput && (
              <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/55 p-3.5">
                <label
                  htmlFor="login-totp"
                  className="flex items-center gap-1.5 text-sm font-medium text-[#512462]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Código 2FA (TOTP)
                </label>
                <input
                  id="login-totp"
                  name="totpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={totpCode}
                  onChange={(e) =>
                    setTotpCode(e.target.value.replace(/[^0-9]/g, ""))
                  }
                  placeholder="000000"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#512462]/20 bg-white px-3.5 py-2 text-center font-mono text-lg tracking-[0.35em] text-[#1E293B] placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#512462] focus:ring-2 focus:ring-[#512462]/20 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#512462] px-4 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d] focus:ring-2 focus:ring-[#512462]/30 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Entrando..." : "Entrar no sistema"}
            </button>
          </form>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          Endocrinologia e Metabologia Veterinária · Volta Redonda e Sul Fluminense
        </p>
      </div>
    </div>
  );
}
