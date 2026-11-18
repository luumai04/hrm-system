CREATE TABLE "rec_applications" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"job_id" integer NOT NULL,
	"stage" text NOT NULL,
	"previous_stage" text,
	"stage_at" timestamp NOT NULL,
	"end_reason" text,
	"end_note" text,
	"ended_at" timestamp,
	"ai_score" double precision,
	"employee_id" integer,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "rec_application_once" UNIQUE("candidate_id","job_id")
);
--> statement-breakpoint
CREATE TABLE "rec_candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"email" text,
	"phone" text,
	"source" text,
	"referrer_id" integer,
	"consent_at" timestamp,
	"note" text,
	"anonymized" timestamp,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_criteria" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_id" integer NOT NULL,
	"name" text NOT NULL,
	"group_name" text NOT NULL,
	"level" text NOT NULL,
	"weight" integer NOT NULL,
	"kind" text DEFAULT 'PREFERRED' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_cvs" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"file_id" integer NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_interviewers" (
	"interview_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	CONSTRAINT "rec_interviewers_interview_id_employee_id_pk" PRIMARY KEY("interview_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "rec_interviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"round" integer NOT NULL,
	"name" text NOT NULL,
	"start_at" timestamp NOT NULL,
	"duration_minutes" integer NOT NULL,
	"mode" text NOT NULL,
	"location" text,
	"link" text,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"result" text,
	"note" text,
	"cancel_reason" text,
	"reminded" timestamp,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"request_id" integer,
	"title" text NOT NULL,
	"department_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"quantity" integer NOT NULL,
	"description" text,
	"requirements" text,
	"benefits" text,
	"deadline" date,
	"owner_id" integer,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"opened_at" timestamp,
	"closed_at" timestamp,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "rec_jobs_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "rec_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"department_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"quantity" integer NOT NULL,
	"reason" text NOT NULL,
	"replaced_employee_id" integer,
	"needed_by" date NOT NULL,
	"summary" text NOT NULL,
	"status" text NOT NULL,
	"decision_reason" text,
	"decided_at" timestamp,
	"created_by_id" integer,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "rec_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "rec_scorecard_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"scorecard_id" integer NOT NULL,
	"criterion_name" text NOT NULL,
	"weight" integer NOT NULL,
	"kind" text NOT NULL,
	"score" integer NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "rec_scorecards" (
	"id" serial PRIMARY KEY NOT NULL,
	"interview_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"comment" text,
	"recommendation" text,
	"score" double precision,
	"submitted_at" timestamp,
	CONSTRAINT "rec_scorecard_once" UNIQUE("interview_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "rec_stage_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"from_stage" text,
	"to_stage" text NOT NULL,
	"actor_name" text NOT NULL,
	"reason" text,
	"at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_applications_candidate_id_rec_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."rec_candidates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_applications_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_applications_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_candidates" ADD CONSTRAINT "rec_candidates_referrer_id_employees_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_criteria" ADD CONSTRAINT "rec_criteria_job_id_rec_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."rec_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_cvs" ADD CONSTRAINT "rec_cvs_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_interviewers" ADD CONSTRAINT "rec_interviewers_interview_id_rec_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."rec_interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_interviewers" ADD CONSTRAINT "rec_interviewers_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD CONSTRAINT "rec_interviews_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_jobs_request_id_rec_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."rec_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_jobs_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_jobs_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_jobs_owner_id_employees_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD CONSTRAINT "rec_requests_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD CONSTRAINT "rec_requests_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD CONSTRAINT "rec_requests_replaced_employee_id_employees_id_fk" FOREIGN KEY ("replaced_employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_scorecard_items" ADD CONSTRAINT "rec_scorecard_items_scorecard_id_rec_scorecards_id_fk" FOREIGN KEY ("scorecard_id") REFERENCES "public"."rec_scorecards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_scorecards" ADD CONSTRAINT "rec_scorecards_interview_id_rec_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."rec_interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_scorecards" ADD CONSTRAINT "rec_scorecards_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_stage_history" ADD CONSTRAINT "rec_stage_history_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_rec_applications_job" ON "rec_applications" USING btree ("job_id","stage");--> statement-breakpoint
CREATE INDEX "idx_rec_candidates_email" ON "rec_candidates" USING btree ("email");--> statement-breakpoint
CREATE INDEX "idx_rec_candidates_phone" ON "rec_candidates" USING btree ("phone");