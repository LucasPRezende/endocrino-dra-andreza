CREATE TYPE "public"."pet_attachment_category" AS ENUM('imaging_report', 'clinical_photo', 'other');--> statement-breakpoint
CREATE TABLE "pet_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"category" "pet_attachment_category" DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"file_url" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"captured_at" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "chronic_conditions" text;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "internal_notes" text;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "size" text;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "temperament" text;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "health_plan_name" text;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "health_plan_number" text;--> statement-breakpoint
ALTER TABLE "tutors" ADD COLUMN "rg" text;--> statement-breakpoint
ALTER TABLE "tutors" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "pet_attachments" ADD CONSTRAINT "pet_attachments_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pet_attachments_pet_id_created_at_idx" ON "pet_attachments" USING btree ("pet_id","created_at");