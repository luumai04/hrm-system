ALTER TABLE "att_ot_actuals" ADD COLUMN "makeup_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "att_ot_requests" ADD COLUMN "makeup_date" date;