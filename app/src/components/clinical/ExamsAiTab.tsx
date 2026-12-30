"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  FlaskConical,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  LabReportDTO,
  MarkerCode,
} from "@/lib/api-types";
import {
  MARKER_DEFINITIONS,
  MARKER_DEFINITION_BY_CODE,
} from "@/lib/clinical-domain";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export interface ExamsAiTabProps {
  petId: string;
  onMarkersUpdated?: () => void;
}

interface EditableMarkerRow {
  localId: string;
  markerCode: MarkerCode;
  valueNumeric: string;
  unit: string;
  confidence?: "high" | "medium" | "low";
  sourceExcerpt?: string;
}

function makeLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildEditableRowsFromReport(report: LabReportDTO): EditableMarkerRow[] {
  if (report.status === "draft_ai" && report.aiRawJson?.markers?.length) {
    return report.aiRawJson.markers.map((m) => ({
      localId: makeLocalId(),
      markerCode: m.markerCode,
      valueNumeric: String(m.valueNumeric),
      unit: m.unit || MARKER_DEFINITION_BY_CODE[m.markerCode].unit,
      confidence: m.confidence,
      sourceExcerpt: m.sourceExcerpt,
    }));
  }

  if (report.markers.length > 0) {
    return report.markers.map((m) => ({
      localId: makeLocalId(),
      markerCode: m.markerCode,
      valueNumeric: String(m.valueNumeric),
      unit: m.unit || MARKER_DEFINITION_BY_CODE[m.markerCode].unit,
    }));
  }

  return [];
}

