import { and, eq, like } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db";
import {
  documents,
  partnerClinics,
  pets,
  prescriptionTemplates,
  settings,
  tutors,
} from "@/db/schema";
import type {
  AttachedGuidanceBlock,
  ConsentTermPayload,
  DocumentDTO,
  DocumentPayload,
  DocumentType,
  LabOrderPayload,
  PaymentReceiptPayload,
  PrescriptionTemplateDTO,
  ReferralReportPayload,
  RxCompoundedPayload,
  RxControlledPayload,
  RxSimplePayload,
} from "@/lib/api-types";
import { getCfmvTermTemplate } from "@/lib/cfmv-terms";
import {
  DOCUMENT_CODE_PREFIX,
  REFERRAL_SPECIALTY_PRESETS,
  RX_CONTROLLED_CATEGORY_META,
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
  formatControlledRxNumber,
  formatDocumentCode,
} from "@/lib/documents-domain";
import type {
  PdfIssuerInfo,
  PdfLegalGuardianHeaderInfo,
  PdfPatientHeaderInfo,
} from "@/lib/pdf/PdfLetterheadLayout";
import type { createDocumentSchema } from "@/lib/validators/documents";

export type DocumentRow = typeof documents.$inferSelect;
export type PrescriptionTemplateRow = typeof prescriptionTemplates.$inferSelect;
export type DbSelectExecutor = Pick<typeof db, "select">;

export interface PetDocumentContext {
  pet: typeof pets.$inferSelect;
  tutor: typeof tutors.$inferSelect;
  referringClinic: typeof partnerClinics.$inferSelect | null;
  patient: PdfPatientHeaderInfo;
  legalGuardian: PdfLegalGuardianHeaderInfo;
}

