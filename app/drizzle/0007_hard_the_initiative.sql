CREATE TYPE "public"."whatsapp_message_kind" AS ENUM('appointment_scheduled', 'appointment_reminder', 'return_reminder', 'document_share', 'payment_receipt', 'clinic_settlement', 'manual_test');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_message_status" AS ENUM('pending_review', 'queued', 'sent', 'failed', 'cancelled', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_recipient_role" AS ENUM('guardian', 'clinic', 'vet_test');--> statement-breakpoint
CREATE TABLE "whatsapp_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "whatsapp_message_kind" NOT NULL,
	"status" "whatsapp_message_status" DEFAULT 'queued' NOT NULL,
	"dedupe_key" text,
	"recipient_role" "whatsapp_recipient_role" DEFAULT 'guardian' NOT NULL,
	"recipient_name" text NOT NULL,
	"recipient_phone" text NOT NULL,
	"body_text" text NOT NULL,
	"media_filename" text,
	"media_storage_key" text,
	"pet_id" uuid,
	"tutor_id" uuid,
	"clinic_id" uuid,
	"appointment_id" uuid,
	"document_id" uuid,
	"settlement_id" uuid,
	"provider_message_id" text,
	"provider_remote_jid" text,
	"error_message" text,
	"scheduled_for" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_automation_json" jsonb;--> statement-breakpoint
ALTER TABLE "tutors" ADD COLUMN "wa_opt_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_tutor_id_tutors_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "public"."tutors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_clinic_id_partner_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."partner_clinics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_settlement_id_clinic_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."clinic_settlements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_messages_dedupe_key_uidx" ON "whatsapp_messages" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "whatsapp_messages_status_created_idx" ON "whatsapp_messages" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_messages_appointment_id_idx" ON "whatsapp_messages" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "whatsapp_messages_tutor_id_idx" ON "whatsapp_messages" USING btree ("tutor_id");