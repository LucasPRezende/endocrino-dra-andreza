export type PetSpecies = "dog" | "cat";
export type PetSex = "male" | "female" | "unknown";
export type LocationType = "clinic" | "home";
export type VisitType =
  | "first_consult"
  | "return_free"
  | "return_paid"
  | "glycemic_curve"
  | "test_procedure";
export type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show";
export type FinanceDirection = "income" | "expense";
export type FinanceCategory =
  | "consult"
  | "travel_fee"
  | "package"
  | "room_fee"
  | "fuel"
  | "supply"
  | "card_fee"
  | "tax"
  | "other";
export type FinanceStatus = "pending" | "paid" | "waived";
export type SettlementStatus = "open" | "sent" | "paid";

export interface AuthUserDTO {
  id: string;
  email: string;
  name: string;
  crmv: string;
  role: "admin" | "vet";
  totpEnabled: boolean;
}

export interface PartnerClinicDTO {
  id: string;
  name: string;
  city: string;
  address: string | null;
  whatsapp: string | null;
  financeContact: string | null;
  defaultRoomFeeCents: number;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface TutorDTO {
  id: string;
  name: string;
  cpf: string | null;
  rg: string | null;
  birthDate: string | null;
  phone: string;
  email: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  waOptOut: boolean;
  createdAt: string;
}

export interface PetListItemDTO {
  id: string;
  tutorId: string;
  tutorName: string;
  tutorPhone: string;
  tutorCpf?: string | null;
  tutorCity?: string | null;
  name: string;
  species: PetSpecies;
  breed: string | null;
  sex: PetSex;
  neutered: boolean;
  birthDate: string | null;
  deceasedAt: string | null;
  referringClinicId: string | null;
  referringClinicName: string | null;
  createdAt: string;
}

export interface TutorWithPetsDTO extends TutorDTO {
  pets: PetListItemDTO[];
}

export interface PetDetailDTO {
  id: string;
  tutorId: string;
  tutor: TutorDTO;
  referringClinicId: string | null;
  referringClinic: PartnerClinicDTO | null;
  referringVetName: string | null;
  referringVetPhone: string | null;
  name: string;
  species: PetSpecies;
  breed: string | null;
  sex: PetSex;
  neutered: boolean;
  birthDate: string | null;
  deceasedAt: string | null;
  microchip: string | null;
  coatColor: string | null;
  dietNotes: string | null;
  allergies: string | null;
  chronicConditions: string | null;
  internalNotes: string | null;
  size: string | null;
  temperament: string | null;
  healthPlanName: string | null;
  healthPlanNumber: string | null;
  createdAt: string;
}

export interface GlobalSearchPetItemDTO {
  id: string;
  name: string;
  species: PetSpecies;
  breed: string | null;
  tutorId: string;
  tutorName: string;
  deceasedAt: string | null;
}

export interface GlobalSearchTutorItemDTO {
  id: string;
  name: string;
  phone: string;
  cpf: string | null;
  city: string | null;
}

export interface GlobalSearchResponseDTO {
  pets: GlobalSearchPetItemDTO[];
  tutors: GlobalSearchTutorItemDTO[];
}

export interface ScheduleBlockDTO {
  id: string;
  blockDate: string;
  startTime: string;
  endTime: string;
  city: string;
  locationType: LocationType;
  clinicId: string | null;
  clinicName: string | null;
  notes: string | null;
  createdAt: string;
}

export interface AppointmentDTO {
  id: string;
  petId: string;
  petName: string;
  petSpecies: PetSpecies;
  tutorId: string;
  tutorName: string;
  tutorPhone: string;
  tutorAddress: string | null;
  locationType: LocationType;
  clinicId: string | null;
  clinicName: string | null;
  clinicAddress: string | null;
  clinicDefaultRoomFeeCents: number | null;
  city: string;
  addressOverride: string | null;
  scheduledAt: string;
  durationMin: number;
  visitType: VisitType;
  status: AppointmentStatus;
  nextReturnDate: string | null;
  returnIntervalDays: number | null;
  notes: string | null;
  createdAt: string;
}

export interface ReturnDueDTO {
  appointmentId: string;
  petId: string;
  petName: string;
  petSpecies: PetSpecies;
  tutorId: string;
  tutorName: string;
  tutorPhone: string;
  lastVisitAt: string;
  visitType: VisitType;
  nextReturnDate: string;
  daysRemaining: number;
  isOverdue: boolean;
  clinicId: string | null;
  clinicName: string | null;
  city: string;
}

export interface FinancialEntryDTO {
  id: string;
  appointmentId: string | null;
  clinicId: string | null;
  clinicName: string | null;
  settlementId: string | null;
  direction: FinanceDirection;
  category: FinanceCategory;
  description: string;
  amountCents: number;
  status: FinanceStatus;
  competenceDate: string;
  dueDate: string | null;
  paidAt: string | null;
  paymentMethod: string | null;
  createdAt: string;
}

export interface DreSummaryDTO {
  periodYm: string;
  grossRevenueCents: number;
  receivedRevenueCents: number;
  pendingRevenueCents: number;
  roomFeesCents: number;
  operationalCostsCents: number;
  totalExpensesCents: number;
  paidExpensesCents: number;
  pendingExpensesCents: number;
  netProfitCents: number;
  cashNetProfitCents: number;
}

export interface ClinicSettlementDTO {
  id: string;
  clinicId: string;
  clinicName: string;
  clinicCity: string;
  clinicWhatsapp: string | null;
  clinicFinanceContact: string | null;
  periodYm: string;
  totalConsultsCount: number;
  totalAmountCents: number;
  status: SettlementStatus;
  pdfUrl: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface ClinicSettlementPreviewDTO {
  clinicId: string;
  clinicName: string;
  clinicCity: string;
  clinicWhatsapp: string | null;
  clinicFinanceContact: string | null;
  periodYm: string;
  settlement: ClinicSettlementDTO | null;
  consultsCount: number;
  waivedCount: number;
  totalAmountCents: number;
  entries: FinancialEntryDTO[];
}

export interface DashboardSummaryDTO {
  activeClinicsCount: number;
  tutorsCount: number;
  petsCount: number;
  todayAppointmentsCount: number;
  pendingReturnsCount: number;
  monthGrossRevenueCents: number;
  monthExpensesCents: number;
  monthNetProfitCents: number;
  openSettlementsCount: number;
  pendingWhatsappReviewCount: number;
  recentPets: PetListItemDTO[];
  activeClinics: PartnerClinicDTO[];
  todayAppointments: AppointmentDTO[];
  tomorrowAppointments: AppointmentDTO[];
  dueReturns: ReturnDueDTO[];
}

export type MarkerCode =
  | "GLUCOSE"
  | "FRUCTOSAMINE"
  | "T4_TOTAL"
  | "T4_FREE"
  | "TSH"
  | "CORTISOL_BASAL"
  | "CORTISOL_4H"
  | "CORTISOL_8H"
  | "CORTISOL_POST_ACTH"
  | "CHOLESTEROL"
  | "TRIGLYCERIDES"
  | "ALP"
  | "ALT"
  | "CREATININE"
  | "SDMA"
  | "SYSTOLIC_BP"
  | "WEIGHT";

export type MarkerCategory =
  | "metabolic"
  | "thyroid"
  | "adrenal"
  | "target_organ";

export type LabReportStatus = "draft_ai" | "verified" | "manual";

export type McsStatus =
  | "normal"
  | "mild_loss"
  | "moderate_loss"
  | "severe_loss";

export interface AnamnesisChecklistDTO {
  polyuria: boolean;
  polydipsia: boolean;
  polyphagia: boolean;
  hyporexia: boolean;
  lethargy: boolean;
  heatIntolerance: boolean;
  restlessness: boolean;
  weightChange: boolean;
  alopeciaOrSkin: boolean;
  vomitingOrDiarrhea: boolean;
  notes?: string;
}

export interface ClinicalNoteDTO {
  id: string;
  appointmentId: string;
  petId: string;
  weightKg: number | null;
  bcs1To9: number | null;
  mcs: McsStatus | null;
  systolicBp: number | null;
  anamnesisJson: AnamnesisChecklistDTO | null;
  physicalExamText: string | null;
  diagnosisTags: string[];
  assessmentText: string | null;
  planText: string | null;
  scheduledAt: string;
  visitType: VisitType;
  clinicName: string | null;
  city: string;
  createdAt: string;
  updatedAt: string;
}

export interface LabMarkerMetaDTO {
  appointmentId?: string;
  sessionDate?: string;
  timeLabel?: string;
  insulinType?: string;
  insulinDoseUi?: number;
  feedingTime?: string;
  notes?: string;
  source?: "soap" | "lab_report" | "manual" | "glycemic_curve";
}

export interface LabMarkerDTO {
  id: string;
  labReportId: string | null;
  petId: string;
  markerCode: MarkerCode;
  valueNumeric: number;
  unit: string;
  measuredAt: string;
  metaJson: LabMarkerMetaDTO | Record<string, unknown> | null;
  createdAt: string;
}

export interface AiExtractedMarkerDTO {
  markerCode: MarkerCode;
  valueNumeric: number;
  unit: string;
  confidence: "high" | "medium" | "low";
  sourceExcerpt: string;
}

export interface AiLabExtractionResultDTO {
  labName: string | null;
  examDate: string | null;
  summaryNotes: string | null;
  markers: AiExtractedMarkerDTO[];
}

export interface LabReportDTO {
  id: string;
  petId: string;
  appointmentId: string | null;
  labName: string | null;
  examDate: string | null;
  hasFile: boolean;
  fileMimeType: string | null;
  aiRawJson: AiLabExtractionResultDTO | null;
  status: LabReportStatus;
  verifiedAt: string | null;
  createdAt: string;
  markers: LabMarkerDTO[];
}

export interface GlycemicCurvePointDTO {
  markerId: string;
  measuredAt: string;
  timeLabel: string;
  valueMgDl: number;
}

export interface GlycemicCurveSessionDTO {
  sessionDate: string;
  points: GlycemicCurvePointDTO[];
  nadir: { value: number; timeLabel: string } | null;
  peak: { value: number; timeLabel: string } | null;
  meanMgDl: number;
  inRangeCount: number;
  belowRangeCount: number;
  aboveRangeCount: number;
  targetMinMgDl: number;
  targetMaxMgDl: number;
  insulinType: string | null;
  insulinDoseUi: number | null;
  feedingTime: string | null;
}

// ============================================================================
// Sprint 4 — Documentos Timbrados A4, Templates, Configurações & 2FA
// ============================================================================

import type { ConsentTermKind } from "@/lib/cfmv-terms";

export type { ConsentTermKind };

export type DocumentType =
  | "rx_simple"
  | "rx_compounded"
  | "rx_controlled"
  | "lab_order"
  | "referral_report"
  | "payment_receipt"
  | "clinic_settlement_pdf"
  | "consent_term";

export type RxControlledCategory = "mapa_compounded" | "human_pharmacy_c1_c5";

export type SignatureMode = "unsigned" | "govbr_manual" | "icp_a1";

export type RxItemOrigin = "veterinary" | "human_pharmacy" | "compounded";

export type ReferralReportMode = "counter_referral" | "specialist_referral";

export type ReferralSpecialty =
  | "cardiology"
  | "nephrology"
  | "dermatology"
  | "gastroenterology"
  | "hospitalization"
  | "other";

export interface GuidanceBlockDTO {
  id: string;
  title: string;
  categoryTag: string | null;
  bodyText: string;
  isDefault: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttachedGuidanceBlock {
  id?: string;
  title: string;
  bodyText: string;
}

export interface RxSimpleItem {
  route: string;
  origin?: RxItemOrigin;
  drugName: string;
  presentation: string;
  quantity: string;
  dosageInstructions: string;
  notes?: string;
}

export interface RxSimplePayload {
  docType: "rx_simple";
  issueDate: string;
  city: string;
  items: RxSimpleItem[];
  freeTextBody?: string;
  generalNotes?: string;
  attachedGuidanceBlocks?: AttachedGuidanceBlock[];
}

export interface RxCompoundedFormula {
  activeIngredient: string;
  concentration: string;
  pharmaceuticalForm: string;
  vehicle: string;
  dosesPerDay: number;
  durationDays: number;
  extraMarginUnits: number;
  baseUnits: number;
  totalUnits: number;
  posology: string;
  notes?: string;
}

export interface RxCompoundedPayload {
  docType: "rx_compounded";
  issueDate: string;
  city: string;
  formulas: RxCompoundedFormula[];
  generalNotes?: string;
  attachedGuidanceBlocks?: AttachedGuidanceBlock[];
}

export interface RxControlledItem {
  route: string;
  drugName: string;
  presentation: string;
  quantity: string;
  quantityInWords?: string;
  dosageInstructions: string;
  notes?: string;
}

export interface RxControlledPayload {
  docType: "rx_controlled";
  issueDate: string;
  city: string;
  controlledCategory: RxControlledCategory;
  controlNumber: string;
  continuousUse: boolean;
  copiesCount: 2 | 3;
  guardianName: string;
  guardianCpf?: string | null;
  guardianRg?: string | null;
  guardianAddress?: string | null;
  guardianPhone?: string | null;
  items: RxControlledItem[];
  freeTextBody?: string;
  generalNotes?: string;
  attachedGuidanceBlocks?: AttachedGuidanceBlock[];
}

export interface LabOrderExamItem {
  code: string;
  name: string;
  category: string;
  prepKey?: string | null;
}

export interface LabOrderPrepBlock {
  prepKey: string;
  title: string;
  instructions: string;
}

export interface LabOrderPayload {
  docType: "lab_order";
  issueDate: string;
  city: string;
  clinicalIndication?: string;
  selectedExams: LabOrderExamItem[];
  customExams: string[];
  postTrilostaneWindow?: string;
  prepBlocks: LabOrderPrepBlock[];
  generalNotes?: string;
}

export interface ReferralReportPayload {
  docType: "referral_report";
  issueDate: string;
  city: string;
  reportMode?: ReferralReportMode;
  targetSpecialty?: ReferralSpecialty;
  recipientClinicName?: string;
  recipientVetName?: string;
  referralReason: string;
  clinicalFindings: string;
  labSummary: string;
  currentDiagnosis: string;
  activeMedications: string;
  clinicalAlerts: string;
  reevaluationForecast?: string;
}

export interface PaymentReceiptItem {
  description: string;
  amountCents: number;
}

export interface PaymentReceiptPayload {
  docType: "payment_receipt";
  issueDate: string;
  city: string;
  payerName: string;
  payerCpf?: string | null;
  petName: string;
  items: PaymentReceiptItem[];
  totalAmountCents: number;
  amountInWords: string;
  paymentMethod: string;
  notes?: string;
}

export interface ConsentTermPayload {
  docType: "consent_term";
  issueDate: string;
  city: string;
  termKind: ConsentTermKind;
  officialTitle: string;
  anexoRef: string;
  serviceLocation?: string;
  guardianName: string;
  guardianCpf?: string | null;
  guardianRg?: string | null;
  guardianAddress?: string | null;
  petAgeOrBirth?: string | null;
  petCoatColor?: string | null;
  petMicrochip?: string | null;
  procedureDescription: string;
  risksAndGuidance?: string;
  declarationText: string;
  observations?: string;
  requiresGuardianSignature: boolean;
  includeWitnessLine: boolean;
  includeSecondCopy: boolean;
}

export type DocumentPayload =
  | RxSimplePayload
  | RxCompoundedPayload
  | RxControlledPayload
  | LabOrderPayload
  | ReferralReportPayload
  | PaymentReceiptPayload
  | ConsentTermPayload;

export interface DocumentDTO {
  id: string;
  docCode: string;
  appointmentId: string | null;
  financialEntryId: string | null;
  petId: string;
  docType: DocumentType;
  title: string;
  payloadJson: DocumentPayload | Record<string, unknown>;
  hasPdf: boolean;
  hasSignedPdf: boolean;
  signatureMode: SignatureMode;
  signedAt: string | null;
  createdAt: string;
}

export interface PrescriptionTemplateDTO {
  id: string;
  title: string;
  docType: DocumentType;
  conditionTag: string | null;
  itemsJson: Record<string, unknown> | Array<Record<string, unknown>>;
  usageCount: number;
  createdAt: string;
}

export interface WaTemplatesDTO {
  confirm: string;
  return_reminder: string;
  clinic_settlement: string;
  document_share: string;
  payment_receipt: string;
}

export type WaRuleMode = "auto" | "review_queue" | "off";

export interface WaAutomationConfigDTO {
  appointmentReminderMode: WaRuleMode;
  appointmentReminderHour: number;
  returnReminderMode: WaRuleMode;
  returnReminderDaysAhead: number;
  returnReminderHour: number;
  quietHoursStart: number;
  quietHoursEnd: number;
  sendOnSundays: boolean;
  defaultSendOnSchedule: boolean;
}

export type WhatsappMessageKind =
  | "appointment_scheduled"
  | "appointment_reminder"
  | "return_reminder"
  | "document_share"
  | "payment_receipt"
  | "clinic_settlement"
  | "manual_test";

export type WhatsappMessageStatus =
  | "pending_review"
  | "queued"
  | "sent"
  | "failed"
  | "cancelled"
  | "skipped";

export type WhatsappRecipientRole = "guardian" | "clinic" | "vet_test";

export interface WhatsappMessageDTO {
  id: string;
  kind: WhatsappMessageKind;
  status: WhatsappMessageStatus;
  dedupeKey: string | null;
  recipientRole: WhatsappRecipientRole;
  recipientName: string;
  recipientPhone: string;
  bodyText: string;
  mediaFilename: string | null;
  petId: string | null;
  tutorId: string | null;
  clinicId: string | null;
  appointmentId: string | null;
  documentId: string | null;
  settlementId: string | null;
  providerMessageId: string | null;
  errorMessage: string | null;
  scheduledFor: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsappConnectionStatusDTO {
  configured: boolean;
  instanceName: string | null;
  state: "open" | "connecting" | "close" | "unknown";
  connected: boolean;
  error?: string;
}

export interface WhatsappConnectQrDTO {
  alreadyConnected: boolean;
  qrBase64: string | null;
  pairingCode: string | null;
  code: string | null;
}

export interface WhatsappQueueRunSummaryDTO {
  queuedCreated: number;
  reviewCreated: number;
  sentCount: number;
  failedCount: number;
  skippedWindow: boolean;
  skippedReason?: string;
  instanceConnected: boolean;
}

export interface SettingsDTO {
  id: string;
  vetName: string;
  crmv: string;
  mapaRegistration: string | null;
  cpfCnpj: string | null;
  phone: string;
  email: string;
  defaultReturnDays: number;
  waTemplatesJson: WaTemplatesDTO;
  waAutomationJson: WaAutomationConfigDTO;
  hasCertificate: boolean;
  hasQuickPin: boolean;
  certSubject: string | null;
  certValidUntil: string | null;
  totpEnabled: boolean;
  updatedAt: string;
}

export interface TermDraftDTO {
  petId: string;
  serviceLocation: string;
  city: string;
  petAgeText: string | null;
  suggestedProcedures: Partial<Record<ConsentTermKind, string>>;
  suggestedObservations: string;
  sourceSummary: string | null;
}

export interface ReferralDraftDTO {
  petId: string;
  recipientClinicName: string;
  recipientVetName: string;
  referralReason: string;
  clinicalFindings: string;
  labSummary: string;
  currentDiagnosis: string;
  activeMedications: string;
  clinicalAlerts: string;
  reevaluationForecast: string;
}

// ============================================================================
// Onda 3 — Anexos Clínicos, Timeline Unificada & Resumo IA do Prontuário
// ============================================================================

export type PetAttachmentCategory =
  | "imaging_report"
  | "clinical_photo"
  | "other";

export interface PetAttachmentDTO {
  id: string;
  petId: string;
  category: PetAttachmentCategory;
  title: string;
  notes: string | null;
  mimeType: string;
  sizeBytes: number;
  capturedAt: string | null;
  createdAt: string;
}

export type TimelineEventType =
  | "appointment"
  | "document"
  | "lab_report"
  | "weight"
  | "attachment";

export interface TimelineEventDTO {
  id: string;
  type: TimelineEventType;
  occurredAt: string;
  title: string;
  subtitle: string | null;
  badges: string[];
  linkTab: "soap" | "documents" | "exams" | "charts" | "attachments";
  documentId?: string;
  isControlledRx?: boolean;
  hasPdf?: boolean;
  hasSignedPdf?: boolean;
  attachmentId?: string;
  attachmentMimeType?: string;
  valueLabel?: string;
}

export interface ClinicalHistorySummaryDTO {
  overview: string;
  keyFindings: string[];
  activeTherapies: string[];
  alertsAndFollowUp: string[];
  disclaimer: string;
  generatedAt: string;
  sourceStats: {
    appointmentsCount: number;
    documentsCount: number;
    verifiedLabReportsCount: number;
    weightRecordsCount: number;
  };
}
