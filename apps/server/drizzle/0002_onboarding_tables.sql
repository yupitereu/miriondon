CREATE TABLE "app"."asset_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"operation_id" uuid,
	"kind" text NOT NULL,
	"value_kind" text NOT NULL,
	"effect_role" text NOT NULL,
	"before_cipher" "bytea",
	"after_cipher" "bytea" NOT NULL,
	"delta_cipher" "bytea",
	"actor_member_id" uuid NOT NULL,
	"reverses_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_events_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "asset_events_value_kind_check" CHECK ("app"."asset_events"."value_kind" IN ('balance', 'quantity', 'manual_valuation')),
	CONSTRAINT "asset_events_effect_role_check" CHECK ("app"."asset_events"."effect_role" IN ('source', 'destination', 'single')),
	CONSTRAINT "asset_events_no_self_reverse_check" CHECK ("app"."asset_events"."reverses_id" IS NULL OR "app"."asset_events"."reverses_id" <> "app"."asset_events"."id")
);
--> statement-breakpoint
CREATE TABLE "app"."assets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"kind" text NOT NULL,
	"subtype" text NOT NULL,
	"name_cipher" "bytea" NOT NULL,
	"institution_cipher" "bytea",
	"currency" char(3),
	"living_expense" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"counterparty_person_id" uuid,
	"counterparty_name_cipher" "bytea",
	"note_cipher" "bytea",
	"balance_cipher" "bytea",
	"quantity_cipher" "bytea",
	"quantity_unit" text,
	"valuation_mode" text DEFAULT 'manual' NOT NULL,
	"manual_valuation_cipher" "bytea",
	"version" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "assets_kind_subtype_check" CHECK (("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
        OR ("app"."assets"."kind" = 'savings_investment' AND "app"."assets"."subtype" IN ('savings', 'investment', 'pension', 'foreign_currency_account', 'gold_account', 'physical_gold', 'real_estate'))
        OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
        OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability'))),
	CONSTRAINT "assets_status_check" CHECK ("app"."assets"."status" IN ('active', 'inactive', 'deleted')),
	CONSTRAINT "assets_valuation_mode_check" CHECK ("app"."assets"."valuation_mode" IN ('market', 'manual')),
	CONSTRAINT "assets_version_check" CHECK ("app"."assets"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."businesses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name_cipher" "bytea" NOT NULL,
	"details_cipher" "bytea",
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "businesses_status_check" CHECK ("app"."businesses"."status" IN ('active', 'inactive', 'deleted'))
);
--> statement-breakpoint
CREATE TABLE "app"."invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"email_cipher" "bytea",
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitations_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "invitations_status_check" CHECK ("app"."invitations"."status" IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
	CONSTRAINT "invitations_accepted_at_consistent" CHECK (("app"."invitations"."status" = 'accepted' AND "app"."invitations"."accepted_at" IS NOT NULL) OR ("app"."invitations"."status" <> 'accepted' AND "app"."invitations"."accepted_at" IS NULL)),
	CONSTRAINT "invitations_pending_email_check" CHECK ("app"."invitations"."status" <> 'pending' OR "app"."invitations"."email_cipher" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."ledger_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"key_version" integer NOT NULL,
	"kms_key_ref" text NOT NULL,
	"wrapped_key" "bytea" NOT NULL,
	"recovery_wrapped_key" "bytea",
	"recovery_key_fingerprint" text,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "ledger_keys_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "ledger_keys_ledger_version_unique" UNIQUE("ledger_id","key_version"),
	CONSTRAINT "ledger_keys_recovery_pair_check" CHECK (("app"."ledger_keys"."recovery_wrapped_key" IS NULL AND "app"."ledger_keys"."recovery_key_fingerprint" IS NULL) OR ("app"."ledger_keys"."recovery_wrapped_key" IS NOT NULL AND "app"."ledger_keys"."recovery_key_fingerprint" IS NOT NULL AND "app"."ledger_keys"."recovery_key_fingerprint" ~ '^[0-9a-f]{64}$')),
	CONSTRAINT "ledger_keys_key_version_check" CHECK ("app"."ledger_keys"."key_version" > 0),
	CONSTRAINT "ledger_keys_status_check" CHECK ("app"."ledger_keys"."status" IN ('active', 'retired')),
	CONSTRAINT "ledger_keys_retirement_consistent" CHECK (("app"."ledger_keys"."status" = 'active' AND "app"."ledger_keys"."retired_at" IS NULL) OR ("app"."ledger_keys"."status" = 'retired' AND "app"."ledger_keys"."retired_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."ledgers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name_cipher" "bytea" NOT NULL,
	"icon" text NOT NULL,
	"tax_recording_enabled" boolean DEFAULT false NOT NULL,
	"onboarding_checked_steps" text[] DEFAULT ARRAY['members']::text[] NOT NULL,
	"onboarding_dismissed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_owner_user_id" uuid,
	"recovery_allowed" boolean DEFAULT true NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledgers_version_check" CHECK ("app"."ledgers"."version" > 0),
	CONSTRAINT "ledgers_deleted_recovery_consistent" CHECK ("app"."ledgers"."deleted_at" IS NOT NULL OR ("app"."ledgers"."deleted_owner_user_id" IS NULL AND "app"."ledgers"."recovery_allowed" = true))
);
--> statement-breakpoint
CREATE TABLE "app"."members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"user_id" uuid,
	"display_name_cipher" "bytea" NOT NULL,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"tax_profile_cipher" "bytea",
	"joined_at" timestamp with time zone,
	"left_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "members_role_check" CHECK ("app"."members"."role" IN ('owner', 'admin', 'member')),
	CONSTRAINT "members_status_check" CHECK ("app"."members"."status" IN ('invited', 'active', 'left')),
	CONSTRAINT "members_invited_no_user_check" CHECK ("app"."members"."status" <> 'invited' OR ("app"."members"."user_id" IS NULL AND "app"."members"."joined_at" IS NULL AND "app"."members"."left_at" IS NULL)),
	CONSTRAINT "members_left_at_consistent" CHECK (("app"."members"."status" = 'left' AND "app"."members"."left_at" IS NOT NULL) OR ("app"."members"."status" <> 'left' AND "app"."members"."left_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."operations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"operation_type" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"request_hash" "bytea" NOT NULL,
	"request_hash_key_version" integer NOT NULL,
	"reversal_of_id" uuid,
	"result_cipher" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"result_expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "operations_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "operations_ledger_idempotency_unique" UNIQUE("ledger_id","idempotency_key"),
	CONSTRAINT "operations_request_hash_key_version_check" CHECK ("app"."operations"."request_hash_key_version" > 0),
	CONSTRAINT "operations_no_self_reversal_check" CHECK ("app"."operations"."reversal_of_id" IS NULL OR "app"."operations"."reversal_of_id" <> "app"."operations"."id")
);
--> statement-breakpoint
CREATE TABLE "app"."persons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"member_id" uuid,
	"name_cipher" "bytea",
	"tax_profile_cipher" "bytea",
	"state" text DEFAULT 'active' NOT NULL,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "persons_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "persons_state_check" CHECK ("app"."persons"."state" IN ('active', 'inactive', 'merged')),
	CONSTRAINT "persons_source_consistent" CHECK (("app"."persons"."member_id" IS NOT NULL AND "app"."persons"."name_cipher" IS NULL AND "app"."persons"."tax_profile_cipher" IS NULL) OR ("app"."persons"."member_id" IS NULL AND "app"."persons"."name_cipher" IS NOT NULL)),
	CONSTRAINT "persons_merge_consistent" CHECK (("app"."persons"."state" = 'merged' AND "app"."persons"."merged_into_id" IS NOT NULL AND "app"."persons"."merged_into_id" <> "app"."persons"."id") OR ("app"."persons"."state" <> 'merged' AND "app"."persons"."merged_into_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."asset_events" ADD CONSTRAINT "asset_events_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_events" ADD CONSTRAINT "asset_events_ledger_asset_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_events" ADD CONSTRAINT "asset_events_ledger_operation_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_events" ADD CONSTRAINT "asset_events_ledger_actor_member_fk" FOREIGN KEY ("ledger_id","actor_member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_events" ADD CONSTRAINT "asset_events_ledger_reverses_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."asset_events"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_ledger_owner_member_fk" FOREIGN KEY ("ledger_id","owner_member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_ledger_created_by_fk" FOREIGN KEY ("ledger_id","created_by") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_ledger_counterparty_person_fk" FOREIGN KEY ("ledger_id","counterparty_person_id") REFERENCES "app"."persons"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."businesses" ADD CONSTRAINT "businesses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_ledger_member_fk" FOREIGN KEY ("ledger_id","member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_ledger_created_by_fk" FOREIGN KEY ("ledger_id","created_by") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_keys" ADD CONSTRAINT "ledger_keys_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledgers" ADD CONSTRAINT "ledgers_deleted_owner_user_id_users_id_fk" FOREIGN KEY ("deleted_owner_user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."members" ADD CONSTRAINT "members_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."operations" ADD CONSTRAINT "operations_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."operations" ADD CONSTRAINT "operations_ledger_actor_member_fk" FOREIGN KEY ("ledger_id","actor_member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."operations" ADD CONSTRAINT "operations_ledger_reversal_of_fk" FOREIGN KEY ("ledger_id","reversal_of_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."persons" ADD CONSTRAINT "persons_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."persons" ADD CONSTRAINT "persons_ledger_member_fk" FOREIGN KEY ("ledger_id","member_id") REFERENCES "app"."members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."persons" ADD CONSTRAINT "persons_ledger_merged_into_fk" FOREIGN KEY ("ledger_id","merged_into_id") REFERENCES "app"."persons"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "asset_events_ledger_asset_occurred_idx" ON "app"."asset_events" USING btree ("ledger_id","asset_id","occurred_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "asset_events_operation_asset_role_unique" ON "app"."asset_events" USING btree ("ledger_id","operation_id","asset_id","value_kind","effect_role") WHERE "app"."asset_events"."operation_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "asset_events_ledger_operation_idx" ON "app"."asset_events" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "asset_events_ledger_actor_member_idx" ON "app"."asset_events" USING btree ("ledger_id","actor_member_id");--> statement-breakpoint
CREATE INDEX "asset_events_ledger_reverses_idx" ON "app"."asset_events" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "assets_ledger_status_owner_idx" ON "app"."assets" USING btree ("ledger_id","status","owner_member_id");--> statement-breakpoint
CREATE INDEX "assets_ledger_owner_member_idx" ON "app"."assets" USING btree ("ledger_id","owner_member_id");--> statement-breakpoint
CREATE INDEX "assets_ledger_created_by_idx" ON "app"."assets" USING btree ("ledger_id","created_by");--> statement-breakpoint
CREATE INDEX "assets_ledger_counterparty_person_idx" ON "app"."assets" USING btree ("ledger_id","counterparty_person_id");--> statement-breakpoint
CREATE INDEX "businesses_user_status_idx" ON "app"."businesses" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "invitations_ledger_status_expires_idx" ON "app"."invitations" USING btree ("ledger_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "invitations_ledger_member_idx" ON "app"."invitations" USING btree ("ledger_id","member_id");--> statement-breakpoint
CREATE INDEX "invitations_ledger_created_by_idx" ON "app"."invitations" USING btree ("ledger_id","created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_keys_one_active_per_ledger" ON "app"."ledger_keys" USING btree ("ledger_id") WHERE "app"."ledger_keys"."status" = 'active';--> statement-breakpoint
CREATE INDEX "ledgers_deleted_owner_user_id_idx" ON "app"."ledgers" USING btree ("deleted_owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_one_active_user_per_ledger" ON "app"."members" USING btree ("ledger_id","user_id") WHERE "app"."members"."status" = 'active' AND "app"."members"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "members_one_active_owner_per_ledger" ON "app"."members" USING btree ("ledger_id") WHERE "app"."members"."role" = 'owner' AND "app"."members"."status" = 'active';--> statement-breakpoint
CREATE INDEX "members_user_id_idx" ON "app"."members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "operations_ledger_actor_created_idx" ON "app"."operations" USING btree ("ledger_id","actor_member_id","created_at");--> statement-breakpoint
CREATE INDEX "operations_ledger_reversal_of_idx" ON "app"."operations" USING btree ("ledger_id","reversal_of_id");--> statement-breakpoint
CREATE UNIQUE INDEX "persons_one_active_per_member" ON "app"."persons" USING btree ("ledger_id","member_id") WHERE "app"."persons"."member_id" IS NOT NULL AND "app"."persons"."state" = 'active';--> statement-breakpoint
CREATE INDEX "persons_ledger_member_idx" ON "app"."persons" USING btree ("ledger_id","member_id");--> statement-breakpoint
CREATE INDEX "persons_ledger_merged_into_idx" ON "app"."persons" USING btree ("ledger_id","merged_into_id");--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "app" FROM PUBLIC, anon, authenticated;
