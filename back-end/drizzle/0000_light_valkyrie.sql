CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp NOT NULL,
	"actor_id" integer,
	"actor_name" text NOT NULL,
	"ip" text,
	"action" text NOT NULL,
	"object_type" text NOT NULL,
	"object_id" text,
	"old_value" jsonb,
	"new_value" jsonb
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"sent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp NOT NULL,
	"sent_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" integer,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"path" text NOT NULL,
	"created_by" integer,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"name" text NOT NULL,
	"run_key" text NOT NULL,
	"at" timestamp NOT NULL,
	CONSTRAINT "job_runs_name_run_key_pk" PRIMARY KEY("name","run_key")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"link" text,
	"read_at" timestamp,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sequences" (
	"name" text PRIMARY KEY NOT NULL,
	"value" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tax_code" text,
	"address" text,
	"phone" text,
	"email" text,
	"logo_file_id" integer
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"parent_id" integer,
	"head_employee_id" integer,
	"description" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "departments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "employee_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"at" timestamp NOT NULL,
	"actor_name" text NOT NULL,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"effective_date" date,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"full_name" text NOT NULL,
	"gender" text NOT NULL,
	"birth_date" date NOT NULL,
	"national_id" text,
	"phone" text NOT NULL,
	"work_email" text NOT NULL,
	"personal_email" text,
	"address" text,
	"join_date" date NOT NULL,
	"employee_type" text DEFAULT 'PROBATION' NOT NULL,
	"department_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"manager_id" integer,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"leave_from" date,
	"leave_to" date,
	"resign_date" date,
	"resign_reason" text,
	"avatar_file_id" integer,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "employees_code_unique" UNIQUE("code"),
	CONSTRAINT "employees_national_id_unique" UNIQUE("national_id"),
	CONSTRAINT "employees_work_email_unique" UNIQUE("work_email")
);
--> statement-breakpoint
CREATE TABLE "password_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"password_hash" text NOT NULL,
	"at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_resets" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "positions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role_id" integer NOT NULL,
	"function_key" text NOT NULL,
	"can_view" boolean DEFAULT false NOT NULL,
	"can_create" boolean DEFAULT false NOT NULL,
	"can_update" boolean DEFAULT false NOT NULL,
	"can_delete" boolean DEFAULT false NOT NULL,
	"can_approve" boolean DEFAULT false NOT NULL,
	"scope" text DEFAULT 'SELF' NOT NULL,
	CONSTRAINT "role_permissions_role_id_function_key_pk" PRIMARY KEY("role_id","function_key")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	CONSTRAINT "roles_code_unique" UNIQUE("code"),
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"created_at" timestamp NOT NULL,
	"last_seen_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transfers" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"department_id" integer,
	"position_id" integer,
	"manager_id" integer,
	"change_manager" boolean DEFAULT false NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"error" text,
	"created_by" text NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" integer NOT NULL,
	"role_id" integer NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp,
	"last_login_at" timestamp,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "users_employee_id_unique" UNIQUE("employee_id"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "att_adjustments" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"shift_id" integer NOT NULL,
	"kind" text NOT NULL,
	"check_in" text,
	"check_out" text,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"direct" boolean DEFAULT false NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_by" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "att_adjustments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "att_calendar_periods" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "att_day_template_shifts" (
	"template_id" integer NOT NULL,
	"shift_id" integer NOT NULL,
	CONSTRAINT "att_day_template_shifts_template_id_shift_id_pk" PRIMARY KEY("template_id","shift_id")
);
--> statement-breakpoint
CREATE TABLE "att_day_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "att_day_templates_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "att_employee_modes" (
	"employee_id" integer PRIMARY KEY NOT NULL,
	"mode" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "att_imports" (
	"id" serial PRIMARY KEY NOT NULL,
	"file_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"total" integer NOT NULL,
	"ok_count" integer NOT NULL,
	"error_count" integer NOT NULL,
	"status" text DEFAULT 'PREVIEW' NOT NULL,
	"result_file_id" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "att_ot_actuals" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"request_id" integer,
	"minutes" integer NOT NULL,
	"ot_type" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "att_ot_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_by_id" integer,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "att_ot_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "att_overrides" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"shift_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "att_periods" (
	"id" serial PRIMARY KEY NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"closed_at" timestamp,
	"closed_by" text,
	"reopen_reason" text,
	CONSTRAINT "att_periods_start_date_unique" UNIQUE("start_date")
);
--> statement-breakpoint
CREATE TABLE "att_punches" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"at" timestamp NOT NULL,
	"source" text NOT NULL,
	"kind" text,
	"ip" text,
	"lat" double precision,
	"lng" double precision,
	"device" text,
	"ref_type" text,
	"ref_id" integer,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "att_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"shift_id" integer NOT NULL,
	"check_in" text,
	"check_out" text,
	"late_minutes" integer DEFAULT 0 NOT NULL,
	"early_minutes" integer DEFAULT 0 NOT NULL,
	"work_value" double precision DEFAULT 0 NOT NULL,
	"norm_value" double precision DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"leave_code" text,
	"onsite" boolean DEFAULT false NOT NULL,
	"adjusted" boolean DEFAULT false NOT NULL,
	"final" boolean DEFAULT false NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "att_results_cell" UNIQUE("employee_id","date","shift_id")
);
--> statement-breakpoint
CREATE TABLE "att_schedule" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"shift_id" integer NOT NULL,
	"status" text NOT NULL,
	"origin" text NOT NULL,
	CONSTRAINT "att_schedule_cell" UNIQUE("employee_id","date","shift_id")
);
--> statement-breakpoint
CREATE TABLE "att_schedule_template_days" (
	"schedule_id" integer NOT NULL,
	"day_index" integer NOT NULL,
	"day_template_id" integer,
	CONSTRAINT "att_schedule_template_days_schedule_id_day_index_pk" PRIMARY KEY("schedule_id","day_index")
);
--> statement-breakpoint
CREATE TABLE "att_schedule_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"cycle_days" integer DEFAULT 7 NOT NULL,
	"anchor_date" date NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "att_schedule_templates_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "att_shift_change_days" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"date" date NOT NULL,
	"day_template_id" integer,
	"shift_id" integer
);
--> statement-breakpoint
CREATE TABLE "att_shift_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "att_shift_changes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "att_shifts" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"break_start" text,
	"break_end" text,
	"work_value" double precision DEFAULT 1 NOT NULL,
	"flex_minutes" integer DEFAULT 5 NOT NULL,
	"early_window" integer DEFAULT 60 NOT NULL,
	"late_window" integer DEFAULT 60 NOT NULL,
	"color" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	CONSTRAINT "att_shifts_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "att_timesheet_edits" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	"field" text NOT NULL,
	"system_value" double precision NOT NULL,
	"value" double precision NOT NULL,
	"reason" text NOT NULL,
	"actor_name" text NOT NULL,
	"at" timestamp NOT NULL,
	"needs_review" boolean DEFAULT false NOT NULL,
	CONSTRAINT "att_timesheet_edit_cell" UNIQUE("employee_id","date","field")
);
--> statement-breakpoint
CREATE TABLE "gps_evidence" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"onsite_id" integer,
	"type" text NOT NULL,
	"at" timestamp NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" double precision NOT NULL,
	"distance" double precision,
	"valid" boolean NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE "leave_balances" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"year" integer NOT NULL,
	"year_total" double precision DEFAULT 0 NOT NULL,
	"granted" double precision DEFAULT 0 NOT NULL,
	"accrued_month" integer DEFAULT 0 NOT NULL,
	"carry" double precision DEFAULT 0 NOT NULL,
	"carry_expiry" date,
	"carry_used" double precision DEFAULT 0 NOT NULL,
	"carry_expired" double precision DEFAULT 0 NOT NULL,
	"adjusted" double precision DEFAULT 0 NOT NULL,
	"used" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "leave_balance_year" UNIQUE("employee_id","year")
);
--> statement-breakpoint
CREATE TABLE "leave_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"at" timestamp NOT NULL,
	"actor_name" text NOT NULL,
	"action" text NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE "leave_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"year" integer NOT NULL,
	"at" timestamp NOT NULL,
	"kind" text NOT NULL,
	"delta" double precision NOT NULL,
	"balance_after" double precision NOT NULL,
	"reference" text,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "leave_request_days" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"date" date NOT NULL,
	"session" text NOT NULL,
	"value" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"type_id" integer NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"first_session" text DEFAULT 'ALL' NOT NULL,
	"last_session" text DEFAULT 'ALL' NOT NULL,
	"days" double precision NOT NULL,
	"carry_days" double precision DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "leave_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "leave_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"paid" boolean NOT NULL,
	"deduct_annual" boolean NOT NULL,
	"allow_half_day" boolean DEFAULT true NOT NULL,
	"notice_days" integer DEFAULT 1 NOT NULL,
	"backdate_days" integer DEFAULT 0 NOT NULL,
	"max_days" double precision,
	"require_attachment" boolean DEFAULT false NOT NULL,
	"description" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	CONSTRAINT "leave_types_code_unique" UNIQUE("code"),
	CONSTRAINT "leave_types_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "onsite_members" (
	"request_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	CONSTRAINT "onsite_members_request_id_employee_id_pk" PRIMARY KEY("request_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "onsite_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"location_id" integer NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"purpose" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "onsite_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "work_locations" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"radius" integer NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by" integer,
	CONSTRAINT "work_locations_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_parent_id_departments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_history" ADD CONSTRAINT "employee_history_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_id_employees_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_history" ADD CONSTRAINT "password_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_manager_id_employees_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_adjustments" ADD CONSTRAINT "att_adjustments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_adjustments" ADD CONSTRAINT "att_adjustments_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_day_template_shifts" ADD CONSTRAINT "att_day_template_shifts_template_id_att_day_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."att_day_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_day_template_shifts" ADD CONSTRAINT "att_day_template_shifts_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_employee_modes" ADD CONSTRAINT "att_employee_modes_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_ot_actuals" ADD CONSTRAINT "att_ot_actuals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_ot_actuals" ADD CONSTRAINT "att_ot_actuals_request_id_att_ot_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."att_ot_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_ot_requests" ADD CONSTRAINT "att_ot_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_overrides" ADD CONSTRAINT "att_overrides_request_id_att_shift_changes_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."att_shift_changes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_overrides" ADD CONSTRAINT "att_overrides_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_overrides" ADD CONSTRAINT "att_overrides_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_punches" ADD CONSTRAINT "att_punches_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_results" ADD CONSTRAINT "att_results_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_results" ADD CONSTRAINT "att_results_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_schedule" ADD CONSTRAINT "att_schedule_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_schedule" ADD CONSTRAINT "att_schedule_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_schedule_template_days" ADD CONSTRAINT "att_schedule_template_days_schedule_id_att_schedule_templates_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."att_schedule_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_schedule_template_days" ADD CONSTRAINT "att_schedule_template_days_day_template_id_att_day_templates_id_fk" FOREIGN KEY ("day_template_id") REFERENCES "public"."att_day_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_shift_change_days" ADD CONSTRAINT "att_shift_change_days_request_id_att_shift_changes_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."att_shift_changes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_shift_change_days" ADD CONSTRAINT "att_shift_change_days_day_template_id_att_day_templates_id_fk" FOREIGN KEY ("day_template_id") REFERENCES "public"."att_day_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_shift_change_days" ADD CONSTRAINT "att_shift_change_days_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_shift_changes" ADD CONSTRAINT "att_shift_changes_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_timesheet_edits" ADD CONSTRAINT "att_timesheet_edits_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_evidence" ADD CONSTRAINT "gps_evidence_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_evidence" ADD CONSTRAINT "gps_evidence_onsite_id_onsite_requests_id_fk" FOREIGN KEY ("onsite_id") REFERENCES "public"."onsite_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_history" ADD CONSTRAINT "leave_history_request_id_leave_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."leave_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_ledger" ADD CONSTRAINT "leave_ledger_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_request_days" ADD CONSTRAINT "leave_request_days_request_id_leave_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."leave_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_type_id_leave_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."leave_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onsite_members" ADD CONSTRAINT "onsite_members_request_id_onsite_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."onsite_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onsite_members" ADD CONSTRAINT "onsite_members_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onsite_requests" ADD CONSTRAINT "onsite_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onsite_requests" ADD CONSTRAINT "onsite_requests_location_id_work_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."work_locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_audit_at" ON "audit_logs" USING btree ("at");--> statement-breakpoint
