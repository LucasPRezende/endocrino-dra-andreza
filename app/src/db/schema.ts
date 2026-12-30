import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ============================================================================
// Enums
// ============================================================================

export const userRoleEnum = pgEnum("user_role", ["admin", "vet"]);
export const speciesTypeEnum = pgEnum("species_type", ["dog", "cat"]);
export const petSexEnum = pgEnum("pet_sex", ["male", "female", "unknown"]);
export const locationTypeEnum = pgEnum("location_type", ["clinic", "home"]);
export const visitTypeEnum = pgEnum("visit_type", [
  "first_consult",
  "return_free",
  "return_paid",
  "glycemic_curve",
  "test_procedure",
]);
export const appointmentStatusEnum = pgEnum("appointment_status", [
  "scheduled",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);
export const labReportStatusEnum = pgEnum("lab_report_status", [
  "draft_ai",
  "verified",
  "manual",
]);
export const documentTypeEnum = pgEnum("document_type", [
  "rx_simple",
  "rx_compounded",
  "rx_controlled",
  "lab_order",
  "referral_report",
  "payment_receipt",
  "clinic_settlement_pdf",
  "consent_term",
]);
export const signatureModeEnum = pgEnum("signature_mode", [
  "unsigned",
  "govbr_manual",
  "icp_a1",
]);
export const settlementStatusEnum = pgEnum("settlement_status", [
  "open",
  "sent",
  "paid",
]);
export const financeDirectionEnum = pgEnum("finance_direction", [
  "income",
  "expense",
]);
export const financeCategoryEnum = pgEnum("finance_category", [
  "consult",
  "travel_fee",
  "package",
  "room_fee",
  "fuel",
  "supply",
  "card_fee",
  "tax",
  "other",
]);
export const financeStatusEnum = pgEnum("finance_status", [
  "pending",
  "paid",
  "waived",
]);
export const petAttachmentCategoryEnum = pgEnum("pet_attachment_category", [
  "imaging_report",
  "clinical_photo",
  "other",
]);
export const whatsappMessageKindEnum = pgEnum("whatsapp_message_kind", [
  "appointment_scheduled",
  "appointment_reminder",
  "return_reminder",
  "document_share",
  "payment_receipt",
  "clinic_settlement",
  "manual_test",
]);
export const whatsappMessageStatusEnum = pgEnum("whatsapp_message_status", [
  "pending_review",
  "queued",
  "sent",
  "failed",
  "cancelled",
  "skipped",
]);
export const whatsappRecipientRoleEnum = pgEnum("whatsapp_recipient_role", [
  "guardian",
  "clinic",
  "vet_test",
]);

// ============================================================================
// Tables (19)
// ============================================================================

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  crmv: text("crmv").notNull(),
  role: userRoleEnum("role").default("admin").notNull(),
  passwordHash: text("password_hash").notNull(),
  totpSecretEnc: text("totp_secret_enc"),
  totpEnabled: boolean("totp_enabled").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    metadataJson: jsonb("metadata_json"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("audit_logs_action_created_at_idx").on(table.action, table.createdAt),
    index("audit_logs_user_id_idx").on(table.userId),
  ]
);

