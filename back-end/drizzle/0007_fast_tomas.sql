CREATE TABLE "aie_chunks" (
	"id" serial PRIMARY KEY NOT NULL,
	"evaluation_id" integer NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"embedding" real[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"cv_id" integer NOT NULL,
	"llm_model" text NOT NULL,
	"text" text NOT NULL,
	"pages" integer NOT NULL,
	"pages_read" integer NOT NULL,
	"ocr_pages" integer NOT NULL,
	"language" text NOT NULL,
	"profile" jsonb NOT NULL,
	"experience_months" integer NOT NULL,
	"warning" text,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_evaluations" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"job_id" integer NOT NULL,
	"cv_id" integer NOT NULL,
	"cv_version" integer NOT NULL,
	"criteria_version" integer,
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"llm_model" text,
	"embedding_model" text,
	"prompt_version" text,
	"anonymized" boolean,
	"score_map" jsonb,
	"scoring_text" text,
	"summary" text,
	"ai_score" double precision,
	"final_score" double precision,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error_type" text,
	"error_code" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"queued_at" timestamp NOT NULL,
	"started_at" timestamp,
	"finished_at" timestamp,
	"confirmed_at" timestamp,
	"confirmed_by" text
);
--> statement-breakpoint
CREATE TABLE "aie_job_analyses" (
	"job_id" integer PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_models" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"base_url" text NOT NULL,
	"api_key" text,
	"status" text DEFAULT 'UNTESTED' NOT NULL,
	"status_note" text,
	"active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aie_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"evaluation_id" integer NOT NULL,
	"name" text NOT NULL,
	"group_name" text NOT NULL,
	"requirement" text NOT NULL,
	"weight" integer NOT NULL,
	"kind" text NOT NULL,
	"ai_level" text NOT NULL,
	"final_level" text NOT NULL,
	"reason" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"adjusted_by" text,
	"adjusted_at" timestamp,
	"adjust_reason" text
);
--> statement-breakpoint
ALTER TABLE "aie_chunks" ADD CONSTRAINT "aie_chunks_evaluation_id_aie_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."aie_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_documents" ADD CONSTRAINT "aie_documents_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_evaluations" ADD CONSTRAINT "aie_evaluations_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_evaluations" ADD CONSTRAINT "aie_evaluations_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_job_analyses" ADD CONSTRAINT "aie_job_analyses_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aie_results" ADD CONSTRAINT "aie_results_evaluation_id_aie_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."aie_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_aie_chunks_evaluation" ON "aie_chunks" USING btree ("evaluation_id");--> statement-breakpoint
CREATE INDEX "idx_aie_documents_cv" ON "aie_documents" USING btree ("cv_id");--> statement-breakpoint
CREATE UNIQUE INDEX "aie_one_current" ON "aie_evaluations" USING btree ("application_id") WHERE status <> 'SUPERSEDED';--> statement-breakpoint
CREATE INDEX "idx_aie_evaluations_job" ON "aie_evaluations" USING btree ("job_id","status");--> statement-breakpoint
CREATE INDEX "idx_aie_evaluations_status" ON "aie_evaluations" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "idx_aie_results_evaluation" ON "aie_results" USING btree ("evaluation_id");