function formatVerifiedDateBr(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDateBr(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

function confidenceMeta(confidence: "high" | "medium" | "low"): {
  label: string;
  className: string;
} {
  if (confidence === "high") {
    return {
      label: "Confiança alta",
      className: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    };
  }
  if (confidence === "medium") {
    return {
      label: "Confiança média",
      className: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    };
  }
  return {
    label: "Confiança baixa",
    className: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  };
}

export function ExamsAiTab({ petId, onMarkersUpdated }: ExamsAiTabProps) {
  const [reports, setReports] = useState<LabReportDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Upload Form / Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLabName, setUploadLabName] = useState("");
  const [uploadExamDate, setUploadExamDate] = useState("");
  const [extractWithAi, setExtractWithAi] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [aiUnavailableWarning, setAiUnavailableWarning] = useState<string | null>(
    null,
  );

  // Side-by-side Review Drawer
  const [reviewReport, setReviewReport] = useState<LabReportDTO | null>(null);
  const [mobileReviewTab, setMobileReviewTab] = useState<"file" | "markers">(
    "markers",
  );
  const [reviewLabName, setReviewLabName] = useState("");
  const [reviewExamDate, setReviewExamDate] = useState("");
  const [reviewRows, setReviewRows] = useState<EditableMarkerRow[]>([]);
  const [verifying, setVerifying] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Per-item busy states
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteReport, setConfirmDeleteReport] =
    useState<LabReportDTO | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${petId}/lab-reports`);
      setReports(unwrapList<LabReportDTO>(raw, ["labReports"]));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os exames laboratoriais.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function openReviewDrawer(report: LabReportDTO) {
    setReviewReport(report);
    setReviewLabName(report.labName ?? report.aiRawJson?.labName ?? "");
    setReviewExamDate(
      (report.examDate ?? report.aiRawJson?.examDate ?? "").slice(0, 10),
    );
    setReviewRows(buildEditableRowsFromReport(report));
    setReviewError(null);
    setMobileReviewTab("markers");
  }

  function resetUploadModal() {
    setUploadFile(null);
    setUploadLabName("");
    setUploadExamDate("");
    setExtractWithAi(true);
    setUploadError(null);
    setAiUnavailableWarning(null);
  }

  async function handleUploadSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    setUploadError(null);
    setAiUnavailableWarning(null);

    if (extractWithAi && !uploadFile) {
      setUploadError(
        "Selecione um arquivo PDF ou imagem para análise automática com IA, ou desmarque a opção de IA para lançamento manual.",
      );
      return;
    }

    setUploading(true);
    try {
      let createdReport: LabReportDTO;

      if (uploadFile) {
        const formData = new FormData();
        formData.append("file", uploadFile);
        if (uploadLabName.trim()) {
          formData.append("labName", uploadLabName.trim());
        }
        if (uploadExamDate) {
          formData.append("examDate", uploadExamDate);
        }
        formData.append("extractWithAi", String(extractWithAi));

        const response = await fetch(`/api/pets/${petId}/lab-reports`, {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });

        const payload = (await response.json().catch(() => null)) as Record<
          string,
          unknown
        > | null;

        if (!response.ok) {
          const msg =
            (payload && typeof payload.error === "string" && payload.error) ||
            "Não foi possível enviar o exame.";
          if (response.status === 503) {
            setAiUnavailableWarning(
              `${msg} Você pode desmarcar "Analisar automaticamente com IA (Gemini)" abaixo para salvar o laudo e preencher os marcadores manualmente.`,
            );
            setExtractWithAi(false);
            return;
          }
          setUploadError(msg);
          return;
        }

        createdReport = unwrapItem<LabReportDTO>(payload, ["labReport"]);
      } else {
        const raw = await apiFetch<unknown>(`/api/pets/${petId}/lab-reports`, {
          method: "POST",
          body: JSON.stringify({
            labName: uploadLabName.trim() || null,
            examDate: uploadExamDate || null,
            extractWithAi: false,
            markers: [],
          }),
        });
        createdReport = unwrapItem<LabReportDTO>(raw, ["labReport"]);
      }

      setReports((prev) => [createdReport, ...prev]);
      setUploadOpen(false);
      resetUploadModal();

      if (createdReport.status === "draft_ai") {
        setToast(
          "Laudo processado pela IA como rascunho. Revise os valores antes de confirmar.",
        );
        openReviewDrawer(createdReport);
      } else {
        setToast(
          "Laudo salvo! Adicione e confirme os marcadores para liberar nos gráficos.",
        );
        openReviewDrawer(createdReport);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar o laudo laboratorial.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleExtractExisting(report: LabReportDTO) {
    if (extractingId) return;
    setExtractingId(report.id);
    setError(null);
    try {
      const raw = await apiFetch<unknown>(
        `/api/lab-reports/${report.id}/extract`,
        {
          method: "POST",
        },
      );
      const updated = unwrapItem<LabReportDTO>(raw, ["report", "labReport"]);
      setReports((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      onMarkersUpdated?.();
      setToast("Extração via Gemini concluída. Revise os valores abaixo.");
      openReviewDrawer(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setError(
          `${err.message} Você pode abrir a revisão e lançar os marcadores manualmente.`,
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível extrair os marcadores com IA.",
        );
      }
    } finally {
      setExtractingId(null);
    }
  }

  function handleAddMarkerRow() {
    const used = new Set(reviewRows.map((r) => r.markerCode));
    const nextDef =
      MARKER_DEFINITIONS.find((def) => !used.has(def.code)) ??
      MARKER_DEFINITIONS[0];

    setReviewRows((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        markerCode: nextDef.code,
        valueNumeric: "",
        unit: nextDef.unit,
      },
    ]);
  }

  function handleChangeRowMarkerCode(localId: string, nextCode: MarkerCode) {
    setReviewRows((prev) =>
      prev.map((row) => {
        if (row.localId !== localId) return row;
        const prevDefaultUnit = MARKER_DEFINITION_BY_CODE[row.markerCode].unit;
        const nextDefaultUnit = MARKER_DEFINITION_BY_CODE[nextCode].unit;
        const shouldReplaceUnit =
          !row.unit.trim() || row.unit.trim() === prevDefaultUnit;
        return {
          ...row,
          markerCode: nextCode,
          unit: shouldReplaceUnit ? nextDefaultUnit : row.unit,
        };
      }),
    );
  }

  async function handleVerifyReport() {
    if (!reviewReport || verifying) return;
    setReviewError(null);

    const parsedMarkers: Array<{
      markerCode: MarkerCode;
      valueNumeric: number;
      unit: string;
    }> = [];

    for (let i = 0; i < reviewRows.length; i += 1) {
      const row = reviewRows[i];
      const normalized = row.valueNumeric.trim().replace(",", ".");
      const num = Number.parseFloat(normalized);
      if (!normalized || !Number.isFinite(num) || num < 0 || num > 100000) {
        const def = MARKER_DEFINITION_BY_CODE[row.markerCode];
        setReviewError(
          `Informe um valor numérico válido (0 a 100.000) para "${def.label}" (linha ${i + 1}).`,
        );
        return;
      }
      parsedMarkers.push({
        markerCode: row.markerCode,
        valueNumeric: num,
        unit:
          row.unit.trim() || MARKER_DEFINITION_BY_CODE[row.markerCode].unit,
      });
    }

    setVerifying(true);
    try {
      const raw = await apiFetch<unknown>(
        `/api/lab-reports/${reviewReport.id}/verify`,
        {
          method: "POST",
          body: JSON.stringify({
            labName: reviewLabName.trim() || null,
            examDate: reviewExamDate || null,
            markers: parsedMarkers,
          }),
        },
      );

      const verified = unwrapItem<LabReportDTO>(raw, ["report", "labReport"]);
      setReports((prev) =>
        prev.map((item) => (item.id === verified.id ? verified : item)),
      );
      setReviewReport(null);
      setToast(
        "Laudo confirmado e marcadores liberados para os gráficos evolutivos.",
      );
      onMarkersUpdated?.();
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : "Não foi possível confirmar a revisão do laudo.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function handleDeleteReport(report: LabReportDTO) {
    if (deletingId) return;
    setDeletingId(report.id);
    setError(null);
    try {
      await apiFetch<unknown>(`/api/lab-reports/${report.id}`, {
        method: "DELETE",
      });
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      setConfirmDeleteReport(null);
      if (reviewReport?.id === report.id) {
        setReviewReport(null);
      }
      setToast("Laudo laboratorial excluído.");
      onMarkersUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o laudo.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  const pendingDraftCount = reports.filter(
    (r) => r.status === "draft_ai",
  ).length;

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Header + Upload CTA */}
      <section className="rounded-3xl border border-[#512462]/12 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-lg font-bold text-[#1E293B]">
                Exames Laboratoriais &amp; Leitura por IA
              </h2>
              {pendingDraftCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  {pendingDraftCount}{" "}
                  {pendingDraftCount === 1
                    ? "revisão pendente"
                    : "revisões pendentes"}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Extrações via Gemini nascem como{" "}
              <strong>Rascunho IA</strong> e só alimentam os gráficos após sua
              conferência lado a lado.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              resetUploadModal();
              setUploadOpen((prev) => !prev);
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#512462] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3f1b4d]"
          >
            <Upload className="h-4 w-4" />
            {uploadOpen ? "Fechar Envio" : "Enviar Exame / Laudo"}
          </button>
        </div>

        {/* Upload & AI Card */}
        {uploadOpen && (
          <form
            onSubmit={handleUploadSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-[#512462]/20 bg-[#FAFAFA] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-sm font-bold text-[#512462]">
                Novo Laudo Laboratorial (PDF, JPG, PNG ou WEBP)
              </h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70"
                aria-label="Fechar painel de envio"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {aiUnavailableWarning && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{aiUnavailableWarning}</span>
              </div>
            )}

            {uploadError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label
                  htmlFor="lab-file-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Arquivo do Laudo (até 10 MB)
                </label>
                <input
                  id="lab-file-input"
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    setUploadFile(selected);
                    setUploadError(null);
                  }}
                  className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#F3ECF6] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#512462] hover:file:bg-[#e7d9ee]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="lab-name-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Laboratório (opcional — a IA tenta preencher se vazio)
                </label>
                <input
                  id="lab-name-input"
                  type="text"
                  maxLength={200}
                  value={uploadLabName}
                  onChange={(e) => setUploadLabName(e.target.value)}
                  placeholder="Ex.: VetLab Sul Fluminense, TECSA, IDEXX..."
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>

              <div>
                <label
                  htmlFor="lab-date-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Data do exame
                </label>
                <input
                  id="lab-date-input"
                  type="date"
                  value={uploadExamDate}
                  onChange={(e) => setUploadExamDate(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#512462]/15 bg-white p-3 text-xs text-[#1E293B]">
              <input
                type="checkbox"
                checked={extractWithAi}
                onChange={(e) => setExtractWithAi(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#512462] focus:ring-[#512462]"
              />
              <span>
                <strong className="inline-flex items-center gap-1 font-semibold text-[#512462]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Analisar automaticamente com IA (Gemini)
                </strong>
                <span className="mt-0.5 block text-slate-500">
                  Extrai marcadores endócrinos em modo{" "}
                  <em>Rascunho IA</em> sem enviar dados pessoais do Responsável
                  Legal.
                </span>
              </span>
            </label>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2 text-sm font-semibold text-white hover:bg-[#3f1b4d] disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : extractWithAi ? (
                  <Sparkles className="h-4 w-4" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {uploading
                  ? extractWithAi
                    ? "Analisando com IA..."
                    : "Salvando laudo..."
                  : extractWithAi
                    ? "Enviar e Analisar com IA"
                    : "Salvar Laudo Manual"}
              </button>
            </div>
          </form>
        )}

        {/* Reports List */}
        <div className="mt-5 space-y-3">
          {loading ? (
            Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl bg-slate-100"
              />
            ))
          ) : reports.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-6 text-center">
              <FlaskConical className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                Nenhum exame laboratorial anexado para este paciente.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Envie um PDF ou foto do laudo para extração assistida por IA ou
                lance marcadores manualmente.
              </p>
            </div>
          ) : (
            reports.map((report) => {
              const isDraftAi = report.status === "draft_ai";
              const isVerified = report.status === "verified";
              const draftMarkersCount = report.aiRawJson?.markers?.length ?? 0;

              return (
                <article
                  key={report.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isDraftAi
                      ? "border-amber-300 bg-amber-50/40"
                      : "border-slate-200/90 bg-[#FAFAFA]"
                  }`}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {isDraftAi && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300">
                            <AlertTriangle className="h-3 w-3" />
                            Rascunho IA · Revisão Pendente
                          </span>
                        )}
                        {isVerified && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                            <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                            Verificado em{" "}
                            {formatVerifiedDateBr(report.verifiedAt)}
                          </span>
                        )}
                        {report.status === "manual" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            Lançamento Manual
                          </span>
                        )}

                        <span className="text-xs font-medium text-slate-500">
                          {report.examDate
                            ? `Exame: ${formatDateBr(report.examDate)}`
                            : `Enviado em ${formatDateBr(report.createdAt)}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-heading text-base font-bold text-[#1E293B]">
                          {report.labName || "Laboratório não informado"}
                        </h3>
                        {report.hasFile && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[11px] font-semibold text-[#512462] ring-1 ring-slate-200">
                            {report.fileMimeType === "application/pdf" ? (
                              <FileText className="h-3 w-3" />
                            ) : (
                              <FileImage className="h-3 w-3" />
                            )}
                            {report.fileMimeType === "application/pdf"
                              ? "PDF"
                              : "Imagem"}
                          </span>
                        )}
                      </div>

                      {isDraftAi ? (
                        <p className="text-xs text-amber-900">
                          {draftMarkersCount}{" "}
                          {draftMarkersCount === 1
                            ? "marcador sugerido pela IA"
                            : "marcadores sugeridos pela IA"}{" "}
                          aguardando confirmação humana antes de entrar nos gráficos.
                        </p>
                      ) : report.markers.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {report.markers.map((m) => {
                            const def = MARKER_DEFINITION_BY_CODE[m.markerCode];
                            return (
                              <span
                                key={m.id}
                                className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-[#1E293B] ring-1 ring-slate-200"
                              >
                                <span className="text-slate-500">
                                  {def.label}:
                                </span>{" "}
                                <strong className="text-[#512462]">
                                  {m.valueNumeric} {m.unit}
                                </strong>
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Nenhum marcador lançado neste laudo ainda.
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      {isDraftAi ? (
                        <button
                          type="button"
                          onClick={() => openReviewDrawer(report)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#0ea271]"
                        >
                          <Eye className="h-4 w-4" />
                          Revisar e Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openReviewDrawer(report)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {report.hasFile
                            ? "Ver Laudo / Editar"
                            : "Editar Marcadores"}
                        </button>
                      )}

                      {report.hasFile && !isDraftAi && (
                        <button
                          type="button"
                          disabled={extractingId === report.id}
                          onClick={() => void handleExtractExisting(report)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0] disabled:opacity-50"
                        >
                          {extractingId === report.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          Analisar com IA
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteReport(report)}
                        disabled={deletingId === report.id}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      {/* Side-by-side Human Review Drawer / Modal */}
      {reviewReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-report-title"
          className="fixed inset-0 z-50 flex flex-col bg-slate-900/60 backdrop-blur-xs sm:p-4"
        >
          <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">
            {/* Drawer Header */}
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="review-report-title"
                    className="font-heading text-base font-bold text-[#1E293B] sm:text-lg"
                  >
                    Revisão Humana do Laudo
                  </h2>
                  {reviewReport.status === "draft_ai" ? (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      Rascunho IA · Aguardando Confirmação
                    </span>
                  ) : reviewReport.status === "verified" ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Verificado
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      Manual
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Compare o arquivo original com os marcadores extraídos antes de
                  liberar para os gráficos evolutivos.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setReviewReport(null)}
                aria-label="Fechar revisão"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {/* Mobile Switcher Tabs */}
            <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-[#FAFAFA] p-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileReviewTab("file")}
                className={`min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold ${
                  mobileReviewTab === "file"
                    ? "bg-[#512462] text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200"
                }`}
              >
                Arquivo Original
              </button>
              <button
                type="button"
                onClick={() => setMobileReviewTab("markers")}
                className={`min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold ${
                  mobileReviewTab === "markers"
                    ? "bg-[#512462] text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200"
                }`}
              >
                Marcadores ({reviewRows.length})
              </button>
            </div>

            {/* Side-by-Side Body */}
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
              {/* Left Pane: File Viewer */}
              <div
                className={`flex min-h-0 flex-col border-b border-slate-200 bg-slate-50 p-4 lg:border-r lg:border-b-0 ${
                  mobileReviewTab === "file" ? "flex" : "hidden lg:flex"
                }`}
              >
                {reviewReport.hasFile ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Documento Original (acesso autenticado)
                      </span>
                      <a
                        href={`/api/lab-reports/${reviewReport.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#512462]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#F3ECF6]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Abrir em nova aba
                      </a>
                    </div>

                    {reviewReport.fileMimeType === "application/pdf" ? (
                      <iframe
                        src={`/api/lab-reports/${reviewReport.id}/file`}
                        title="Visualizador do laudo laboratorial em PDF"
                        className="min-h-[380px] w-full flex-1 rounded-2xl border border-slate-200 bg-white"
                      />
                    ) : (
                      <div className="flex min-h-[340px] flex-1 items-center justify-center overflow-auto rounded-2xl border border-slate-200 bg-white p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/lab-reports/${reviewReport.id}/file`}
                          alt="Imagem do laudo laboratorial"
                          className="max-h-full max-w-full rounded-xl object-contain"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
                    <FileText className="h-10 w-10 text-slate-300" />
                    <p className="mt-3 text-sm font-semibold text-slate-700">
                      Laudo sem arquivo anexado
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500">
                      Use o painel ao lado para lançar ou ajustar os marcadores
                      laboratoriais manualmente.
                    </p>
                  </div>
                )}
              </div>

              {/* Right Pane: Editable Markers */}
              <div
                className={`flex min-h-0 flex-col overflow-y-auto bg-white p-4 sm:p-6 ${
                  mobileReviewTab === "markers" ? "flex" : "hidden lg:flex"
                }`}
              >
                <div className="space-y-4">
                  {reviewError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>{reviewError}</span>
                    </div>
                  )}

                  {/* Lab Name & Exam Date */}
                  <div className="grid grid-cols-1 gap-3 rounded-2xl bg-[#FAFAFA] p-3.5 ring-1 ring-slate-200/80 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="review-lab-name"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Laboratório
                      </label>
                      <input
                        id="review-lab-name"
                        type="text"
                        maxLength={200}
                        value={reviewLabName}
                        onChange={(e) => setReviewLabName(e.target.value)}
                        placeholder="Nome do laboratório"
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="review-exam-date"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Data do Exame
                      </label>
                      <input
                        id="review-exam-date"
                        type="date"
                        value={reviewExamDate}
                        onChange={(e) => setReviewExamDate(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-[#1E293B] outline-none focus:border-[#512462]"
                      />
                    </div>
                  </div>

                  {/* AI Summary */}
                  {reviewReport.aiRawJson?.summaryNotes && (
                    <div className="rounded-2xl border border-[#512462]/15 bg-[#F3ECF6]/55 p-3.5 text-xs text-[#1E293B]">
                      <p className="flex items-center gap-1.5 font-bold text-[#512462]">
                        <Sparkles className="h-3.5 w-3.5" />
                        Observações extraídas pela IA (conferir no original)
                      </p>
                      <p className="mt-1 whitespace-pre-line text-slate-700">
                        {reviewReport.aiRawJson.summaryNotes}
                      </p>
                    </div>
                  )}

                  {/* Editable Marker Rows */}
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-sm font-bold text-[#1E293B]">
                      Marcadores Clínicos ({reviewRows.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddMarkerRow}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#512462]/20 bg-[#F3ECF6] px-3 py-1.5 text-xs font-semibold text-[#512462] hover:bg-[#e9dcf0]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar Marcador
                    </button>
                  </div>

                  {reviewRows.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFA] p-5 text-center text-xs text-slate-500">
                      Nenhum marcador listado. Clique em{" "}
                      <strong>+ Adicionar Marcador</strong> para incluir os
                      resultados do laudo.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {reviewRows.map((row) => {
                        const conf = row.confidence
                          ? confidenceMeta(row.confidence)
                          : null;

                        return (
                          <div
                            key={row.localId}
                            className="rounded-2xl border border-slate-200 bg-[#FAFAFA] p-3"
                          >
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
                              <div className="sm:col-span-6">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Marcador
                                </label>
                                <select
                                  value={row.markerCode}
                                  onChange={(e) =>
                                    handleChangeRowMarkerCode(
                                      row.localId,
                                      e.target.value as MarkerCode,
                                    )
                                  }
                                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E293B] outline-none focus:border-[#512462]"
                                >
                                  {MARKER_DEFINITIONS.map((def) => (
                                    <option key={def.code} value={def.code}>
                                      {def.label} ({def.unit})
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Valor
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max="100000"
                                  value={row.valueNumeric}
                                  onChange={(e) =>
                                    setReviewRows((prev) =>
                                      prev.map((item) =>
                                        item.localId === row.localId
                                          ? {
                                              ...item,
                                              valueNumeric: e.target.value,
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                  placeholder="0.0"
                                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-[#1E293B] outline-none focus:border-[#512462]"
                                />
                              </div>

                              <div className="flex items-end gap-2 sm:col-span-3">
                                <div className="flex-1">
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Unidade
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={40}
                                    value={row.unit}
                                    onChange={(e) =>
                                      setReviewRows((prev) =>
                                        prev.map((item) =>
                                          item.localId === row.localId
                                            ? { ...item, unit: e.target.value }
                                            : item,
                                        ),
                                      )
                                    }
                                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-[#1E293B] outline-none focus:border-[#512462]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReviewRows((prev) =>
                                      prev.filter(
                                        (item) => item.localId !== row.localId,
                                      ),
                                    )
                                  }
                                  aria-label="Remover marcador"
                                  title="Remover linha"
                                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>

                            {(conf || row.sourceExcerpt) && (
                              <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2 text-[11px]">
                                {conf && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 font-semibold ${conf.className}`}
                                  >
                                    {conf.label}
                                  </span>
                                )}
                                {row.sourceExcerpt && (
                                  <span className="text-slate-600 italic">
                                    Trecho IA: &ldquo;{row.sourceExcerpt}&rdquo;
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <footer className="flex flex-col gap-3 border-t border-slate-200 bg-[#FAFAFA] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs text-slate-600">
                Ao confirmar, o laudo recebe assinatura temporal de validação e
                os marcadores são liberados nos gráficos.
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => setReviewReport(null)}
                  disabled={verifying}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleVerifyReport()}
                  disabled={verifying}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#0ea271] disabled:opacity-60"
                >
                  {verifying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {verifying
                    ? "Confirmando..."
                    : "Confirmar e Liberar para Gráficos"}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-report-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-rose-100 p-2.5 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </span>
              <div>
                <h3
                  id="delete-report-title"
                  className="font-heading text-base font-bold text-[#1E293B]"
                >
                  Excluir laudo laboratorial?
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Esta ação remove permanentemente o laudo{" "}
                  <strong>
                    {confirmDeleteReport.labName || "sem nome informado"}
                  </strong>
                  {confirmDeleteReport.status === "verified"
                    ? " e os marcadores vinculados a ele nos gráficos."
                    : "."}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmDeleteReport(null)}
                disabled={Boolean(deletingId)}
                className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteReport(confirmDeleteReport)}
                disabled={Boolean(deletingId)}
                className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deletingId ? "Excluindo..." : "Confirmar Exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
