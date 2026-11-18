CREATE TABLE "rec_offers" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer NOT NULL,
	"start_date" date NOT NULL,
	"contract_type" text NOT NULL,
	"workplace" text,
	"deadline" date NOT NULL,
	"note" text,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'SENT' NOT NULL,
	"response_note" text,
	"responded_at" timestamp,
	"sent_by" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "rec_offers_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "rec_interviews" ADD COLUMN "invited_at" timestamp;--> statement-breakpoint
ALTER TABLE "rec_offers" ADD CONSTRAINT "rec_offers_application_id_rec_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."rec_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_rec_offers_application" ON "rec_offers" USING btree ("application_id");