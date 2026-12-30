CREATE TABLE "employee_suspensions" (
	"id" serial PRIMARY KEY NOT NULL,
	"employee_id" integer NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gps_evidence" ALTER COLUMN "lat" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "gps_evidence" ALTER COLUMN "lng" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN "limit_reason" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "anonymized_at" timestamp;--> statement-breakpoint
ALTER TABLE "employee_suspensions" ADD CONSTRAINT "employee_suspensions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_suspensions_employee" ON "employee_suspensions" USING btree ("employee_id");--> statement-breakpoint
ALTER TABLE "leave_balances" DROP COLUMN "part_time_until";--> statement-breakpoint
ALTER TABLE "leave_balances" DROP COLUMN "grant_base";