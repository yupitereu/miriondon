CREATE TABLE "app"."server_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"status_code" smallint NOT NULL,
	"error_name" text NOT NULL,
	"error_message" text NOT NULL,
	"error_code" text,
	"stack" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."server_errors" ADD CONSTRAINT "server_errors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "server_errors_created_at_idx" ON "app"."server_errors" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "server_errors_path_created_idx" ON "app"."server_errors" USING btree ("path","created_at");