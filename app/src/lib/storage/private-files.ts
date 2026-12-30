import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/env";

export const MAX_LAB_FILE_BYTES = 10 * 1024 * 1024;

export type LabFileMimeType =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "image/webp";

export type LabFileExtension = "pdf" | "png" | "jpg" | "webp";

export interface DetectedLabFileType {
  mimeType: LabFileMimeType;
  ext: LabFileExtension;
}

export class InvalidLabFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidLabFileError";
  }
}

export class UnsafeStoragePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeStoragePathError";
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DOC_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$/;

const EXT_TO_MIME: Record<string, LabFileMimeType> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * Valida magic bytes reais do arquivo (PDF, PNG, JPEG ou WEBP),
 * ignorando extensão ou Content-Type enviado pelo cliente.
 */
export function detectMagicMimeType(
  buffer: Buffer,
): DetectedLabFileType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: "application/pdf", ext: "pdf" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }

  return null;
}

/**
 * Garante que a chave relativa de armazenamento não contém traversal, null bytes,
 * barras invertidas, caminhos absolutos ou caracteres inseguros.
 */
export function isSafeStorageKey(key: string): boolean {
  if (typeof key !== "string" || key.length === 0 || key.length > 500) {
    return false;
  }
  if (key.includes("\0") || key.includes("\\")) {
    return false;
  }
  if (key.startsWith("/") || /^[a-zA-Z]:/.test(key)) {
    return false;
  }

  const segments = key.split("/");
  if (segments.length === 0) {
    return false;
  }

  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === "." ||
      segment === ".." ||
      !/^[a-zA-Z0-9._-]+$/.test(segment)
    ) {
      return false;
    }
  }

  return true;
}

function resolveStorageRoot(customRoot?: string): string {
  let rawRoot: string;

  if (customRoot && customRoot.trim()) {
    rawRoot = customRoot.trim();
  } else {
    try {
      rawRoot = getEnv().STORAGE_ROOT;
    } catch {
      rawRoot = process.env.STORAGE_ROOT?.trim() || "./data/uploads";
    }
  }

  const resolved = path.resolve(rawRoot);
  const publicDir = path.resolve("public");
  const publicPrefix = publicDir.endsWith(path.sep)
    ? publicDir
    : `${publicDir}${path.sep}`;

  if (resolved === publicDir || resolved.startsWith(publicPrefix)) {
    throw new UnsafeStoragePathError(
      "STORAGE_ROOT não pode apontar para o diretório público.",
    );
  }

  return resolved;
}

/**
 * Resolve o caminho absoluto mantendo-o estritamente contido dentro de STORAGE_ROOT.
 */
export function resolveSafeStoragePath(
  relativeKey: string,
  customRoot?: string,
): string {
  if (!isSafeStorageKey(relativeKey)) {
    throw new UnsafeStoragePathError("Chave de arquivo privado inválida.");
  }

  const root = resolveStorageRoot(customRoot);
  const resolved = path.resolve(root, relativeKey);
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;

  if (!resolved.startsWith(rootPrefix)) {
    throw new UnsafeStoragePathError(
      "Tentativa de acesso fora do diretório privado bloqueada.",
    );
  }

  return resolved;
}

export function getMimeTypeFromStorageKey(
  storageKey: string | null | undefined,
): LabFileMimeType | null {
  if (!storageKey || !isSafeStorageKey(storageKey)) {
    return null;
  }
  const ext = path.posix.extname(storageKey).slice(1).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

export interface SavePrivateLabFileInput {
  petId: string;
  buffer: Buffer;
  customRoot?: string;
}

export interface SavePrivateLabFileResult {
  storageKey: string;
  mimeType: LabFileMimeType;
  sizeBytes: number;
}

export async function savePrivateLabFile(
  input: SavePrivateLabFileInput,
): Promise<SavePrivateLabFileResult> {
  if (!UUID_REGEX.test(input.petId)) {
    throw new UnsafeStoragePathError("Identificador do paciente inválido.");
  }

  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new InvalidLabFileError("Arquivo vazio ou inválido.");
  }

  if (input.buffer.length > MAX_LAB_FILE_BYTES) {
    throw new InvalidLabFileError(
      "O arquivo excede o limite máximo de 10 MB.",
    );
  }

  const detected = detectMagicMimeType(input.buffer);
  if (!detected) {
    throw new InvalidLabFileError(
      "Formato de arquivo não permitido. Envie PDF, PNG, JPEG ou WEBP válido.",
    );
  }

  const fileUuid = randomUUID();
  const storageKey = `lab-reports/${input.petId}/${fileUuid}.${detected.ext}`;
  const fullPath = resolveSafeStoragePath(storageKey, input.customRoot);

  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.buffer, { flag: "wx" });

  return {
    storageKey,
    mimeType: detected.mimeType,
    sizeBytes: input.buffer.length,
  };
}

export async function readPrivateLabFile(
  storageKey: string,
  customRoot?: string,
): Promise<{ buffer: Buffer; mimeType: LabFileMimeType }> {
  const fullPath = resolveSafeStoragePath(storageKey, customRoot);
  const buffer = await readFile(fullPath);
  const detected = detectMagicMimeType(buffer);

  if (!detected) {
    throw new InvalidLabFileError(
      "Arquivo armazenado possui assinatura inválida ou corrompida.",
    );
  }

  return {
    buffer,
    mimeType: detected.mimeType,
  };
}

