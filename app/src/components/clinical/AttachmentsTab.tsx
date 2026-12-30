"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  HardDrive,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  ScanLine,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  PetAttachmentCategory,
  PetAttachmentDTO,
} from "@/lib/api-types";
import {
  ApiError,
  apiFetch,
  formatDateBr,
  unwrapItem,
  unwrapList,
} from "@/components/ui-helpers";

export interface AttachmentsTabProps {
  petId: string;
  petName: string;
}

type CategoryFilter = "all" | PetAttachmentCategory;

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ACCEPTED_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];
const ACCEPTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const CATEGORY_META: Record<
  PetAttachmentCategory,
  {
    label: string;
    description: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  imaging_report: {
    label: "Laudo de Imagem",
    description: "Ultrassom, ecocardiograma, elastografia, raio-X",
    badgeClass: "bg-sky-50 text-sky-800 border border-sky-200",
    icon: ScanLine,
  },
  clinical_photo: {
    label: "Foto Clínica",
    description: "Lesões dermatológicas, alopecia, evolução visual",
    badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    icon: Camera,
  },
  other: {
    label: "Outro",
    description: "Relatórios externos, receitas antigas ou documentos diversos",
    badgeClass: "bg-slate-100 text-slate-700 border border-slate-200",
    icon: Paperclip,
  },
};

