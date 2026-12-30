import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { and, count, eq, isNotNull, ne } from "drizzle-orm";
import type { DocumentPayload } from "../lib/api-types";
import { documents } from "./schema";

function loadEnvIfNeeded(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "app/.env"),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

async function writeFileAtomically(
  targetPath: string,
  buffer: Buffer,
): Promise<void> {
  const dir = path.dirname(targetPath);
  await fsp.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await fsp.writeFile(tmpPath, buffer);
    await fsp.rename(tmpPath, targetPath);
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

function formatLogArg(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return arg.message;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

async function runWithWrapWarningCapture<T>(
  fn: () => Promise<T>,
  onWrapWarning: (message: string) => void,
): Promise<T> {
  const origWarn = console.warn;
  const origError = console.error;
  const wrapRegex = /can't wrap between pages/i;

  const inspect = (args: unknown[]) => {
    const joined = args.map(formatLogArg).join(" ");
    if (wrapRegex.test(joined)) {
      onWrapWarning(joined);
    }
  };

  console.warn = (...args: unknown[]) => {
    inspect(args);
    origWarn(...args);
  };
  console.error = (...args: unknown[]) => {
    inspect(args);
    origError(...args);
  };

  try {
    return await fn();
  } finally {
    console.warn = origWarn;
    console.error = origError;
  }
}

async function regenerateUnsignedPdfs(): Promise<void> {
  loadEnvIfNeeded();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set.");
  }

  const { db, queryClient } = await import("./index");
  const { loadIssuerSnapshot, loadPetDocumentContext } = await import(
    "../app/api/documents/_lib"
  );
  const { renderDocumentPdfBuffer } = await import(
    "../lib/pdf/render-documents"
  );
  const { resolveSafeStoragePath } = await import(
    "../lib/storage/private-files"
  );

  try {
    const [signedRow] = await db
      .select({ value: count() })
      .from(documents)
      .where(ne(documents.signatureMode, "unsigned"));
    const skippedSigned = Number(signedRow?.value ?? 0);

    const unsignedDocs = await db
      .select({
        id: documents.id,
        docCode: documents.docCode,
        docType: documents.docType,
        petId: documents.petId,
        title: documents.title,
        payloadJson: documents.payloadJson,
        pdfUrl: documents.pdfUrl,
      })
      .from(documents)
      .where(
        and(
          eq(documents.signatureMode, "unsigned"),
          isNotNull(documents.pdfUrl),
          ne(documents.docType, "clinic_settlement_pdf"),
        ),
      );

    const issuer = await loadIssuerSnapshot(db);
    const contextCache = new Map<
      string,
      Awaited<ReturnType<typeof loadPetDocumentContext>>
    >();

    const perDocType: Record<string, number> = {};
    let regenerated = 0;
    let wrapWarnings = 0;
    let errors = 0;

    for (const doc of unsignedDocs) {
      if (!doc.pdfUrl || doc.docType === "clinic_settlement_pdf") {
        continue;
      }

      try {
        if (
          !doc.payloadJson ||
          typeof doc.payloadJson !== "object" ||
          Array.isArray(doc.payloadJson)
        ) {
          throw new Error("Invalid payloadJson (expected object).");
        }

        let context = contextCache.get(doc.petId);
        if (context === undefined) {
          context = await loadPetDocumentContext(doc.petId, db);
          contextCache.set(doc.petId, context);
        }

        if (!context) {
          throw new Error(`Pet context not found for petId=${doc.petId}.`);
        }

        const payload = doc.payloadJson as unknown as DocumentPayload;

        const pdfBuffer = await runWithWrapWarningCapture(
          () =>
            renderDocumentPdfBuffer({
              docCode: doc.docCode,
              title: doc.title,
              payload,
              issuer,
              patient: context.patient,
              legalGuardian: context.legalGuardian,
            }),
          (msg) => {
            wrapWarnings += 1;
            console.warn(
              `[regenerate-unsigned-pdfs] Wrap warning on ${doc.docCode} (${doc.docType}): ${msg}`,
            );
          },
        );

        const targetPath = resolveSafeStoragePath(doc.pdfUrl);
        await writeFileAtomically(targetPath, pdfBuffer);

        regenerated += 1;
        perDocType[doc.docType] = (perDocType[doc.docType] ?? 0) + 1;
      } catch (err) {
        errors += 1;
        console.error(
          `[regenerate-unsigned-pdfs] Error on ${doc.docCode} (${doc.docType}):`,
          err,
        );
      }
    }

    console.log(
      `[regenerate-unsigned-pdfs] Summary: regenerated=${regenerated} skippedSigned=${skippedSigned} wrapWarnings=${wrapWarnings} errors=${errors}`,
    );
    console.log(
      `[regenerate-unsigned-pdfs] Per docType: ${JSON.stringify(perDocType)}`,
    );

    if (errors > 0) {
      process.exitCode = 1;
    }
  } finally {
    await queryClient.end();
  }
}

regenerateUnsignedPdfs()
  .then(() => {
    if (!process.exitCode) {
      console.log("[regenerate-unsigned-pdfs] Completed successfully.");
    }
  })
  .catch((err) => {
    console.error("[regenerate-unsigned-pdfs] Fatal error:", err);
    process.exitCode = 1;
  });
