ALTER TABLE "leave_balances" ADD COLUMN "part_time_until" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD COLUMN "grant_base" double precision DEFAULT 0 NOT NULL;