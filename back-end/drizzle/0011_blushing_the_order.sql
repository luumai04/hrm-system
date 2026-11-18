CREATE TABLE "att_confirmations" (
	"period_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"confirmed_at" timestamp NOT NULL,
	CONSTRAINT "att_confirmations_period_id_employee_id_pk" PRIMARY KEY("period_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "att_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"period_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"dates" jsonb NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"reply" text,
	"resolved_by" text,
	"resolved_at" timestamp,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "att_periods" ADD COLUMN "confirm_deadline" date;--> statement-breakpoint
ALTER TABLE "att_periods" ADD COLUMN "confirm_opened_at" timestamp;--> statement-breakpoint
ALTER TABLE "att_periods" ADD COLUMN "confirm_opened_by" text;--> statement-breakpoint
ALTER TABLE "att_confirmations" ADD CONSTRAINT "att_confirmations_period_id_att_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."att_periods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_confirmations" ADD CONSTRAINT "att_confirmations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_feedback" ADD CONSTRAINT "att_feedback_period_id_att_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."att_periods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_feedback" ADD CONSTRAINT "att_feedback_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_att_feedback_period" ON "att_feedback" USING btree ("period_id");