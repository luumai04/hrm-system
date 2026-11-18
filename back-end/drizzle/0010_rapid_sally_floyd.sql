CREATE TABLE "profile_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"changes" jsonb NOT NULL,
	"note" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp,
	"decision_reason" text,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_requests" ADD CONSTRAINT "profile_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_profile_requests_employee" ON "profile_requests" USING btree ("employee_id");