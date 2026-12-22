CREATE TABLE "leave_type_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"type_id" integer NOT NULL,
	"version" integer NOT NULL,
	"form" jsonb NOT NULL,
	"binding" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"effect_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "uq_leave_type_version" UNIQUE("type_id","version")
);
--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "form_version_id" integer;--> statement-breakpoint
ALTER TABLE "leave_type_versions" ADD CONSTRAINT "leave_type_versions_type_id_leave_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."leave_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_form_version_id_leave_type_versions_id_fk" FOREIGN KEY ("form_version_id") REFERENCES "public"."leave_type_versions"("id") ON DELETE no action ON UPDATE no action;