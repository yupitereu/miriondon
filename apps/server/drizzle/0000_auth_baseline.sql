CREATE SCHEMA "app";
--> statement-breakpoint
REVOKE ALL ON SCHEMA "app" FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TABLE "app"."account_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"key_version" integer NOT NULL,
	"kms_key_ref" text NOT NULL,
	"wrapped_key" "bytea" NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "account_keys_user_version_unique" UNIQUE("user_id","key_version"),
	CONSTRAINT "account_keys_key_version_check" CHECK ("app"."account_keys"."key_version" > 0),
	CONSTRAINT "account_keys_status_check" CHECK ("app"."account_keys"."status" IN ('active', 'retired')),
	CONSTRAINT "account_keys_retirement_consistent" CHECK (("app"."account_keys"."status" = 'active' AND "app"."account_keys"."retired_at" IS NULL) OR ("app"."account_keys"."status" = 'retired' AND "app"."account_keys"."retired_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kakao_subject_cipher" "bytea" NOT NULL,
	"kakao_lookup_hash" "bytea" NOT NULL,
	"display_name_cipher" "bytea",
	"email_cipher" "bytea",
	"tax_profile_cipher" "bytea",
	"auth_version" bigint DEFAULT 1 NOT NULL,
	"session_user_ref" "bytea" NOT NULL,
	"account_status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_kakao_lookup_hash_unique" UNIQUE("kakao_lookup_hash"),
	CONSTRAINT "users_session_user_ref_unique" UNIQUE("session_user_ref"),
	CONSTRAINT "users_auth_version_check" CHECK ("app"."users"."auth_version" > 0),
	CONSTRAINT "users_account_status_check" CHECK ("app"."users"."account_status" IN ('active', 'locked', 'withdrawn'))
);
--> statement-breakpoint
ALTER TABLE "app"."account_keys" ADD CONSTRAINT "account_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "account_keys_one_active_per_user" ON "app"."account_keys" USING btree ("user_id") WHERE "app"."account_keys"."status" = 'active';
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "app" FROM PUBLIC, anon, authenticated;
