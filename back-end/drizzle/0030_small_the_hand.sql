CREATE TABLE "request_values" (
	"request_type" text NOT NULL,
	"request_id" integer NOT NULL,
	"fields" jsonb NOT NULL,
	CONSTRAINT "request_values_request_type_request_id_pk" PRIMARY KEY("request_type","request_id")
);
--> statement-breakpoint
ALTER TABLE "request_types" ADD COLUMN "fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "fields" jsonb DEFAULT '[]'::jsonb NOT NULL;