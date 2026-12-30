import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { and, count, eq, isNotNull } from "drizzle-orm";
import type { ReferralReportPayload } from "../lib/api-types";
import {
  classifyVetSmartReferralSpecialty,
  parseVetSmartDietNotes,
} from "../lib/vetsmart-migration-cleanup";
import { auditLogs, documents, guidanceBlocks, pets } from "./schema";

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

async function normalizeVetSmartMigrated(): Promise<void> {
  loadEnvIfNeeded();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set.");
  }

  const { db, queryClient } = await import("./index");
  const { loadIssuerSnapshot, loadPetDocumentContext } = await import(
    "../app/api/documents/_lib"
  );
  const { ensureDefaultGuidanceBlocks } = await import(
    "../lib/guidance-blocks"
  );
  const { renderDocumentPdfBuffer } = await import(
    "../lib/pdf/render-documents"
  );
  const { resolveSafeStoragePath } = await import(
    "../lib/storage/private-files"
  );

  try {
    let petsNormalized = 0;
    let movedSize = 0;
    let movedTemperament = 0;
    let movedChronicConditions = 0;
    let movedInternalNotes = 0;
    let referralsUpdated = 0;
    let referralsPdfRegenerated = 0;

    // 1. Normalize pets.diet_notes -> structured columns without data loss
    const petsWithDietNotes = await db
      .select({
        id: pets.id,
        dietNotes: pets.dietNotes,
        size: pets.size,
        temperament: pets.temperament,
        chronicConditions: pets.chronicConditions,
        internalNotes: pets.internalNotes,
      })
      .from(pets)
      .where(isNotNull(pets.dietNotes));

    for (const row of petsWithDietNotes) {
      const parsed = parseVetSmartDietNotes(row.dietNotes, {
        size: row.size,
        temperament: row.temperament,
        chronicConditions: row.chronicConditions,
        internalNotes: row.internalNotes,
      });

      if (!parsed.changed) {
        continue;
      }

      await db
        .update(pets)
        .set({
          dietNotes: parsed.dietNotes,
          size: parsed.size,
          temperament: parsed.temperament,
          chronicConditions: parsed.chronicConditions,
          internalNotes: parsed.internalNotes,
        })
        .where(eq(pets.id, row.id));

      petsNormalized += 1;
      if (parsed.size !== (row.size ?? null)) movedSize += 1;
      if (parsed.temperament !== (row.temperament ?? null)) {
        movedTemperament += 1;
      }
      if (parsed.chronicConditions !== (row.chronicConditions ?? null)) {
        movedChronicConditions += 1;
      }
      if (parsed.internalNotes !== (row.internalNotes ?? null)) {
        movedInternalNotes += 1;
      }
    }

    // 2. Normalize unsigned referral_report documents lacking reportMode
    const unsignedReferrals = await db
      .select({
        id: documents.id,
        docCode: documents.docCode,
        petId: documents.petId,
        title: documents.title,
        payloadJson: documents.payloadJson,
        pdfUrl: documents.pdfUrl,
      })
      .from(documents)
      .where(
        and(
          eq(documents.docType, "referral_report"),
          eq(documents.signatureMode, "unsigned"),
        ),
      );

    const issuer =
      unsignedReferrals.length > 0 ? await loadIssuerSnapshot(db) : null;

    for (const doc of unsignedReferrals) {
      const rawPayload =
        doc.payloadJson &&
        typeof doc.payloadJson === "object" &&
        !Array.isArray(doc.payloadJson)
          ? (doc.payloadJson as Record<string, unknown>)
          : null;

      if (!rawPayload || rawPayload.reportMode) {
        continue;
      }

      const referralReason =
        typeof rawPayload.referralReason === "string"
          ? rawPayload.referralReason
          : "";

      const targetSpecialty = classifyVetSmartReferralSpecialty(
        doc.title,
        referralReason,
      );

      const updatedPayload: ReferralReportPayload = {
        ...(rawPayload as unknown as ReferralReportPayload),
        docType: "referral_report",
        issueDate:
          typeof rawPayload.issueDate === "string"
            ? rawPayload.issueDate
            : new Date().toISOString().slice(0, 10),
        city:
          typeof rawPayload.city === "string"
            ? rawPayload.city
            : "Volta Redonda",
        referralReason,
        clinicalFindings:
          typeof rawPayload.clinicalFindings === "string"
            ? rawPayload.clinicalFindings
            : "",
        labSummary:
          typeof rawPayload.labSummary === "string"
            ? rawPayload.labSummary
            : "",
        currentDiagnosis:
          typeof rawPayload.currentDiagnosis === "string"
            ? rawPayload.currentDiagnosis
            : "",
        activeMedications:
          typeof rawPayload.activeMedications === "string"
            ? rawPayload.activeMedications
            : "",
        clinicalAlerts:
          typeof rawPayload.clinicalAlerts === "string"
            ? rawPayload.clinicalAlerts
            : "",
        reportMode: "specialist_referral",
        targetSpecialty,
      };

      await db
        .update(documents)
        .set({ payloadJson: updatedPayload })
        .where(eq(documents.id, doc.id));

      referralsUpdated += 1;

      if (doc.pdfUrl && issuer) {
        const context = await loadPetDocumentContext(doc.petId, db);
        if (context) {
          const pdfBuffer = await renderDocumentPdfBuffer({
            docCode: doc.docCode,
            title: doc.title,
            payload: updatedPayload,
            issuer,
            patient: context.patient,
            legalGuardian: context.legalGuardian,
          });
          const targetPath = resolveSafeStoragePath(doc.pdfUrl);
          await writeFileAtomically(targetPath, pdfBuffer);
          referralsPdfRegenerated += 1;
        }
      }
    }

    // 3. Ensure default guidance blocks are seeded
    await ensureDefaultGuidanceBlocks(db);
    const [guidanceCountRow] = await db
      .select({ value: count() })
      .from(guidanceBlocks);
    const guidanceBlocksCount = Number(guidanceCountRow?.value ?? 0);

    // 4. Record aggregate audit log (zero PII)
    await db.insert(auditLogs).values({
      action: "vetsmart.onda3_normalized",
      entityType: "system",
      metadataJson: {
        petsNormalized,
        movedSize,
        movedTemperament,
        movedChronicConditions,
        movedInternalNotes,
        referralsUpdated,
        referralsPdfRegenerated,
        guidanceBlocksCount,
      },
    });

    console.log(
      `[normalize-vetsmart] Done: petsNormalized=${petsNormalized} movedSize=${movedSize} movedTemperament=${movedTemperament} movedChronicConditions=${movedChronicConditions} movedInternalNotes=${movedInternalNotes} referralsUpdated=${referralsUpdated} referralsPdfRegenerated=${referralsPdfRegenerated} guidanceBlocksCount=${guidanceBlocksCount}`,
    );
  } finally {
    await queryClient.end();
  }
}

normalizeVetSmartMigrated()
  .then(() => {
    console.log("[normalize-vetsmart] Completed successfully.");
  })
  .catch((err) => {
    console.error("[normalize-vetsmart] Failed:", err);
    process.exitCode = 1;
  });
