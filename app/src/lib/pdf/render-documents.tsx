import React from "react";
import { StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type {
  AttachedGuidanceBlock,
  ConsentTermPayload,
  DocumentPayload,
  LabOrderExamItem,
  LabOrderPayload,
  PaymentReceiptPayload,
  ReferralReportPayload,
  RxCompoundedPayload,
  RxControlledPayload,
  RxSimplePayload,
} from "@/lib/api-types";
import {
  LAB_ORDER_CATEGORY_LABELS,
  REFERRAL_SPECIALTY_PRESETS,
  RX_CONTROLLED_CATEGORY_META,
  RX_ITEM_ORIGIN_LABELS,
  type LabOrderCategory,
  buildAutomaticPrepInstructions,
  calculateCompoundedQuantity,
  centsToBrlInWords,
} from "@/lib/documents-domain";
import { formatCentsToBrl } from "@/lib/money";
import {
  PDF_COLORS,
  PdfLetterheadLayout,
  type PdfIssuerInfo,
  type PdfLegalGuardianHeaderInfo,
  type PdfPatientHeaderInfo,
  formatIsoDateBr,
} from "@/lib/pdf/PdfLetterheadLayout";

export interface RenderDocumentPdfInput {
  docCode: string;
  title: string;
  payload: DocumentPayload;
  issuer: PdfIssuerInfo;
  patient: PdfPatientHeaderInfo;
  legalGuardian: PdfLegalGuardianHeaderInfo;
}

const styles = StyleSheet.create({
  docHeading: {
    fontFamily: "Times-Bold",
    fontSize: 13,
    color: PDF_COLORS.primary,
    marginBottom: 12,
  },
  sectionBlock: {
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  editorialBlock: {
    borderLeftWidth: 3,
    borderLeftColor: PDF_COLORS.primary,
    paddingLeft: 11,
    paddingVertical: 2,
    marginBottom: 15,
  },
  card: {
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    padding: 10,
    marginBottom: 8,
    backgroundColor: PDF_COLORS.white,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6,
    gap: 10,
  },
  editorialTitleGroup: {
    flex: 1,
  },
  microLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 1.5,
  },
  itemMicroLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.9,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 1.5,
  },
  originPill: {
    backgroundColor: PDF_COLORS.primaryTint,
    borderWidth: 0.75,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 2,
    paddingVertical: 1,
    paddingHorizontal: 5,
  },
  originPillText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.1,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.45,
  },
  freeTextSpacer: {
    height: 4,
  },
  freeTextLine: {
    fontSize: 9,
    color: PDF_COLORS.text,
    lineHeight: 1.48,
    marginBottom: 1.5,
  },
  guidanceSection: {
    marginTop: 10,
    marginBottom: 4,
  },
  guidanceSectionHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 5,
  },
  guidanceCard: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 0.75,
    borderColor: PDF_COLORS.primaryBorder,
    borderLeftWidth: 3,
    borderLeftColor: PDF_COLORS.primary,
    borderRadius: 2,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 7,
  },
  guidanceCardTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.4,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.55,
    marginBottom: 3.5,
  },
  guidanceLine: {
    fontSize: 8.2,
    color: PDF_COLORS.text,
    lineHeight: 1.42,
    marginBottom: 1.5,
  },
  specialtyBadge: {
    alignSelf: "flex-start",
    backgroundColor: PDF_COLORS.primaryTint,
    borderWidth: 0.75,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 2,
    paddingVertical: 2,
    paddingHorizontal: 7,
    marginTop: -6,
    marginBottom: 10,
  },
  specialtyBadgeText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.2,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  itemTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10.6,
    color: PDF_COLORS.text,
  },
  qtyOutlineBadge: {
    borderWidth: 1,
    borderColor: PDF_COLORS.primary,
    backgroundColor: PDF_COLORS.white,
    borderRadius: 3,
    paddingVertical: 2.5,
    paddingHorizontal: 7,
  },
  qtyOutlineBadgeText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.primary,
  },
  itemMetaText: {
    fontSize: 8.2,
    color: PDF_COLORS.muted,
    marginBottom: 4,
  },
  bodyText: {
    fontSize: 9,
    color: PDF_COLORS.text,
    lineHeight: 1.48,
  },
  bodyTextCompact: {
    fontSize: 8.4,
    color: PDF_COLORS.text,
    lineHeight: 1.38,
  },
  bodyTextDecl: {
    fontSize: 8.2,
    color: PDF_COLORS.text,
    lineHeight: 1.38,
  },
  bodyTextSmall: {
    fontSize: 8.1,
    color: PDF_COLORS.text,
    lineHeight: 1.38,
  },
  mutedNote: {
    fontFamily: "Times-Italic",
    fontSize: 8.3,
    color: PDF_COLORS.muted,
    marginTop: 4,
  },
  mutedNoteLine: {
    fontFamily: "Times-Italic",
    fontSize: 8.3,
    color: PDF_COLORS.muted,
    lineHeight: 1.38,
  },
  qtyBadgeCol: {
    alignItems: "flex-end",
    maxWidth: 165,
  },
  qtyWordsText: {
    fontFamily: "Times-Italic",
    fontSize: 7.4,
    color: PDF_COLORS.muted,
    textAlign: "right",
    marginTop: 2.5,
  },
  controlBanner: {
    backgroundColor: PDF_COLORS.warningSoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.warningBorder,
    borderLeftWidth: 3.5,
    borderLeftColor: PDF_COLORS.primary,
    borderRadius: 3,
    paddingVertical: 5,
    paddingHorizontal: 9,
    marginBottom: 6,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  controlBannerCol: {
    minWidth: "28%",
    flex: 1,
  },
  controlBannerValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.2,
    color: PDF_COLORS.text,
  },
  acquirerBox: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 7,
  },
  acquirerGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 3.5,
    marginTop: 1,
  },
  acquirerFieldHalf: {
    width: "48%",
  },
  acquirerFieldThird: {
    width: "31%",
  },
  acquirerFieldFull: {
    width: "100%",
  },
  acquirerBlankValue: {
    fontSize: 8,
    color: PDF_COLORS.subtle,
  },
  buyerSupplierRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 7,
  },
  buyerSupplierBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    backgroundColor: PDF_COLORS.surface,
    padding: 6.5,
  },
  buyerSupplierTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    textAlign: "center",
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLORS.primaryBorder,
    paddingBottom: 2,
    marginBottom: 4,
  },
  formFieldRow: {
    marginBottom: 3.5,
  },
  formFieldLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.2,
    color: PDF_COLORS.muted,
    textTransform: "uppercase",
    letterSpacing: 0.35,
    marginBottom: 1,
  },
  formBlankLine: {
    borderBottomWidth: 0.75,
    borderBottomColor: PDF_COLORS.subtle,
    height: 9,
  },
  formInlineRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 3.5,
  },
  formInlineColWide: {
    flex: 1.5,
  },
  formInlineColNarrow: {
    flex: 1,
  },
  stampBox: {
    borderWidth: 0.75,
    borderStyle: "dashed",
    borderColor: PDF_COLORS.subtle,
    borderRadius: 2,
    height: 36,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 3,
    marginBottom: 4,
    backgroundColor: PDF_COLORS.white,
  },
  stampBoxLabel: {
    fontSize: 6.2,
    color: PDF_COLORS.subtle,
  },
  formulaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingVertical: 5,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: PDF_COLORS.primaryRule,
    marginBottom: 6,
  },
  formulaField: {
    minWidth: "28%",
    flex: 1,
  },
  fieldLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.7,
    color: PDF_COLORS.subtle,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 1.5,
  },
  fieldValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.2,
    color: PDF_COLORS.text,
  },
  notesBox: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    padding: 9,
    marginTop: 4,
  },
  prepBox: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderLeftWidth: 3.5,
    borderLeftColor: PDF_COLORS.primary,
    borderRadius: 3,
    padding: 10,
    marginTop: 8,
    marginBottom: 8,
  },
  prepBoxHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  prepItem: {
    marginBottom: 6,
  },
  prepItemTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.8,
    color: PDF_COLORS.primary,
    marginBottom: 1,
  },
  prepItemText: {
    fontSize: 8.6,
    color: PDF_COLORS.text,
    lineHeight: 1.4,
  },
  examGroupCard: {
    borderWidth: 1,
    borderColor: PDF_COLORS.border,
    borderRadius: 6,
    padding: 8,
    marginBottom: 6,
  },
  examGroupTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.6,
    color: PDF_COLORS.primary,
    marginBottom: 4,
  },
  examRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 5,
    marginBottom: 2.5,
  },
  examBullet: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.8,
    color: PDF_COLORS.emerald,
  },
  alertBox: {
    backgroundColor: PDF_COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.emerald,
    borderLeftWidth: 4,
    borderLeftColor: PDF_COLORS.warningBorder,
    borderRadius: 6,
    padding: 10,
    marginBottom: 8,
  },
  alertHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    color: PDF_COLORS.warningText,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  recipientBox: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderRadius: 6,
    padding: 9,
    marginBottom: 10,
  },
  table: {
    borderWidth: 1,
    borderColor: PDF_COLORS.border,
    borderRadius: 6,
    marginBottom: 10,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.primarySoft,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.primaryBorder,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  tableHeaderText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.border,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  tableTotalRow: {
    flexDirection: "row",
    backgroundColor: PDF_COLORS.surface,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  colDesc: {
    flex: 1,
    paddingRight: 8,
  },
  colAmount: {
    width: 110,
    textAlign: "right",
  },
  receiptHighlightBox: {
    backgroundColor: PDF_COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.emeraldBorder,
    borderLeftWidth: 3,
    borderLeftColor: PDF_COLORS.primary,
    borderRadius: 3,
    padding: 10,
    marginBottom: 10,
  },
  viaBadge: {
    alignSelf: "flex-end",
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    backgroundColor: PDF_COLORS.primarySoft,
    borderRadius: 2,
    paddingVertical: 1.5,
    paddingHorizontal: 7,
    marginBottom: 3,
  },
  viaBadgeText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.5,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  anexoRefText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
    color: PDF_COLORS.subtle,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  cfmvIdCard: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 3,
    paddingVertical: 5.5,
    paddingHorizontal: 8,
    marginBottom: 7,
  },
  cfmvIdRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  cfmvIdField: {
    minWidth: "28%",
    flex: 1,
  },
  declarationBox: {
    backgroundColor: PDF_COLORS.white,
    borderWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    borderLeftWidth: 3,
    borderLeftColor: PDF_COLORS.primary,
    borderRadius: 3,
    paddingVertical: 6.5,
    paddingHorizontal: 9,
    marginBottom: 6,
  },
  termSignaturesBlock: {
    marginTop: 8,
    paddingTop: 4,
  },
  termDateLine: {
    fontSize: 8.1,
    color: PDF_COLORS.text,
    marginBottom: 17,
  },
  signatureRow: {
    flexDirection: "row",
    gap: 24,
  },
  signatureCol: {
    flex: 1,
    alignItems: "center",
  },
  signatureRule: {
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: PDF_COLORS.text,
    marginBottom: 4,
  },
  signatureRole: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.6,
    color: PDF_COLORS.text,
    textAlign: "center",
  },
  signatureSub: {
    fontSize: 7.1,
    color: PDF_COLORS.muted,
    textAlign: "center",
    marginTop: 1,
  },
});

