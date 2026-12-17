ALTER TABLE "rec_offers" ALTER COLUMN "token_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_offers" ALTER COLUMN "status" SET DEFAULT 'PENDING';--> statement-breakpoint
ALTER TABLE "rec_offers" ALTER COLUMN "sent_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_applications" ADD COLUMN "rejection_emailed_at" timestamp;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "salary" integer;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "probation_salary" integer;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "drafted_by_id" integer;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "drafted_by" text;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "decision_reason" text;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD COLUMN "sent_at" timestamp;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD CONSTRAINT "rec_offers_drafted_by_id_employees_id_fk" FOREIGN KEY ("drafted_by_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;