export const settings = pgTable("settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  vetName: text("vet_name").notNull(),
  crmv: text("crmv").notNull(),
  mapaRegistration: text("mapa_registration"),
  cpfCnpj: text("cpf_cnpj"),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  signatureImgUrl: text("signature_img_url"),
  certPfxEnc: text("cert_pfx_enc"),
  certSubject: text("cert_subject"),
  certValidUntil: timestamp("cert_valid_until", { withTimezone: true }),
  certPinEnvelopeEnc: text("cert_pin_envelope_enc"),
  defaultReturnDays: integer("default_return_days").default(30).notNull(),
  waTemplatesJson: jsonb("wa_templates_json"),
  waAutomationJson: jsonb("wa_automation_json"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const partnerClinics = pgTable(
  "partner_clinics",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    address: text("address"),
    whatsapp: text("whatsapp"),
    financeContact: text("finance_contact"),
    defaultRoomFeeCents: integer("default_room_fee_cents").default(0).notNull(),
    notes: text("notes"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("partner_clinics_city_idx").on(table.city),
    index("partner_clinics_is_active_idx").on(table.isActive),
  ]
);

export const tutors = pgTable(
  "tutors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    cpf: text("cpf"),
    rg: text("rg"),
    birthDate: date("birth_date"),
    phone: text("phone").notNull(),
    email: text("email"),
    city: text("city"),
    address: text("address"),
    notes: text("notes"),
    waOptOut: boolean("wa_opt_out").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("tutors_phone_idx").on(table.phone),
    index("tutors_name_idx").on(table.name),
  ]
);

export const pets = pgTable(
  "pets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tutorId: uuid("tutor_id")
      .notNull()
      .references(() => tutors.id, { onDelete: "restrict" }),
    referringClinicId: uuid("referring_clinic_id").references(
      () => partnerClinics.id,
      { onDelete: "set null" }
    ),
    referringVetName: text("referring_vet_name"),
    referringVetPhone: text("referring_vet_phone"),
    name: text("name").notNull(),
    species: speciesTypeEnum("species").notNull(),
    breed: text("breed"),
    sex: petSexEnum("sex").default("unknown").notNull(),
    neutered: boolean("neutered").default(false).notNull(),
    birthDate: date("birth_date"),
    microchip: text("microchip"),
    coatColor: text("coat_color"),
    dietNotes: text("diet_notes"),
    allergies: text("allergies"),
    chronicConditions: text("chronic_conditions"),
    internalNotes: text("internal_notes"),
    size: text("size"),
    temperament: text("temperament"),
    healthPlanName: text("health_plan_name"),
    healthPlanNumber: text("health_plan_number"),
    deceasedAt: date("deceased_at"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("pets_tutor_id_idx").on(table.tutorId),
    index("pets_name_idx").on(table.name),
    index("pets_deceased_at_idx").on(table.deceasedAt),
  ]
);

export const scheduleBlocks = pgTable("schedule_blocks", {
  id: uuid("id").defaultRandom().primaryKey(),
  blockDate: date("block_date").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  city: text("city").notNull(),
  locationType: locationTypeEnum("location_type").notNull(),
  clinicId: uuid("clinic_id").references(() => partnerClinics.id, {
    onDelete: "set null",
  }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "cascade" }),
    locationType: locationTypeEnum("location_type").notNull(),
    clinicId: uuid("clinic_id").references(() => partnerClinics.id, {
      onDelete: "set null",
    }),
    city: text("city").notNull(),
    addressOverride: text("address_override"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    durationMin: integer("duration_min").default(60).notNull(),
    visitType: visitTypeEnum("visit_type").notNull(),
    status: appointmentStatusEnum("status").default("scheduled").notNull(),
    nextReturnDate: date("next_return_date"),
    returnIntervalDays: integer("return_interval_days"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("appointments_scheduled_at_idx").on(table.scheduledAt),
    index("appointments_status_idx").on(table.status),
    index("appointments_next_return_date_idx").on(table.nextReturnDate),
  ]
);

export const clinicalNotes = pgTable("clinical_notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  appointmentId: uuid("appointment_id")
    .notNull()
    .unique()
    .references(() => appointments.id, { onDelete: "cascade" }),
  petId: uuid("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  weightKg: numeric("weight_kg", { precision: 6, scale: 2 }),
  bcs1To9: smallint("bcs_1_9"),
  mcs: text("mcs"),
  systolicBp: integer("systolic_bp"),
  anamnesisJson: jsonb("anamnesis_json"),
  physicalExamText: text("physical_exam_text"),
  diagnosisTags: text("diagnosis_tags").array(),
  assessmentText: text("assessment_text"),
  planText: text("plan_text"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const labReports = pgTable("lab_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  petId: uuid("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  appointmentId: uuid("appointment_id").references(() => appointments.id, {
    onDelete: "set null",
  }),
  labName: text("lab_name"),
  examDate: date("exam_date"),
  fileUrl: text("file_url"),
  aiRawJson: jsonb("ai_raw_json"),
  status: labReportStatusEnum("status").default("manual").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const labMarkers = pgTable(
  "lab_markers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    labReportId: uuid("lab_report_id").references(() => labReports.id, {
      onDelete: "cascade",
    }),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "cascade" }),
    markerCode: text("marker_code").notNull(),
    valueNumeric: numeric("value_numeric", {
      precision: 10,
      scale: 3,
    }).notNull(),
    unit: text("unit").notNull(),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    metaJson: jsonb("meta_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("lab_markers_pet_marker_measured_idx").on(
      table.petId,
      table.markerCode,
      table.measuredAt
    ),
  ]
);

export const guidanceBlocks = pgTable(
  "guidance_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    categoryTag: text("category_tag"),
    bodyText: text("body_text").notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    usageCount: integer("usage_count").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("guidance_blocks_category_idx").on(table.categoryTag)]
);

