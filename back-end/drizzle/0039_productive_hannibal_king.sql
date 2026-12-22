ALTER TABLE "rec_requests" ADD COLUMN "sub_status" text;--> statement-breakpoint
UPDATE "rec_requests" SET "sub_status" = "status", "status" = 'PENDING' WHERE "status" IN ('DRAFTING', 'CONFIRMING');--> statement-breakpoint
UPDATE "rec_requests" SET "sub_status" = 'APPROVAL' WHERE "status" = 'PENDING' AND "sub_status" IS NULL;
