CREATE TABLE "rec_request_criteria" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"name" text NOT NULL,
	"group_name" text NOT NULL,
	"level" text NOT NULL,
	"weight" integer NOT NULL,
	"kind" text DEFAULT 'PREFERRED' NOT NULL,
	"interview_only" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rec_requests" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD COLUMN "requirements" text;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD COLUMN "benefits" text;--> statement-breakpoint
ALTER TABLE "rec_requests" ADD COLUMN "confirmed_at" timestamp;--> statement-breakpoint
ALTER TABLE "rec_request_criteria" ADD CONSTRAINT "rec_request_criteria_request_id_rec_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."rec_requests"("id") ON DELETE cascade ON UPDATE no action;