CREATE INDEX "idx_files_owner" ON "files" USING btree ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "idx_notifications_user" ON "notifications" USING btree ("user_id","read_at");--> statement-breakpoint
CREATE INDEX "idx_history_employee" ON "employee_history" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "idx_employees_manager" ON "employees" USING btree ("manager_id");--> statement-breakpoint
CREATE INDEX "idx_employees_department" ON "employees" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "idx_sessions_user" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_att_ot_actuals" ON "att_ot_actuals" USING btree ("employee_id","date");--> statement-breakpoint
CREATE INDEX "idx_att_overrides" ON "att_overrides" USING btree ("employee_id","date");--> statement-breakpoint
CREATE INDEX "idx_att_punches" ON "att_punches" USING btree ("employee_id","at");--> statement-breakpoint
CREATE INDEX "idx_att_results_date" ON "att_results" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_att_schedule_date" ON "att_schedule" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_gps_evidence" ON "gps_evidence" USING btree ("employee_id","at");--> statement-breakpoint
CREATE INDEX "idx_leave_ledger" ON "leave_ledger" USING btree ("employee_id","year");--> statement-breakpoint
CREATE INDEX "idx_leave_days_date" ON "leave_request_days" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_leave_requests_employee" ON "leave_requests" USING btree ("employee_id","from_date");