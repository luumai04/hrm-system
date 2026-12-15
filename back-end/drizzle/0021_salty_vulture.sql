CREATE TABLE "att_late_early" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"request_type_id" integer,
	"date" date NOT NULL,
	"shift_id" integer NOT NULL,
	"kind" text NOT NULL,
	"minutes" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "att_late_early_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "att_late_early" ADD CONSTRAINT "att_late_early_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_late_early" ADD CONSTRAINT "att_late_early_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_late_early" ADD CONSTRAINT "att_late_early_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;