CREATE TABLE "aie_interview_summaries" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"interview_id" integer,
	"summary" text NOT NULL,
	"divergences" jsonb NOT NULL,
	"recommendations" jsonb NOT NULL,
	"evaluation_id" integer,
	"scorecard_count" integer NOT NULL,
	"stale" boolean DEFAULT false NOT NULL,
	"llm_model" text NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"evaluation_id" integer,
	"application_id" integer NOT NULL,
	"result_id" integer,
	"criterion_name" text NOT NULL,
	"reason" text NOT NULL,
	"question" text NOT NULL,
	"expected" text,
	"interview_id" integer,
	"status" text DEFAULT 'SUGGESTED' NOT NULL,
	"decided_by" text,
	"llm_model" text,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_talent_matches" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_id" integer NOT NULL,
	"candidate_id" integer NOT NULL,
	"source_application_id" integer NOT NULL,
	"criteria_version" integer NOT NULL,
	"similarity" double precision NOT NULL,
	"score" double precision,
	"matched" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'SUGGESTED' NOT NULL,
	"decided_by" text,
	"error_code" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "aie_documents" ADD COLUMN "profile_summary" text;--> statement-breakpoint
ALTER TABLE "aie_documents" ADD COLUMN "embedding" real[];--> statement-breakpoint
ALTER TABLE "aie_job_analyses" ADD COLUMN "embedding" real[];--> statement-breakpoint
ALTER TABLE "aie_interview_summaries" ADD CONSTRAINT "aie_interview_summaries_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_interview_summaries" ADD CONSTRAINT "aie_interview_summaries_interview_id_rec_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."rec_interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_interview_summaries" ADD CONSTRAINT "aie_interview_summaries_evaluation_id_aie_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."aie_evaluations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_questions" ADD CONSTRAINT "aie_questions_evaluation_id_aie_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."aie_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_questions" ADD CONSTRAINT "aie_questions_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_questions" ADD CONSTRAINT "aie_questions_interview_id_rec_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."rec_interviews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_talent_matches" ADD CONSTRAINT "aie_talent_matches_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_talent_matches" ADD CONSTRAINT "aie_talent_matches_candidate_id_rec_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."rec_candidates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_talent_matches" ADD CONSTRAINT "aie_talent_matches_source_application_id_rec_applications_id_fk" FOREIGN KEY ("source_application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_aie_summaries_application" ON "aie_interview_summaries" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "idx_aie_questions_application" ON "aie_questions" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "idx_aie_questions_interview" ON "aie_questions" USING btree ("interview_id");--> statement-breakpoint
CREATE UNIQUE INDEX "aie_talent_once" ON "aie_talent_matches" USING btree ("job_id","candidate_id");--> statement-breakpoint
CREATE INDEX "idx_aie_talent_status" ON "aie_talent_matches" USING btree ("status","score");