export async function deletePrivateLabFile(
  storageKey: string,
  customRoot?: string,
): Promise<void> {
  const fullPath = resolveSafeStoragePath(storageKey, customRoot);
  try {
    await unlink(fullPath);
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "ENOENT"
    ) {
      return;
    }
    throw err;
  }
}

export type DocumentPdfVariant = "original" | "signed";

export interface SavePrivateDocumentPdfInput {
  petId: string;
  docCode: string;
  variant?: DocumentPdfVariant;
  buffer: Buffer;
  customRoot?: string;
}

export interface SavePrivateDocumentPdfResult {
  storageKey: string;
  mimeType: "application/pdf";
  sizeBytes: number;
}

/**
 * Persiste PDF timbrado (original ou assinado) no diretório privado fora de public/.
 */
export async function savePrivateDocumentPdf(
  input: SavePrivateDocumentPdfInput,
): Promise<SavePrivateDocumentPdfResult> {
  if (!UUID_REGEX.test(input.petId)) {
    throw new UnsafeStoragePathError("Identificador do paciente inválido.");
  }

  if (typeof input.docCode !== "string" || !DOC_CODE_REGEX.test(input.docCode)) {
    throw new UnsafeStoragePathError("Código de documento inválido.");
  }

  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new InvalidLabFileError("Arquivo PDF vazio ou inválido.");
  }

  if (input.buffer.length > MAX_LAB_FILE_BYTES) {
    throw new InvalidLabFileError(
      "O arquivo PDF excede o limite máximo de 10 MB.",
    );
  }

  const detected = detectMagicMimeType(input.buffer);
  if (!detected || detected.mimeType !== "application/pdf") {
    throw new InvalidLabFileError(
      "Formato inválido. Apenas arquivos PDF (%PDF-) são permitidos.",
    );
  }

  const variant: DocumentPdfVariant = input.variant ?? "original";
  const suffix = variant === "signed" ? "-signed" : "";
  const storageKey = `documents/${input.petId}/${input.docCode}${suffix}.pdf`;
  const fullPath = resolveSafeStoragePath(storageKey, input.customRoot);

  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.buffer);

  return {
    storageKey,
    mimeType: "application/pdf",
    sizeBytes: input.buffer.length,
  };
}

/**
 * Lê um PDF privado validando path traversal e magic bytes "%PDF-".
 */
export async function readPrivateDocumentPdf(
  storageKey: string,
  customRoot?: string,
): Promise<{ buffer: Buffer; mimeType: "application/pdf" }> {
  const fullPath = resolveSafeStoragePath(storageKey, customRoot);
  const buffer = await readFile(fullPath);
  const detected = detectMagicMimeType(buffer);

  if (!detected || detected.mimeType !== "application/pdf") {
    throw new InvalidLabFileError(
      "Documento armazenado não possui assinatura PDF válida.",
    );
  }

  return {
    buffer,
    mimeType: "application/pdf",
  };
}

/**
 * Remove um PDF privado com proteção contra path traversal, ignorando ENOENT.
 */
export async function deletePrivateDocumentPdf(
  storageKey: string,
  customRoot?: string,
): Promise<void> {
  return deletePrivateLabFile(storageKey, customRoot);
}

export interface SavePrivateAttachmentFileInput {
  petId: string;
  buffer: Buffer;
  customRoot?: string;
}

export interface SavePrivateAttachmentFileResult {
  storageKey: string;
  mimeType: LabFileMimeType;
  sizeBytes: number;
}

/**
 * Persiste anexo clínico do paciente (laudo de imagem, foto clínica ou outro)
 * sob `attachments/<petId>/<uuid>.<ext>` fora de public/, validando magic bytes.
 */
export async function savePrivateAttachmentFile(
  input: SavePrivateAttachmentFileInput,
): Promise<SavePrivateAttachmentFileResult> {
  if (!UUID_REGEX.test(input.petId)) {
    throw new UnsafeStoragePathError("Identificador do paciente inválido.");
  }

  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new InvalidLabFileError("Arquivo vazio ou inválido.");
  }

  if (input.buffer.length > MAX_LAB_FILE_BYTES) {
    throw new InvalidLabFileError(
      "O arquivo excede o limite máximo de 10 MB.",
    );
  }

  const detected = detectMagicMimeType(input.buffer);
  if (!detected) {
    throw new InvalidLabFileError(
      "Formato de arquivo não permitido. Envie PDF, PNG, JPEG ou WEBP válido.",
    );
  }

  const fileUuid = randomUUID();
  const storageKey = `attachments/${input.petId}/${fileUuid}.${detected.ext}`;
  const fullPath = resolveSafeStoragePath(storageKey, input.customRoot);

  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, input.buffer, { flag: "wx" });

  return {
    storageKey,
    mimeType: detected.mimeType,
    sizeBytes: input.buffer.length,
  };
}

/**
 * Remove um anexo clínico privado com proteção contra path traversal, ignorando ENOENT.
 */
export async function deletePrivateAttachmentFile(
  storageKey: string,
  customRoot?: string,
): Promise<void> {
  return deletePrivateLabFile(storageKey, customRoot);
}
