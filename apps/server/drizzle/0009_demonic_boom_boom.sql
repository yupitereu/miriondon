CREATE TABLE "app"."audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid,
	"actor_member_id" uuid,
	"operation_id" uuid,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" text NOT NULL,
	"before_cipher" "bytea",
	"after_cipher" "bytea",
	"occurred_at" timestamp with time zone NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_user_id" uuid,
	"actor_ref" "bytea",
	CONSTRAINT "audit_events_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "audit_events_rule_1_check" CHECK ((actor_kind = 'member' AND ledger_id IS NOT NULL AND actor_member_id IS NOT NULL AND actor_user_id IS NULL AND actor_ref IS NULL) OR (actor_kind = 'account' AND actor_user_id IS NOT NULL AND actor_member_id IS NULL AND actor_ref IS NULL) OR (actor_kind IN ('account_deleted', 'operator', 'system') AND actor_ref IS NOT NULL AND actor_user_id IS NULL AND actor_member_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."card_condition_assignments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"condition_id" uuid NOT NULL,
	"effective_on" date NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "card_condition_assignments_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "card_assignments_effective_unique" UNIQUE("ledger_id","card_id","effective_on")
);
--> statement-breakpoint
CREATE TABLE "app"."card_condition_tiers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"condition_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"threshold_cipher" "bytea",
	"benefit_text_cipher" "bytea",
	"threshold" bigint,
	"benefit_text" text,
	CONSTRAINT "card_condition_tiers_condition_id_rank_unique" UNIQUE("condition_id","rank")
);
--> statement-breakpoint
CREATE TABLE "app"."card_conditions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid,
	"product_id" uuid,
	"source_condition_id" uuid,
	"source_scope" text GENERATED ALWAYS AS (CASE WHEN source_condition_id IS NOT NULL THEN 'public' END) STORED,
	"scope" text NOT NULL,
	"version" integer NOT NULL,
	"performance_period" text NOT NULL,
	"discount_rule" text NOT NULL,
	"installment_rule" text,
	"exclusion_rules_cipher" "bytea",
	"benefit_description_cipher" "bytea",
	"source_url" text NOT NULL,
	"verified_at" timestamp with time zone,
	"review_status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"effective_on" date,
	"exclusion_rules" jsonb,
	"benefit_description" text,
	CONSTRAINT "card_conditions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "card_conditions_id_scope_unique" UNIQUE("id","scope"),
	CONSTRAINT "card_conditions_rule_1_check" CHECK ((scope = 'public' AND ledger_id IS NULL AND source_condition_id IS NULL AND exclusion_rules_cipher IS NULL AND benefit_description_cipher IS NULL) OR (scope = 'ledger' AND ledger_id IS NOT NULL AND exclusion_rules IS NULL AND benefit_description IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."card_products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"issuer" text NOT NULL,
	"product_name" text NOT NULL,
	"card_type" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "card_products_rule_1_check" CHECK (card_type IN ('credit', 'debit'))
);
--> statement-breakpoint
CREATE TABLE "app"."cards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"condition_id" uuid NOT NULL,
	"display_name_cipher" "bytea" NOT NULL,
	"last_four_cipher" "bytea" NOT NULL,
	"payment_asset_id" uuid NOT NULL,
	"funding_asset_id" uuid NOT NULL,
	"payment_day" smallint,
	"issued_on" date,
	"status" text NOT NULL,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"issuer_cipher" "bytea" NOT NULL,
	"card_type" text NOT NULL,
	CONSTRAINT "cards_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "cards_rule_1_check" CHECK (status IN ('active', 'inactive', 'deleted')),
	CONSTRAINT "cards_rule_2_check" CHECK (card_type IN ('credit', 'debit')),
	CONSTRAINT "cards_rule_3_check" CHECK ((payment_day IS NULL OR payment_day BETWEEN 1 AND 31)),
	CONSTRAINT "cards_rule_4_check" CHECK (version > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category_type" text DEFAULT 'consumption' NOT NULL,
	"sort_order" integer NOT NULL,
	"status" text NOT NULL,
	"default_budget_cipher" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "categories_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "categories_rule_1_check" CHECK (category_type IN ('consumption', 'saving_investment')),
	CONSTRAINT "categories_rule_2_check" CHECK (status IN ('active', 'inactive')),
	CONSTRAINT "categories_rule_3_check" CHECK (sort_order >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."category_budget_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"effective_month" date NOT NULL,
	"status" text NOT NULL,
	"default_budget_cipher" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revision" bigint NOT NULL,
	CONSTRAINT "category_budget_revisions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "category_budget_revisions_version_unique" UNIQUE("ledger_id","category_id","effective_month","revision"),
	CONSTRAINT "category_budget_revisions_rule_1_check" CHECK (status IN ('active', 'inactive')),
	CONSTRAINT "category_budget_revisions_rule_2_check" CHECK (extract(day from effective_month) = 1),
	CONSTRAINT "category_budget_revisions_rule_3_check" CHECK (revision > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."deletion_outbox" (
	"id" uuid PRIMARY KEY NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"delivered_at" timestamp with time zone,
	"target_seq" bigint NOT NULL,
	"event_kind" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	CONSTRAINT "deletion_outbox_target_sequence_unique" UNIQUE("target_kind","target_id","target_seq"),
	CONSTRAINT "deletion_outbox_idempotency_unique" UNIQUE("target_kind","target_id","idempotency_key","event_kind"),
	CONSTRAINT "deletion_outbox_rule_1_check" CHECK (target_kind IN ('account', 'ledger')),
	CONSTRAINT "deletion_outbox_rule_2_check" CHECK (event_kind IN ('account_withdrawal', 'ledger_delete_requested', 'ledger_restored', 'ledger_purged', 'recovery_revoked')),
	CONSTRAINT "deletion_outbox_rule_3_check" CHECK (target_seq > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."expense_occurrences" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"budget_month" date NOT NULL,
	"scheduled_on" date,
	"installment_no" smallint,
	"status" text NOT NULL,
	"exclusion_reason" text,
	"funding_asset_id" uuid,
	"payment_asset_id" uuid NOT NULL,
	"principal_cipher" "bytea" NOT NULL,
	"fee_cipher" "bytea" NOT NULL,
	"payable_cipher" "bytea" NOT NULL,
	"source_rule_id" uuid,
	"generation" integer,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"performance_state" text,
	"performance_amount_cipher" "bytea",
	CONSTRAINT "expense_occurrences_ledger_id_id_unique" UNIQUE("ledger_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."expense_splits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"gross_cipher" "bytea" NOT NULL,
	"discount_cipher" "bytea" NOT NULL,
	"fee_cipher" "bytea" NOT NULL,
	"sort_order" integer NOT NULL,
	"tax_facts_cipher" "bytea",
	"allocation_order" integer NOT NULL,
	"receivable_share_cipher" "bytea" NOT NULL,
	CONSTRAINT "expense_splits_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "expense_splits_sort_order_unique" UNIQUE("ledger_id","occurrence_id","sort_order"),
	CONSTRAINT "expense_splits_allocation_order_unique" UNIQUE("ledger_id","occurrence_id","allocation_order")
);
--> statement-breakpoint
CREATE TABLE "app"."expenses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"card_id" uuid,
	"asset_id" uuid,
	"owner_member_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"transaction_date" date NOT NULL,
	"merchant_cipher" "bytea" NOT NULL,
	"description_cipher" "bytea",
	"memo_cipher" "bytea",
	"approved_amount_cipher" "bytea" NOT NULL,
	"discount_amount_cipher" "bytea" NOT NULL,
	"original_currency" char(3),
	"original_amount_cipher" "bytea",
	"source_kind" text NOT NULL,
	"condition_id" uuid,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"card_points_cipher" "bytea",
	CONSTRAINT "expenses_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "expenses_one_payment_method_check" CHECK (("app"."expenses"."card_id" IS NULL) <> ("app"."expenses"."asset_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."income_details" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"income_id" uuid NOT NULL,
	"related_asset_id" uuid,
	"employment_type_cipher" "bytea",
	"pension_type_cipher" "bytea",
	"attributed_facts_cipher" "bytea" NOT NULL,
	"details_version" integer NOT NULL,
	"business_snapshot_cipher" "bytea",
	CONSTRAINT "income_details_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "income_details_ledger_id_income_id_unique" UNIQUE("ledger_id","income_id")
);
--> statement-breakpoint
CREATE TABLE "app"."income_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"income_id" uuid NOT NULL,
	"item_type" text NOT NULL,
	"label_cipher" "bytea" NOT NULL,
	"amount_cipher" "bytea",
	"tax_class_cipher" "bytea",
	"template_code" text,
	"sort_order" integer NOT NULL,
	CONSTRAINT "income_items_ledger_id_id_unique" UNIQUE("ledger_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."incomes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"income_type" text NOT NULL,
	"title_cipher" "bytea" NOT NULL,
	"payer_cipher" "bytea",
	"payment_date" date,
	"budget_month" date NOT NULL,
	"attribution_month" date NOT NULL,
	"status" text NOT NULL,
	"source_rule_id" uuid,
	"generation" integer,
	"excluded_reason" text,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "incomes_ledger_id_id_unique" UNIQUE("ledger_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."ledger_months" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"month" date NOT NULL,
	"budget_state" text NOT NULL,
	"scheduled_state" text NOT NULL,
	"generation" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"totals_version" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "ledger_months_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "ledger_months_ledger_id_month_unique" UNIQUE("ledger_id","month"),
	CONSTRAINT "ledger_months_rule_1_check" CHECK (extract(day from month) = 1),
	CONSTRAINT "ledger_months_rule_2_check" CHECK (generation > 0),
	CONSTRAINT "ledger_months_rule_3_check" CHECK (totals_version >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."market_prices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"price_kind" text NOT NULL,
	"base_unit" text NOT NULL,
	"quote_currency" char(3) NOT NULL,
	"price" numeric NOT NULL,
	"provider" text NOT NULL,
	"price_type" text NOT NULL,
	"quoted_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "market_prices_rule_1_check" CHECK (price_kind IN ('exchange_rate', 'gold')),
	CONSTRAINT "market_prices_rule_2_check" CHECK (price >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."monthly_budgets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"month_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"budget_cipher" "bytea" NOT NULL,
	"initial_carry_cipher" "bytea",
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "monthly_budgets_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "monthly_budgets_ledger_id_month_id_category_id_unique" UNIQUE("ledger_id","month_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "app"."monthly_category_totals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"month_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"expense_cipher" "bytea" NOT NULL,
	"source_version" bigint NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"budget_cipher" "bytea" NOT NULL,
	CONSTRAINT "monthly_category_totals_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "monthly_category_totals_ledger_id_month_id_category_id_unique" UNIQUE("ledger_id","month_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "app"."recurring_income_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"item_type" text NOT NULL,
	"label_cipher" "bytea" NOT NULL,
	"amount_cipher" "bytea",
	"tax_class_cipher" "bytea",
	"template_code" text,
	"sort_order" integer NOT NULL,
	CONSTRAINT "recurring_income_items_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "recurring_income_items_rule_1_check" CHECK (item_type IN ('payment', 'deduction'))
);
--> statement-breakpoint
CREATE TABLE "app"."recurring_rule_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"effective_month" date NOT NULL,
	"revision" bigint NOT NULL,
	"status" text NOT NULL,
	"snapshot_cipher" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "recurring_rule_revisions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "recurring_rule_revisions_version_unique" UNIQUE("ledger_id","rule_id","effective_month","revision"),
	CONSTRAINT "recurring_rule_revisions_rule_1_check" CHECK (status IN ('active', 'paused', 'deleted')),
	CONSTRAINT "recurring_rule_revisions_rule_2_check" CHECK (extract(day from effective_month) = 1),
	CONSTRAINT "recurring_rule_revisions_rule_3_check" CHECK (revision > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."recurring_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"person_id" uuid,
	"card_id" uuid,
	"asset_id" uuid,
	"category_id" uuid,
	"start_month" date NOT NULL,
	"day_of_month" smallint NOT NULL,
	"month_offset" smallint NOT NULL,
	"title_cipher" "bytea" NOT NULL,
	"payer_cipher" "bytea",
	"amount_cipher" "bytea",
	"status" text NOT NULL,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"income_type" text,
	"income_details_cipher" "bytea",
	CONSTRAINT "recurring_rules_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "recurring_rules_rule_1_check" CHECK (kind IN ('income', 'expense')),
	CONSTRAINT "recurring_rules_rule_2_check" CHECK (status IN ('active', 'paused', 'deleted')),
	CONSTRAINT "recurring_rules_rule_3_check" CHECK (day_of_month BETWEEN 1 AND 31),
	CONSTRAINT "recurring_rules_rule_4_check" CHECK (extract(day from start_month) = 1),
	CONSTRAINT "recurring_rules_rule_5_check" CHECK (version > 0),
	CONSTRAINT "recurring_rules_rule_6_check" CHECK ((kind = 'income' AND income_type IS NOT NULL) OR (kind = 'expense' AND income_type IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."audit_events" ADD CONSTRAINT "audit_events_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."audit_events" ADD CONSTRAINT "audit_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."audit_events" ADD CONSTRAINT "audit_events_ledger_actor_member_id_fk" FOREIGN KEY ("ledger_id","actor_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."audit_events" ADD CONSTRAINT "audit_events_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_condition_assignments" ADD CONSTRAINT "card_condition_assignments_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_condition_assignments" ADD CONSTRAINT "card_condition_assignments_ledger_card_id_fk" FOREIGN KEY ("ledger_id","card_id") REFERENCES "app"."cards"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_condition_assignments" ADD CONSTRAINT "card_condition_assignments_ledger_condition_id_fk" FOREIGN KEY ("ledger_id","condition_id") REFERENCES "app"."card_conditions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" ADD CONSTRAINT "card_condition_tiers_condition_id_card_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "app"."card_conditions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD CONSTRAINT "card_conditions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD CONSTRAINT "card_conditions_product_id_card_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."card_products"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD CONSTRAINT "card_conditions_public_source_fk" FOREIGN KEY ("source_condition_id","source_scope") REFERENCES "app"."card_conditions"("id","scope") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_owner_member_id_fk" FOREIGN KEY ("ledger_id","owner_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_created_by_fk" FOREIGN KEY ("ledger_id","created_by") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_condition_id_fk" FOREIGN KEY ("ledger_id","condition_id") REFERENCES "app"."card_conditions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_payment_asset_id_fk" FOREIGN KEY ("ledger_id","payment_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_ledger_funding_asset_id_fk" FOREIGN KEY ("ledger_id","funding_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."categories" ADD CONSTRAINT "categories_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."category_budget_revisions" ADD CONSTRAINT "category_budget_revisions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."category_budget_revisions" ADD CONSTRAINT "category_budget_revisions_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" ADD CONSTRAINT "expense_occurrences_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" ADD CONSTRAINT "expense_occurrences_ledger_expense_id_fk" FOREIGN KEY ("ledger_id","expense_id") REFERENCES "app"."expenses"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" ADD CONSTRAINT "expense_occurrences_ledger_funding_asset_id_fk" FOREIGN KEY ("ledger_id","funding_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" ADD CONSTRAINT "expense_occurrences_ledger_payment_asset_id_fk" FOREIGN KEY ("ledger_id","payment_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" ADD CONSTRAINT "expense_occurrences_ledger_source_rule_id_fk" FOREIGN KEY ("ledger_id","source_rule_id") REFERENCES "app"."recurring_rules"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_splits" ADD CONSTRAINT "expense_splits_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_splits" ADD CONSTRAINT "expense_splits_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_splits" ADD CONSTRAINT "expense_splits_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_card_id_fk" FOREIGN KEY ("ledger_id","card_id") REFERENCES "app"."cards"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_asset_id_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_owner_member_id_fk" FOREIGN KEY ("ledger_id","owner_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_person_id_fk" FOREIGN KEY ("ledger_id","person_id") REFERENCES "app"."persons"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_condition_id_fk" FOREIGN KEY ("ledger_id","condition_id") REFERENCES "app"."card_conditions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_details" ADD CONSTRAINT "income_details_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_details" ADD CONSTRAINT "income_details_ledger_income_id_fk" FOREIGN KEY ("ledger_id","income_id") REFERENCES "app"."incomes"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_details" ADD CONSTRAINT "income_details_ledger_related_asset_id_fk" FOREIGN KEY ("ledger_id","related_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_items" ADD CONSTRAINT "income_items_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_items" ADD CONSTRAINT "income_items_ledger_income_id_fk" FOREIGN KEY ("ledger_id","income_id") REFERENCES "app"."incomes"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."incomes" ADD CONSTRAINT "incomes_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."incomes" ADD CONSTRAINT "incomes_ledger_owner_member_id_fk" FOREIGN KEY ("ledger_id","owner_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."incomes" ADD CONSTRAINT "incomes_ledger_asset_id_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."incomes" ADD CONSTRAINT "incomes_ledger_source_rule_id_fk" FOREIGN KEY ("ledger_id","source_rule_id") REFERENCES "app"."recurring_rules"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_months" ADD CONSTRAINT "ledger_months_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budgets" ADD CONSTRAINT "monthly_budgets_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budgets" ADD CONSTRAINT "monthly_budgets_ledger_month_id_fk" FOREIGN KEY ("ledger_id","month_id") REFERENCES "app"."ledger_months"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budgets" ADD CONSTRAINT "monthly_budgets_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ADD CONSTRAINT "monthly_category_totals_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ADD CONSTRAINT "monthly_category_totals_ledger_month_id_fk" FOREIGN KEY ("ledger_id","month_id") REFERENCES "app"."ledger_months"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ADD CONSTRAINT "monthly_category_totals_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_income_items" ADD CONSTRAINT "recurring_income_items_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_income_items" ADD CONSTRAINT "recurring_income_items_ledger_rule_id_fk" FOREIGN KEY ("ledger_id","rule_id") REFERENCES "app"."recurring_rules"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rule_revisions" ADD CONSTRAINT "recurring_rule_revisions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rule_revisions" ADD CONSTRAINT "recurring_rule_revisions_ledger_rule_id_fk" FOREIGN KEY ("ledger_id","rule_id") REFERENCES "app"."recurring_rules"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_owner_member_id_fk" FOREIGN KEY ("ledger_id","owner_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_person_id_fk" FOREIGN KEY ("ledger_id","person_id") REFERENCES "app"."persons"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_card_id_fk" FOREIGN KEY ("ledger_id","card_id") REFERENCES "app"."cards"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_asset_id_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "audit_events_ledger_actor_member_id_idx" ON "app"."audit_events" USING btree ("ledger_id","actor_member_id");--> statement-breakpoint
CREATE INDEX "audit_events_ledger_operation_id_idx" ON "app"."audit_events" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "audit_events_ledger_id_entity_type_entity_id_occurred_at_idx" ON "app"."audit_events" USING btree ("ledger_id","entity_type","entity_id","occurred_at");--> statement-breakpoint
CREATE INDEX "card_condition_assignments_ledger_card_id_idx" ON "app"."card_condition_assignments" USING btree ("ledger_id","card_id");--> statement-breakpoint
CREATE INDEX "card_condition_assignments_ledger_condition_id_idx" ON "app"."card_condition_assignments" USING btree ("ledger_id","condition_id");--> statement-breakpoint
CREATE INDEX "card_conditions_source_idx" ON "app"."card_conditions" USING btree ("source_condition_id","source_scope");--> statement-breakpoint
CREATE INDEX "card_conditions_ledger_id_product_id_version_idx" ON "app"."card_conditions" USING btree ("ledger_id","product_id","version");--> statement-breakpoint
CREATE INDEX "cards_ledger_owner_member_id_idx" ON "app"."cards" USING btree ("ledger_id","owner_member_id");--> statement-breakpoint
CREATE INDEX "cards_ledger_created_by_idx" ON "app"."cards" USING btree ("ledger_id","created_by");--> statement-breakpoint
CREATE INDEX "cards_ledger_condition_id_idx" ON "app"."cards" USING btree ("ledger_id","condition_id");--> statement-breakpoint
CREATE INDEX "cards_ledger_payment_asset_id_idx" ON "app"."cards" USING btree ("ledger_id","payment_asset_id");--> statement-breakpoint
CREATE INDEX "cards_ledger_funding_asset_id_idx" ON "app"."cards" USING btree ("ledger_id","funding_asset_id");--> statement-breakpoint
CREATE INDEX "categories_ledger_id_status_sort_order_idx" ON "app"."categories" USING btree ("ledger_id","status","sort_order");--> statement-breakpoint
CREATE INDEX "categories_ledger_id_category_type_status_idx" ON "app"."categories" USING btree ("ledger_id","category_type","status");--> statement-breakpoint
CREATE INDEX "category_budget_revisions_ledger_category_id_idx" ON "app"."category_budget_revisions" USING btree ("ledger_id","category_id");--> statement-breakpoint
CREATE INDEX "category_budget_revisions_lookup_idx" ON "app"."category_budget_revisions" USING btree ("ledger_id","category_id","effective_month","revision");--> statement-breakpoint
CREATE INDEX "deletion_outbox_delivery_idx" ON "app"."deletion_outbox" USING btree ("delivered_at","requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_occurrences_installment_unique" ON "app"."expense_occurrences" USING btree ("ledger_id","expense_id","installment_no") WHERE "app"."expense_occurrences"."installment_no" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_occurrences_active_rule_month_unique" ON "app"."expense_occurrences" USING btree ("ledger_id","source_rule_id","budget_month") WHERE "app"."expense_occurrences"."source_rule_id" IS NOT NULL AND "app"."expense_occurrences"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expense_occurrences_active_month_status_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","budget_month","status","id") WHERE "app"."expense_occurrences"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expense_occurrences_active_payment_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","status","payment_asset_id","budget_month") WHERE "app"."expense_occurrences"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expense_occurrences_ledger_expense_id_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","expense_id");--> statement-breakpoint
CREATE INDEX "expense_occurrences_ledger_funding_asset_id_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","funding_asset_id");--> statement-breakpoint
CREATE INDEX "expense_occurrences_ledger_payment_asset_id_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","payment_asset_id");--> statement-breakpoint
CREATE INDEX "expense_occurrences_ledger_source_rule_id_idx" ON "app"."expense_occurrences" USING btree ("ledger_id","source_rule_id");--> statement-breakpoint
CREATE INDEX "expense_splits_ledger_occurrence_id_idx" ON "app"."expense_splits" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "expense_splits_ledger_category_id_idx" ON "app"."expense_splits" USING btree ("ledger_id","category_id");--> statement-breakpoint
CREATE INDEX "expenses_active_transaction_idx" ON "app"."expenses" USING btree ("ledger_id","transaction_date" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "app"."expenses"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expenses_ledger_card_id_idx" ON "app"."expenses" USING btree ("ledger_id","card_id");--> statement-breakpoint
CREATE INDEX "expenses_ledger_asset_id_idx" ON "app"."expenses" USING btree ("ledger_id","asset_id");--> statement-breakpoint
CREATE INDEX "expenses_ledger_owner_member_id_idx" ON "app"."expenses" USING btree ("ledger_id","owner_member_id");--> statement-breakpoint
CREATE INDEX "expenses_ledger_person_id_idx" ON "app"."expenses" USING btree ("ledger_id","person_id");--> statement-breakpoint
CREATE INDEX "expenses_ledger_condition_id_idx" ON "app"."expenses" USING btree ("ledger_id","condition_id");--> statement-breakpoint
CREATE INDEX "income_details_ledger_income_id_idx" ON "app"."income_details" USING btree ("ledger_id","income_id");--> statement-breakpoint
CREATE INDEX "income_details_ledger_related_asset_id_idx" ON "app"."income_details" USING btree ("ledger_id","related_asset_id");--> statement-breakpoint
CREATE INDEX "income_items_ledger_income_id_idx" ON "app"."income_items" USING btree ("ledger_id","income_id");--> statement-breakpoint
CREATE INDEX "income_items_ledger_id_income_id_sort_order_idx" ON "app"."income_items" USING btree ("ledger_id","income_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "incomes_active_rule_month_unique" ON "app"."incomes" USING btree ("ledger_id","source_rule_id","budget_month") WHERE "app"."incomes"."source_rule_id" IS NOT NULL AND "app"."incomes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "incomes_active_month_status_idx" ON "app"."incomes" USING btree ("ledger_id","budget_month","status","id") WHERE "app"."incomes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "incomes_active_attribution_type_idx" ON "app"."incomes" USING btree ("ledger_id","attribution_month","income_type") WHERE "app"."incomes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "incomes_ledger_owner_member_id_idx" ON "app"."incomes" USING btree ("ledger_id","owner_member_id");--> statement-breakpoint
CREATE INDEX "incomes_ledger_asset_id_idx" ON "app"."incomes" USING btree ("ledger_id","asset_id");--> statement-breakpoint
CREATE INDEX "incomes_ledger_source_rule_id_idx" ON "app"."incomes" USING btree ("ledger_id","source_rule_id");--> statement-breakpoint
CREATE INDEX "market_prices_price_kind_base_unit_quote_currency_quoted_at_idx" ON "app"."market_prices" USING btree ("price_kind","base_unit","quote_currency","quoted_at");--> statement-breakpoint
CREATE INDEX "monthly_budgets_ledger_month_id_idx" ON "app"."monthly_budgets" USING btree ("ledger_id","month_id");--> statement-breakpoint
CREATE INDEX "monthly_budgets_ledger_category_id_idx" ON "app"."monthly_budgets" USING btree ("ledger_id","category_id");--> statement-breakpoint
CREATE INDEX "monthly_category_totals_ledger_month_id_idx" ON "app"."monthly_category_totals" USING btree ("ledger_id","month_id");--> statement-breakpoint
CREATE INDEX "monthly_category_totals_ledger_category_id_idx" ON "app"."monthly_category_totals" USING btree ("ledger_id","category_id");--> statement-breakpoint
CREATE INDEX "recurring_income_items_ledger_rule_id_idx" ON "app"."recurring_income_items" USING btree ("ledger_id","rule_id");--> statement-breakpoint
CREATE INDEX "recurring_income_items_ledger_id_rule_id_sort_order_idx" ON "app"."recurring_income_items" USING btree ("ledger_id","rule_id","sort_order");--> statement-breakpoint
CREATE INDEX "recurring_rule_revisions_ledger_rule_id_idx" ON "app"."recurring_rule_revisions" USING btree ("ledger_id","rule_id");--> statement-breakpoint
CREATE INDEX "recurring_rule_revisions_lookup_idx" ON "app"."recurring_rule_revisions" USING btree ("ledger_id","rule_id","effective_month","revision");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_owner_member_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","owner_member_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_person_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","person_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_card_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","card_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_asset_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","asset_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_category_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","category_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_id_kind_status_start_month_idx" ON "app"."recurring_rules" USING btree ("ledger_id","kind","status","start_month");
-- 분류의 표시 순서와 회수 배분 순서는 같은 트랜잭션 안에서 교환할 수 있어야 한다.
ALTER TABLE "app"."expense_splits" DROP CONSTRAINT "expense_splits_sort_order_unique";
ALTER TABLE "app"."expense_splits" ADD CONSTRAINT "expense_splits_sort_order_unique" UNIQUE ("ledger_id", "occurrence_id", "sort_order") DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE "app"."expense_splits" DROP CONSTRAINT "expense_splits_allocation_order_unique";
ALTER TABLE "app"."expense_splits" ADD CONSTRAINT "expense_splits_allocation_order_unique" UNIQUE ("ledger_id", "occurrence_id", "allocation_order") DEFERRABLE INITIALLY IMMEDIATE;

-- 조건 스냅샷은 생성 후 공용/가계부 범위나 소유 가계부를 바꿀 수 없다.
CREATE FUNCTION "app"."prevent_card_condition_scope_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.scope IS DISTINCT FROM OLD.scope OR NEW.ledger_id IS DISTINCT FROM OLD.ledger_id THEN
    RAISE EXCEPTION 'card condition scope and ledger cannot be changed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "card_condition_scope_immutable" BEFORE UPDATE OF "scope", "ledger_id" ON "app"."card_conditions"
FOR EACH ROW EXECUTE FUNCTION "app"."prevent_card_condition_scope_change"();

-- 자식의 저장 형식은 잠근 부모의 범위에 따라 검증한다.
CREATE FUNCTION "app"."validate_card_condition_tier_scope"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_scope text;
BEGIN
  SELECT scope INTO parent_scope FROM app.card_conditions WHERE id = NEW.condition_id FOR UPDATE;
  IF (parent_scope = 'public' AND (NEW.threshold_cipher IS NOT NULL OR NEW.benefit_text_cipher IS NOT NULL))
    OR (parent_scope = 'ledger' AND (NEW.threshold IS NOT NULL OR NEW.benefit_text IS NOT NULL)) THEN
    RAISE EXCEPTION 'card condition tier data does not match condition scope' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER "card_condition_tier_scope_check" AFTER INSERT OR UPDATE ON "app"."card_condition_tiers"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "app"."validate_card_condition_tier_scope"();
COMMENT ON TABLE "app"."ledger_months" IS '가계부별 월 준비 상태';
COMMENT ON COLUMN "app"."ledger_months"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."ledger_months"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."ledger_months"."month" IS '기준 월, DB에는 해당 월 1일로 저장';
COMMENT ON COLUMN "app"."ledger_months"."budget_state" IS '월 예산 준비 상태';
COMMENT ON COLUMN "app"."ledger_months"."scheduled_state" IS '고정 수입·지출 생성 상태';
COMMENT ON COLUMN "app"."ledger_months"."generation" IS '월 준비·재생성 세대 번호';
COMMENT ON COLUMN "app"."ledger_months"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."ledger_months"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."ledger_months"."totals_version" IS '월별 분류 합계에 영향이 있는 원본 변경마다 트랜잭션에서 증가하는 세대';
COMMENT ON TABLE "app"."categories" IS '예산 분류와 기본 예산';
COMMENT ON COLUMN "app"."categories"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."categories"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."categories"."name" IS '조회·표시에 사용하는 평문 분류명';
COMMENT ON COLUMN "app"."categories"."category_type" IS 'consumption: 소비 / saving_investment: 저축·투자. 직접 추가는 소비를 기본으로 하고 온보딩 추천의 저축·투자 항목은 명시적으로 지정한다.';
COMMENT ON COLUMN "app"."categories"."sort_order" IS '사용자가 정한 표시 순서';
COMMENT ON COLUMN "app"."categories"."status" IS 'active: 활성 inactive: 비활성';
COMMENT ON COLUMN "app"."categories"."default_budget_cipher" IS '분류의 기본 예산 금액 암호문';
COMMENT ON COLUMN "app"."categories"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."categories"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON TABLE "app"."category_budget_revisions" IS '분류 기본 예산과 상태 변경 이력';
COMMENT ON COLUMN "app"."category_budget_revisions"."id" IS '전역 고유 식별자';
COMMENT ON COLUMN "app"."category_budget_revisions"."ledger_id" IS '소속 가계부';
COMMENT ON COLUMN "app"."category_budget_revisions"."category_id" IS '대상 분류';
COMMENT ON COLUMN "app"."category_budget_revisions"."effective_month" IS '설정이 적용되는 첫 월의 1일';
COMMENT ON COLUMN "app"."category_budget_revisions"."status" IS '해당 월의 분류 활성 상태: active / inactive';
COMMENT ON COLUMN "app"."category_budget_revisions"."default_budget_cipher" IS '분류 기본 예산 암호문';
COMMENT ON COLUMN "app"."category_budget_revisions"."created_at" IS '이력 기록 시각';
COMMENT ON COLUMN "app"."category_budget_revisions"."revision" IS '동일 적용월 내 설정 변경 순서';
COMMENT ON TABLE "app"."monthly_budgets" IS '월별 분류 예산';
COMMENT ON COLUMN "app"."monthly_budgets"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."monthly_budgets"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."monthly_budgets"."month_id" IS 'ledger_months 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."monthly_budgets"."category_id" IS 'categories 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."monthly_budgets"."budget_cipher" IS '해당 월 분류 예산 암호문';
COMMENT ON COLUMN "app"."monthly_budgets"."initial_carry_cipher" IS '최초 월의 분류별 시작 이월금 암호문';
COMMENT ON COLUMN "app"."monthly_budgets"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."monthly_budgets"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."monthly_budgets"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON TABLE "app"."monthly_category_totals" IS '월별 분류 예산과 지출 합계';
COMMENT ON COLUMN "app"."monthly_category_totals"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."monthly_category_totals"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."monthly_category_totals"."month_id" IS 'ledger_months 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."monthly_category_totals"."category_id" IS 'categories 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."monthly_category_totals"."expense_cipher" IS '해당 월 분류별 생활비 지출 단월 합계 암호문';
COMMENT ON COLUMN "app"."monthly_category_totals"."source_version" IS '집계가 반영한 원본의 버전';
COMMENT ON COLUMN "app"."monthly_category_totals"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."monthly_category_totals"."budget_cipher" IS '해당 월 분류의 예산 단월 합계 암호문';
COMMENT ON TABLE "app"."market_prices" IS '공용 외화·금 참고 시세';
COMMENT ON COLUMN "app"."market_prices"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."market_prices"."price_kind" IS 'exchange_rate: 환율 gold: 금 시세';
COMMENT ON COLUMN "app"."market_prices"."base_unit" IS '가격을 적용할 통화·금의 기준 수량과 단위';
COMMENT ON COLUMN "app"."market_prices"."quote_currency" IS '공통 시세의 기준 통화 코드';
COMMENT ON COLUMN "app"."market_prices"."price" IS '공통 시세의 정확한 십진수 가격';
COMMENT ON COLUMN "app"."market_prices"."provider" IS '공통 시세 제공처';
COMMENT ON COLUMN "app"."market_prices"."price_type" IS '제공처의 가격 기준 유형';
COMMENT ON COLUMN "app"."market_prices"."quoted_at" IS '시세 제공처의 가격 기준 시각';
COMMENT ON COLUMN "app"."market_prices"."fetched_at" IS '시세를 서버가 조회한 시각';
COMMENT ON TABLE "app"."card_products" IS '공용 카드 상품';
COMMENT ON COLUMN "app"."card_products"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."card_products"."issuer" IS '카드 발급사 명칭';
COMMENT ON COLUMN "app"."card_products"."product_name" IS '공용 카드 상품명';
COMMENT ON COLUMN "app"."card_products"."card_type" IS 'credit: 신용카드 debit: 체크카드';
COMMENT ON COLUMN "app"."card_products"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."card_products"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON TABLE "app"."card_conditions" IS '공용 또는 가계부별 카드 조건 버전';
COMMENT ON COLUMN "app"."card_conditions"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."card_conditions"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."card_conditions"."product_id" IS 'card_products 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."card_conditions"."source_condition_id" IS '복제 원본인 공용 카드 조건의 불변 버전 식별자';
COMMENT ON COLUMN "app"."card_conditions"."source_scope" IS 'source_condition_id가 있으면 public, 없으면 NULL인 생성 컬럼. 복합 FK에 사용';
COMMENT ON COLUMN "app"."card_conditions"."scope" IS 'public: 공용 조건 원본 ledger: 가계부 전용 조건 스냅샷';
COMMENT ON COLUMN "app"."card_conditions"."version" IS '공용 원본 또는 가계부 스냅샷의 조건 버전';
COMMENT ON COLUMN "app"."card_conditions"."performance_period" IS '카드 실적을 산정하는 기간 규칙';
COMMENT ON COLUMN "app"."card_conditions"."discount_rule" IS 'include_all: 할인 거래 전액 인정 exclude_discount: 할인액만 제외 exclude_transaction: 할인받은 거래 전체 제외';
COMMENT ON COLUMN "app"."card_conditions"."installment_rule" IS '할부 거래 실적 인정 규칙';
COMMENT ON COLUMN "app"."card_conditions"."exclusion_rules_cipher" IS '카드 실적 제외 조건의 구조화 정보 암호문';
COMMENT ON COLUMN "app"."card_conditions"."benefit_description_cipher" IS '카드 혜택 설명과 조건의 암호문';
COMMENT ON COLUMN "app"."card_conditions"."source_url" IS '카드 조건을 확인한 공식 자료 주소';
COMMENT ON COLUMN "app"."card_conditions"."verified_at" IS '카드 조건 확인·검수 시각';
COMMENT ON COLUMN "app"."card_conditions"."review_status" IS '카드 조건의 운영자 검수 상태';
COMMENT ON COLUMN "app"."card_conditions"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."card_conditions"."effective_on" IS '카드사 공식 적용일. NULL은 확인되지 않은 상태이며 자동 적용할 수 없음';
COMMENT ON COLUMN "app"."card_conditions"."exclusion_rules" IS '공용 조건의 실적 제외 조건. 가계부 사본에서는 NULL';
COMMENT ON COLUMN "app"."card_conditions"."benefit_description" IS '공용 조건의 혜택 설명. 가계부 사본에서는 NULL';
COMMENT ON TABLE "app"."card_condition_tiers" IS '카드 조건별 실적 단계';
COMMENT ON COLUMN "app"."card_condition_tiers"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."card_condition_tiers"."condition_id" IS 'card_conditions 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."card_condition_tiers"."rank" IS '카드 실적 단계 순서';
COMMENT ON COLUMN "app"."card_condition_tiers"."threshold_cipher" IS '가계부 스냅샷의 카드 실적 단계 기준 금액 암호문';
COMMENT ON COLUMN "app"."card_condition_tiers"."benefit_text_cipher" IS '실적 단계별 혜택 설명 암호문';
COMMENT ON COLUMN "app"."card_condition_tiers"."threshold" IS '공용 조건의 실적 기준 금액(원). 가계부 사본에서는 NULL';
COMMENT ON COLUMN "app"."card_condition_tiers"."benefit_text" IS '공용 조건의 단계별 혜택. 가계부 사본에서는 NULL';
COMMENT ON TABLE "app"."cards" IS '가계부 구성원이 등록한 카드';
COMMENT ON COLUMN "app"."cards"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."cards"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."cards"."owner_member_id" IS '자산·카드·수입 등의 소유·귀속 구성원';
COMMENT ON COLUMN "app"."cards"."created_by" IS '가계부 내 등록을 수행한 구성원';
COMMENT ON COLUMN "app"."cards"."condition_id" IS 'card_conditions 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."cards"."display_name_cipher" IS '표시 이름 암호문';
COMMENT ON COLUMN "app"."cards"."last_four_cipher" IS '숫자 네 자리 카드 식별 값 암호문, 앞자리 0 보존';
COMMENT ON COLUMN "app"."cards"."payment_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."cards"."funding_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."cards"."payment_day" IS '신용카드 결제일의 일 숫자';
COMMENT ON COLUMN "app"."cards"."issued_on" IS '카드 발급 달력 날짜';
COMMENT ON COLUMN "app"."cards"."status" IS 'active: 활성 inactive: 사용 중지 deleted: 논리 삭제';
COMMENT ON COLUMN "app"."cards"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."cards"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."cards"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."cards"."issuer_cipher" IS '카드사 명칭 암호문. 직접 입력 및 공용 상품 선택 시 카드별 사본';
COMMENT ON COLUMN "app"."cards"."card_type" IS 'credit: 신용 / debit: 체크. 공용 상품 선택 시에도 카드에 확정 사본 저장';
COMMENT ON TABLE "app"."card_condition_assignments" IS '카드별 조건 적용 이력';
COMMENT ON COLUMN "app"."card_condition_assignments"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."card_condition_assignments"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."card_condition_assignments"."card_id" IS 'cards 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."card_condition_assignments"."condition_id" IS 'card_conditions 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."card_condition_assignments"."effective_on" IS '카드사의 조건이 실제로 적용되기 시작하는 날짜';
COMMENT ON COLUMN "app"."card_condition_assignments"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."recurring_rules" IS '고정 수입·지출 설정';
COMMENT ON COLUMN "app"."recurring_rules"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."kind" IS 'income: 고정 수입 expense: 고정 지출';
COMMENT ON COLUMN "app"."recurring_rules"."owner_member_id" IS '자산·카드·수입 등의 소유·귀속 구성원';
COMMENT ON COLUMN "app"."recurring_rules"."person_id" IS '지출 실사용자 또는 회수 상대 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."card_id" IS 'cards 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."category_id" IS 'categories 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."recurring_rules"."start_month" IS '반복 거래의 적용 시작 월';
COMMENT ON COLUMN "app"."recurring_rules"."day_of_month" IS '매월 예정일의 일 숫자';
COMMENT ON COLUMN "app"."recurring_rules"."month_offset" IS '고정수입 입금월 대비 예산 반영월 차이';
COMMENT ON COLUMN "app"."recurring_rules"."title_cipher" IS '수입 또는 반복 거래 내용 암호문';
COMMENT ON COLUMN "app"."recurring_rules"."payer_cipher" IS '수입 지급처 암호문';
COMMENT ON COLUMN "app"."recurring_rules"."amount_cipher" IS '해당 레코드의 금액 암호문';
COMMENT ON COLUMN "app"."recurring_rules"."status" IS 'active: 활성 paused: 일시중지 deleted: 논리 삭제';
COMMENT ON COLUMN "app"."recurring_rules"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."recurring_rules"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."recurring_rules"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."recurring_rules"."income_type" IS 'kind=income일 때 incomes.income_type과 동일 코드 필수; expense는 NULL';
COMMENT ON COLUMN "app"."recurring_rules"."income_details_cipher" IS '고정 수입의 상용·일용 등 수입 종류별 기본 사실과 구조 버전 암호문';
COMMENT ON TABLE "app"."recurring_rule_revisions" IS '고정 수입·지출 설정 이력';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."id" IS '전역 고유 식별자';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."ledger_id" IS '소속 가계부';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."rule_id" IS '원본 고정 수입·지출 설정';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."effective_month" IS '설정이 적용되는 첫 월의 1일';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."revision" IS '동일 적용월 변경 순서';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."status" IS 'active / paused / deleted';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."snapshot_cipher" IS '해당 설정의 내용·금액·지급공제와 결제수단 등 필수 정보의 버전된 암호문 사본';
COMMENT ON COLUMN "app"."recurring_rule_revisions"."created_at" IS '이력 기록 시각';
COMMENT ON TABLE "app"."recurring_income_items" IS '고정 수입의 지급·공제 항목';
COMMENT ON COLUMN "app"."recurring_income_items"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."recurring_income_items"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."recurring_income_items"."rule_id" IS 'recurring_rules 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."recurring_income_items"."item_type" IS 'payment: 지급 deduction: 공제';
COMMENT ON COLUMN "app"."recurring_income_items"."label_cipher" IS '지급·공제 항목명 암호문';
COMMENT ON COLUMN "app"."recurring_income_items"."amount_cipher" IS '해당 레코드의 금액 암호문';
COMMENT ON COLUMN "app"."recurring_income_items"."tax_class_cipher" IS '사용자가 확인한 지급 항목 과세·비과세 구분 암호문';
COMMENT ON COLUMN "app"."recurring_income_items"."template_code" IS '수입 기본 항목의 출처 코드';
COMMENT ON COLUMN "app"."recurring_income_items"."sort_order" IS '사용자가 정한 표시 순서';
COMMENT ON TABLE "app"."deletion_outbox" IS '삭제·복구 사건 전달 기록';
COMMENT ON COLUMN "app"."deletion_outbox"."id" IS '삭제 요청 고유 식별자';
COMMENT ON COLUMN "app"."deletion_outbox"."target_kind" IS 'account: 계정 / ledger: 가계부';
COMMENT ON COLUMN "app"."deletion_outbox"."target_id" IS '삭제 대상의 기존 내부 UUID. 삭제 후에도 참조할 수 있도록 FK 없음';
COMMENT ON COLUMN "app"."deletion_outbox"."requested_at" IS '삭제 요청 시각';
COMMENT ON COLUMN "app"."deletion_outbox"."delivered_at" IS '독립 저장소에 내구성 있는 기록 확인 시각';
COMMENT ON COLUMN "app"."deletion_outbox"."target_seq" IS '대상별 독립 저장소에서 할당하는 단조 증가 사건 번호';
COMMENT ON COLUMN "app"."deletion_outbox"."event_kind" IS 'account_withdrawal: 탈퇴 / ledger_delete_requested: 삭제 요청 / ledger_restored: 복구 / ledger_purged: 영구 삭제 / recovery_revoked: 복구 불가';
COMMENT ON COLUMN "app"."deletion_outbox"."idempotency_key" IS '계정·운영자 관리 작업의 별도 멱등 요청 키';
COMMENT ON TABLE "app"."audit_events" IS '변경 감사 기록';
COMMENT ON COLUMN "app"."audit_events"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."audit_events"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."audit_events"."actor_member_id" IS '변경을 수행한 가계부 구성원';
COMMENT ON COLUMN "app"."audit_events"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."audit_events"."entity_type" IS '감사 대상 레코드의 종류';
COMMENT ON COLUMN "app"."audit_events"."entity_id" IS '감사 대상 레코드의 식별자';
COMMENT ON COLUMN "app"."audit_events"."action" IS '사용자가 확정한 처리 또는 감사 행동 종류';
COMMENT ON COLUMN "app"."audit_events"."before_cipher" IS '변경 이전 값의 암호문';
COMMENT ON COLUMN "app"."audit_events"."after_cipher" IS '변경 이후 값의 암호문';
COMMENT ON COLUMN "app"."audit_events"."occurred_at" IS '서버가 기록한 사건 발생 시각';
COMMENT ON COLUMN "app"."audit_events"."actor_kind" IS 'member: 가계부 구성원 / account: 계정 / account_deleted: 탈퇴 계정의 가명 처리 이력 / operator: 운영자 / system: 자동 작업';
COMMENT ON COLUMN "app"."audit_events"."actor_user_id" IS '계정 단위 주체. 탈퇴 시 계정 식별 연결 제거';
COMMENT ON COLUMN "app"."audit_events"."actor_ref" IS '운영자·시스템의 감사용 가명 식별 참조. 금융·인증 비밀 저장 금지';
COMMENT ON TABLE "app"."incomes" IS '월별 수입';
COMMENT ON COLUMN "app"."incomes"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."incomes"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."incomes"."owner_member_id" IS '자산·카드·수입 등의 소유·귀속 구성원';
COMMENT ON COLUMN "app"."incomes"."asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."incomes"."income_type" IS 'employment: 근로소득 business: 사업소득 interest: 이자소득 dividend: 배당소득 pension: 연금소득 other_income: 기타소득 retirement: 퇴직소득 asset_disposal: 자산 처분 other_receipt: 그 밖의 입금';
COMMENT ON COLUMN "app"."incomes"."title_cipher" IS '수입 또는 반복 거래 내용 암호문';
COMMENT ON COLUMN "app"."incomes"."payer_cipher" IS '수입 지급처 암호문';
COMMENT ON COLUMN "app"."incomes"."payment_date" IS '입금일 또는 입금 예정일';
COMMENT ON COLUMN "app"."incomes"."budget_month" IS '생활비·월별 예산에 반영되는 월';
COMMENT ON COLUMN "app"."incomes"."attribution_month" IS '소득이 발생한 귀속 월';
COMMENT ON COLUMN "app"."incomes"."status" IS 'pending: 입금 예정 received: 입금 완료';
COMMENT ON COLUMN "app"."incomes"."source_rule_id" IS 'recurring_rules 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."incomes"."generation" IS '월 준비·재생성 세대 번호';
COMMENT ON COLUMN "app"."incomes"."excluded_reason" IS '탈퇴 등의 사유로 수입을 집계에서 제외한 이유';
COMMENT ON COLUMN "app"."incomes"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."incomes"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."incomes"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."incomes"."deleted_at" IS '사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL';
COMMENT ON TABLE "app"."income_items" IS '월별 수입 지급·공제 항목';
COMMENT ON COLUMN "app"."income_items"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."income_items"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."income_items"."income_id" IS 'incomes 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."income_items"."item_type" IS 'payment: 지급 deduction: 공제';
COMMENT ON COLUMN "app"."income_items"."label_cipher" IS '지급·공제 항목명 암호문';
COMMENT ON COLUMN "app"."income_items"."amount_cipher" IS '해당 레코드의 금액 암호문';
COMMENT ON COLUMN "app"."income_items"."tax_class_cipher" IS '사용자가 확인한 지급 항목 과세·비과세 구분 암호문';
COMMENT ON COLUMN "app"."income_items"."template_code" IS '수입 기본 항목의 출처 코드';
COMMENT ON COLUMN "app"."income_items"."sort_order" IS '사용자가 정한 표시 순서';
COMMENT ON TABLE "app"."income_details" IS '수입 유형별 상세 정보';
COMMENT ON COLUMN "app"."income_details"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."income_details"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."income_details"."income_id" IS 'incomes 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."income_details"."related_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."income_details"."employment_type_cipher" IS '근로소득 상용·일용 구분 암호문';
COMMENT ON COLUMN "app"."income_details"."pension_type_cipher" IS '연금소득 공적·사적 구분 암호문';
COMMENT ON COLUMN "app"."income_details"."attributed_facts_cipher" IS '수입 유형별 선택 입력 사실의 버전된 암호문';
COMMENT ON COLUMN "app"."income_details"."details_version" IS '암호화된 종류별 상세 데이터의 구조 버전';
COMMENT ON COLUMN "app"."income_details"."business_snapshot_cipher" IS '선택한 사업자의 표시명·필요한 세무 사실을 저장한 가계부 키 암호문 사본. 계정 원본 변경·삭제와 독립';
COMMENT ON TABLE "app"."expenses" IS '원결제 지출';
COMMENT ON COLUMN "app"."expenses"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."expenses"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."expenses"."card_id" IS 'cards 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expenses"."asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expenses"."owner_member_id" IS '자산·카드·수입 등의 소유·귀속 구성원';
COMMENT ON COLUMN "app"."expenses"."person_id" IS '지출 실사용자 또는 회수 상대 식별자';
COMMENT ON COLUMN "app"."expenses"."transaction_date" IS '원결제 거래일 또는 원승인일';
COMMENT ON COLUMN "app"."expenses"."merchant_cipher" IS '거래 사용처 암호문';
COMMENT ON COLUMN "app"."expenses"."description_cipher" IS '사용자가 입력한 거래 상세내역 암호문';
COMMENT ON COLUMN "app"."expenses"."memo_cipher" IS '거래 메모 암호문';
COMMENT ON COLUMN "app"."expenses"."approved_amount_cipher" IS '원결제 전체 승인 금액 암호문';
COMMENT ON COLUMN "app"."expenses"."discount_amount_cipher" IS '원결제 카드사 할인 총액 암호문';
COMMENT ON COLUMN "app"."expenses"."original_currency" IS '해외 원승인 거래의 원통화 코드';
COMMENT ON COLUMN "app"."expenses"."original_amount_cipher" IS '해외 결제의 원통화 승인 금액 암호문';
COMMENT ON COLUMN "app"."expenses"."source_kind" IS 'manual: 직접 입력 payment_assist: 결제 캡처·글 입력 보조 card_file: 카드 파일 standard_file: 표준 양식 파일 recurring: 고정 지출 생성';
COMMENT ON COLUMN "app"."expenses"."condition_id" IS 'card_conditions 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expenses"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."expenses"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."expenses"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."expenses"."deleted_at" IS '사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL';
COMMENT ON COLUMN "app"."expenses"."card_points_cipher" IS '해당 지출의 사용자 확인 포인트 적립량 암호문. NULL은 미확인, 0은 확인된 0포인트';
COMMENT ON TABLE "app"."expense_occurrences" IS '월별 지출 회차';
COMMENT ON COLUMN "app"."expense_occurrences"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."expense_id" IS 'expenses 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."budget_month" IS '생활비·월별 예산에 반영되는 월';
COMMENT ON COLUMN "app"."expense_occurrences"."scheduled_on" IS '해당 거래의 예정 달력 날짜';
COMMENT ON COLUMN "app"."expense_occurrences"."installment_no" IS '해당 월 할부 회차 번호';
COMMENT ON COLUMN "app"."expense_occurrences"."status" IS 'needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료';
COMMENT ON COLUMN "app"."expense_occurrences"."exclusion_reason" IS '탈퇴 등의 사유로 지출을 집계에서 제외한 이유';
COMMENT ON COLUMN "app"."expense_occurrences"."funding_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."payment_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."principal_cipher" IS '할부 회차 납부 원금 암호문';
COMMENT ON COLUMN "app"."expense_occurrences"."fee_cipher" IS '해당 거래·배분의 이자 및 수수료 암호문';
COMMENT ON COLUMN "app"."expense_occurrences"."payable_cipher" IS '해당 회차의 납부 총액 암호문';
COMMENT ON COLUMN "app"."expense_occurrences"."source_rule_id" IS 'recurring_rules 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_occurrences"."generation" IS '월 준비·재생성 세대 번호';
COMMENT ON COLUMN "app"."expense_occurrences"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."expense_occurrences"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."expense_occurrences"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."expense_occurrences"."deleted_at" IS '사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL';
COMMENT ON COLUMN "app"."expense_occurrences"."performance_state" IS '카드 실적 반영 상태: included(반영), excluded(제외), unknown(미확인). 카드 외 결제는 NULL';
COMMENT ON COLUMN "app"."expense_occurrences"."performance_amount_cipher" IS '해당 회차에 사용자가 확인한 실적 인정 금액 암호문. NULL은 미확인, 0은 확인된 0원';
COMMENT ON TABLE "app"."expense_splits" IS '지출 회차의 분류별 배분';
COMMENT ON COLUMN "app"."expense_splits"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."expense_splits"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."expense_splits"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_splits"."category_id" IS 'categories 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_splits"."gross_cipher" IS '분류별 할인 전 배분 금액 암호문';
COMMENT ON COLUMN "app"."expense_splits"."discount_cipher" IS '분류별 배분 할인액 암호문';
COMMENT ON COLUMN "app"."expense_splits"."fee_cipher" IS '해당 거래·배분의 이자 및 수수료 암호문';
COMMENT ON COLUMN "app"."expense_splits"."sort_order" IS '사용자가 정한 표시 순서';
COMMENT ON COLUMN "app"."expense_splits"."tax_facts_cipher" IS '분류별 사용자 확인 세무 사실 및 선택 사업자의 가계부 키 암호화 사본. 계정 원본과 독립';
COMMENT ON COLUMN "app"."expense_splits"."allocation_order" IS '마지막 회수 배분 확정 시 항목 순서. 표시 순서 변경으로 변경하지 않음';
COMMENT ON COLUMN "app"."expense_splits"."receivable_share_cipher" IS '해당 항목에 배분된 회수 대상 합계 암호문. 0원도 암호화';
