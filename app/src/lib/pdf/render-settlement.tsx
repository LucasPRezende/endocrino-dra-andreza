import React from "react";
import { StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type {
  FinanceStatus,
  SettlementStatus,
  VisitType,
} from "@/lib/api-types";
import { formatCentsToBrl } from "@/lib/money";
import {
  PDF_COLORS,
  PdfLetterheadLayout,
  type PdfIssuerInfo,
  formatIsoDateBr,
} from "@/lib/pdf/PdfLetterheadLayout";

export interface SettlementEntryLine {
  competenceDate: string;
  petName: string | null;
  tutorName: string | null;
  visitType: VisitType | string | null;
  entryStatus: FinanceStatus | string;
  description: string;
  amountCents: number;
}

export interface RenderSettlementPdfInput {
  docCode: string;
  issuer: PdfIssuerInfo;
  clinic: {
    name: string;
    city: string;
    address?: string | null;
    financeContact?: string | null;
    whatsapp?: string | null;
  };
  periodYm: string;
  status: SettlementStatus;
  totalConsultsCount: number;
  totalAmountCents: number;
  paidAt?: string | null;
  generatedDateIso?: string;
  entries: SettlementEntryLine[];
}

const VISIT_TYPE_LABELS: Record<string, string> = {
  first_consult: "1ª Consulta",
  return_free: "Retorno gratuito",
  return_paid: "Retorno pago",
  glycemic_curve: "Curva glicêmica",
  test_procedure: "Teste / procedimento",
};

const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  open: "Em aberto",
  sent: "Enviado à clínica",
  paid: "Pago / Quitado",
};

const ENTRY_STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  paid: "Pago",
  waived: "Isenta",
};

function formatPeriodYmBr(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm.trim());
  if (!match) return periodYm;
  return `${match[2]}/${match[1]}`;
}

const styles = StyleSheet.create({
  summaryGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    padding: 9,
  },
  cardLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  cardValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    color: PDF_COLORS.text,
  },
  cardSub: {
    fontSize: 8,
    color: PDF_COLORS.muted,
    marginTop: 2,
  },
  statusBadgePaid: {
    marginTop: 4,
    alignSelf: "flex-start",
    backgroundColor: PDF_COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.emerald,
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 7,
  },
  statusBadgeOpen: {
    marginTop: 4,
    alignSelf: "flex-start",
    backgroundColor: PDF_COLORS.warningSoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.warningBorder,
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 7,
  },
  statusTextPaid: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.emeraldDark,
  },
  statusTextOpen: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.warningText,
  },
  sectionHeading: {
    fontFamily: "Times-Bold",
    fontSize: 12,
    color: PDF_COLORS.primary,
    marginBottom: 8,
  },
  table: {
    borderWidth: 1,
    borderColor: PDF_COLORS.border,
    borderRadius: 6,
    overflow: "hidden",
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.primarySoft,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.primaryBorder,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  th: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.6,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.border,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: "flex-start",
  },
  td: {
    fontSize: 8.5,
    color: PDF_COLORS.text,
  },
  tdMuted: {
    fontSize: 7.6,
    color: PDF_COLORS.muted,
    marginTop: 1,
  },
  colDate: {
    width: 62,
  },
  colPatient: {
    flex: 1.8,
    paddingRight: 6,
  },
  colVisit: {
    flex: 1,
    paddingRight: 6,
  },
  colStatus: {
    width: 58,
  },
  colAmount: {
    width: 78,
    textAlign: "right",
  },
  emptyRow: {
    padding: 16,
    textAlign: "center",
    fontSize: 8.8,
    color: PDF_COLORS.subtle,
  },
  tfoot: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.surface,
    borderTopWidth: 1.5,
    borderTopColor: PDF_COLORS.primary,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  tfootLabel: {
    flex: 1,
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: PDF_COLORS.primary,
  },
  tfootValue: {
    width: 90,
    textAlign: "right",
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: PDF_COLORS.primary,
  },
});

