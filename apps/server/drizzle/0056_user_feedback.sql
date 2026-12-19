CREATE TABLE "app"."user_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"category" text NOT NULL,
	"content" text NOT NULL,
	"image_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"page_path" text,
	"user_agent" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_feedback_category_check" CHECK ("app"."user_feedback"."category" IN ('bug', 'feature', 'other')),
	CONSTRAINT "user_feedback_status_check" CHECK ("app"."user_feedback"."status" IN ('open', 'reviewed', 'resolved'))
);
--> statement-breakpoint
ALTER TABLE "app"."user_feedback" ADD CONSTRAINT "user_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "user_feedback_created_at_idx" ON "app"."user_feedback" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "user_feedback_user_created_idx" ON "app"."user_feedback" USING btree ("user_id","created_at");