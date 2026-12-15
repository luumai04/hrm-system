CREATE TABLE "rec_job_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_id" integer NOT NULL,
	"question" text NOT NULL,
	"expected" text,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_scorecard_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"scorecard_id" integer NOT NULL,
	"section" text NOT NULL,
	"source" text NOT NULL,
	"criterion_name" text,
	"question" text NOT NULL,
	"expected" text,
	"answer" text,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rec_scorecard_items" ALTER COLUMN "score" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_applications" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "rec_criteria" ADD COLUMN "interview_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "force_reason" text;--> statement-breakpoint
ALTER TABLE "rec_scorecard_items" ADD COLUMN "requirement" text;--> statement-breakpoint
ALTER TABLE "rec_scorecard_items" ADD COLUMN "unrated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rec_scorecards" ADD COLUMN "assigned_by" text;--> statement-breakpoint
ALTER TABLE "rec_scorecards" ADD COLUMN "assigned_at" timestamp;--> statement-breakpoint
ALTER TABLE "rec_job_questions" ADD CONSTRAINT "rec_job_questions_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_scorecard_questions" ADD CONSTRAINT "rec_scorecard_questions_scorecard_id_rec_scorecards_id_fk" FOREIGN KEY ("scorecard_id") REFERENCES "public"."rec_scorecards"("id") ON DELETE cascade ON UPDATE no action;