CREATE TABLE "resignation_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"last_date" date NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "resignation_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "resignation_requests" ADD CONSTRAINT "resignation_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;