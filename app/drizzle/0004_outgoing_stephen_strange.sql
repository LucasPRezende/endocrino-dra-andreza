CREATE TABLE "guidance_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"category_tag" text,
	"body_text" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "deceased_at" date;--> statement-breakpoint
CREATE INDEX "guidance_blocks_category_idx" ON "guidance_blocks" USING btree ("category_tag");--> statement-breakpoint
CREATE INDEX "pets_deceased_at_idx" ON "pets" USING btree ("deceased_at");--> statement-breakpoint
UPDATE "pets"
SET "deceased_at" = COALESCE("deceased_at", CURRENT_DATE),
    "name" = TRIM(REGEXP_REPLACE("name", '\s*\([ÓO]bito\)\s*$', '', 'i'))
WHERE "deceased_at" IS NULL
  AND "name" ~* '\([óo]bito\)';