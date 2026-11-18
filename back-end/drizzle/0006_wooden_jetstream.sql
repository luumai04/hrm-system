CREATE TABLE "contracts" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"number" text NOT NULL,
	"type" text NOT NULL,
	"signed_date" date NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"terminated_date" date,
	"termination_reason" text,
	"note" text,
	"file_id" integer,
	"notice_sent" boolean DEFAULT false NOT NULL,
	"expiry_sent" boolean DEFAULT false NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "contracts_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_contracts_employee" ON "contracts" USING btree ("employee_id");