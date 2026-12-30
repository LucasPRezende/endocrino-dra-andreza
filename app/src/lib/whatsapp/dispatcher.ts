import { type NextRequest } from "next/server";
import { and, asc, eq, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import {
  appointments,
  clinicSettlements,
  documents,
  partnerClinics,
  pets,
  settings,
  tutors,
  whatsappMessages,
} from "@/db/schema";
import type {
  PaymentReceiptPayload,
  WaAutomationConfigDTO,
  WaTemplatesDTO,
  WhatsappMessageDTO,
  WhatsappMessageKind,
  WhatsappMessageStatus,
  WhatsappQueueRunSummaryDTO,
  WhatsappRecipientRole,
} from "@/lib/api-types";
import { DEFAULT_WA_TEMPLATES } from "@/lib/documents-domain";
import {
  calculateNextReturnDate,
  getBrasiliaDateYmd,
  getBrasiliaDayRange,
} from "@/lib/finance-rules";
import { recordAuditLog } from "@/lib/security/audit";
import { readPrivateDocumentPdf } from "@/lib/storage/private-files";
import {
  buildAppointmentConfirmationMessage,
  buildClinicSettlementMessage,
  buildDocumentShareMessage,
  buildPaymentReceiptMessage,
  buildReturnReminderMessage,
} from "@/lib/whatsapp-templates";
import {
  buildAppointmentReminderDedupeKey,
  buildReturnReminderDedupeKey,
  getBrasiliaNowParts,
  isReturnDateEligibleForAutomation,
  isWithinAllowedSendWindow,
  mergeWaAutomationConfig,
  normalizeBrazilPhoneForEvolution,
  sanitizePdfFilename,
} from "@/lib/whatsapp/automation-domain";
import {
  type EvolutionClient,
  defaultEvolutionClient,
} from "@/lib/whatsapp/evolution-client";
import { getDueReturns } from "@/app/api/returns/_lib";
import { generateSettlementPdfById } from "@/app/api/finance/settlements/_pdf";

export function mergeWaTemplatesForDispatcher(raw: unknown): WaTemplatesDTO {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  return {
    confirm:
      typeof obj.confirm === "string" && obj.confirm.trim()
        ? obj.confirm
        : DEFAULT_WA_TEMPLATES.confirm,
    return_reminder:
      typeof obj.return_reminder === "string" && obj.return_reminder.trim()
        ? obj.return_reminder
        : DEFAULT_WA_TEMPLATES.return_reminder,
    clinic_settlement:
      typeof obj.clinic_settlement === "string" && obj.clinic_settlement.trim()
        ? obj.clinic_settlement
        : DEFAULT_WA_TEMPLATES.clinic_settlement,
    document_share:
      typeof obj.document_share === "string" && obj.document_share.trim()
        ? obj.document_share
        : DEFAULT_WA_TEMPLATES.document_share,
    payment_receipt:
      typeof obj.payment_receipt === "string" && obj.payment_receipt.trim()
        ? obj.payment_receipt
        : DEFAULT_WA_TEMPLATES.payment_receipt,
  };
}

export function toWhatsappMessageDTO(
  row: typeof whatsappMessages.$inferSelect,
): WhatsappMessageDTO {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    dedupeKey: row.dedupeKey ?? null,
    recipientRole: row.recipientRole,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    bodyText: row.bodyText,
    mediaFilename: row.mediaFilename ?? null,
    petId: row.petId ?? null,
    tutorId: row.tutorId ?? null,
    clinicId: row.clinicId ?? null,
    appointmentId: row.appointmentId ?? null,
    documentId: row.documentId ?? null,
    settlementId: row.settlementId ?? null,
    providerMessageId: row.providerMessageId ?? null,
    errorMessage: row.errorMessage ?? null,
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function loadSettingsForWhatsApp(): Promise<{
  phone: string | null;
  templates: WaTemplatesDTO;
  automation: WaAutomationConfigDTO;
}> {
  const [row] = await db
    .select({
      phone: settings.phone,
      waTemplatesJson: settings.waTemplatesJson,
      waAutomationJson: settings.waAutomationJson,
    })
    .from(settings)
    .limit(1);

  return {
    phone: row?.phone ?? null,
    templates: mergeWaTemplatesForDispatcher(row?.waTemplatesJson),
    automation: mergeWaAutomationConfig(row?.waAutomationJson),
  };
}

export interface DirectSendResult {
  ok: boolean;
  message: WhatsappMessageDTO;
  error?: string;
}

export class WhatsAppDispatchError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "WhatsAppDispatchError";
  }
}