export function toDocumentDTO(row: DocumentRow): DocumentDTO {
  return {
    id: row.id,
    docCode: row.docCode,
    appointmentId: row.appointmentId ?? null,
    financialEntryId: row.financialEntryId ?? null,
    petId: row.petId,
    docType: row.docType,
    title: row.title,
    payloadJson:
      row.payloadJson && typeof row.payloadJson === "object"
        ? (row.payloadJson as DocumentPayload | Record<string, unknown>)
        : {},
    hasPdf: Boolean(row.pdfUrl),
    hasSignedPdf: Boolean(row.signedPdfUrl),
    signatureMode: row.signatureMode,
    signedAt: row.signedAt ? row.signedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toPrescriptionTemplateDTO(
  row: PrescriptionTemplateRow,
): PrescriptionTemplateDTO {
  const rawItems = row.itemsJson;
  const itemsJson =
    Array.isArray(rawItems) ||
    (rawItems !== null && typeof rawItems === "object")
      ? (rawItems as Record<string, unknown> | Array<Record<string, unknown>>)
      : {};

  return {
    id: row.id,
    title: row.title,
    docType: row.docType,
    conditionTag: row.conditionTag ?? null,
    itemsJson,
    usageCount: row.usageCount,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Gera o próximo código sequencial (ex.: RX-2026-0001) para o prefixo e ano informados.
 */
export async function generateNextDocCode(
  tx: DbSelectExecutor,
  docType: DocumentType,
  year: number,
): Promise<string> {
  const prefix = DOCUMENT_CODE_PREFIX[docType];
  const codePrefix = `${prefix}-${year}-`;

  const existing = await tx
    .select({ docCode: documents.docCode })
    .from(documents)
    .where(like(documents.docCode, `${codePrefix}%`));

  let maxSeq = 0;
  for (const row of existing) {
    if (!row.docCode.startsWith(codePrefix)) continue;
    const suffix = row.docCode.slice(codePrefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isSafeInteger(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }

  return formatDocumentCode(docType, year, maxSeq + 1);
}

/**
 * Gera o próximo número sequencial de receita de controle especial baseado no
 * Cadastro MAPA (ex.: MV00480272022-0001-2026), acompanhando a sequência `CE-${year}-%`.
 */
export async function generateNextControlledNumber(
  tx: DbSelectExecutor,
  mapaRegistration: string | null | undefined,
  year: number,
): Promise<string> {
  const codePrefix = `CE-${year}-`;

  const existing = await tx
    .select({ docCode: documents.docCode })
    .from(documents)
    .where(
      and(
        eq(documents.docType, "rx_controlled"),
        like(documents.docCode, `${codePrefix}%`),
      ),
    );

  let maxSeq = 0;
  for (const row of existing) {
    if (!row.docCode.startsWith(codePrefix)) continue;
    const suffix = row.docCode.slice(codePrefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isSafeInteger(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }

  return formatControlledRxNumber(mapaRegistration, year, maxSeq + 1);
}

/**
 * Lê o snapshot da médica veterinária emissora na tabela `settings` com fallback institucional CFMV.
 */
export async function loadIssuerSnapshot(
  executor: DbSelectExecutor = db,
): Promise<PdfIssuerInfo> {
  const [row] = await executor.select().from(settings).limit(1);

  if (!row) {
    return {
      vetName: "Andreza Moreira",
      crmv: "CRMV-RJ Nº 17386",
      mapaRegistration: "MV00480272022",
      cpfCnpj: null,
      phone: "(24) 99999-9999",
      email: "andreza.moreiras.vet@gmail.com",
    };
  }

  return {
    vetName: row.vetName || "Andreza Moreira",
    crmv: row.crmv || "CRMV-RJ Nº 17386",
    mapaRegistration: row.mapaRegistration ?? "MV00480272022",
    cpfCnpj: row.cpfCnpj ?? null,
    phone: row.phone || "(24) 99999-9999",
    email: row.email || "andreza.moreiras.vet@gmail.com",
  };
}

/**
 * Carrega o contexto do paciente, Responsável Legal e clínica encaminhadora para emissão de PDFs.
 */
export async function loadPetDocumentContext(
  petId: string,
  executor: DbSelectExecutor = db,
): Promise<PetDocumentContext | null> {
  const [row] = await executor
    .select({
      pet: pets,
      tutor: tutors,
      referringClinic: partnerClinics,
    })
    .from(pets)
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
    .where(eq(pets.id, petId))
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    pet: row.pet,
    tutor: row.tutor,
    referringClinic: row.referringClinic ?? null,
    patient: {
      name: row.pet.name,
      species: row.pet.species,
      breed: row.pet.breed,
      sex: row.pet.sex,
    },
    legalGuardian: {
      name: row.tutor.name,
      cpf: row.tutor.cpf,
      phone: row.tutor.phone,
    },
  };
}

export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

function normalizeAttachedGuidanceBlocks(
  blocks?: Array<{ id?: string; title: string; bodyText: string }>,
): AttachedGuidanceBlock[] | undefined {
  if (!blocks || blocks.length === 0) {
    return undefined;
  }

  const normalized: AttachedGuidanceBlock[] = [];
  for (const block of blocks) {
    const title = block.title.trim();
    const bodyText = block.bodyText.trim();
    if (!title || !bodyText) {
      continue;
    }
    normalized.push({
      ...(block.id ? { id: block.id } : {}),
      title,
      bodyText,
    });
  }

  return normalized.length > 0 ? normalized : undefined;
}

/**
 * Normaliza o payload de entrada no servidor, recalculando totais, extenso,
 * quantidades de manipulação e blocos automáticos de preparo de exames.
 */
export function normalizeDocumentPayload(
  rawInput: CreateDocumentInput,
  context: PetDocumentContext,
  options?: { controlNumber?: string },
): { title: string; payload: DocumentPayload } {
  const petName = context.pet.name;
  const customTitle = rawInput.title?.trim();

  switch (rawInput.docType) {
    case "rx_simple": {
      const freeTextBody = rawInput.freeTextBody?.trim() || undefined;
      const generalNotes = rawInput.generalNotes?.trim() || undefined;
      const attachedGuidanceBlocks = normalizeAttachedGuidanceBlocks(
        rawInput.attachedGuidanceBlocks,
      );

      const payload: RxSimplePayload = {
        docType: "rx_simple",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        items: rawInput.items.map((item) => ({
          route: item.route,
          ...(item.origin ? { origin: item.origin } : {}),
          drugName: item.drugName,
          presentation: item.presentation,
          quantity: item.quantity,
          dosageInstructions: item.dosageInstructions,
          notes: item.notes,
        })),
        ...(freeTextBody ? { freeTextBody } : {}),
        ...(generalNotes ? { generalNotes } : {}),
        ...(attachedGuidanceBlocks ? { attachedGuidanceBlocks } : {}),
      };
      return {
        title: customTitle || `Receita Simples — ${petName}`,
        payload,
      };
    }

    case "rx_compounded": {
      const generalNotes = rawInput.generalNotes?.trim() || undefined;
      const attachedGuidanceBlocks = normalizeAttachedGuidanceBlocks(
        rawInput.attachedGuidanceBlocks,
      );

      const formulas = rawInput.formulas.map((formula) => {
        const calc = calculateCompoundedQuantity({
          dosesPerDay: formula.dosesPerDay,
          durationDays: formula.durationDays,
          extraMarginUnits: formula.extraMarginUnits ?? 0,
        });
        return {
          activeIngredient: formula.activeIngredient,
          concentration: formula.concentration,
          pharmaceuticalForm: formula.pharmaceuticalForm,
          vehicle: formula.vehicle,
          dosesPerDay: formula.dosesPerDay,
          durationDays: formula.durationDays,
          extraMarginUnits: calc.extraMarginUnits,
          baseUnits: calc.baseUnits,
          totalUnits: calc.totalUnits,
          posology: formula.posology,
          notes: formula.notes,
        };
      });

      const payload: RxCompoundedPayload = {
        docType: "rx_compounded",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        formulas,
        ...(generalNotes ? { generalNotes } : {}),
        ...(attachedGuidanceBlocks ? { attachedGuidanceBlocks } : {}),
      };
      return {
        title: customTitle || `Receita Manipulada — ${petName}`,
        payload,
      };
    }

    case "rx_controlled": {
      const categoryMeta =
        RX_CONTROLLED_CATEGORY_META[rawInput.controlledCategory];
      const copiesCount: 2 | 3 =
        rawInput.copiesCount === 2 || rawInput.copiesCount === 3
          ? rawInput.copiesCount
          : categoryMeta.defaultCopies;
      const issueYear = Number.parseInt(rawInput.issueDate.slice(0, 4), 10);
      const controlNumber =
        options?.controlNumber?.trim() ||
        formatControlledRxNumber("MV00480272022", issueYear, 1);

      const freeTextBody = rawInput.freeTextBody?.trim() || undefined;
      const generalNotes = rawInput.generalNotes?.trim() || undefined;
      const attachedGuidanceBlocks = normalizeAttachedGuidanceBlocks(
        rawInput.attachedGuidanceBlocks,
      );

      const items = rawInput.items.map((item) => {
        const quantityInWords = item.quantityInWords?.trim() || undefined;
        const notes = item.notes?.trim() || undefined;
        return {
          route: item.route.trim(),
          drugName: item.drugName.trim(),
          presentation: item.presentation.trim(),
          quantity: item.quantity.trim(),
          ...(quantityInWords ? { quantityInWords } : {}),
          dosageInstructions: item.dosageInstructions.trim(),
          ...(notes ? { notes } : {}),
        };
      });

      const guardianName = rawInput.guardianName?.trim() || context.tutor.name;
      const guardianCpf =
        rawInput.guardianCpf?.trim() || context.tutor.cpf || null;
      const guardianRg =
        rawInput.guardianRg?.trim() || context.tutor.rg || null;
      const guardianAddress =
        rawInput.guardianAddress?.trim() || context.tutor.address || null;
      const guardianPhone =
        rawInput.guardianPhone?.trim() || context.tutor.phone || null;

      const payload: RxControlledPayload = {
        docType: "rx_controlled",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        controlledCategory: rawInput.controlledCategory,
        controlNumber,
        continuousUse: rawInput.continuousUse,
        copiesCount,
        guardianName,
        guardianCpf,
        guardianRg,
        guardianAddress,
        guardianPhone,
        items,
        ...(freeTextBody ? { freeTextBody } : {}),
        ...(generalNotes ? { generalNotes } : {}),
        ...(attachedGuidanceBlocks ? { attachedGuidanceBlocks } : {}),
      };

      return {
        title: customTitle || `Receita de Controle Especial — ${petName}`,
        payload,
      };
    }

    case "lab_order": {
      const prepBlocks = buildAutomaticPrepInstructions(
        rawInput.selectedExams.map((exam) => exam.code),
        rawInput.postTrilostaneWindow,
      );

      const payload: LabOrderPayload = {
        docType: "lab_order",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        clinicalIndication: rawInput.clinicalIndication,
        selectedExams: rawInput.selectedExams.map((exam) => ({
          code: exam.code,
          name: exam.name,
          category: exam.category,
          prepKey: exam.prepKey ?? null,
        })),
        customExams: rawInput.customExams,
        postTrilostaneWindow: rawInput.postTrilostaneWindow,
        prepBlocks,
        generalNotes: rawInput.generalNotes,
      };
      return {
        title: customTitle || `Pedido de Exames — ${petName}`,
        payload,
      };
    }

    case "referral_report": {
      const isSpecialistReferral =
        rawInput.reportMode === "specialist_referral";
      const specialtyPreset = rawInput.targetSpecialty
        ? REFERRAL_SPECIALTY_PRESETS.find(
            (preset) => preset.specialty === rawInput.targetSpecialty,
          )
        : undefined;

      const defaultTitle = isSpecialistReferral
        ? specialtyPreset && specialtyPreset.specialty !== "other"
          ? `Carta de Encaminhamento — ${specialtyPreset.label} — ${petName}`
          : `Carta de Encaminhamento Veterinário — ${petName}`
        : `Laudo de Contra-referência — ${petName}`;

      const payload: ReferralReportPayload = {
        docType: "referral_report",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        ...(rawInput.reportMode ? { reportMode: rawInput.reportMode } : {}),
        ...(rawInput.targetSpecialty
          ? { targetSpecialty: rawInput.targetSpecialty }
          : {}),
        recipientClinicName: rawInput.recipientClinicName,
        recipientVetName: rawInput.recipientVetName,
        referralReason: rawInput.referralReason,
        clinicalFindings: rawInput.clinicalFindings,
        labSummary: rawInput.labSummary,
        currentDiagnosis: rawInput.currentDiagnosis,
        activeMedications: rawInput.activeMedications,
        clinicalAlerts: rawInput.clinicalAlerts,
        reevaluationForecast: rawInput.reevaluationForecast,
      };
      return {
        title: customTitle || defaultTitle,
        payload,
      };
    }

    case "payment_receipt": {
      const totalAmountCents = rawInput.items.reduce(
        (sum, item) => sum + item.amountCents,
        0,
      );
      const amountInWords = centsToBrlInWords(totalAmountCents);

      const payload: PaymentReceiptPayload = {
        docType: "payment_receipt",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        payerName: rawInput.payerName,
        payerCpf: rawInput.payerCpf ?? null,
        petName: rawInput.petName,
        items: rawInput.items.map((item) => ({
          description: item.description,
          amountCents: item.amountCents,
        })),
        totalAmountCents,
        amountInWords,
        paymentMethod: rawInput.paymentMethod,
        notes: rawInput.notes,
      };
      return {
        title: customTitle || `Recibo de Pagamento — ${petName}`,
        payload,
      };
    }

    case "consent_term": {
      const template = getCfmvTermTemplate(rawInput.termKind);
      const payload: ConsentTermPayload = {
        docType: "consent_term",
        issueDate: rawInput.issueDate,
        city: rawInput.city,
        termKind: rawInput.termKind,
        officialTitle: template.officialTitle,
        anexoRef: template.anexoRef,
        serviceLocation: rawInput.serviceLocation?.trim() || undefined,
        guardianName: rawInput.guardianName,
        guardianCpf: rawInput.guardianCpf ?? context.tutor.cpf ?? null,
        guardianRg: rawInput.guardianRg ?? null,
        guardianAddress:
          rawInput.guardianAddress ?? context.tutor.address ?? null,
        petAgeOrBirth: rawInput.petAgeOrBirth ?? context.pet.birthDate ?? null,
        petCoatColor: rawInput.petCoatColor ?? context.pet.coatColor ?? null,
        petMicrochip: rawInput.petMicrochip ?? context.pet.microchip ?? null,
        procedureDescription: rawInput.procedureDescription,
        risksAndGuidance:
          rawInput.risksAndGuidance?.trim() ||
          template.defaultRisksAndGuidance,
        declarationText:
          rawInput.declarationText?.trim() || template.defaultDeclarationText,
        observations: rawInput.observations?.trim() || undefined,
        requiresGuardianSignature: template.requiresGuardianSignature,
        includeWitnessLine: template.requiresGuardianSignature
          ? rawInput.includeWitnessLine
          : false,
        includeSecondCopy: rawInput.includeSecondCopy,
      };
      return {
        title: customTitle || `${template.shortLabel} — ${petName}`,
        payload,
      };
    }
  }
}