const CATEGORY_ORDER: PetAttachmentCategory[] = [
  "imaging_report",
  "clinical_photo",
  "other",
];

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isAllowedFile(file: File): boolean {
  if (ACCEPTED_MIME_TYPES.has(file.type)) return true;
  const lower = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function AttachmentImagePreview({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400">
        <Camera className="h-8 w-8" aria-hidden="true" />
        <span className="text-[11px] font-medium">
          Pré-visualização indisponível
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
    />
  );
}

export function AttachmentsTab({ petId, petName }: AttachmentsTabProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [attachments, setAttachments] = useState<PetAttachmentDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("all");

  // Upload form panel state
  const [formOpen, setFormOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [category, setCategory] =
    useState<PetAttachmentCategory>("imaging_report");
  const [title, setTitle] = useState("");
  const [capturedAt, setCapturedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<PetAttachmentDTO | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAttachments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>(`/api/pets/${petId}/attachments`);
      setAttachments(unwrapList<PetAttachmentDTO>(raw, ["attachments"]));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível carregar os anexos do paciente.",
      );
    } finally {
      setLoading(false);
    }
  }, [petId, router]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Clean up object URL for selected image preview
  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith("image/")) {
      setFilePreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  const counts = useMemo(() => {
    const map: Record<CategoryFilter, number> = {
      all: attachments.length,
      imaging_report: 0,
      clinical_photo: 0,
      other: 0,
    };
    for (const att of attachments) {
      map[att.category] = (map[att.category] ?? 0) + 1;
    }
    return map;
  }, [attachments]);

  const filteredAttachments = useMemo(() => {
    if (activeCategory === "all") return attachments;
    return attachments.filter((att) => att.category === activeCategory);
  }, [attachments, activeCategory]);

  function resetForm() {
    setSelectedFile(null);
    setCategory("imaging_report");
    setTitle("");
    setCapturedAt("");
    setNotes("");
    setFormError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleOpenForm() {
    setFormError(null);
    setFormOpen(true);
  }

  function handleCloseForm() {
    if (submitting) return;
    setFormOpen(false);
    resetForm();
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setFormError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!isAllowedFile(file)) {
      setFormError(
        "Formato não suportado. Envie arquivos PDF, PNG, JPG, JPEG ou WEBP.",
      );
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFormError(
        `O arquivo selecionado (${formatFileSize(file.size)}) ultrapassa o limite máximo de 10 MB.`,
      );
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
    // Suggest title from filename if user hasn't typed one yet
    if (!title.trim()) {
      const cleanedName = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim()
        .slice(0, 200);
      if (cleanedName.length >= 2) {
        setTitle(cleanedName);
      }
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!selectedFile) {
      setFormError("Selecione um arquivo PDF ou imagem para anexar.");
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      setFormError("O arquivo selecionado ultrapassa o limite de 10 MB.");
      return;
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 200) {
      setFormError("Informe um título com entre 2 e 200 caracteres.");
      return;
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 1000) {
      setFormError("A observação deve ter no máximo 1000 caracteres.");
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("category", category);
    formData.append("title", trimmedTitle);
    if (capturedAt) {
      formData.append("capturedAt", capturedAt);
    }
    if (trimmedNotes) {
      formData.append("notes", trimmedNotes);
    }

    setSubmitting(true);
    try {
      // Do NOT manually set Content-Type so the browser defines multipart boundary
      const response = await fetch(`/api/pets/${petId}/attachments`, {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      if (response.status === 401) {
        router.replace("/login");
        return;
      }

      const payload = (await response.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;

      if (!response.ok) {
        const message =
          (payload && typeof payload.error === "string" && payload.error) ||
          (payload && typeof payload.message === "string" && payload.message) ||
          "Não foi possível enviar o anexo. Tente novamente.";
        setFormError(message);
        return;
      }

      const created = unwrapItem<PetAttachmentDTO>(payload, ["attachment"]);
      setAttachments((prev) => [created, ...prev]);
      setFormOpen(false);
      resetForm();
      setToast("Anexo salvo com sucesso no prontuário.");
    } catch {
      setFormError(
        "Falha de conexão ao enviar o arquivo. Verifique sua internet e tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch<unknown>(`/api/attachments/${confirmDelete.id}`, {
        method: "DELETE",
      });
      setAttachments((prev) =>
        prev.filter((item) => item.id !== confirmDelete.id),
      );
      setConfirmDelete(null);
      setToast("Anexo excluído com sucesso.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o anexo.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-xs"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#10B981]"
              aria-hidden="true"
            />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Header + Action Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#1E293B] sm:text-lg">
            Anexos Clínicos & Imagens
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Laudos de imagem, fotos de evolução e documentos complementares de{" "}
            <span className="font-semibold text-[#1E293B]">{petName}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={formOpen ? handleCloseForm : handleOpenForm}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition sm:w-auto cursor-pointer ${
            formOpen
              ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              : "bg-[#512462] text-white hover:bg-[#3f1c4d]"
          }`}
        >
          {formOpen ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              Fechar formulário
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Novo Anexo
            </>
          )}
        </button>
      </div>

      {/* Inline Upload Panel */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-[#512462]/20 bg-white p-4 shadow-sm sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3ECF6] text-[#512462]">
                <Upload className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#1E293B]">
                  Enviar novo anexo
                </h3>
                <p className="text-[11px] text-slate-500">
                  Arquivos armazenados com acesso autenticado (máximo 10 MB).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseForm}
              disabled={submitting}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              aria-label="Cancelar envio de anexo"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 sm:text-sm"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <span>{formError}</span>
            </div>
          )}

          {/* File Selector */}
          <div className="space-y-2">
            <label
              htmlFor="attachment-file-input"
              className="block text-xs font-semibold text-[#1E293B]"
            >
              Arquivo (PDF, PNG, JPG, JPEG ou WEBP — máx. 10 MB) *
            </label>

            {!selectedFile ? (
              <label
                htmlFor="attachment-file-input"
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-[#FAFAFA] px-4 py-7 text-center transition hover:border-[#512462]/50 hover:bg-[#F3ECF6]/30"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#F3ECF6] text-[#512462]">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#512462]">
                    Clique para selecionar um arquivo
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Formatos aceitos: .pdf, .png, .jpg, .jpeg, .webp (até 10 MB)
                  </p>
                </div>
              </label>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl border border-[#512462]/20 bg-[#F3ECF6]/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  {filePreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={filePreviewUrl}
                      alt="Pré-visualização do arquivo selecionado"
                      className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#512462]/20 bg-white text-[#512462]">
                      <FileText className="h-6 w-6" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1E293B]">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {formatFileSize(selectedFile.size)} ·{" "}
                      {selectedFile.type === "application/pdf"
                        ? "Documento PDF"
                        : "Imagem"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) {
                      fileInputRef.current.value = "";
                    }
                  }}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Trocar
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              id="attachment-file-input"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="sr-only"
            />
          </div>

          {/* Category Chips */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#1E293B]">
              Categoria *
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {CATEGORY_ORDER.map((cat) => {
                const meta = CATEGORY_META[cat];
                const Icon = meta.icon;
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? "border-[#512462] bg-[#F3ECF6]/60 ring-2 ring-[#512462]/15"
                        : "border-slate-200 bg-[#FAFAFA] hover:border-slate-300"
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? "bg-[#512462] text-white"
                          : "bg-white text-slate-500 border border-slate-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1E293B]">
                        {meta.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                        {meta.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title & Date */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="attachment-title-input"
                className="block text-xs font-semibold text-[#1E293B]"
              >
                Título *
              </label>
              <input
                id="attachment-title-input"
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Ultrassonografia abdominal — Clínica Parceira"
                className="w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2.5 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#512462]/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="attachment-date-input"
                className="block text-xs font-semibold text-[#1E293B]"
              >
                Data do exame/foto (opcional)
              </label>
              <input
                id="attachment-date-input"
                type="date"
                value={capturedAt}
                onChange={(e) => setCapturedAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2.5 text-sm text-[#1E293B] focus:border-[#512462] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#512462]/15"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="attachment-notes-input"
                className="block text-xs font-semibold text-[#1E293B]"
              >
                Observação (opcional)
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {notes.length}/1000
              </span>
            </div>
            <textarea
              id="attachment-notes-input"
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anotações clínicas relevantes sobre este laudo ou evolução fotográfica..."
              className="w-full resize-y rounded-xl border border-slate-200 bg-[#FAFAFA] px-3.5 py-2.5 text-sm text-[#1E293B] placeholder:text-slate-400 focus:border-[#512462] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#512462]/15"
            />
          </div>

          {/* Form Footer */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={handleCloseForm}
              disabled={submitting}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedFile}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#512462] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3f1c4d] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Enviando anexo...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Salvar Anexo
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Chips */}
      <div
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-3.5"
        role="tablist"
        aria-label="Filtrar anexos por categoria"
      >
        {(
          [
            { value: "all", label: "Todos" },
            { value: "imaging_report", label: "Laudo de Imagem" },
            { value: "clinical_photo", label: "Foto Clínica" },
            { value: "other", label: "Outro" },
          ] as const
        ).map((opt) => {
          const isSelected = activeCategory === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveCategory(opt.value)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isSelected
                  ? "bg-[#512462] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-[#F3ECF6] hover:text-[#512462]"
              }`}
            >
              <span>{opt.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  isSelected
                    ? "bg-white/20 text-white"
                    : "bg-white text-slate-500"
                }`}
              >
                {counts[opt.value]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
          aria-busy="true"
          aria-label="Carregando anexos"
        >
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="aspect-[16/10] bg-slate-200" />
              <div className="space-y-2.5 p-4">
                <div className="h-4 w-24 rounded-full bg-slate-200" />
                <div className="h-4 w-3/4 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Erro ao carregar anexos</p>
              <p className="mt-0.5 text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAttachments()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100/60 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredAttachments.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3ECF6] text-[#512462]">
            <Paperclip className="h-6 w-6" aria-hidden="true" />
          </span>
          <h3 className="mt-3 text-sm font-bold text-[#1E293B]">
            {attachments.length === 0
              ? "Nenhum anexo cadastrado ainda"
              : "Nenhum anexo nesta categoria"}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm">
            {attachments.length === 0
              ? "Adicione laudos de imagem (ultrassom, ecocardiograma, raio-X), fotos clínicas ou documentos enviados pelo Responsável Legal."
              : "Selecione outra categoria ou clique em 'Todos' para visualizar os demais arquivos."}
          </p>
          {attachments.length === 0 ? (
            <button
              type="button"
              onClick={handleOpenForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#512462] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#3f1c4d] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Adicionar primeiro anexo
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#F3ECF6] px-4 py-2 text-xs font-semibold text-[#512462] transition hover:bg-[#e8dbf0] cursor-pointer"
            >
              Ver todos os anexos
            </button>
          )}
        </div>
      )}

      {/* Attachments Cards Grid */}
      {!loading && !error && filteredAttachments.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredAttachments.map((att) => {
            const meta = CATEGORY_META[att.category] ?? CATEGORY_META.other;
            const CategoryIcon = meta.icon;
            const isImage = att.mimeType.startsWith("image/");
            const fileUrl = `/api/attachments/${att.id}/file`;
            const displayDate = att.capturedAt ?? att.createdAt;
            const dateLabel = att.capturedAt ? "Data do registro" : "Enviado em";

            return (
              <article
                key={att.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-[#512462]/30 hover:shadow-sm"
              >
                {/* Preview Frame */}
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative block aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-[#F3ECF6]/50"
                  title={`Abrir ${att.title} em nova aba`}
                >
                  {isImage ? (
                    <AttachmentImagePreview src={fileUrl} alt={att.title} />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F3ECF6] via-[#F3ECF6]/70 to-white text-[#512462]">
                      <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-xs ring-1 ring-[#512462]/15">
                        <FileText className="h-7 w-7" aria-hidden="true" />
                      </span>
                      <span className="rounded-full bg-[#512462]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#512462]">
                        PDF
                      </span>
                    </div>
                  )}
                </a>

                {/* Card Content */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      <CategoryIcon className="h-3 w-3" aria-hidden="true" />
                      {meta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 tabular-nums">
                      <HardDrive className="h-3 w-3" aria-hidden="true" />
                      {formatFileSize(att.sizeBytes)}
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-sm font-bold leading-snug text-[#1E293B]">
                    {att.title}
                  </h3>

                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {dateLabel}:{" "}
                      <span className="font-medium text-slate-700">
                        {formatDateBr(displayDate)}
                      </span>
                    </span>
                  </p>

                  {att.notes && (
                    <p className="mt-2.5 rounded-xl bg-[#FAFAFA] px-3 py-2 text-xs leading-relaxed text-slate-600 line-clamp-3">
                      {att.notes}
                    </p>
                  )}

                  {/* Footer Actions */}
                  <div className="mt-auto pt-4">
                    <div className="flex items-center gap-2 border-t border-slate-100 pt-3.5">
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F3ECF6] px-3 py-2 text-xs font-semibold text-[#512462] transition hover:bg-[#e7daf0]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Abrir
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDelete(att);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 cursor-pointer"
                        aria-label={`Excluir anexo ${att.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-attachment-modal-title"
          onClick={() => {
            if (!deleting) setConfirmDelete(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  id="delete-attachment-modal-title"
                  className="text-base font-bold text-[#1E293B]"
                >
                  Excluir anexo?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  O arquivo{" "}
                  <span className="font-semibold text-[#1E293B]">
                    &ldquo;{confirmDelete.title}&rdquo;
                  </span>{" "}
                  será removido permanentemente deste prontuário. Essa ação não
                  pode ser desfeita.
                </p>
              </div>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
              >
                {deleting ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Confirmar exclusão
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
