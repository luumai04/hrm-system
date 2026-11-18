ALTER TABLE "rec_applications" ADD COLUMN "ai_confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_applications" ADD COLUMN "ai_stale" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "criteria_version" integer DEFAULT 1 NOT NULL;