ALTER TABLE "employees" ADD COLUMN "official_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "work_type" text DEFAULT 'FULL_TIME' NOT NULL;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "birth_place" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "hometown" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "nationality" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "ethnicity" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "marital_status" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "national_id_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "national_id_place" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "permanent_address" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_name" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_relation" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_phone" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "education_level" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "major" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "school" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "gender" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "current_company" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "current_title" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "years_experience" double precision;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "education_level" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "school" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "major" text;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "expected_salary" integer;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "available_date" date;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD COLUMN "profile_link" text;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "work_type" text DEFAULT 'FULL_TIME' NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "workplace" text;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "salary_min" integer;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "salary_max" integer;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "experience" text;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD COLUMN "education_level" text;