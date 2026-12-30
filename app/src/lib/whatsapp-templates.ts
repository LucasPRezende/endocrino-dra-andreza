import type { DocumentType, VisitType } from "@/lib/api-types";
import {
  DEFAULT_WA_TEMPLATES,
  DOCUMENT_TYPE_LABELS,
} from "@/lib/documents-domain";
import { formatCentsToBrl } from "@/lib/money";

const VISIT_TYPE_PT: Record<VisitType, string> = {
  first_consult: "Primeira consulta endocrinológica",
  return_free: "Retorno endocrinológico",
  return_paid: "Consulta de retorno",
  glycemic_curve: "Curva glicêmica",
  test_procedure: "Teste / procedimento endócrino",
};

function formatDateBrFromYmd(ymd: string): string {
  const clean = ymd.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatScheduledAtBrasilia(scheduledAtIso: string): {
  dateBr: string;
  timeBr: string;
} {
  const date = new Date(scheduledAtIso);
  if (Number.isNaN(date.getTime())) {
    return { dateBr: scheduledAtIso, timeBr: "" };
  }

  const dateBr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);

  const timeBr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);

  return { dateBr, timeBr };
}

function formatPeriodYmBr(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm.trim());
  if (!match) return periodYm;
  return `${match[2]}/${match[1]}`;
}

/**
 * Sanitiza o telefone para dígitos e gera link https://wa.me/ com DDI 55 quando necessário.
 */
export function buildWhatsAppLink(
  phone: string | null | undefined,
  message?: string,
): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length >= 11) {
    digits = digits.slice(1);
  }
  if (digits.length < 10) return null;

  const normalized =
    digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;

  const trimmedMsg = message?.trim();
  const query = trimmedMsg ? `?text=${encodeURIComponent(trimmedMsg)}` : "";
  return `https://wa.me/${normalized}${query}`;
}

export function buildAppointmentConfirmationMessage(input: {
  tutorName: string;
  petName: string;
  scheduledAt: string;
  locationLabel: string;
  visitType: VisitType;
  customTemplate?: string;
}): string {
  const { dateBr, timeBr } = formatScheduledAtBrasilia(input.scheduledAt);
  const visitLabel = VISIT_TYPE_PT[input.visitType] ?? "Atendimento endocrinológico";
  const when = timeBr ? `${dateBr} às ${timeBr}` : dateBr;

  if (input.customTemplate?.trim()) {
    return renderWaTemplate(input.customTemplate, {
      tutor_nome: input.tutorName,
      pet_nome: input.petName,
      data: dateBr,
      hora: timeBr || "horário agendado",
      data_hora: when,
      local: input.locationLabel,
      tipo_atendimento: visitLabel,
      responsavel: input.tutorName,
      pet: input.petName,
    });
  }

  return [
    `Olá, ${input.tutorName}! Tudo bem?`,
    `Passando para confirmar o atendimento de ${input.petName} (${visitLabel}):`,
    `📅 Data e horário: ${when}`,
    `📍 Local: ${input.locationLabel}`,
    ``,
    `Caso precise de qualquer ajuste ou orientação de preparo/jejum, é só me responder por aqui.`,
    `Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.`,
  ].join("\n");
}

export function buildReturnReminderMessage(input: {
  tutorName: string;
  petName: string;
  nextReturnDate: string;
  customTemplate?: string;
}): string {
  const dateBr = formatDateBrFromYmd(input.nextReturnDate);

  if (input.customTemplate?.trim()) {
    return renderWaTemplate(input.customTemplate, {
      tutor_nome: input.tutorName,
      pet_nome: input.petName,
      data: dateBr,
      responsavel: input.tutorName,
      pet: input.petName,
    });
  }

  return [
    `Olá, ${input.tutorName}! Tudo bem?`,
    `Estou passando para lembrar que o retorno endocrinológico de ${input.petName} está previsto para ${dateBr}.`,
    `Me responda por aqui com sua preferência de dia, horário ou clínica para agendarmos o acompanhamento.`,
    `Atenciosamente, Médica Veterinária Andreza Moreira · CRMV-RJ 17386.`,
  ].join("\n");
}

