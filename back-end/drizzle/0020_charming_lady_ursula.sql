CREATE TABLE "approval_workflows" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"levels" jsonb NOT NULL,
	"default_for" text,
	CONSTRAINT "approval_workflows_name_unique" UNIQUE("name"),
	CONSTRAINT "approval_workflows_default_for_unique" UNIQUE("default_for")
);
--> statement-breakpoint
CREATE TABLE "request_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"base" text NOT NULL,
	"workflow_id" integer NOT NULL,
	"description" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	CONSTRAINT "request_types_code_unique" UNIQUE("code"),
	CONSTRAINT "request_types_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "att_adjustments" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "att_ot_requests" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "att_shift_changes" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "approval_actions" ADD COLUMN "slots" jsonb;--> statement-breakpoint
ALTER TABLE "resignation_requests" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "leave_types" ADD COLUMN "workflow_id" integer;--> statement-breakpoint
ALTER TABLE "onsite_requests" ADD COLUMN "request_type_id" integer;--> statement-breakpoint
ALTER TABLE "request_types" ADD CONSTRAINT "request_types_workflow_id_approval_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."approval_workflows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_adjustments" ADD CONSTRAINT "att_adjustments_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_ot_requests" ADD CONSTRAINT "att_ot_requests_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "att_shift_changes" ADD CONSTRAINT "att_shift_changes_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resignation_requests" ADD CONSTRAINT "resignation_requests_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_workflow_id_approval_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."approval_workflows"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onsite_requests" ADD CONSTRAINT "onsite_requests_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE no action ON UPDATE no action;