export const prescriptionTemplates = pgTable("prescription_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  docType: documentTypeEnum("doc_type").notNull(),
  conditionTag: text("condition_tag"),
  itemsJson: jsonb("items_json").notNull(),
  usageCount: integer("usage_count").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const clinicSettlements = pgTable(
  "clinic_settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => partnerClinics.id, { onDelete: "restrict" }),
    periodYm: text("period_ym").notNull(),
    totalConsultsCount: integer("total_consults_count").default(0).notNull(),
    totalAmountCents: integer("total_amount_cents").default(0).notNull(),
    status: settlementStatusEnum("status").default("open").notNull(),
    pdfUrl: text("pdf_url"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("clinic_settlements_clinic_period_uidx").on(
      table.clinicId,
      table.periodYm
    ),
  ]
);

export const financialEntries = pgTable(
  "financial_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    appointmentId: uuid("appointment_id").references(() => appointments.id, {
      onDelete: "set null",
    }),
    clinicId: uuid("clinic_id").references(() => partnerClinics.id, {
      onDelete: "set null",
    }),
    settlementId: uuid("settlement_id").references(() => clinicSettlements.id, {
      onDelete: "set null",
    }),
    direction: financeDirectionEnum("direction").notNull(),
    category: financeCategoryEnum("category").notNull(),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: financeStatusEnum("status").default("pending").notNull(),
    competenceDate: date("competence_date").notNull(),
    dueDate: date("due_date"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paymentMethod: text("payment_method"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("financial_entries_competence_direction_idx").on(
      table.competenceDate,
      table.direction
    ),
    index("financial_entries_clinic_id_idx").on(table.clinicId),
    index("financial_entries_status_idx").on(table.status),
  ]
);

export const documents = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  docCode: text("doc_code").notNull().unique(),
  appointmentId: uuid("appointment_id").references(() => appointments.id, {
    onDelete: "set null",
  }),
  financialEntryId: uuid("financial_entry_id").references(
    () => financialEntries.id,
    { onDelete: "set null" }
  ),
  petId: uuid("pet_id")
    .notNull()
    .references(() => pets.id, { onDelete: "cascade" }),
  docType: documentTypeEnum("doc_type").notNull(),
  title: text("title").notNull(),
  payloadJson: jsonb("payload_json").notNull(),
  pdfUrl: text("pdf_url"),
  signedPdfUrl: text("signed_pdf_url"),
  signatureMode: signatureModeEnum("signature_mode")
    .default("unsigned")
    .notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const petAttachments = pgTable(
  "pet_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    petId: uuid("pet_id")
      .notNull()
      .references(() => pets.id, { onDelete: "cascade" }),
    category: petAttachmentCategoryEnum("category").default("other").notNull(),
    title: text("title").notNull(),
    notes: text("notes"),
    fileUrl: text("file_url").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    capturedAt: date("captured_at"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("pet_attachments_pet_id_created_at_idx").on(
      table.petId,
      table.createdAt
    ),
  ]
);

export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    kind: whatsappMessageKindEnum("kind").notNull(),
    status: whatsappMessageStatusEnum("status").default("queued").notNull(),
    dedupeKey: text("dedupe_key"),
    recipientRole: whatsappRecipientRoleEnum("recipient_role")
      .default("guardian")
      .notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientPhone: text("recipient_phone").notNull(),
    bodyText: text("body_text").notNull(),
    mediaFilename: text("media_filename"),
    mediaStorageKey: text("media_storage_key"),
    petId: uuid("pet_id").references(() => pets.id, { onDelete: "set null" }),
    tutorId: uuid("tutor_id").references(() => tutors.id, {
      onDelete: "set null",
    }),
    clinicId: uuid("clinic_id").references(() => partnerClinics.id, {
      onDelete: "set null",
    }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, {
      onDelete: "set null",
    }),
    documentId: uuid("document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    settlementId: uuid("settlement_id").references(() => clinicSettlements.id, {
      onDelete: "set null",
    }),
    providerMessageId: text("provider_message_id"),
    providerRemoteJid: text("provider_remote_jid"),
    errorMessage: text("error_message"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("whatsapp_messages_dedupe_key_uidx").on(table.dedupeKey),
    index("whatsapp_messages_status_created_idx").on(
      table.status,
      table.createdAt
    ),
    index("whatsapp_messages_appointment_id_idx").on(table.appointmentId),
    index("whatsapp_messages_tutor_id_idx").on(table.tutorId),
  ]
);