export function buildClinicSettlementMessage(input: {
  clinicName: string;
  periodYm: string;
  consultsCount: number;
  totalAmountCents: number;
  customTemplate?: string;
}): string {
  const periodLabel = formatPeriodYmBr(input.periodYm);
  const totalFormatted = formatCentsToBrl(input.totalAmountCents);
  const consultsLabel =
    input.consultsCount === 1
      ? "1 atendimento"
      : `${input.consultsCount} atendimentos`;

  if (input.customTemplate?.trim()) {
    return renderWaTemplate(input.customTemplate, {
      clinica: input.clinicName,
      competencia: periodLabel,
      qtd_atendimentos: consultsLabel,
      valor_total: totalFormatted,
    });
  }

  return [
    `Olá, equipe ${input.clinicName}! Tudo bem?`,
    `Segue o resumo de repasse de taxa de sala referente ao período ${periodLabel}:`,
    `🐾 Atendimentos realizados: ${consultsLabel}`,
    `💰 Valor total do repasse: ${totalFormatted}`,
    ``,
    `Qualquer dúvida ou confirmação de dados para pagamento, estou à disposição.`,
    `Médica Veterinária Andreza Moreira · CRMV-RJ 17386.`,
  ].join("\n");
}

export function buildGoogleMapsSearchUrl(
  address: string | null | undefined,
): string | null {
  const trimmed = address?.trim();
  if (!trimmed) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
}

/**
 * Interpola placeholders `{chave}` em templates configuráveis de WhatsApp.
 */
export function renderWaTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  const replaced = template.replace(
    /\{([a-zA-Z0-9_]+)\}/g,
    (full, key: string) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full,
  );

  return replaced
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildDocumentShareMessage(input: {
  tutorName: string;
  petName: string;
  docType: DocumentType;
  docCode: string;
  docTitle: string;
  customTemplate?: string;
  prepHighlight?: string;
}): string {
  const legalGuardian = input.tutorName.trim() || "Responsável Legal";
  const petName = input.petName.trim();
  const docCode = input.docCode.trim();
  const docTypeLabel = DOCUMENT_TYPE_LABELS[input.docType] ?? "Documento";
  const rawTitle = input.docTitle.trim();
  const titleLine = rawTitle
    ? `📄 ${docTypeLabel}: ${rawTitle}`
    : `📄 Documento: ${docTypeLabel}`;
  const prepLine = input.prepHighlight?.trim()
    ? `⚠️ Orientações importantes de preparo:\n${input.prepHighlight.trim()}`
    : "";

  const template =
    input.customTemplate?.trim() || DEFAULT_WA_TEMPLATES.document_share;

  return renderWaTemplate(template, {
    tutor_nome: legalGuardian,
    pet_nome: petName,
    doc_codigo: docCode,
    doc_titulo: titleLine,
    preparo: prepLine,
    // Retrocompatibilidade com templates legados
    responsavel: legalGuardian,
    pet: petName,
    tipo_documento: docTypeLabel,
    codigo: docCode,
    titulo: titleLine,
  });
}

export function buildPaymentReceiptMessage(input: {
  tutorName: string;
  petName: string;
  docCode: string;
  amountCents: number;
  paymentMethod: string;
  customTemplate?: string;
}): string {
  const legalGuardian = input.tutorName.trim() || "Responsável Legal";
  const petName = input.petName.trim();
  const docCode = input.docCode.trim();
  const amountFormatted = formatCentsToBrl(input.amountCents);
  const paymentMethod = input.paymentMethod.trim();
  const template =
    input.customTemplate?.trim() || DEFAULT_WA_TEMPLATES.payment_receipt;

  return renderWaTemplate(template, {
    tutor_nome: legalGuardian,
    pet_nome: petName,
    doc_codigo: docCode,
    valor_total: amountFormatted,
    forma_pagamento: paymentMethod,
    // Retrocompatibilidade com templates legados
    responsavel: legalGuardian,
    pet: petName,
    codigo: docCode,
  });
}
