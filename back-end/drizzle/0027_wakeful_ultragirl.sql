ALTER TABLE "employees" ADD COLUMN "work_mode" text DEFAULT 'OFFICE' NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "require_punch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "remote_work" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "require_punch" boolean DEFAULT false NOT NULL;