ALTER TYPE "public"."payment_status" ADD VALUE 'review' BEFORE 'paid';--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "meta" jsonb;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "receipt" jsonb;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Existing orders: the method is the gateway of their latest payment attempt.
UPDATE "orders" SET "payment_method" = (
  SELECT "provider" FROM "payments" WHERE "payments"."order_id" = "orders"."id" ORDER BY "created_at" DESC LIMIT 1
) WHERE "payment_method" IS NULL;
