import React from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { DocumentType, PetSex, PetSpecies } from "@/lib/api-types";
import { DOCUMENT_TYPE_LABELS } from "@/lib/documents-domain";
import {
  LOGO_SIMBOLO_PURPLE_DATA_URI,
  LOGO_SIMBOLO_WATERMARK_DATA_URI,
} from "@/lib/pdf/brand-logo-data";

export const PDF_COLORS = {
  primary: "#512462",
  primarySoft: "#FAF7FC",
  primaryTint: "#F3ECF6",
  primaryBorder: "#D8C6E2",
  primaryRule: "#EFE9F3",
  emerald: "#10B981",
  emeraldSoft: "#F8FCFA",
  emeraldBorder: "#A7F3D0",
  emeraldDark: "#065F46",
  text: "#1E293B",
  muted: "#475569",
  subtle: "#64748B",
  border: "#E2E8F0",
  surface: "#FAFAFA",
  white: "#FFFFFF",
  warningSoft: "#FFFBEB",
  warningBorder: "#F59E0B",
  warningText: "#92400E",
} as const;

export interface PdfIssuerInfo {
  vetName: string;
  crmv: string;
  mapaRegistration?: string | null;
  cpfCnpj?: string | null;
  phone: string;
  email: string;
}

export interface PdfPatientHeaderInfo {
  name: string;
  species: PetSpecies;
  breed?: string | null;
  sex?: PetSex;
}

export interface PdfLegalGuardianHeaderInfo {
  name: string;
  cpf?: string | null;
  phone?: string | null;
}

export interface PdfLetterheadLayoutProps {
  docType: DocumentType;
  docTypeLabelOverride?: string;
  docCode: string;
  title: string;
  issuer: PdfIssuerInfo;
  issueDateBr?: string;
  issueCity?: string;
  patient?: PdfPatientHeaderInfo;
  legalGuardian?: PdfLegalGuardianHeaderInfo;
  metadataSection?: React.ReactNode;
  children?: React.ReactNode;
  pages?: React.ReactNode[];
}

export function formatIsoDateBr(dateStr: string | null | undefined): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatSpeciesPt(species: PetSpecies): string {
  return species === "cat" ? "Felino (Gato)" : "Canino (Cão)";
}

export function formatSexPt(sex?: PetSex): string | null {
  if (sex === "male") return "Macho";
  if (sex === "female") return "Fêmea";
  return null;
}

export function formatDisplayVetName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "Andreza Moreira";
  return trimmed.replace(/^M[eé]dica\s+Veterin[aá]ria\s+/i, "").trim() || trimmed;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9.2,
    color: PDF_COLORS.text,
    backgroundColor: PDF_COLORS.white,
    paddingTop: 26,
    paddingBottom: 96,
    paddingHorizontal: 36,
  },
  topRuleThick: {
    height: 3.5,
    backgroundColor: PDF_COLORS.primary,
    marginBottom: 2,
  },
  topRuleThin: {
    height: 1,
    backgroundColor: PDF_COLORS.primaryBorder,
    marginBottom: 11,
  },
  header: {
    alignItems: "center",
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.primaryBorder,
  },
  logo: {
    width: 52,
    height: 52,
    objectFit: "contain",
    marginBottom: 5,
  },
  vetName: {
    fontFamily: "Times-Bold",
    fontSize: 18,
    color: PDF_COLORS.primary,
    letterSpacing: 0.4,
    textAlign: "center",
  },
  vetCredentials: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.3,
    color: PDF_COLORS.text,
    marginTop: 3,
    textAlign: "center",
  },
  contactLine: {
    fontSize: 7.4,
    color: PDF_COLORS.subtle,
    marginTop: 2.5,
    textAlign: "center",
  },
  docBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.border,
    marginBottom: 10,
  },
  docTypeLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.8,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 1.1,
  },
  docCodeLine: {
    fontSize: 8.1,
    color: PDF_COLORS.muted,
  },
  docCodeBold: {
    fontFamily: "Helvetica-Bold",
    color: PDF_COLORS.text,
  },
  watermark: {
    position: "absolute",
    top: 320,
    left: 175,
    width: 245,
    height: 245,
    objectFit: "contain",
  },
  metaStrip: {
    backgroundColor: PDF_COLORS.primarySoft,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: PDF_COLORS.primaryBorder,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
  },
  metaCol: {
    flex: 1,
    gap: 1.5,
  },
  metaLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.8,
    color: PDF_COLORS.primary,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  metaValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.4,
    color: PDF_COLORS.text,
  },
  metaSub: {
    fontSize: 7.8,
    color: PDF_COLORS.muted,
  },
  contentArea: {
    flexGrow: 1,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    borderTopWidth: 1,
    borderTopColor: PDF_COLORS.border,
    paddingTop: 7,
  },
  padesBox: {
    height: 40,
    justifyContent: "center",
    backgroundColor: PDF_COLORS.primarySoft,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: PDF_COLORS.primaryBorder,
    borderRadius: 2,
    paddingHorizontal: 10,
    marginBottom: 5,
  },
  padesTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.4,
    color: PDF_COLORS.primary,
  },
  padesSub: {
    fontFamily: "Times-Italic",
    fontSize: 7.3,
    color: PDF_COLORS.subtle,
    marginTop: 2,
  },
  footerMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerText: {
    fontSize: 7.1,
    color: PDF_COLORS.subtle,
  },
});

