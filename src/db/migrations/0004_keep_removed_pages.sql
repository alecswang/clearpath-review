ALTER TABLE "placements" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "changed_in" integer DEFAULT 1 NOT NULL;