export interface SendDirectParams {
  kind: WhatsappMessageKind;
  recipientRole: WhatsappRecipientRole;
  recipientName: string;
  recipientPhone: string;
  bodyText: string;
  dedupeKey?: string | null;
  mediaFilename?: string | null;
  mediaStorageKey?: string | null;
  pdfBuffer?: Buffer | null;
  petId?: string | null;
  tutorId?: string | null;
  clinicId?: string | null;
  appointmentId?: string | null;
  documentId?: string | null;
  settlementId?: string | null;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}

export async function sendDirectWhatsAppMessage(
  params: SendDirectParams,
): Promise<DirectSendResult> {
  const normalizedPhone = normalizeBrazilPhoneForEvolution(
    params.recipientPhone,
  );
  if (!normalizedPhone) {
    throw new WhatsAppDispatchError(
      400,
      "Telefone do destinatário inválido ou ausente para envio via WhatsApp.",
    );
  }

  const client = params.evolutionClient ?? defaultEvolutionClient;
  const now = new Date();

  const [created] = await db
    .insert(whatsappMessages)
    .values({
      kind: params.kind,
      status: "queued",
      dedupeKey: params.dedupeKey ?? null,
      recipientRole: params.recipientRole,
      recipientName: params.recipientName,
      recipientPhone: normalizedPhone,
      bodyText: params.bodyText.trim(),
      mediaFilename: params.mediaFilename ?? null,
      mediaStorageKey: params.mediaStorageKey ?? null,
      petId: params.petId ?? null,
      tutorId: params.tutorId ?? null,
      clinicId: params.clinicId ?? null,
      appointmentId: params.appointmentId ?? null,
      documentId: params.documentId ?? null,
      settlementId: params.settlementId ?? null,
      scheduledFor: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const sendResult = params.pdfBuffer
    ? await client.sendPdfDocument({
        phone: normalizedPhone,
        caption: params.bodyText.trim(),
        fileName: params.mediaFilename || "documento.pdf",
        pdfBuffer: params.pdfBuffer,
      })
    : await client.sendTextMessage({
        phone: normalizedPhone,
        text: params.bodyText.trim(),
      });

  const finishedAt = new Date();
  const [updated] = await db
    .update(whatsappMessages)
    .set({
      status: sendResult.ok ? "sent" : "failed",
      providerMessageId: sendResult.providerMessageId,
      providerRemoteJid: sendResult.providerRemoteJid,
      errorMessage: sendResult.ok ? null : (sendResult.error ?? "Falha no envio."),
      sentAt: sendResult.ok ? finishedAt : null,
      updatedAt: finishedAt,
    })
    .where(eq(whatsappMessages.id, created.id))
    .returning();

  await recordAuditLog({
    userId: params.userId ?? null,
    action: sendResult.ok ? "whatsapp.message_sent" : "whatsapp.message_failed",
    entityType: "whatsapp_message",
    entityId: updated.id,
    metadata: {
      kind: updated.kind,
      recipientRole: updated.recipientRole,
      hasMedia: Boolean(params.pdfBuffer),
      mediaFilename: updated.mediaFilename,
      providerMessageId: updated.providerMessageId,
      error: sendResult.ok ? undefined : updated.errorMessage,
    },
    req: params.req,
  });

  return {
    ok: sendResult.ok,
    message: toWhatsappMessageDTO(updated),
    error: sendResult.ok ? undefined : (sendResult.error ?? "Falha no envio."),
  };
}

function buildAppointmentLocationLabel(row: {
  locationType: "clinic" | "home";
  clinicName: string | null;
  city: string;
  addressOverride: string | null;
  tutorAddress: string | null;
}): string {
  if (row.locationType === "clinic") {
    return row.clinicName
      ? `${row.clinicName} (${row.city})`
      : `Clínica Parceira (${row.city})`;
  }
  const addr = row.addressOverride || row.tutorAddress;
  return addr
    ? `Domicílio — ${addr}, ${row.city}`
    : `Atendimento domiciliar (${row.city})`;
}

export async function sendAppointmentMessageViaWhatsApp(input: {
  appointmentId: string;
  kind: "appointment_scheduled" | "appointment_reminder";
  customMessage?: string;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}): Promise<DirectSendResult> {
  const [row] = await db
    .select({
      appointment: appointments,
      petName: pets.name,
      petDeceasedAt: pets.deceasedAt,
      tutorId: tutors.id,
      tutorName: tutors.name,
      tutorPhone: tutors.phone,
      tutorAddress: tutors.address,
      clinicName: partnerClinics.name,
    })
    .from(appointments)
    .innerJoin(pets, eq(appointments.petId, pets.id))
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
    .where(eq(appointments.id, input.appointmentId))
    .limit(1);

  if (!row) {
    throw new WhatsAppDispatchError(404, "Agendamento não encontrado.");
  }
  if (row.petDeceasedAt) {
    throw new WhatsAppDispatchError(
      409,
      "Paciente possui registro de óbito; envio de WhatsApp bloqueado.",
    );
  }

  const { templates } = await loadSettingsForWhatsApp();
  const locationLabel = buildAppointmentLocationLabel({
    locationType: row.appointment.locationType,
    clinicName: row.clinicName ?? null,
    city: row.appointment.city,
    addressOverride: row.appointment.addressOverride ?? null,
    tutorAddress: row.tutorAddress ?? null,
  });

  const bodyText =
    input.customMessage?.trim() ||
    buildAppointmentConfirmationMessage({
      tutorName: row.tutorName,
      petName: row.petName,
      scheduledAt: row.appointment.scheduledAt.toISOString(),
      locationLabel,
      visitType: row.appointment.visitType,
      customTemplate: templates.confirm,
    });

  return sendDirectWhatsAppMessage({
    kind: input.kind,
    recipientRole: "guardian",
    recipientName: row.tutorName,
    recipientPhone: row.tutorPhone,
    bodyText,
    petId: row.appointment.petId,
    tutorId: row.tutorId,
    clinicId: row.appointment.clinicId ?? null,
    appointmentId: row.appointment.id,
    userId: input.userId,
    req: input.req,
    evolutionClient: input.evolutionClient,
  });
}

export async function sendReturnReminderViaWhatsApp(input: {
  appointmentId: string;
  customMessage?: string;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}): Promise<DirectSendResult> {
  const [row] = await db
    .select({
      appointment: appointments,
      petName: pets.name,
      petDeceasedAt: pets.deceasedAt,
      tutorId: tutors.id,
      tutorName: tutors.name,
      tutorPhone: tutors.phone,
    })
    .from(appointments)
    .innerJoin(pets, eq(appointments.petId, pets.id))
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .where(eq(appointments.id, input.appointmentId))
    .limit(1);

  if (!row) {
    throw new WhatsAppDispatchError(404, "Agendamento não encontrado.");
  }
  if (row.petDeceasedAt) {
    throw new WhatsAppDispatchError(
      409,
      "Paciente possui registro de óbito; lembrete de retorno bloqueado.",
    );
  }

  const returnDateYmd = row.appointment.nextReturnDate ?? getBrasiliaDateYmd();
  const { templates } = await loadSettingsForWhatsApp();
  const bodyText =
    input.customMessage?.trim() ||
    buildReturnReminderMessage({
      tutorName: row.tutorName,
      petName: row.petName,
      nextReturnDate: returnDateYmd,
      customTemplate: templates.return_reminder,
    });

  // Se já existir dedupeKey (ex.: pendente de revisão), evita violar unique constraint no envio manual avulso
  const candidateKey = buildReturnReminderDedupeKey(
    row.appointment.id,
    returnDateYmd,
  );
  const [existingKey] = await db
    .select({ id: whatsappMessages.id })
    .from(whatsappMessages)
    .where(eq(whatsappMessages.dedupeKey, candidateKey))
    .limit(1);

  return sendDirectWhatsAppMessage({
    kind: "return_reminder",
    recipientRole: "guardian",
    recipientName: row.tutorName,
    recipientPhone: row.tutorPhone,
    bodyText,
    dedupeKey: existingKey ? null : candidateKey,
    petId: row.appointment.petId,
    tutorId: row.tutorId,
    clinicId: row.appointment.clinicId ?? null,
    appointmentId: row.appointment.id,
    userId: input.userId,
    req: input.req,
    evolutionClient: input.evolutionClient,
  });
}

export async function sendDocumentViaWhatsApp(input: {
  documentId: string;
  recipientTarget: "guardian" | "clinic";
  customPhone?: string;
  customMessage?: string;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}): Promise<DirectSendResult> {
  const [row] = await db
    .select({
      doc: documents,
      petName: pets.name,
      referringVetName: pets.referringVetName,
      referringVetPhone: pets.referringVetPhone,
      referringClinicId: partnerClinics.id,
      referringClinicName: partnerClinics.name,
      referringClinicWhatsapp: partnerClinics.whatsapp,
      tutorId: tutors.id,
      tutorName: tutors.name,
      tutorPhone: tutors.phone,
    })
    .from(documents)
    .innerJoin(pets, eq(documents.petId, pets.id))
    .innerJoin(tutors, eq(pets.tutorId, tutors.id))
    .leftJoin(partnerClinics, eq(pets.referringClinicId, partnerClinics.id))
    .where(eq(documents.id, input.documentId))
    .limit(1);

  if (!row) {
    throw new WhatsAppDispatchError(404, "Documento não encontrado.");
  }

  const storageKey = row.doc.signedPdfUrl ?? row.doc.pdfUrl;
  if (!storageKey) {
    throw new WhatsAppDispatchError(
      409,
      "Este documento ainda não possui arquivo PDF gerado.",
    );
  }

  const { buffer } = await readPrivateDocumentPdf(storageKey);
  const { templates } = await loadSettingsForWhatsApp();

  let recipientRole: WhatsappRecipientRole = "guardian";
  let recipientName = row.tutorName;
  let recipientPhone = input.customPhone?.trim() || row.tutorPhone;

  if (input.recipientTarget === "clinic") {
    recipientRole = "clinic";
    recipientName =
      row.referringClinicName || row.referringVetName || "Clínica Parceira";
    recipientPhone =
      input.customPhone?.trim() ||
      row.referringClinicWhatsapp ||
      row.referringVetPhone ||
      "";
  }

  if (!normalizeBrazilPhoneForEvolution(recipientPhone)) {
    throw new WhatsAppDispatchError(
      400,
      input.recipientTarget === "clinic"
        ? "A clínica parceira ou colega veterinário não possui WhatsApp válido cadastrado."
        : "O Responsável Legal não possui telefone/WhatsApp válido cadastrado.",
    );
  }

  let bodyText = input.customMessage?.trim() ?? "";
  if (!bodyText) {
    if (row.doc.docType === "payment_receipt") {
      const payload = row.doc.payloadJson as Partial<PaymentReceiptPayload>;
      bodyText = buildPaymentReceiptMessage({
        tutorName: row.tutorName,
        petName: row.petName,
        docCode: row.doc.docCode,
        amountCents:
          typeof payload.totalAmountCents === "number"
            ? payload.totalAmountCents
            : 0,
        paymentMethod: payload.paymentMethod || "Não informado",
        customTemplate: templates.payment_receipt,
      });
    } else {
      bodyText = buildDocumentShareMessage({
        tutorName:
          input.recipientTarget === "clinic" ? recipientName : row.tutorName,
        petName: row.petName,
        docType: row.doc.docType,
        docCode: row.doc.docCode,
        docTitle: row.doc.title,
        customTemplate: templates.document_share,
      });
    }
  }

  const suffix = row.doc.signedPdfUrl ? "-assinado" : "";
  const fileName = sanitizePdfFilename(`${row.doc.docCode}${suffix}.pdf`);

  return sendDirectWhatsAppMessage({
    kind:
      row.doc.docType === "payment_receipt"
        ? "payment_receipt"
        : "document_share",
    recipientRole,
    recipientName,
    recipientPhone,
    bodyText,
    mediaFilename: fileName,
    mediaStorageKey: storageKey,
    pdfBuffer: buffer,
    petId: row.doc.petId,
    tutorId: row.tutorId,
    clinicId: row.referringClinicId ?? null,
    appointmentId: row.doc.appointmentId ?? null,
    documentId: row.doc.id,
    userId: input.userId,
    req: input.req,
    evolutionClient: input.evolutionClient,
  });
}

export async function sendSettlementViaWhatsApp(input: {
  settlementId: string;
  customMessage?: string;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}): Promise<DirectSendResult> {
  const generated = await generateSettlementPdfById(input.settlementId);
  if (!generated) {
    throw new WhatsAppDispatchError(
      404,
      "Demonstrativo de repasse não encontrado.",
    );
  }

  const { settlement, clinic, docCode, pdfBuffer } = generated;
  if (!normalizeBrazilPhoneForEvolution(clinic.whatsapp)) {
    throw new WhatsAppDispatchError(
      400,
      "A clínica parceira não possui WhatsApp válido cadastrado.",
    );
  }

  const { templates } = await loadSettingsForWhatsApp();
  const bodyText =
    input.customMessage?.trim() ||
    buildClinicSettlementMessage({
      clinicName: clinic.name,
      periodYm: settlement.periodYm,
      consultsCount: settlement.totalConsultsCount,
      totalAmountCents: settlement.totalAmountCents,
      customTemplate: templates.clinic_settlement,
    });

  const fileName = sanitizePdfFilename(`${docCode}-${clinic.name}.pdf`);

  const result = await sendDirectWhatsAppMessage({
    kind: "clinic_settlement",
    recipientRole: "clinic",
    recipientName: clinic.name,
    recipientPhone: clinic.whatsapp ?? "",
    bodyText,
    mediaFilename: fileName,
    pdfBuffer,
    clinicId: clinic.id,
    settlementId: settlement.id,
    userId: input.userId,
    req: input.req,
    evolutionClient: input.evolutionClient,
  });

  if (result.ok && settlement.status === "open") {
    await db
      .update(clinicSettlements)
      .set({ status: "sent" })
      .where(eq(clinicSettlements.id, settlement.id));
  }

  return result;
}

/**
 * Reenvia ou aprova uma mensagem já salva em `whatsapp_messages`.
 */
export async function dispatchStoredWhatsappMessage(input: {
  messageId: string;
  bodyTextOverride?: string;
  allowedStatuses: WhatsappMessageStatus[];
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
}): Promise<DirectSendResult> {
  const [existing] = await db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.id, input.messageId))
    .limit(1);

  if (!existing) {
    throw new WhatsAppDispatchError(404, "Mensagem não encontrada.");
  }

  if (!input.allowedStatuses.includes(existing.status)) {
    throw new WhatsAppDispatchError(
      409,
      "Esta mensagem não pode ser enviada no status atual.",
    );
  }

  const nextBodyText = input.bodyTextOverride?.trim() || existing.bodyText;
  const client = input.evolutionClient ?? defaultEvolutionClient;

  let pdfBuffer: Buffer | null = null;
  if (existing.mediaStorageKey) {
    const file = await readPrivateDocumentPdf(existing.mediaStorageKey);
    pdfBuffer = file.buffer;
  } else if (existing.kind === "clinic_settlement" && existing.settlementId) {
    const generated = await generateSettlementPdfById(existing.settlementId);
    if (generated) {
      pdfBuffer = generated.pdfBuffer;
    }
  }

  const sendResult = pdfBuffer
    ? await client.sendPdfDocument({
        phone: existing.recipientPhone,
        caption: nextBodyText,
        fileName: existing.mediaFilename || "documento.pdf",
        pdfBuffer,
      })
    : await client.sendTextMessage({
        phone: existing.recipientPhone,
        text: nextBodyText,
      });

  const now = new Date();
  const [updated] = await db
    .update(whatsappMessages)
    .set({
      bodyText: nextBodyText,
      status: sendResult.ok ? "sent" : "failed",
      providerMessageId: sendResult.providerMessageId,
      providerRemoteJid: sendResult.providerRemoteJid,
      errorMessage: sendResult.ok ? null : (sendResult.error ?? "Falha no envio."),
      sentAt: sendResult.ok ? now : null,
      updatedAt: now,
    })
    .where(eq(whatsappMessages.id, existing.id))
    .returning();

  await recordAuditLog({
    userId: input.userId ?? null,
    action: sendResult.ok ? "whatsapp.message_sent" : "whatsapp.message_failed",
    entityType: "whatsapp_message",
    entityId: updated.id,
    metadata: {
      kind: updated.kind,
      retriedOrApproved: true,
      hasMedia: Boolean(pdfBuffer),
      providerMessageId: updated.providerMessageId,
      error: sendResult.ok ? undefined : updated.errorMessage,
    },
    req: input.req,
  });

  return {
    ok: sendResult.ok,
    message: toWhatsappMessageDTO(updated),
    error: sendResult.ok ? undefined : (sendResult.error ?? "Falha no envio."),
  };
}

function defaultDelayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWhatsAppAutomationCycle(options: {
  trigger: "cron" | "manual";
  now?: Date;
  userId?: string | null;
  req?: NextRequest;
  evolutionClient?: EvolutionClient;
  delayFn?: (ms: number) => Promise<void>;
}): Promise<WhatsappQueueRunSummaryDTO> {
  const now = options.now ?? new Date();
  const client = options.evolutionClient ?? defaultEvolutionClient;
  const delayFn = options.delayFn ?? defaultDelayMs;

  const { templates, automation } = await loadSettingsForWhatsApp();
  const { dateYmd: todayYmd, hour } = getBrasiliaNowParts(now);
  const tomorrowYmd = calculateNextReturnDate(todayYmd, 1);

  let queuedCreated = 0;
  let reviewCreated = 0;

  // 1. Régua de Lembrete de Consulta (D-1)
  const shouldGenerateAppt =
    automation.appointmentReminderMode === "review_queue" ||
    (automation.appointmentReminderMode === "auto" &&
      hour >= automation.appointmentReminderHour);

  if (automation.appointmentReminderMode !== "off" && shouldGenerateAppt) {
    const { startAt, endAtExclusive } = getBrasiliaDayRange(tomorrowYmd);
    const tomorrowRows = await db
      .select({
        appointment: appointments,
        petName: pets.name,
        tutorId: tutors.id,
        tutorName: tutors.name,
        tutorPhone: tutors.phone,
        tutorAddress: tutors.address,
        tutorWaOptOut: tutors.waOptOut,
        clinicName: partnerClinics.name,
      })
      .from(appointments)
      .innerJoin(pets, eq(appointments.petId, pets.id))
      .innerJoin(tutors, eq(pets.tutorId, tutors.id))
      .leftJoin(partnerClinics, eq(appointments.clinicId, partnerClinics.id))
      .where(
        and(
          gte(appointments.scheduledAt, startAt),
          lt(appointments.scheduledAt, endAtExclusive),
          inArray(appointments.status, ["scheduled", "confirmed"]),
          isNull(pets.deceasedAt),
          eq(tutors.waOptOut, false),
        ),
      );

    if (tomorrowRows.length > 0) {
      const apptIds = tomorrowRows.map((r) => r.appointment.id);
      const twelveHoursAgo = new Date(now.getTime() - 12 * 60 * 60 * 1000);
      const recentScheduledMsgs = await db
        .select({ appointmentId: whatsappMessages.appointmentId })
        .from(whatsappMessages)
        .where(
          and(
            inArray(whatsappMessages.appointmentId, apptIds),
            eq(whatsappMessages.kind, "appointment_scheduled"),
            eq(whatsappMessages.status, "sent"),
            gte(whatsappMessages.sentAt, twelveHoursAgo),
          ),
        );
      const recentlyConfirmedSet = new Set(
        recentScheduledMsgs.map((m) => m.appointmentId).filter(Boolean),
      );

      for (const row of tomorrowRows) {
        if (recentlyConfirmedSet.has(row.appointment.id)) continue;
        const normalizedPhone = normalizeBrazilPhoneForEvolution(row.tutorPhone);
        if (!normalizedPhone) continue;

        const locationLabel = buildAppointmentLocationLabel({
          locationType: row.appointment.locationType,
          clinicName: row.clinicName ?? null,
          city: row.appointment.city,
          addressOverride: row.appointment.addressOverride ?? null,
          tutorAddress: row.tutorAddress ?? null,
        });

        const bodyText = buildAppointmentConfirmationMessage({
          tutorName: row.tutorName,
          petName: row.petName,
          scheduledAt: row.appointment.scheduledAt.toISOString(),
          locationLabel,
          visitType: row.appointment.visitType,
          customTemplate: templates.confirm,
        });

        const dedupeKey = buildAppointmentReminderDedupeKey(
          row.appointment.id,
          tomorrowYmd,
        );
        const status: WhatsappMessageStatus =
          automation.appointmentReminderMode === "review_queue"
            ? "pending_review"
            : "queued";

        const inserted = await db
          .insert(whatsappMessages)
          .values({
            kind: "appointment_reminder",
            status,
            dedupeKey,
            recipientRole: "guardian",
            recipientName: row.tutorName,
            recipientPhone: normalizedPhone,
            bodyText,
            petId: row.appointment.petId,
            tutorId: row.tutorId,
            clinicId: row.appointment.clinicId ?? null,
            appointmentId: row.appointment.id,
            scheduledFor: now,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: whatsappMessages.dedupeKey })
          .returning({ id: whatsappMessages.id, status: whatsappMessages.status });

        if (inserted.length > 0) {
          if (status === "pending_review") reviewCreated += 1;
          else queuedCreated += 1;
        }
      }
    }
  }

  // 2. Régua de Lembrete de Retorno (D-N com trava estrita de histórico)
  const shouldGenerateReturns =
    automation.returnReminderMode === "review_queue" ||
    (automation.returnReminderMode === "auto" &&
      hour >= automation.returnReminderHour);

  if (automation.returnReminderMode !== "off" && shouldGenerateReturns) {
    const dueReturnsResult = await getDueReturns(
      automation.returnReminderDaysAhead,
    );
    const tutorIds = Array.from(
      new Set(dueReturnsResult.returns.map((r) => r.tutorId)),
    );
    const optedOutTutorSet = new Set<string>();

    if (tutorIds.length > 0) {
      const optRows = await db
        .select({ id: tutors.id })
        .from(tutors)
        .where(and(inArray(tutors.id, tutorIds), eq(tutors.waOptOut, true)));
      for (const r of optRows) {
        optedOutTutorSet.add(r.id);
      }
    }

    for (const item of dueReturnsResult.returns) {
      // Trava de histórico: nunca enfileira atrasados anteriores a hoje
      if (
        !isReturnDateEligibleForAutomation(
          item.nextReturnDate,
          todayYmd,
          automation.returnReminderDaysAhead,
        )
      ) {
        continue;
      }
      if (optedOutTutorSet.has(item.tutorId)) continue;

      const normalizedPhone = normalizeBrazilPhoneForEvolution(item.tutorPhone);
      if (!normalizedPhone) continue;

      const bodyText = buildReturnReminderMessage({
        tutorName: item.tutorName,
        petName: item.petName,
        nextReturnDate: item.nextReturnDate,
        customTemplate: templates.return_reminder,
      });

      const dedupeKey = buildReturnReminderDedupeKey(
        item.appointmentId,
        item.nextReturnDate,
      );
      const status: WhatsappMessageStatus =
        automation.returnReminderMode === "review_queue"
          ? "pending_review"
          : "queued";

      const inserted = await db
        .insert(whatsappMessages)
        .values({
          kind: "return_reminder",
          status,
          dedupeKey,
          recipientRole: "guardian",
          recipientName: item.tutorName,
          recipientPhone: normalizedPhone,
          bodyText,
          petId: item.petId,
          tutorId: item.tutorId,
          clinicId: item.clinicId ?? null,
          appointmentId: item.appointmentId,
          scheduledFor: now,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: whatsappMessages.dedupeKey })
        .returning({ id: whatsappMessages.id });

      if (inserted.length > 0) {
        if (status === "pending_review") reviewCreated += 1;
        else queuedCreated += 1;
      }
    }
  }

  // 3. Despacho de mensagens em `queued` respeitando janela segura
  const windowCheck = isWithinAllowedSendWindow(automation, now);
  let sentCount = 0;
  let failedCount = 0;
  let instanceConnected = false;

  if (windowCheck.allowed) {
    const statusInfo = await client.getConnectionState();
    instanceConnected = statusInfo.connected;

    if (instanceConnected) {
      const queuedRows = await db
        .select()
        .from(whatsappMessages)
        .where(
          and(
            eq(whatsappMessages.status, "queued"),
            ne(whatsappMessages.kind, "manual_test"),
          ),
        )
        .orderBy(asc(whatsappMessages.createdAt))
        .limit(15);

      for (let i = 0; i < queuedRows.length; i += 1) {
        const msg = queuedRows[i];
        const sendResult = await client.sendTextMessage({
          phone: msg.recipientPhone,
          text: msg.bodyText,
        });

        const sentAt = new Date();
        await db
          .update(whatsappMessages)
          .set({
            status: sendResult.ok ? "sent" : "failed",
            providerMessageId: sendResult.providerMessageId,
            providerRemoteJid: sendResult.providerRemoteJid,
            errorMessage: sendResult.ok
              ? null
              : (sendResult.error ?? "Falha no envio automático."),
            sentAt: sendResult.ok ? sentAt : null,
            updatedAt: sentAt,
          })
          .where(eq(whatsappMessages.id, msg.id));

        if (sendResult.ok) sentCount += 1;
        else failedCount += 1;

        if (i < queuedRows.length - 1) {
          const jitterMs = 4000 + Math.floor(Math.random() * 3000);
          await delayFn(jitterMs);
        }
      }
    }
  }

  await recordAuditLog({
    userId: options.userId ?? null,
    action: "whatsapp.automation_cycle_ran",
    entityType: "whatsapp_automation",
    metadata: {
      trigger: options.trigger,
      queuedCreated,
      reviewCreated,
      sentCount,
      failedCount,
      skippedWindow: !windowCheck.allowed,
      instanceConnected,
    },
    req: options.req,
  });

  return {
    queuedCreated,
    reviewCreated,
    sentCount,
    failedCount,
    skippedWindow: !windowCheck.allowed,
    skippedReason: windowCheck.allowed ? undefined : windowCheck.reason,
    instanceConnected,
  };
}