export function PdfLetterheadLayout({
  docType,
  docTypeLabelOverride,
  docCode,
  title,
  issuer,
  issueDateBr,
  issueCity,
  patient,
  legalGuardian,
  metadataSection,
  children,
  pages,
}: PdfLetterheadLayoutProps) {
  const docTypeLabel =
    docTypeLabelOverride?.trim() ||
    DOCUMENT_TYPE_LABELS[docType] ||
    "Documento Veterinário";
  const displayVetName = formatDisplayVetName(issuer.vetName);
  const mapaCode = issuer.mapaRegistration?.trim() || null;

  const credentialsLine = [
    "Médica Veterinária",
    issuer.crmv.trim(),
    mapaCode ? `Cadastro MAPA: ${mapaCode}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const contactParts = [
    issuer.cpfCnpj?.trim() ? `CPF/CNPJ: ${issuer.cpfCnpj.trim()}` : null,
    issuer.phone?.trim() || null,
    issuer.email?.trim() || null,
    "andrezamoreiravet.com",
  ].filter(Boolean);

  const sexLabel = patient ? formatSexPt(patient.sex) : null;
  const patientDetails = patient
    ? [
        formatSpeciesPt(patient.species),
        patient.breed?.trim() || null,
        sexLabel,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const guardianDetails = legalGuardian
    ? [
        legalGuardian.cpf?.trim() ? `CPF: ${legalGuardian.cpf.trim()}` : null,
        legalGuardian.phone?.trim()
          ? `Tel: ${legalGuardian.phone.trim()}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const locationDateLine = [issueCity?.trim(), issueDateBr?.trim()]
    .filter(Boolean)
    .join(", ");

  const pageContents = pages && pages.length > 0 ? pages : [children];

  return (
    <Document
      title={`${docCode} — ${title}`}
      author={displayVetName}
      subject={docTypeLabel}
      creator="Sistema Veterinário Andreza Moreira"
    >
      {pageContents.map((pageContent, pageIdx) => (
        <Page key={`page-${pageIdx}`} size="A4" style={styles.page} wrap>
          {/* Marca d'água sutil posicionada atrás do conteúdo */}
          <Image
            src={LOGO_SIMBOLO_WATERMARK_DATA_URI}
            style={styles.watermark}
            fixed
          />

          {/* Filete duplo editorial */}
          <View style={styles.topRuleThick} fixed />
          <View style={styles.topRuleThin} fixed />

          {/* Cabeçalho centralizado com logo oficial */}
          <View style={styles.header} fixed>
            <Image src={LOGO_SIMBOLO_PURPLE_DATA_URI} style={styles.logo} />
            <Text style={styles.vetName}>{displayVetName}</Text>
            <Text style={styles.vetCredentials}>{credentialsLine}</Text>
            <Text style={styles.contactLine}>{contactParts.join(" · ")}</Text>
          </View>

          {/* Barra discreta de tipo/código/data */}
          <View style={styles.docBar} fixed>
            <Text style={styles.docTypeLabel}>{docTypeLabel}</Text>
            <Text style={styles.docCodeLine}>
              <Text style={styles.docCodeBold}>{docCode}</Text>
              {locationDateLine ? ` · ${locationDateLine}` : ""}
            </Text>
          </View>

          {patient && legalGuardian ? (
            <View style={styles.metaStrip} fixed>
              <View style={styles.metaCol}>
                <Text style={styles.metaLabel}>Paciente</Text>
                <Text style={styles.metaValue}>{patient.name}</Text>
                {patientDetails ? (
                  <Text style={styles.metaSub}>{patientDetails}</Text>
                ) : null}
              </View>
              <View style={styles.metaCol}>
                <Text style={styles.metaLabel}>Responsável Legal</Text>
                <Text style={styles.metaValue}>{legalGuardian.name}</Text>
                {guardianDetails ? (
                  <Text style={styles.metaSub}>{guardianDetails}</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {metadataSection ?? null}

          <View style={styles.contentArea}>{pageContent}</View>

          {/* Rodapé com área reservada para carimbo PAdES */}
          <View style={styles.footer} fixed>
            <View style={styles.padesBox}>
              <Text style={styles.padesTitle}>
                Assinatura Digital PAdES — {displayVetName} ({issuer.crmv}
                {mapaCode ? ` · MAPA: ${mapaCode}` : ""})
              </Text>
              <Text style={styles.padesSub}>
                Espaço reservado para assinatura digital qualificada (ICP-Brasil)
                — Validação oficial: validar.iti.gov.br
              </Text>
            </View>
            <View style={styles.footerMetaRow}>
              <Text style={styles.footerText}>
                Atendimento Veterinário Volante · Volta Redonda e Sul Fluminense
              </Text>
              <Text
                style={styles.footerText}
                render={({ pageNumber, totalPages }) =>
                  `${docCode} · Página ${pageNumber} de ${totalPages}`
                }
              />
            </View>
          </View>
        </Page>
      ))}
    </Document>
  );
}
