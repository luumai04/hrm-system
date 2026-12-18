CREATE TABLE "request_type_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_type_id" integer NOT NULL,
	"version" integer NOT NULL,
	"form" jsonb NOT NULL,
	"binding" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"effect_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "uq_request_type_version" UNIQUE("request_type_id","version")
);
--> statement-breakpoint
ALTER TABLE "request_type_versions" ADD CONSTRAINT "request_type_versions_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;