function MultilineTextLines({
  text,
  lineStyle,
}: {
  text: string;
  lineStyle: (typeof styles)[keyof typeof styles];
}) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return (
    <View>
      {lines.map((line, idx) =>
        line.trim().length === 0 ? (
          <View key={`sp-${idx}`} style={styles.freeTextSpacer} />
        ) : (
          <Text key={`ln-${idx}`} style={lineStyle}>
            {line}
          </Text>
        ),
      )}
    </View>
  );
}

function GuidanceBlocksSection({
  blocks,
}: {
  blocks?: AttachedGuidanceBlock[];
}) {
  if (!blocks || blocks.length === 0) {
    return null;
  }

  return (
    <View style={styles.guidanceSection} wrap>
      {blocks.map((block, idx) => (
        <View
          key={`${block.id ?? block.title}-${idx}`}
          wrap={block.bodyText.trim().length > 600}
        >
          {idx === 0 ? (
            <Text style={styles.guidanceSectionHeading} minPresenceAhead={40}>
              Orientações ao Responsável Legal
            </Text>
          ) : null}
          <View style={styles.guidanceCard}>
            <Text style={styles.guidanceCardTitle} minPresenceAhead={24}>
              {block.title}
            </Text>
            <MultilineTextLines
              text={block.bodyText.trim()}
              lineStyle={styles.guidanceLine}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

function RxSimpleContent({ payload }: { payload: RxSimplePayload }) {
  const freeTextBody = payload.freeTextBody?.trim();

  return (
    <View>
      <Text style={styles.docHeading}>Prescrição Veterinária</Text>

      {payload.items.length > 0
        ? payload.items.map((item, idx) => {
            const originLabel = item.origin
              ? RX_ITEM_ORIGIN_LABELS[item.origin]
              : null;

            return (
              <View
                key={`${item.drugName}-${idx}`}
                style={[styles.editorialBlock, { marginBottom: 7 }]}
                wrap
              >
                <View style={styles.cardHeaderRow} wrap={false}>
                  <View style={styles.editorialTitleGroup}>
                    <View style={styles.microLabelRow}>
                      <Text style={[styles.itemMicroLabel, { marginBottom: 0 }]}>
                        Item {String(idx + 1).padStart(2, "0")}
                      </Text>
                      {originLabel ? (
                        <View style={styles.originPill}>
                          <Text style={styles.originPillText}>
                            {originLabel}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.itemTitle}>
                      {item.drugName} — {item.presentation}
                    </Text>
                  </View>
                  <View style={styles.qtyOutlineBadge}>
                    <Text style={styles.qtyOutlineBadgeText}>
                      Qtd: {item.quantity}
                    </Text>
                  </View>
                </View>
                <Text style={styles.itemMetaText}>
                  Via de uso: {item.route}
                </Text>
                <Text style={styles.fieldLabel} minPresenceAhead={24}>
                  Posologia
                </Text>
                <MultilineTextLines
                  text={item.dosageInstructions}
                  lineStyle={styles.bodyText}
                />
                {item.notes?.trim() ? (
                  <View style={{ marginTop: 4 }} wrap>
                    <MultilineTextLines
                      text={`Obs.: ${item.notes.trim()}`}
                      lineStyle={styles.mutedNoteLine}
                    />
                  </View>
                ) : null}
              </View>
            );
          })
        : null}

      {freeTextBody ? (
        <View style={styles.editorialBlock} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={28}>
            Prescrição / Orientações em Texto Livre
          </Text>
          <MultilineTextLines
            text={freeTextBody}
            lineStyle={styles.freeTextLine}
          />
        </View>
      ) : null}

      {payload.generalNotes?.trim() ? (
        <View style={[styles.notesBox, { padding: 6.5, marginTop: 2 }]} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={40}>
            Observações Gerais
          </Text>
          <MultilineTextLines
            text={payload.generalNotes.trim()}
            lineStyle={styles.bodyTextCompact}
          />
        </View>
      ) : null}

      <GuidanceBlocksSection blocks={payload.attachedGuidanceBlocks} />
    </View>
  );
}

function RxCompoundedContent({ payload }: { payload: RxCompoundedPayload }) {
  return (
    <View>
      <Text style={styles.docHeading}>
        Prescrição de Formulação Magistral (Uso Veterinário)
      </Text>

      {payload.formulas.map((formula, idx) => {
        const calc =
          Number.isInteger(formula.totalUnits) &&
          formula.totalUnits > 0 &&
          Number.isInteger(formula.baseUnits) &&
          formula.baseUnits > 0
            ? {
                baseUnits: formula.baseUnits,
                extraMarginUnits: formula.extraMarginUnits ?? 0,
                totalUnits: formula.totalUnits,
              }
            : calculateCompoundedQuantity({
                dosesPerDay: formula.dosesPerDay,
                durationDays: formula.durationDays,
                extraMarginUnits: formula.extraMarginUnits ?? 0,
              });

        return (
          <View
            key={`${formula.activeIngredient}-${idx}`}
            style={styles.editorialBlock}
            wrap
          >
            <View style={styles.cardHeaderRow} wrap={false}>
              <View style={styles.editorialTitleGroup}>
                <Text style={styles.itemMicroLabel}>
                  Fórmula {String(idx + 1).padStart(2, "0")}
                </Text>
                <Text style={styles.itemTitle}>
                  {formula.activeIngredient} ({formula.concentration})
                </Text>
              </View>
              <View style={styles.qtyOutlineBadge}>
                <Text style={styles.qtyOutlineBadgeText}>
                  Manipular: {calc.totalUnits} un.
                </Text>
              </View>
            </View>

            <View style={styles.formulaGrid} wrap={false}>
              <View style={styles.formulaField}>
                <Text style={styles.fieldLabel}>Forma Farmacêutica</Text>
                <Text style={styles.fieldValue}>
                  {formula.pharmaceuticalForm}
                </Text>
              </View>
              <View style={styles.formulaField}>
                <Text style={styles.fieldLabel}>Veículo / Excipiente</Text>
                <Text style={styles.fieldValue}>{formula.vehicle}</Text>
              </View>
              <View style={styles.formulaField}>
                <Text style={styles.fieldLabel}>Regime / Duração</Text>
                <Text style={styles.fieldValue}>
                  {formula.dosesPerDay}x/dia por {formula.durationDays} dias
                  {calc.extraMarginUnits > 0
                    ? ` (+${calc.extraMarginUnits} un. margem)`
                    : ""}
                </Text>
              </View>
            </View>

            <Text style={styles.fieldLabel} minPresenceAhead={24}>
              Posologia
            </Text>
            <MultilineTextLines
              text={formula.posology}
              lineStyle={styles.bodyText}
            />

            {formula.notes?.trim() ? (
              <View style={{ marginTop: 4 }} wrap>
                <MultilineTextLines
                  text={`Obs.: ${formula.notes.trim()}`}
                  lineStyle={styles.mutedNoteLine}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      {payload.generalNotes?.trim() ? (
        <View style={styles.notesBox} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={24}>
            Observações à Farmácia / Responsável Legal
          </Text>
          <MultilineTextLines
            text={payload.generalNotes.trim()}
            lineStyle={styles.bodyText}
          />
        </View>
      ) : null}

      <GuidanceBlocksSection blocks={payload.attachedGuidanceBlocks} />
    </View>
  );
}

const ACQUIRER_BLANK_LINE = "_________________________";
const ACQUIRER_BLANK_LONG = "_______________________________________________________";

function RxControlledSingleCopy({
  payload,
  viaLabel,
  viaIndex,
}: {
  payload: RxControlledPayload;
  viaLabel: string;
  viaIndex: number;
}) {
  const meta = RX_CONTROLLED_CATEGORY_META[payload.controlledCategory];
  const freeTextBody = payload.freeTextBody?.trim();
  const guardianName = payload.guardianName?.trim();
  const guardianCpf = payload.guardianCpf?.trim();
  const guardianRg = payload.guardianRg?.trim();
  const guardianPhone = payload.guardianPhone?.trim();
  const guardianAddress = payload.guardianAddress?.trim();

  return (
    <View>
      <View style={styles.viaBadge}>
        <Text style={styles.viaBadgeText}>{viaLabel}</Text>
      </View>

      <Text style={[styles.docHeading, { marginBottom: 8 }]}>
        Receituário de Controle Especial
      </Text>

      <View style={styles.controlBanner} wrap={false}>
        <View style={styles.controlBannerCol}>
          <Text style={styles.fieldLabel}>Nº de Controle</Text>
          <Text style={styles.controlBannerValue}>{payload.controlNumber}</Text>
        </View>
        <View style={[styles.controlBannerCol, { flex: 1.4 }]}>
          <Text style={styles.fieldLabel}>Enquadramento</Text>
          <Text style={styles.controlBannerValue}>{meta.normLabel}</Text>
        </View>
        <View style={styles.controlBannerCol}>
          <Text style={styles.fieldLabel}>Validade</Text>
          <Text style={styles.controlBannerValue}>
            {payload.continuousUse
              ? "180 dias (Uso Contínuo)"
              : "30 dias corridos"}
          </Text>
        </View>
      </View>

      <View style={styles.acquirerBox} wrap={false}>
        <Text style={[styles.sectionTitle, { marginBottom: 3 }]}>
          Identificação do Responsável Legal / Adquirente
        </Text>
        <View style={styles.acquirerGrid}>
          <View style={styles.acquirerFieldHalf}>
            <Text style={styles.fieldLabel}>Nome</Text>
            <Text
              style={guardianName ? styles.fieldValue : styles.acquirerBlankValue}
            >
              {guardianName || ACQUIRER_BLANK_LINE}
            </Text>
          </View>
          <View style={styles.acquirerFieldHalf}>
            <Text style={styles.fieldLabel}>Telefone</Text>
            <Text
              style={
                guardianPhone ? styles.fieldValue : styles.acquirerBlankValue
              }
            >
              {guardianPhone || ACQUIRER_BLANK_LINE}
            </Text>
          </View>
          <View style={styles.acquirerFieldHalf}>
            <Text style={styles.fieldLabel}>CPF</Text>
            <Text
              style={guardianCpf ? styles.fieldValue : styles.acquirerBlankValue}
            >
              {guardianCpf || ACQUIRER_BLANK_LINE}
            </Text>
          </View>
          <View style={styles.acquirerFieldHalf}>
            <Text style={styles.fieldLabel}>RG</Text>
            <Text
              style={guardianRg ? styles.fieldValue : styles.acquirerBlankValue}
            >
              {guardianRg || ACQUIRER_BLANK_LINE}
            </Text>
          </View>
          <View style={styles.acquirerFieldFull}>
            <Text style={styles.fieldLabel}>Endereço</Text>
            <Text
              style={
                guardianAddress ? styles.fieldValue : styles.acquirerBlankValue
              }
            >
              {guardianAddress || ACQUIRER_BLANK_LONG}
            </Text>
          </View>
        </View>
      </View>

      {payload.items.length > 0
        ? payload.items.map((item, idx) => {
            const qtyWords = item.quantityInWords?.trim();
            return (
              <View
                key={`${item.drugName}-${idx}`}
                style={[styles.editorialBlock, { marginBottom: 7 }]}
                wrap
              >
                <View style={styles.cardHeaderRow} wrap={false}>
                  <View style={styles.editorialTitleGroup}>
                    <Text style={styles.itemMicroLabel}>
                      Item {String(idx + 1).padStart(2, "0")}
                    </Text>
                    <Text style={styles.itemTitle}>
                      {item.drugName} — {item.presentation}
                    </Text>
                  </View>
                  <View style={styles.qtyBadgeCol}>
                    <View style={styles.qtyOutlineBadge}>
                      <Text style={styles.qtyOutlineBadgeText}>
                        Qtd: {item.quantity}
                      </Text>
                    </View>
                    {qtyWords ? (
                      <Text style={styles.qtyWordsText}>({qtyWords})</Text>
                    ) : null}
                  </View>
                </View>

                <Text style={styles.itemMetaText}>
                  Via de uso: {item.route}
                </Text>
                <Text style={styles.fieldLabel} minPresenceAhead={24}>
                  Posologia
                </Text>
                <MultilineTextLines
                  text={item.dosageInstructions}
                  lineStyle={styles.bodyText}
                />
                {item.notes?.trim() ? (
                  <View style={{ marginTop: 4 }} wrap>
                    <MultilineTextLines
                      text={`Obs.: ${item.notes.trim()}`}
                      lineStyle={styles.mutedNoteLine}
                    />
                  </View>
                ) : null}
              </View>
            );
          })
        : null}

      {freeTextBody ? (
        <View style={styles.editorialBlock} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={28}>
            Prescrição / Orientações em Texto Livre
          </Text>
          <MultilineTextLines
            text={freeTextBody}
            lineStyle={styles.freeTextLine}
          />
        </View>
      ) : null}

      {payload.generalNotes?.trim() ? (
        <View style={[styles.notesBox, { padding: 6.5, marginTop: 2 }]} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={40}>
            Observações Gerais
          </Text>
          <MultilineTextLines
            text={payload.generalNotes.trim()}
            lineStyle={styles.bodyTextCompact}
          />
        </View>
      ) : null}

      <View style={styles.buyerSupplierRow} wrap={false}>
        <View style={styles.buyerSupplierBox}>
          <Text style={styles.buyerSupplierTitle}>
            Identificação do Comprador
          </Text>
          <View style={styles.formFieldRow}>
            <Text style={styles.formFieldLabel}>Nome</Text>
            <View style={styles.formBlankLine} />
          </View>
          <View style={styles.formInlineRow}>
            <View style={styles.formInlineColWide}>
              <Text style={styles.formFieldLabel}>Identidade / RG</Text>
              <View style={styles.formBlankLine} />
            </View>
            <View style={styles.formInlineColNarrow}>
              <Text style={styles.formFieldLabel}>Órgão Emissor</Text>
              <View style={styles.formBlankLine} />
            </View>
          </View>
          <View style={styles.formFieldRow}>
            <Text style={styles.formFieldLabel}>Endereço</Text>
            <View style={styles.formBlankLine} />
          </View>
          <View style={styles.formInlineRow}>
            <View style={styles.formInlineColWide}>
              <Text style={styles.formFieldLabel}>Cidade</Text>
              <View style={styles.formBlankLine} />
            </View>
            <View style={styles.formInlineColNarrow}>
              <Text style={styles.formFieldLabel}>UF</Text>
              <View style={styles.formBlankLine} />
            </View>
          </View>
          <View style={[styles.formFieldRow, { marginBottom: 0 }]}>
            <Text style={styles.formFieldLabel}>Telefone</Text>
            <View style={styles.formBlankLine} />
          </View>
        </View>

        <View style={styles.buyerSupplierBox}>
          <Text style={styles.buyerSupplierTitle}>
            Identificação do Fornecedor
          </Text>
          <View style={styles.stampBox}>
            <Text style={styles.stampBoxLabel}>
              Carimbo da Farmácia / Drogaria
            </Text>
          </View>
          <View style={styles.formFieldRow}>
            <Text style={styles.formFieldLabel}>
              Nome / CRF do Farmacêutico
            </Text>
            <View style={styles.formBlankLine} />
          </View>
          <View style={styles.formFieldRow}>
            <Text style={styles.formFieldLabel}>Data da Dispensação</Text>
            <View style={styles.formBlankLine} />
          </View>
          <View style={[styles.formFieldRow, { marginBottom: 0 }]}>
            <Text style={styles.formFieldLabel}>
              Assinatura do Farmacêutico
            </Text>
            <View style={styles.formBlankLine} />
          </View>
        </View>
      </View>

      {viaIndex === 1 ? (
        <GuidanceBlocksSection blocks={payload.attachedGuidanceBlocks} />
      ) : null}
    </View>
  );
}

function groupExamsByCategory(
  exams: LabOrderExamItem[],
): Array<{ categoryLabel: string; items: LabOrderExamItem[] }> {
  const groups = new Map<string, LabOrderExamItem[]>();
  for (const exam of exams) {
    const label =
      LAB_ORDER_CATEGORY_LABELS[exam.category as LabOrderCategory] ??
      "Outros Exames";
    const list = groups.get(label) ?? [];
    list.push(exam);
    groups.set(label, list);
  }
  return Array.from(groups.entries()).map(([categoryLabel, items]) => ({
    categoryLabel,
    items,
  }));
}

function LabOrderContent({ payload }: { payload: LabOrderPayload }) {
  const grouped = groupExamsByCategory(payload.selectedExams);
  const prepBlocks =
    payload.prepBlocks && payload.prepBlocks.length > 0
      ? payload.prepBlocks
      : buildAutomaticPrepInstructions(
          payload.selectedExams.map((e) => e.code),
          payload.postTrilostaneWindow,
        );

  return (
    <View>
      <Text style={styles.docHeading}>Solicitação de Exames Complementares</Text>

      {payload.clinicalIndication?.trim() ? (
        <View style={styles.notesBox} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={24}>
            Indicação Clínica / Suspeita Diagnóstica
          </Text>
          <MultilineTextLines
            text={payload.clinicalIndication.trim()}
            lineStyle={styles.bodyText}
          />
        </View>
      ) : null}

      <View style={[styles.sectionBlock, { marginTop: 8 }]} wrap>
        <Text style={styles.sectionTitle} minPresenceAhead={24}>
          Exames Solicitados
        </Text>
        {grouped.map((group) => (
          <View
            key={group.categoryLabel}
            style={styles.examGroupCard}
            wrap
          >
            <Text style={styles.examGroupTitle} minPresenceAhead={24}>
              {group.categoryLabel}
            </Text>
            {group.items.map((exam) => (
              <View
                key={`${exam.code}-${exam.name}`}
                style={styles.examRow}
                wrap={false}
              >
                <Text style={styles.examBullet}>•</Text>
                <Text style={[styles.bodyText, { flex: 1 }]}>{exam.name}</Text>
              </View>
            ))}
          </View>
        ))}

        {payload.customExams.length > 0 ? (
          <View style={styles.examGroupCard} wrap>
            <Text style={styles.examGroupTitle} minPresenceAhead={24}>
              Exames Adicionais
            </Text>
            {payload.customExams.map((examName, idx) => (
              <View
                key={`${examName}-${idx}`}
                style={styles.examRow}
                wrap={false}
              >
                <Text style={styles.examBullet}>•</Text>
                <Text style={[styles.bodyText, { flex: 1 }]}>{examName}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {prepBlocks.length > 0 ? (
        <View style={styles.prepBox} wrap>
          <Text style={styles.prepBoxHeading} minPresenceAhead={24}>
            Orientações Obrigatórias de Preparo e Coleta
          </Text>
          {prepBlocks.map((block) => (
            <View key={block.prepKey} style={styles.prepItem} wrap={false}>
              <Text style={styles.prepItemTitle}>{block.title}</Text>
              <Text style={styles.prepItemText}>{block.instructions}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {payload.generalNotes?.trim() ? (
        <View style={styles.notesBox} wrap>
          <Text style={styles.sectionTitle} minPresenceAhead={24}>
            Observações Complementares
          </Text>
          <MultilineTextLines
            text={payload.generalNotes.trim()}
            lineStyle={styles.bodyText}
          />
        </View>
      ) : null}
    </View>
  );
}

function ReferralReportContent({ payload }: { payload: ReferralReportPayload }) {
  const isSpecialistReferral = payload.reportMode === "specialist_referral";
  const specialtyPreset =
    isSpecialistReferral && payload.targetSpecialty
      ? REFERRAL_SPECIALTY_PRESETS.find(
          (preset) => preset.specialty === payload.targetSpecialty,
        )
      : undefined;

  const recipientParts = [
    payload.recipientVetName?.trim()
      ? `Dr(a). ${payload.recipientVetName.trim()}`
      : null,
    payload.recipientClinicName?.trim() || null,
  ].filter(Boolean);

  return (
    <View>
      <Text style={styles.docHeading}>
        {isSpecialistReferral
          ? "Carta de Encaminhamento Veterinário"
          : "Laudo de Contra-referência Veterinária"}
      </Text>

      {specialtyPreset ? (
        <View style={styles.specialtyBadge}>
          <Text style={styles.specialtyBadgeText}>
            Especialidade Solicitada: {specialtyPreset.label}
          </Text>
        </View>
      ) : null}

      {recipientParts.length > 0 ? (
        <View style={styles.recipientBox} wrap={false}>
          <Text style={styles.fieldLabel}>Destinatário / Colega Veterinário</Text>
          <Text style={styles.itemTitle}>{recipientParts.join(" — ")}</Text>
        </View>
      ) : null}

      <View style={styles.card} wrap>
        <Text style={styles.sectionTitle} minPresenceAhead={28}>
          {isSpecialistReferral
            ? "Motivo do Encaminhamento"
            : "Motivo da Contra-referência"}
        </Text>
        <MultilineTextLines
          text={payload.referralReason}
          lineStyle={styles.bodyText}
        />
      </View>

      <View style={styles.card} wrap>
        <Text style={styles.sectionTitle} minPresenceAhead={28}>
          Achados Clínicos
        </Text>
        <MultilineTextLines
          text={payload.clinicalFindings}
          lineStyle={styles.bodyText}
        />
      </View>

      <View style={styles.card} wrap>
        <Text style={styles.sectionTitle} minPresenceAhead={28}>
          Resumo Laboratorial
        </Text>
        <MultilineTextLines
          text={payload.labSummary}
          lineStyle={styles.bodyText}
        />
      </View>

      <View style={styles.card} wrap>
        <Text style={styles.sectionTitle} minPresenceAhead={28}>
          Diagnóstico Atual & Terapia em Vigor
        </Text>
        <Text style={styles.fieldLabel} minPresenceAhead={28}>
          Diagnóstico
        </Text>
        <View style={{ marginBottom: 6 }} wrap>
          <MultilineTextLines
            text={payload.currentDiagnosis}
            lineStyle={styles.bodyText}
          />
        </View>
        <Text style={styles.fieldLabel} minPresenceAhead={28}>
          Medicações em Vigor
        </Text>
        <MultilineTextLines
          text={payload.activeMedications}
          lineStyle={styles.bodyText}
        />
      </View>

      <View style={styles.alertBox} wrap>
        <Text style={styles.alertHeading} minPresenceAhead={28}>
          Alertas Clínicos, Metabólicos e Anestésicos
        </Text>
        <MultilineTextLines
          text={payload.clinicalAlerts}
          lineStyle={styles.bodyText}
        />
      </View>

      {payload.reevaluationForecast?.trim() ? (
        <View style={styles.notesBox} wrap={payload.reevaluationForecast.trim().length > 600}>
          <Text style={styles.sectionTitle} minPresenceAhead={44}>
            Previsão de Reavaliação
          </Text>
          <MultilineTextLines
            text={payload.reevaluationForecast.trim()}
            lineStyle={styles.bodyText}
          />
        </View>
      ) : null}
    </View>
  );
}

function PaymentReceiptContent({ payload }: { payload: PaymentReceiptPayload }) {
  const computedTotal =
    typeof payload.totalAmountCents === "number"
      ? payload.totalAmountCents
      : payload.items.reduce((acc, item) => acc + item.amountCents, 0);
  const amountWords =
    payload.amountInWords?.trim() || centsToBrlInWords(computedTotal);

  return (
    <View>
      <Text style={styles.docHeading}>Recibo de Pagamento de Serviços Veterinários</Text>

      <View style={styles.receiptHighlightBox} wrap>
        <Text style={styles.bodyText}>
          Recebemos de{" "}
          <Text style={{ fontFamily: "Helvetica-Bold" }}>
            {payload.payerName}
          </Text>
          {payload.payerCpf?.trim()
            ? ` (CPF: ${payload.payerCpf.trim()})`
            : ""}
          , na qualidade de{" "}
          <Text style={{ fontFamily: "Helvetica-Bold" }}>
            Responsável Legal
          </Text>{" "}
          pelo paciente{" "}
          <Text style={{ fontFamily: "Helvetica-Bold" }}>
            {payload.petName}
          </Text>
          , a importância de{" "}
          <Text style={{ fontFamily: "Helvetica-Bold" }}>
            {formatCentsToBrl(computedTotal)} ({amountWords})
          </Text>
          , referente aos atendimentos/serviços abaixo discriminados:
        </Text>
      </View>

      <View style={styles.table} wrap>
        <View style={styles.tableHeader} wrap={false} minPresenceAhead={24}>
          <Text style={[styles.tableHeaderText, styles.colDesc]}>
            Discriminação do Serviço
          </Text>
          <Text style={[styles.tableHeaderText, styles.colAmount]}>Valor</Text>
        </View>

        {payload.items.map((item, idx) => (
          <View
            key={`${item.description}-${idx}`}
            style={styles.tableRow}
            wrap={false}
          >
            <Text style={[styles.bodyText, styles.colDesc]}>
              {item.description}
            </Text>
            <Text style={[styles.bodyText, styles.colAmount]}>
              {formatCentsToBrl(item.amountCents)}
            </Text>
          </View>
        ))}

        <View style={styles.tableTotalRow} wrap={false}>
          <Text
            style={[
              styles.colDesc,
              { fontFamily: "Helvetica-Bold", color: PDF_COLORS.primary },
            ]}
          >
            Total Recebido
          </Text>
          <Text
            style={[
              styles.colAmount,
              { fontFamily: "Helvetica-Bold", color: PDF_COLORS.primary },
            ]}
          >
            {formatCentsToBrl(computedTotal)}
          </Text>
        </View>
      </View>

      <View style={styles.card} wrap>
        <View style={styles.formulaGrid} wrap={false}>
          <View style={styles.formulaField}>
            <Text style={styles.fieldLabel}>Forma de Pagamento</Text>
            <Text style={styles.fieldValue}>{payload.paymentMethod}</Text>
          </View>
          <View style={styles.formulaField}>
            <Text style={styles.fieldLabel}>Local e Data de Quitação</Text>
            <Text style={styles.fieldValue}>
              {payload.city}, {formatIsoDateBr(payload.issueDate)}
            </Text>
          </View>
        </View>
        {payload.notes?.trim() ? (
          <View style={{ marginTop: 4 }} wrap>
            <MultilineTextLines
              text={`Obs.: ${payload.notes.trim()}`}
              lineStyle={styles.mutedNoteLine}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function ConsentTermSingleCopy({
  payload,
  viaLabel,
}: {
  payload: ConsentTermPayload;
  viaLabel?: string;
}) {
  const guardianExtra = [
    payload.guardianCpf?.trim() ? `CPF: ${payload.guardianCpf.trim()}` : null,
    payload.guardianRg?.trim() ? `RG: ${payload.guardianRg.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const hasExtendedId =
    Boolean(payload.serviceLocation?.trim()) ||
    Boolean(payload.petAgeOrBirth?.trim()) ||
    Boolean(payload.petCoatColor?.trim()) ||
    Boolean(payload.petMicrochip?.trim()) ||
    Boolean(payload.guardianRg?.trim()) ||
    Boolean(payload.guardianAddress?.trim());

  return (
    <View>
      {viaLabel ? (
        <View style={styles.viaBadge}>
          <Text style={styles.viaBadgeText}>{viaLabel}</Text>
        </View>
      ) : null}

      <Text style={[styles.docHeading, { fontSize: 11.4, marginBottom: 2 }]}>
        {payload.officialTitle}
      </Text>
      <Text style={styles.anexoRefText}>{payload.anexoRef}</Text>

      {hasExtendedId ? (
        <View style={styles.cfmvIdCard} wrap={false}>
          <Text style={[styles.sectionTitle, { marginBottom: 2 }]}>
            Identificação Complementar (CFMV nº 1.321/2020)
          </Text>
          <View style={styles.cfmvIdRow}>
            {payload.serviceLocation?.trim() ? (
              <View style={styles.cfmvIdField}>
                <Text style={styles.fieldLabel}>Local do Atendimento</Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.serviceLocation.trim()}
                </Text>
              </View>
            ) : null}
            {payload.petAgeOrBirth?.trim() ? (
              <View style={styles.cfmvIdField}>
                <Text style={styles.fieldLabel}>Idade / Nascimento</Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.petAgeOrBirth.trim()}
                </Text>
              </View>
            ) : null}
            {payload.petCoatColor?.trim() ? (
              <View style={styles.cfmvIdField}>
                <Text style={styles.fieldLabel}>Pelagem</Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.petCoatColor.trim()}
                </Text>
              </View>
            ) : null}
            {payload.petMicrochip?.trim() ? (
              <View style={styles.cfmvIdField}>
                <Text style={styles.fieldLabel}>Microchip</Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.petMicrochip.trim()}
                </Text>
              </View>
            ) : null}
            {payload.guardianRg?.trim() ? (
              <View style={styles.cfmvIdField}>
                <Text style={styles.fieldLabel}>RG do Responsável Legal</Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.guardianRg.trim()}
                </Text>
              </View>
            ) : null}
            {payload.guardianAddress?.trim() ? (
              <View style={[styles.cfmvIdField, { minWidth: "56%" }]}>
                <Text style={styles.fieldLabel}>
                  Endereço do Responsável Legal
                </Text>
                <Text style={[styles.fieldValue, { fontSize: 7.8 }]}>
                  {payload.guardianAddress.trim()}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.editorialBlock,
          { marginBottom: payload.termKind === "tcle_trilostane" ? 4.5 : 6 },
        ]}
        wrap
      >
        <Text
          style={[styles.sectionTitle, { marginBottom: 1.5 }]}
          minPresenceAhead={24}
        >
          {payload.termKind === "tcle_trilostane"
            ? "Informações sobre o Medicamento"
            : "Procedimento / Finalidade / Descrição Clínica"}
        </Text>
        <MultilineTextLines
          text={payload.procedureDescription.trim()}
          lineStyle={
            payload.termKind === "tcle_trilostane"
              ? { ...styles.bodyTextSmall, fontSize: 7.5, lineHeight: 1.25 }
              : styles.bodyTextCompact
          }
        />
      </View>

      {payload.risksAndGuidance?.trim() ? (
        <View
          style={[
            styles.notesBox,
            {
              marginTop: 0,
              marginBottom: payload.termKind === "tcle_trilostane" ? 4.5 : 6,
              padding: payload.termKind === "tcle_trilostane" ? 5 : 7,
            },
          ]}
          wrap
        >
          <Text
            style={[styles.sectionTitle, { marginBottom: 1.5 }]}
            minPresenceAhead={24}
          >
            {payload.termKind === "tcle_trilostane"
              ? "Possíveis Efeitos Adversos"
              : "Riscos, Esclarecimentos e Orientações"}
          </Text>
          {payload.termKind === "tcle_trilostane" ? (
            (() => {
              const allLines = payload.risksAndGuidance
                .trim()
                .replace(/\r\n/g, "\n")
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean);
              const bullets = allLines.filter((l) => l.startsWith("•"));
              const intro = allLines.filter((l) => !l.startsWith("•"));
              if (bullets.length < 4) {
                return (
                  <MultilineTextLines
                    text={payload.risksAndGuidance.trim()}
                    lineStyle={{
                      ...styles.bodyTextSmall,
                      fontSize: 7.5,
                      lineHeight: 1.24,
                    }}
                  />
                );
              }
              const half = Math.ceil(bullets.length / 2);
              const leftCol = bullets.slice(0, half);
              const rightCol = bullets.slice(half);
              return (
                <View>
                  {intro.map((line, idx) => (
                    <Text
                      key={`intro-${idx}`}
                      style={[
                        styles.bodyTextSmall,
                        { fontSize: 7.4, lineHeight: 1.24, marginBottom: 2 },
                      ]}
                    >
                      {line}
                    </Text>
                  ))}
                  <View style={{ flexDirection: "row", gap: 14 }}>
                    <View style={{ flex: 1 }}>
                      {leftCol.map((b, idx) => (
                        <Text
                          key={`bl-${idx}`}
                          style={[
                            styles.bodyTextSmall,
                            { fontSize: 7.4, lineHeight: 1.24 },
                          ]}
                        >
                          {b}
                        </Text>
                      ))}
                    </View>
                    <View style={{ flex: 1 }}>
                      {rightCol.map((b, idx) => (
                        <Text
                          key={`br-${idx}`}
                          style={[
                            styles.bodyTextSmall,
                            { fontSize: 7.4, lineHeight: 1.24 },
                          ]}
                        >
                          {b}
                        </Text>
                      ))}
                    </View>
                  </View>
                </View>
              );
            })()
          ) : (
            <MultilineTextLines
              text={payload.risksAndGuidance.trim()}
              lineStyle={styles.bodyTextSmall}
            />
          )}
        </View>
      ) : null}

      <View
        style={[
          styles.declarationBox,
          payload.termKind === "tcle_trilostane"
            ? { paddingVertical: 4.5, paddingHorizontal: 7.5, marginBottom: 3 }
            : {},
        ]}
        wrap
      >
        <Text
          style={[styles.sectionTitle, { marginBottom: 1.5 }]}
          minPresenceAhead={24}
        >
          {payload.termKind === "tcle_trilostane"
            ? "Declarações do Responsável Legal"
            : payload.requiresGuardianSignature
              ? "Declaração de Ciência e Consentimento"
              : "Atestado"}
        </Text>
        <MultilineTextLines
          text={payload.declarationText.trim()}
          lineStyle={
            payload.termKind === "tcle_trilostane"
              ? { ...styles.bodyTextSmall, fontSize: 7.15, lineHeight: 1.22 }
              : styles.bodyTextDecl
          }
        />
      </View>

      {payload.observations?.trim() ? (
        <View
          style={[styles.notesBox, { marginTop: 0, marginBottom: 4, padding: 7 }]}
          wrap
        >
          <Text
            style={[styles.sectionTitle, { marginBottom: 2 }]}
            minPresenceAhead={24}
          >
            Observações Adicionais
          </Text>
          <MultilineTextLines
            text={payload.observations.trim()}
            lineStyle={styles.bodyTextSmall}
          />
        </View>
      ) : null}

      {payload.requiresGuardianSignature ? (
        <View style={styles.termSignaturesBlock} wrap={false}>
          <Text style={styles.termDateLine}>
            {payload.city}, {formatIsoDateBr(payload.issueDate)}.
          </Text>
          <View style={styles.signatureRow}>
            <View style={styles.signatureCol}>
              <View style={styles.signatureRule} />
              <Text style={styles.signatureRole}>
                Responsável Legal: {payload.guardianName}
              </Text>
              {guardianExtra ? (
                <Text style={styles.signatureSub}>{guardianExtra}</Text>
              ) : null}
            </View>
            {payload.includeWitnessLine ? (
              <View style={styles.signatureCol}>
                <View style={styles.signatureRule} />
                <Text style={styles.signatureRole}>Testemunha</Text>
                <Text style={styles.signatureSub}>Nome legível e CPF</Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 10 }} wrap={false}>
          <Text style={[styles.termDateLine, { marginBottom: 0 }]}>
            Emitido em {payload.city}, {formatIsoDateBr(payload.issueDate)}.
          </Text>
        </View>
      )}
    </View>
  );
}

function ConsentTermContent({ payload }: { payload: ConsentTermPayload }) {
  if (!payload.includeSecondCopy) {
    return <ConsentTermSingleCopy payload={payload} />;
  }

  return (
    <View>
      <ConsentTermSingleCopy
        payload={payload}
        viaLabel="1ª Via — Prontuário / Médica Veterinária"
      />
      <View break>
        <ConsentTermSingleCopy
          payload={payload}
          viaLabel="2ª Via — Responsável Legal"
        />
      </View>
    </View>
  );
}

function DocumentPdf({
  docCode,
  title,
  payload,
  issuer,
  patient,
  legalGuardian,
}: RenderDocumentPdfInput) {
  if (payload.docType === "rx_controlled") {
    const meta = RX_CONTROLLED_CATEGORY_META[payload.controlledCategory];
    const copiesCount: 2 | 3 =
      payload.copiesCount === 3
        ? 3
        : payload.copiesCount === 2
          ? 2
          : meta.defaultCopies;

    const viaLabels =
      copiesCount === 3
        ? [
            "1ª Via — Retenção da Farmácia",
            "2ª Via — Responsável Legal",
            "3ª Via — Prontuário / Médica Veterinária",
          ]
        : [
            "1ª Via — Retenção da Farmácia / Drogaria",
            "2ª Via — Orientação ao Responsável Legal",
          ];

    return (
      <PdfLetterheadLayout
        docType={payload.docType}
        docTypeLabelOverride="Receituário de Controle Especial"
        docCode={docCode}
        title={title}
        issuer={issuer}
        issueDateBr={formatIsoDateBr(payload.issueDate)}
        issueCity={payload.city}
        patient={patient}
        legalGuardian={legalGuardian}
        pages={viaLabels.map((label, idx) => (
          <RxControlledSingleCopy
            key={`via-${idx + 1}`}
            payload={payload}
            viaLabel={label}
            viaIndex={idx}
          />
        ))}
      />
    );
  }

  if (payload.docType === "consent_term" && payload.includeSecondCopy) {
    return (
      <PdfLetterheadLayout
        docType={payload.docType}
        docCode={docCode}
        title={title}
        issuer={issuer}
        issueDateBr={formatIsoDateBr(payload.issueDate)}
        issueCity={payload.city}
        patient={patient}
        legalGuardian={legalGuardian}
        pages={[
          <ConsentTermSingleCopy
            key="via-1"
            payload={payload}
            viaLabel="1ª Via — Prontuário / Médica Veterinária"
          />,
          <ConsentTermSingleCopy
            key="via-2"
            payload={payload}
            viaLabel="2ª Via — Responsável Legal"
          />,
        ]}
      />
    );
  }

  let docTypeLabelOverride: string | undefined;
  let content: React.ReactNode;
  switch (payload.docType) {
    case "rx_simple":
      content = <RxSimpleContent payload={payload} />;
      break;
    case "rx_compounded":
      content = <RxCompoundedContent payload={payload} />;
      break;
    case "lab_order":
      content = <LabOrderContent payload={payload} />;
      break;
    case "referral_report":
      if (payload.reportMode === "specialist_referral") {
        docTypeLabelOverride = "Carta de Encaminhamento Veterinário";
      }
      content = <ReferralReportContent payload={payload} />;
      break;
    case "payment_receipt":
      content = <PaymentReceiptContent payload={payload} />;
      break;
    case "consent_term":
      content = <ConsentTermContent payload={payload} />;
      break;
  }

  return (
    <PdfLetterheadLayout
      docType={payload.docType}
      docTypeLabelOverride={docTypeLabelOverride}
      docCode={docCode}
      title={title}
      issuer={issuer}
      issueDateBr={formatIsoDateBr(payload.issueDate)}
      issueCity={payload.city}
      patient={patient}
      legalGuardian={legalGuardian}
    >
      {content}
    </PdfLetterheadLayout>
  );
}

/**
 * Renderiza qualquer documento clínico/financeiro de paciente em PDF A4 (Buffer).
 */
export async function renderDocumentPdfBuffer(
  input: RenderDocumentPdfInput,
): Promise<Buffer> {
  const rawBuffer = await renderToBuffer(<DocumentPdf {...input} />);
  return Buffer.from(rawBuffer);
}
