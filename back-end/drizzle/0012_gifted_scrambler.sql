CREATE TABLE "staffing_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer NOT NULL,
	"shift_id" integer,
	"min_staff" integer NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "uq_staffing_rule" UNIQUE NULLS NOT DISTINCT("department_id","shift_id")
);
--> statement-breakpoint
ALTER TABLE "staffing_rules" ADD CONSTRAINT "staffing_rules_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staffing_rules" ADD CONSTRAINT "staffing_rules_shift_id_att_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."att_shifts"("id") ON DELETE no action ON UPDATE no action;