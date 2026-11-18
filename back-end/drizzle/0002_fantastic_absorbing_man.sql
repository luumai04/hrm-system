ALTER TABLE "att_punches" ADD COLUMN "place" text;--> statement-breakpoint
ALTER TABLE "att_punches" ADD COLUMN "distance" integer;--> statement-breakpoint
ALTER TABLE "att_shifts" ADD COLUMN "check_in_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "att_shifts" ADD COLUMN "check_out_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "work_locations" ADD COLUMN "for_attendance" boolean DEFAULT false NOT NULL;