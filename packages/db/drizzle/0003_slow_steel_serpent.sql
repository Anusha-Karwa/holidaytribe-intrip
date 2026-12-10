ALTER TABLE "addon_catalog" ADD COLUMN "category" text DEFAULT 'activity' NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "supplier_items" ADD COLUMN "imported_review_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_items" ADD COLUMN "imported_rating_sum" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_items" ADD COLUMN "imported_tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_items" ADD COLUMN "quality_flag" text;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;