CREATE TABLE "agt_conversations" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"summarized_until" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp NOT NULL,
	"last_message_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agt_document_chunks" (
	"id" serial PRIMARY KEY NOT NULL,
	"version_id" integer NOT NULL,
	"section" text NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"embedding" real[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agt_document_index" (
	"version_id" integer PRIMARY KEY NOT NULL,
	"document_id" integer NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"embedding_model" text NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"indexed_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agt_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" integer NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"data" jsonb,
	"llm_model" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agt_tool_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" integer,
	"message_id" integer,
	"user_id" integer NOT NULL,
	"tool" text NOT NULL,
	"kind" text NOT NULL,
	"input" jsonb NOT NULL,
	"function_key" text NOT NULL,
	"action" text NOT NULL,
	"scope" text,
	"status" text NOT NULL,
	"result_ref" text,
	"error" text,
	"created_at" timestamp NOT NULL,
	"decided_at" timestamp,
	"expires_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "agt_conversations" ADD CONSTRAINT "agt_conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_document_chunks" ADD CONSTRAINT "agt_document_chunks_version_id_company_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."company_document_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_document_index" ADD CONSTRAINT "agt_document_index_version_id_company_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."company_document_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_messages" ADD CONSTRAINT "agt_messages_conversation_id_agt_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agt_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_tool_calls" ADD CONSTRAINT "agt_tool_calls_conversation_id_agt_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agt_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_tool_calls" ADD CONSTRAINT "agt_tool_calls_message_id_agt_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."agt_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agt_tool_calls" ADD CONSTRAINT "agt_tool_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_agt_conversations_user" ON "agt_conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_agt_chunks_version" ON "agt_document_chunks" USING btree ("version_id");--> statement-breakpoint
CREATE INDEX "idx_agt_messages_conversation" ON "agt_messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "idx_agt_tool_calls_user" ON "agt_tool_calls" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_agt_tool_calls_conversation" ON "agt_tool_calls" USING btree ("conversation_id");