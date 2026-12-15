ALTER TABLE "profile_requests" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "profile_requests" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "profile_requests" ADD CONSTRAINT "profile_requests_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_requests" ADD CONSTRAINT "profile_requests_code_unique" UNIQUE("code");