function SettlementPdf(input: RenderSettlementPdfInput) {
  const periodLabel = formatPeriodYmBr(input.periodYm);
  const statusLabel = SETTLEMENT_STATUS_LABELS[input.status] ?? input.status;
  const generatedBr = input.generatedDateIso
    ? formatIsoDateBr(input.generatedDateIso)
    : formatIsoDateBr(new Date().toISOString());

  const clinicSub = [
    input.clinic.city,
    input.clinic.financeContact?.trim() || null,
    input.clinic.address?.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");

  const metadataSection = (
    <View style={styles.summaryGrid}>
      <View style={styles.summaryCard}>
        <Text style={styles.cardLabel}>Clínica Parceira</Text>
        <Text style={styles.cardValue}>{input.clinic.name}</Text>
        {clinicSub ? <Text style={styles.cardSub}>{clinicSub}</Text> : null}
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.cardLabel}>Competência & Status</Text>
        <Text style={styles.cardValue}>Período {periodLabel}</Text>
        <View
          style={
            input.status === "paid"
              ? styles.statusBadgePaid
              : styles.statusBadgeOpen
          }
        >
          <Text
            style={
              input.status === "paid"
                ? styles.statusTextPaid
                : styles.statusTextOpen
            }
          >
            {statusLabel}
          </Text>
        </View>
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.cardLabel}>Consolidado de Taxa de Sala</Text>
        <Text style={styles.cardValue}>
          {formatCentsToBrl(input.totalAmountCents)}
        </Text>
        <Text style={styles.cardSub}>
          {input.totalConsultsCount}{" "}
          {input.totalConsultsCount === 1 ? "atendimento" : "atendimentos"}
          {input.paidAt
            ? ` · Pago em ${formatIsoDateBr(input.paidAt)}`
            : ` · Emitido em ${generatedBr}`}
        </Text>
      </View>
    </View>
  );

  return (
    <PdfLetterheadLayout
      docType="clinic_settlement_pdf"
      docCode={input.docCode}
      title={`Demonstrativo de Repasse — ${input.clinic.name} (${periodLabel})`}
      issuer={input.issuer}
      issueDateBr={generatedBr}
      issueCity={input.clinic.city}
      metadataSection={metadataSection}
    >
      <Text style={styles.sectionHeading}>
        Relação Cronológica de Atendimentos ({periodLabel})
      </Text>

      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={[styles.th, styles.colDate]}>Data</Text>
          <Text style={[styles.th, styles.colPatient]}>
            Paciente & Responsável Legal
          </Text>
          <Text style={[styles.th, styles.colVisit]}>Tipo de Atendimento</Text>
          <Text style={[styles.th, styles.colStatus]}>Status</Text>
          <Text style={[styles.th, styles.colAmount]}>Taxa de Sala</Text>
        </View>

        {input.entries.length === 0 ? (
          <Text style={styles.emptyRow}>
            Nenhum lançamento de taxa de sala vinculado a este fechamento.
          </Text>
        ) : (
          input.entries.map((entry, idx) => {
            const visitLabel = entry.visitType
              ? (VISIT_TYPE_LABELS[entry.visitType] ?? entry.visitType)
              : "Taxa de sala";
            const statusText =
              ENTRY_STATUS_LABELS[entry.entryStatus] ?? entry.entryStatus;

            return (
              <View
                key={`${entry.competenceDate}-${idx}`}
                style={styles.tr}
                wrap={false}
              >
                <Text style={[styles.td, styles.colDate]}>
                  {formatIsoDateBr(entry.competenceDate)}
                </Text>
                <View style={styles.colPatient}>
                  <Text style={styles.td}>
                    {entry.petName?.trim() || entry.description}
                  </Text>
                  {entry.tutorName?.trim() ? (
                    <Text style={styles.tdMuted}>
                      Responsável Legal: {entry.tutorName.trim()}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.td, styles.colVisit]}>{visitLabel}</Text>
                <Text style={[styles.td, styles.colStatus]}>{statusText}</Text>
                <Text style={[styles.td, styles.colAmount]}>
                  {formatCentsToBrl(entry.amountCents)}
                </Text>
              </View>
            );
          })
        )}

        <View style={styles.tfoot}>
          <Text style={styles.tfootLabel}>
            Total do Repasse ({input.totalConsultsCount}{" "}
            {input.totalConsultsCount === 1 ? "atendimento" : "atendimentos"})
          </Text>
          <Text style={styles.tfootValue}>
            {formatCentsToBrl(input.totalAmountCents)}
          </Text>
        </View>
      </View>
    </PdfLetterheadLayout>
  );
}

/**
 * Renderiza o extrato mensal de repasse de taxa de sala (EXT-YYYY-NNNN) em PDF A4.
 */
export async function renderSettlementPdfBuffer(
  input: RenderSettlementPdfInput,
): Promise<Buffer> {
  const rawBuffer = await renderToBuffer(<SettlementPdf {...input} />);
  return Buffer.from(rawBuffer);
}
