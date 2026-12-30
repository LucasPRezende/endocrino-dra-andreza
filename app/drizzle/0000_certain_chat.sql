CREATE TYPE "public"."appointment_status" AS ENUM('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('rx_simple', 'rx_compounded', 'lab_order', 'referral_report', 'payment_receipt', 'clinic_settlement_pdf');--> statement-breakpoint
CREATE TYPE "public"."finance_category" AS ENUM('consult', 'travel_fee', 'package', 'room_fee', 'fuel', 'supply', 'card_fee', 'tax', 'other');--> statement-breakpoint
CREATE TYPE "public"."finance_direction" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."finance_status" AS ENUM('pending', 'paid', 'waived');--> statement-breakpoint
CREATE TYPE "public"."lab_report_status" AS ENUM('draft_ai', 'verified', 'manual');--> statement-breakpoint
CREATE TYPE "public"."location_type" AS ENUM('clinic', 'home');--> statement-breakpoint
CREATE TYPE "public"."pet_sex" AS ENUM('male', 'female', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."settlement_status" AS ENUM('open', 'sent', 'paid');--> statement-breakpoint
CREATE TYPE "public"."signature_mode" AS ENUM('unsigned', 'govbr_manual', 'icp_a1');--> statement-breakpoint
CREATE TYPE "public"."species_type" AS ENUM('dog', 'cat');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'vet');--> statement-breakpoint
CREATE TYPE "public"."visit_type" AS ENUM('first_consult', 'return_free', 'return_paid', 'glycemic_curve', 'test_procedure');--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"location_type" "location_type" NOT NULL,
	"clinic_id" uuid,
	"city" text NOT NULL,
	"address_override" text,
	"scheduled_at" timestamp with time zone NOT NULL,
	"duration_min" integer DEFAULT 60 NOT NULL,
	"visit_type" "visit_type" NOT NULL,
	"status" "appointment_status" DEFAULT 'scheduled' NOT NULL,
	"next_return_date" date,
	"return_interval_days" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"metadata_json" jsonb,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clinic_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"period_ym" text NOT NULL,
	"total_consults_count" integer DEFAULT 0 NOT NULL,
	"total_amount_cents" integer DEFAULT 0 NOT NULL,
	"status" "settlement_status" DEFAULT 'open' NOT NULL,
	"pdf_url" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clinical_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"pet_id" uuid NOT NULL,
	"weight_kg" numeric(6, 2),
	"bcs_1_9" smallint,
	"mcs" text,
	"systolic_bp" integer,
	"anamnesis_json" jsonb,
	"physical_exam_text" text,
	"diagnosis_tags" text[],
	"assessment_text" text,
	"plan_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_notes_appointment_id_unique" UNIQUE("appointment_id")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"doc_code" text NOT NULL,
	"appointment_id" uuid,
	"financial_entry_id" uuid,
	"pet_id" uuid NOT NULL,
	"doc_type" "document_type" NOT NULL,
	"title" text NOT NULL,
	"payload_json" jsonb NOT NULL,
	"pdf_url" text,
	"signed_pdf_url" text,
	"signature_mode" "signature_mode" DEFAULT 'unsigned' NOT NULL,
	"signed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_doc_code_unique" UNIQUE("doc_code")
);
--> statement-breakpoint
CREATE TABLE "financial_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid,
	"clinic_id" uuid,
	"settlement_id" uuid,
	"direction" "finance_direction" NOT NULL,
	"category" "finance_category" NOT NULL,
	"description" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "finance_status" DEFAULT 'pending' NOT NULL,
	"competence_date" date NOT NULL,
	"due_date" date,
	"paid_at" timestamp with time zone,
	"payment_method" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_markers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lab_report_id" uuid,
	"pet_id" uuid NOT NULL,
	"marker_code" text NOT NULL,
	"value_numeric" numeric(10, 3) NOT NULL,
	"unit" text NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"meta_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"appointment_id" uuid,
	"lab_name" text,
	"exam_date" date,
	"file_url" text,
	"ai_raw_json" jsonb,
	"status" "lab_report_status" DEFAULT 'manual' NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_clinics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"address" text,
	"whatsapp" text,
	"finance_contact" text,
	"default_room_fee_cents" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tutor_id" uuid NOT NULL,
	"referring_clinic_id" uuid,
	"referring_vet_name" text,
	"referring_vet_phone" text,
	"name" text NOT NULL,
	"species" "species_type" NOT NULL,
	"breed" text,
	"sex" "pet_sex" DEFAULT 'unknown' NOT NULL,
	"neutered" boolean DEFAULT false NOT NULL,
	"birth_date" date,
	"microchip" text,
	"coat_color" text,
	"diet_notes" text,
	"allergies" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prescription_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"doc_type" "document_type" NOT NULL,
	"condition_tag" text,
	"items_json" jsonb NOT NULL,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedule_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"block_date" date NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"city" text NOT NULL,
	"location_type" "location_type" NOT NULL,
	"clinic_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"ip_address" text,
	"expires_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vet_name" text NOT NULL,
	"crmv" text NOT NULL,
	"cpf_cnpj" text,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"signature_img_url" text,
	"cert_pfx_enc" text,
	"cert_subject" text,
	"cert_valid_until" timestamp with time zone,
	"default_return_days" integer DEFAULT 30 NOT NULL,
	"wa_templates_json" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"cpf" text,
	"phone" text NOT NULL,
	"email" text,
	"city" text,
	"address" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"crmv" text NOT NULL,
	"role" "user_role" DEFAULT 'admin' NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret_enc" text,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinic_settlements" ADD CONSTRAINT "clinic_settlements_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_financial_entry_id_financial_entries_id_fk" FOREIGN KEY ("financial_entry_id") REFERENCES "public"."financial_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_settlement_id_clinic_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."clinic_settlements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_markers" ADD CONSTRAINT "lab_markers_lab_report_id_lab_reports_id_fk" FOREIGN KEY ("lab_report_id") REFERENCES "public"."lab_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_markers" ADD CONSTRAINT "lab_markers_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_reports" ADD CONSTRAINT "lab_reports_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_tutor_id_tutors_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."tutors"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_referring_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("referring_clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_scheduled_at_idx" ON "appointments" USING btree ("scheduled_at");--> statement-breakpoint
CREATE INDEX "appointments_status_idx" ON "appointments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "appointments_next_return_date_idx" ON "appointments" USING btree ("next_return_date");--> statement-breakpoint
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs" USING btree ("action","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clinic_settlements_clinic_period_uidx" ON "clinic_settlements" USING btree ("clinic_id","period_ym");--> statement-breakpoint
CREATE INDEX "financial_entries_competence_direction_idx" ON "financial_entries" USING btree ("competence_date","direction");--> statement-breakpoint
CREATE INDEX "financial_entries_clinic_id_idx" ON "financial_entries" USING btree ("clinic_id");--> statement-breakpoint
CREATE INDEX "financial_entries_status_idx" ON "financial_entries" USING btree ("status");--> statement-breakpoint
CREATE INDEX "lab_markers_pet_marker_measured_idx" ON "lab_markers" USING btree ("pet_id","marker_code","measured_at");--> statement-breakpoint
CREATE INDEX "partner_clinics_city_idx" ON "partner_clinics" USING btree ("city");--> statement-breakpoint
CREATE INDEX "partner_clinics_is_active_idx" ON "partner_clinics" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "pets_tutor_id_idx" ON "pets" USING btree ("tutor_id");--> statement-breakpoint
CREATE INDEX "pets_name_idx" ON "pets" USING btree ("name");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "tutors_phone_idx" ON "tutors" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "tutors_name_idx" ON "tutors" USING btree ("name");