CREATE TABLE "hr_service_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"employee_id" integer NOT NULL,
	"request_type_id" integer,
	"title" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decider_id" integer,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "hr_service_requests_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "hr_service_requests" ADD CONSTRAINT "hr_service_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_service_requests" ADD CONSTRAINT "hr_service_requests_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;