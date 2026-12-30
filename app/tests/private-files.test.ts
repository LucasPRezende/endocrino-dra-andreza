import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  InvalidLabFileError,
  MAX_LAB_FILE_BYTES,
  UnsafeStoragePathError,
  deletePrivateLabFile,
  detectMagicMimeType,
  isSafeStorageKey,
  readPrivateLabFile,
  resolveSafeStoragePath,
  savePrivateLabFile,
} from "@/lib/storage/private-files";

const PET_ID = "11111111-1111-4111-8111-111111111111";

const PDF_HEADER = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");
const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_HEADER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "endocrino-private-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("armazenamento privado de laudos (Sprint 3)", () => {
  describe("detectMagicMimeType", () => {
    it("aceita assinaturas reais de PDF, PNG, JPEG e WEBP", () => {
      expect(detectMagicMimeType(PDF_HEADER)).toEqual({
        mimeType: "application/pdf",
        ext: "pdf",
      });
      expect(detectMagicMimeType(PNG_HEADER)).toEqual({
        mimeType: "image/png",
        ext: "png",
      });
      expect(detectMagicMimeType(JPEG_HEADER)).toEqual({
        mimeType: "image/jpeg",
        ext: "jpg",
      });
      expect(detectMagicMimeType(WEBP_HEADER)).toEqual({
        mimeType: "image/webp",
        ext: "webp",
      });
    });

    it("rejeita HTML, executável MZ, texto puro e buffer vazio", () => {
      expect(
        detectMagicMimeType(Buffer.from("<html><script>alert(1)</script></html>")),
      ).toBeNull();
      expect(
        detectMagicMimeType(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03])),
      ).toBeNull();
      expect(detectMagicMimeType(Buffer.from("texto comum"))).toBeNull();
      expect(detectMagicMimeType(Buffer.alloc(0))).toBeNull();
    });
  });

  describe("isSafeStorageKey e resolveSafeStoragePath", () => {
    it("aceita chave relativa válida e bloqueia traversal, null bytes, barras invertidas e public/", async () => {
      const root = await makeTempRoot();
      const safeKey = `lab-reports/${PET_ID}/laudo-01.pdf`;

      expect(isSafeStorageKey(safeKey)).toBe(true);
      const resolved = resolveSafeStoragePath(safeKey, root);
      expect(resolved.startsWith(path.resolve(root))).toBe(true);

      const unsafeKeys = [
        "../secret.pdf",
        "lab-reports/../../etc/passwd",
        "lab-reports/%2e%2e/secret.pdf",
        "lab-reports\\pet\\file.pdf",
        "/etc/passwd",
        "C:\\Windows\\system32\\cmd.exe",
        "lab-reports/file\0.pdf",
        "",
        "lab-reports/./file.pdf",
      ];

      for (const badKey of unsafeKeys) {
        expect(isSafeStorageKey(badKey)).toBe(false);
        expect(() => resolveSafeStoragePath(badKey, root)).toThrow(
          UnsafeStoragePathError,
        );
      }

      expect(() => resolveSafeStoragePath(safeKey, "public")).toThrow(
        UnsafeStoragePathError,
      );
      expect(() => resolveSafeStoragePath(safeKey, "public/uploads")).toThrow(
        UnsafeStoragePathError,
      );
    });
  });

  describe("savePrivateLabFile, readPrivateLabFile e deletePrivateLabFile", () => {
    it("salva, lê com verificação de magic bytes e remove arquivo em STORAGE_ROOT temporário", async () => {
      const root = await makeTempRoot();

      const saved = await savePrivateLabFile({
        petId: PET_ID,
        buffer: PDF_HEADER,
        customRoot: root,
      });

      expect(saved.storageKey).toMatch(
        new RegExp(`^lab-reports/${PET_ID}/[0-9a-f-]+\\.pdf$`),
      );
      expect(saved.mimeType).toBe("application/pdf");
      expect(saved.sizeBytes).toBe(PDF_HEADER.length);

      const readBack = await readPrivateLabFile(saved.storageKey, root);
      expect(readBack.mimeType).toBe("application/pdf");
      expect(readBack.buffer.equals(PDF_HEADER)).toBe(true);

      await deletePrivateLabFile(saved.storageKey, root);
      // Remoção idempotente se chamado novamente
      await expect(
        deletePrivateLabFile(saved.storageKey, root),
      ).resolves.toBeUndefined();

      await expect(readPrivateLabFile(saved.storageKey, root)).rejects.toThrow();
    });

    it("rejeita arquivo acima de 10 MB e petId inválido", async () => {
      const root = await makeTempRoot();
      const oversized = Buffer.alloc(MAX_LAB_FILE_BYTES + 1, 0x25);
      oversized.set(PDF_HEADER, 0);

      await expect(
        savePrivateLabFile({
          petId: PET_ID,
          buffer: oversized,
          customRoot: root,
        }),
      ).rejects.toThrow(InvalidLabFileError);

      await expect(
        savePrivateLabFile({
          petId: "../evil",
          buffer: PDF_HEADER,
          customRoot: root,
        }),
      ).rejects.toThrow(UnsafeStoragePathError);
    });
  });
});
