CREATE TABLE "att_online_days" (
	"employee_id" integer NOT NULL,
	"date" date NOT NULL,
	CONSTRAINT "att_online_days_employee_id_date_pk" PRIMARY KEY("employee_id","date")
);
--> statement-breakpoint
ALTER TABLE "att_online_days" ADD CONSTRAINT "att_online_days_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;