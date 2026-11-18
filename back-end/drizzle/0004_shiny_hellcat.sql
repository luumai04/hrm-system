CREATE TABLE "approval_actions" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_type" text NOT NULL,
	"request_id" integer NOT NULL,
	"level" integer NOT NULL,
	"action" text NOT NULL,
	"actor_employee_id" integer,
	"actor_name" text NOT NULL,
	"note" text,
	"at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approval_policies" (
	"request_type" text PRIMARY KEY NOT NULL,
	"steps" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_approval_actions_request" ON "approval_actions" USING btree ("request_type","request_id");