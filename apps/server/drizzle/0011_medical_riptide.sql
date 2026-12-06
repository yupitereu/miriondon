CREATE TABLE "app"."asset_event_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"asset_event_id" uuid NOT NULL,
	"transition_id" uuid,
	"income_transition_id" uuid,
	"receivable_receipt_id" uuid,
	"allocation_order" integer NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"reverses_id" uuid,
	CONSTRAINT "asset_event_allocations_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "asset_event_allocations_key_1_unique" UNIQUE("ledger_id","asset_event_id","transition_id"),
	CONSTRAINT "asset_event_allocations_key_2_unique" UNIQUE("ledger_id","asset_event_id","income_transition_id"),
	CONSTRAINT "asset_event_allocations_key_3_unique" UNIQUE("ledger_id","asset_event_id","receivable_receipt_id"),
	CONSTRAINT "asset_event_allocations_key_4_unique" UNIQUE("ledger_id","asset_event_id","allocation_order"),
	CONSTRAINT "asset_event_allocations_rule_1_check" CHECK (num_nonnulls(transition_id, income_transition_id, receivable_receipt_id) = 1),
	CONSTRAINT "asset_event_allocations_rule_2_check" CHECK (reverses_id IS NULL OR reverses_id <> id)
);
--> statement-breakpoint
CREATE TABLE "app"."asset_transfers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"from_asset_id" uuid NOT NULL,
	"to_asset_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"occurred_on" date,
	"reverses_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "asset_transfers_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "asset_transfers_rule_1_check" CHECK (from_asset_id <> to_asset_id),
	CONSTRAINT "asset_transfers_rule_2_check" CHECK (reverses_id IS NULL OR reverses_id <> id)
);
--> statement-breakpoint
CREATE TABLE "app"."expense_adjustment_splits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"expense_split_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"discount_reversal_cipher" "bytea",
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "expense_adjustment_splits_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "expense_adjustment_splits_key_1_unique" UNIQUE("ledger_id","adjustment_id","expense_split_id")
);
--> statement-breakpoint
CREATE TABLE "app"."expense_adjustments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"occurrence_id" uuid,
	"kind" text NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"effective_on" date,
	"source_operation_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "expense_adjustments_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "expense_adjustments_rule_1_check" CHECK (kind IN ('cancellation', 'refund', 'correction'))
);
--> statement-breakpoint
CREATE TABLE "app"."fund_adjustment_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fund_adjustment_allocations_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "fund_adjustment_allocations_rule_1_check" CHECK (reverses_id IS NULL OR reverses_id <> id)
);
--> statement-breakpoint
CREATE TABLE "app"."fund_adjustments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"occurrence_id" uuid,
	"transition_id" uuid,
	"amount_cipher" "bytea" NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fund_adjustments_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "fund_adjustments_rule_1_check" CHECK (reverses_id IS NULL OR reverses_id <> id)
);
--> statement-breakpoint
CREATE TABLE "app"."fund_transitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"from_status" text NOT NULL,
	"to_status" text NOT NULL,
	"applied_amount_cipher" "bytea" NOT NULL,
	"source_asset_id" uuid,
	"payment_asset_id" uuid NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fund_transitions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "fund_transitions_rule_1_check" CHECK (from_status IN ('needs_preparation', 'pending', 'paid') AND to_status IN ('needs_preparation', 'pending', 'paid')),
	CONSTRAINT "fund_transitions_rule_2_check" CHECK (reverses_id IS NULL OR reverses_id <> id)
);
--> statement-breakpoint
CREATE TABLE "app"."import_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"import_kind" text NOT NULL,
	"card_id" uuid,
	"status" text NOT NULL,
	"result_cipher" "bytea",
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "import_jobs_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "import_jobs_key_1_unique" UNIQUE("ledger_id","operation_id")
);
--> statement-breakpoint
CREATE TABLE "app"."import_matches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"import_job_id" uuid NOT NULL,
	"expense_id" uuid,
	"occurrence_id" uuid,
	"action" text NOT NULL,
	"source_metadata_cipher" "bytea",
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "import_matches_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "import_matches_rule_1_check" CHECK (action IN ('create', 'match', 'adjust'))
);
--> statement-breakpoint
CREATE TABLE "app"."income_transitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"income_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"from_status" text NOT NULL,
	"to_status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "income_transitions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "income_transitions_key_1_unique" UNIQUE("ledger_id","operation_id","income_id"),
	CONSTRAINT "income_transitions_rule_1_check" CHECK (from_status IN ('pending', 'received') AND to_status IN ('pending', 'received'))
);
--> statement-breakpoint
CREATE TABLE "app"."installment_closure_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"closure_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"principal_cipher" "bytea" NOT NULL,
	CONSTRAINT "installment_closure_items_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "installment_closure_items_key_1_unique" UNIQUE("ledger_id","closure_id","occurrence_id")
);
--> statement-breakpoint
CREATE TABLE "app"."installment_closures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"installment_id" uuid NOT NULL,
	"payoff_occurrence_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "installment_closures_ledger_id_id_unique" UNIQUE("ledger_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."installments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"total_count" smallint NOT NULL,
	"initial_no" smallint NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "installments_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "installments_key_1_unique" UNIQUE("ledger_id","expense_id"),
	CONSTRAINT "installments_rule_1_check" CHECK (total_count BETWEEN 2 AND 120),
	CONSTRAINT "installments_rule_2_check" CHECK (initial_no BETWEEN 1 AND total_count),
	CONSTRAINT "installments_rule_3_check" CHECK (kind IN ('interest_free', 'interest_bearing')),
	CONSTRAINT "installments_rule_4_check" CHECK (status IN ('active', 'completed', 'early_paid'))
);
--> statement-breakpoint
CREATE TABLE "app"."monthly_budget_exclusions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"month_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "monthly_budget_exclusions_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "monthly_budget_exclusions_key_1_unique" UNIQUE("ledger_id","month_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "app"."receivable_receipts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"receivable_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"from_asset_id" uuid,
	"to_asset_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"entry_kind" text NOT NULL,
	CONSTRAINT "receivable_receipts_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "receivable_receipts_rule_1_check" CHECK ((entry_kind = 'receipt' AND reverses_id IS NULL) OR (entry_kind = 'correction' AND reverses_id IS NOT NULL AND reverses_id <> id))
);
--> statement-breakpoint
CREATE TABLE "app"."receivables" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"target_cipher" "bytea" NOT NULL,
	"source_asset_id" uuid,
	"external_source" boolean NOT NULL,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	CONSTRAINT "receivables_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "receivables_rule_1_check" CHECK (state IN ('active', 'inactive')),
	CONSTRAINT "receivables_rule_2_check" CHECK (version > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_asset_event_id_fk" FOREIGN KEY ("ledger_id","asset_event_id") REFERENCES "app"."asset_events"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_transition_id_fk" FOREIGN KEY ("ledger_id","transition_id") REFERENCES "app"."fund_transitions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_income_transition_id_fk" FOREIGN KEY ("ledger_id","income_transition_id") REFERENCES "app"."income_transitions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_receivable_receipt_id_fk" FOREIGN KEY ("ledger_id","receivable_receipt_id") REFERENCES "app"."receivable_receipts"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_event_allocations" ADD CONSTRAINT "asset_event_allocations_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."asset_event_allocations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_transfers" ADD CONSTRAINT "asset_transfers_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_transfers" ADD CONSTRAINT "asset_transfers_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_transfers" ADD CONSTRAINT "asset_transfers_ledger_from_asset_id_fk" FOREIGN KEY ("ledger_id","from_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_transfers" ADD CONSTRAINT "asset_transfers_ledger_to_asset_id_fk" FOREIGN KEY ("ledger_id","to_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."asset_transfers" ADD CONSTRAINT "asset_transfers_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."asset_transfers"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustment_splits" ADD CONSTRAINT "expense_adjustment_splits_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustment_splits" ADD CONSTRAINT "expense_adjustment_splits_ledger_adjustment_id_fk" FOREIGN KEY ("ledger_id","adjustment_id") REFERENCES "app"."expense_adjustments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustment_splits" ADD CONSTRAINT "expense_adjustment_splits_ledger_expense_split_id_fk" FOREIGN KEY ("ledger_id","expense_split_id") REFERENCES "app"."expense_splits"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustments" ADD CONSTRAINT "expense_adjustments_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustments" ADD CONSTRAINT "expense_adjustments_ledger_expense_id_fk" FOREIGN KEY ("ledger_id","expense_id") REFERENCES "app"."expenses"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustments" ADD CONSTRAINT "expense_adjustments_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expense_adjustments" ADD CONSTRAINT "expense_adjustments_ledger_source_operation_id_fk" FOREIGN KEY ("ledger_id","source_operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustment_allocations" ADD CONSTRAINT "fund_adjustment_allocations_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustment_allocations" ADD CONSTRAINT "fund_adjustment_allocations_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustment_allocations" ADD CONSTRAINT "fund_adjustment_allocations_ledger_adjustment_id_fk" FOREIGN KEY ("ledger_id","adjustment_id") REFERENCES "app"."fund_adjustments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustment_allocations" ADD CONSTRAINT "fund_adjustment_allocations_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."fund_adjustment_allocations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_asset_id_fk" FOREIGN KEY ("ledger_id","asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_transition_id_fk" FOREIGN KEY ("ledger_id","transition_id") REFERENCES "app"."fund_transitions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_adjustments" ADD CONSTRAINT "fund_adjustments_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."fund_adjustments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_source_asset_id_fk" FOREIGN KEY ("ledger_id","source_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_payment_asset_id_fk" FOREIGN KEY ("ledger_id","payment_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."fund_transitions" ADD CONSTRAINT "fund_transitions_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."fund_transitions"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_jobs" ADD CONSTRAINT "import_jobs_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_jobs" ADD CONSTRAINT "import_jobs_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_jobs" ADD CONSTRAINT "import_jobs_ledger_card_id_fk" FOREIGN KEY ("ledger_id","card_id") REFERENCES "app"."cards"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_matches" ADD CONSTRAINT "import_matches_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_matches" ADD CONSTRAINT "import_matches_ledger_import_job_id_fk" FOREIGN KEY ("ledger_id","import_job_id") REFERENCES "app"."import_jobs"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_matches" ADD CONSTRAINT "import_matches_ledger_expense_id_fk" FOREIGN KEY ("ledger_id","expense_id") REFERENCES "app"."expenses"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."import_matches" ADD CONSTRAINT "import_matches_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_transitions" ADD CONSTRAINT "income_transitions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_transitions" ADD CONSTRAINT "income_transitions_ledger_income_id_fk" FOREIGN KEY ("ledger_id","income_id") REFERENCES "app"."incomes"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."income_transitions" ADD CONSTRAINT "income_transitions_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closure_items" ADD CONSTRAINT "installment_closure_items_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closure_items" ADD CONSTRAINT "installment_closure_items_ledger_closure_id_fk" FOREIGN KEY ("ledger_id","closure_id") REFERENCES "app"."installment_closures"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closure_items" ADD CONSTRAINT "installment_closure_items_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closures" ADD CONSTRAINT "installment_closures_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closures" ADD CONSTRAINT "installment_closures_ledger_installment_id_fk" FOREIGN KEY ("ledger_id","installment_id") REFERENCES "app"."installments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closures" ADD CONSTRAINT "installment_closures_ledger_payoff_occurrence_id_fk" FOREIGN KEY ("ledger_id","payoff_occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installment_closures" ADD CONSTRAINT "installment_closures_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installments" ADD CONSTRAINT "installments_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."installments" ADD CONSTRAINT "installments_ledger_expense_id_fk" FOREIGN KEY ("ledger_id","expense_id") REFERENCES "app"."expenses"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budget_exclusions" ADD CONSTRAINT "monthly_budget_exclusions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budget_exclusions" ADD CONSTRAINT "monthly_budget_exclusions_ledger_month_id_fk" FOREIGN KEY ("ledger_id","month_id") REFERENCES "app"."ledger_months"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."monthly_budget_exclusions" ADD CONSTRAINT "monthly_budget_exclusions_ledger_member_id_fk" FOREIGN KEY ("ledger_id","member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_receivable_id_fk" FOREIGN KEY ("ledger_id","receivable_id") REFERENCES "app"."receivables"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_operation_id_fk" FOREIGN KEY ("ledger_id","operation_id") REFERENCES "app"."operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_from_asset_id_fk" FOREIGN KEY ("ledger_id","from_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_to_asset_id_fk" FOREIGN KEY ("ledger_id","to_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivable_receipts" ADD CONSTRAINT "receivable_receipts_ledger_reverses_id_fk" FOREIGN KEY ("ledger_id","reverses_id") REFERENCES "app"."receivable_receipts"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_ledger_occurrence_id_fk" FOREIGN KEY ("ledger_id","occurrence_id") REFERENCES "app"."expense_occurrences"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_ledger_person_id_fk" FOREIGN KEY ("ledger_id","person_id") REFERENCES "app"."persons"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_ledger_source_asset_id_fk" FOREIGN KEY ("ledger_id","source_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "asset_event_allocations_ledger_transition_id_idx" ON "app"."asset_event_allocations" USING btree ("ledger_id","transition_id");--> statement-breakpoint
CREATE INDEX "asset_event_allocations_ledger_income_transition_id_idx" ON "app"."asset_event_allocations" USING btree ("ledger_id","income_transition_id");--> statement-breakpoint
CREATE INDEX "asset_event_allocations_ledger_receivable_receipt_id_idx" ON "app"."asset_event_allocations" USING btree ("ledger_id","receivable_receipt_id");--> statement-breakpoint
CREATE INDEX "asset_event_allocations_ledger_reverses_id_idx" ON "app"."asset_event_allocations" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "asset_transfers_lookup_1_idx" ON "app"."asset_transfers" USING btree ("ledger_id","occurred_on","id");--> statement-breakpoint
CREATE INDEX "asset_transfers_ledger_operation_id_idx" ON "app"."asset_transfers" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "asset_transfers_ledger_from_asset_id_idx" ON "app"."asset_transfers" USING btree ("ledger_id","from_asset_id");--> statement-breakpoint
CREATE INDEX "asset_transfers_ledger_to_asset_id_idx" ON "app"."asset_transfers" USING btree ("ledger_id","to_asset_id");--> statement-breakpoint
CREATE INDEX "asset_transfers_ledger_reverses_id_idx" ON "app"."asset_transfers" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "expense_adjustment_splits_ledger_expense_split_id_idx" ON "app"."expense_adjustment_splits" USING btree ("ledger_id","expense_split_id");--> statement-breakpoint
CREATE INDEX "expense_adjustments_ledger_expense_id_idx" ON "app"."expense_adjustments" USING btree ("ledger_id","expense_id");--> statement-breakpoint
CREATE INDEX "expense_adjustments_ledger_occurrence_id_idx" ON "app"."expense_adjustments" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "expense_adjustments_ledger_source_operation_id_idx" ON "app"."expense_adjustments" USING btree ("ledger_id","source_operation_id");--> statement-breakpoint
CREATE INDEX "fund_adjustment_allocations_lookup_1_idx" ON "app"."fund_adjustment_allocations" USING btree ("ledger_id","adjustment_id","created_at","id");--> statement-breakpoint
CREATE INDEX "fund_adjustment_allocations_ledger_operation_id_idx" ON "app"."fund_adjustment_allocations" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "fund_adjustment_allocations_ledger_reverses_id_idx" ON "app"."fund_adjustment_allocations" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "fund_adjustments_lookup_1_idx" ON "app"."fund_adjustments" USING btree ("ledger_id","asset_id","created_at","id");--> statement-breakpoint
CREATE INDEX "fund_adjustments_ledger_operation_id_idx" ON "app"."fund_adjustments" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "fund_adjustments_ledger_occurrence_id_idx" ON "app"."fund_adjustments" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "fund_adjustments_ledger_transition_id_idx" ON "app"."fund_adjustments" USING btree ("ledger_id","transition_id");--> statement-breakpoint
CREATE INDEX "fund_adjustments_ledger_reverses_id_idx" ON "app"."fund_adjustments" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "fund_transitions_lookup_1_idx" ON "app"."fund_transitions" USING btree ("ledger_id","occurrence_id","created_at","id");--> statement-breakpoint
CREATE INDEX "fund_transitions_ledger_operation_id_idx" ON "app"."fund_transitions" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "fund_transitions_ledger_source_asset_id_idx" ON "app"."fund_transitions" USING btree ("ledger_id","source_asset_id");--> statement-breakpoint
CREATE INDEX "fund_transitions_ledger_payment_asset_id_idx" ON "app"."fund_transitions" USING btree ("ledger_id","payment_asset_id");--> statement-breakpoint
CREATE INDEX "fund_transitions_ledger_reverses_id_idx" ON "app"."fund_transitions" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE INDEX "import_jobs_ledger_card_id_idx" ON "app"."import_jobs" USING btree ("ledger_id","card_id");--> statement-breakpoint
CREATE INDEX "import_matches_lookup_1_idx" ON "app"."import_matches" USING btree ("ledger_id","import_job_id","id");--> statement-breakpoint
CREATE INDEX "import_matches_ledger_expense_id_idx" ON "app"."import_matches" USING btree ("ledger_id","expense_id");--> statement-breakpoint
CREATE INDEX "import_matches_ledger_occurrence_id_idx" ON "app"."import_matches" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "income_transitions_lookup_1_idx" ON "app"."income_transitions" USING btree ("ledger_id","income_id","created_at");--> statement-breakpoint
CREATE INDEX "installment_closure_items_ledger_occurrence_id_idx" ON "app"."installment_closure_items" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "installment_closures_ledger_installment_id_idx" ON "app"."installment_closures" USING btree ("ledger_id","installment_id");--> statement-breakpoint
CREATE INDEX "installment_closures_ledger_payoff_occurrence_id_idx" ON "app"."installment_closures" USING btree ("ledger_id","payoff_occurrence_id");--> statement-breakpoint
CREATE INDEX "installment_closures_ledger_operation_id_idx" ON "app"."installment_closures" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "monthly_budget_exclusions_ledger_member_id_idx" ON "app"."monthly_budget_exclusions" USING btree ("ledger_id","member_id");--> statement-breakpoint
CREATE INDEX "receivable_receipts_lookup_1_idx" ON "app"."receivable_receipts" USING btree ("ledger_id","receivable_id","created_at","id");--> statement-breakpoint
CREATE INDEX "receivable_receipts_ledger_operation_id_idx" ON "app"."receivable_receipts" USING btree ("ledger_id","operation_id");--> statement-breakpoint
CREATE INDEX "receivable_receipts_ledger_from_asset_id_idx" ON "app"."receivable_receipts" USING btree ("ledger_id","from_asset_id");--> statement-breakpoint
CREATE INDEX "receivable_receipts_ledger_to_asset_id_idx" ON "app"."receivable_receipts" USING btree ("ledger_id","to_asset_id");--> statement-breakpoint
CREATE INDEX "receivable_receipts_ledger_reverses_id_idx" ON "app"."receivable_receipts" USING btree ("ledger_id","reverses_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receivables_active_person_unique" ON "app"."receivables" USING btree ("ledger_id","occurrence_id","person_id") WHERE "app"."receivables"."state" = 'active';--> statement-breakpoint
CREATE INDEX "receivables_ledger_occurrence_id_idx" ON "app"."receivables" USING btree ("ledger_id","occurrence_id");--> statement-breakpoint
CREATE INDEX "receivables_ledger_person_id_idx" ON "app"."receivables" USING btree ("ledger_id","person_id");--> statement-breakpoint
CREATE INDEX "receivables_ledger_source_asset_id_idx" ON "app"."receivables" USING btree ("ledger_id","source_asset_id");COMMENT ON TABLE "app"."monthly_budget_exclusions" IS '탈퇴 구성원의 예산 반영 제외';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."month_id" IS 'ledger_months 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."member_id" IS '가계부 구성원 식별자';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."amount_cipher" IS '구성원 탈퇴 시 예산 비교에서 제외하는 금액 암호문';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."monthly_budget_exclusions"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON TABLE "app"."installments" IS '할부 원거래';
COMMENT ON COLUMN "app"."installments"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."installments"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."installments"."expense_id" IS 'expenses 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installments"."total_count" IS '할부 전체 회차 수';
COMMENT ON COLUMN "app"."installments"."initial_no" IS '처음 등록한 할부 회차 번호';
COMMENT ON COLUMN "app"."installments"."kind" IS 'interest_free: 무이자 interest_bearing: 유이자·부분 무이자';
COMMENT ON COLUMN "app"."installments"."status" IS 'active: 진행 중 completed: 회차 납부 완료 early_paid: 조기 완납';
COMMENT ON COLUMN "app"."installments"."completed_at" IS '작업이나 할부 완료 시각';
COMMENT ON COLUMN "app"."installments"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."installments"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON TABLE "app"."expense_adjustments" IS '지출 취소·환불·보정';
COMMENT ON COLUMN "app"."expense_adjustments"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."expense_adjustments"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."expense_adjustments"."expense_id" IS 'expenses 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_adjustments"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_adjustments"."kind" IS 'cancellation: 취소 refund: 환불 correction: 금액 보정';
COMMENT ON COLUMN "app"."expense_adjustments"."amount_cipher" IS '취소·환불·보정 금액의 암호문';
COMMENT ON COLUMN "app"."expense_adjustments"."effective_on" IS '보정의 효력 발생 달력 날짜';
COMMENT ON COLUMN "app"."expense_adjustments"."source_operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."expense_adjustments"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."installment_closures" IS '할부 조기 완납';
COMMENT ON COLUMN "app"."installment_closures"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."installment_closures"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."installment_closures"."installment_id" IS 'installments 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installment_closures"."payoff_occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installment_closures"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installment_closures"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."installment_closure_items" IS '조기 완납으로 종결한 회차';
COMMENT ON COLUMN "app"."installment_closure_items"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."installment_closure_items"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."installment_closure_items"."closure_id" IS 'installment_closures 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installment_closure_items"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."installment_closure_items"."principal_cipher" IS '할부 회차 납부 원금 암호문';
COMMENT ON TABLE "app"."income_transitions" IS '수입 상태 전이 이력';
COMMENT ON COLUMN "app"."income_transitions"."id" IS '수입 상태 전이 식별자';
COMMENT ON COLUMN "app"."income_transitions"."ledger_id" IS '소속 가계부';
COMMENT ON COLUMN "app"."income_transitions"."income_id" IS '대상 수입';
COMMENT ON COLUMN "app"."income_transitions"."operation_id" IS '변경을 확정한 작업';
COMMENT ON COLUMN "app"."income_transitions"."from_status" IS 'pending: 입금 예정 / received: 입금 완료';
COMMENT ON COLUMN "app"."income_transitions"."to_status" IS 'pending: 입금 예정 / received: 입금 완료';
COMMENT ON COLUMN "app"."income_transitions"."created_at" IS '상태 변경 시각';
COMMENT ON TABLE "app"."fund_transitions" IS '납부 상태 전이 이력';
COMMENT ON COLUMN "app"."fund_transitions"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."from_status" IS 'needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료';
COMMENT ON COLUMN "app"."fund_transitions"."to_status" IS 'needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료';
COMMENT ON COLUMN "app"."fund_transitions"."applied_amount_cipher" IS '납부 상태 전이에 적용한 금액 암호문';
COMMENT ON COLUMN "app"."fund_transitions"."source_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."payment_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."reverses_id" IS '역처리 대상이 되는 같은 종류의 원본 이력 식별자';
COMMENT ON COLUMN "app"."fund_transitions"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."fund_adjustments" IS '결제계좌별 준비 보정';
COMMENT ON COLUMN "app"."fund_adjustments"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."transition_id" IS 'fund_transitions 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."amount_cipher" IS '결제 계좌에 귀속된 양수·음수 준비 보정액 암호문';
COMMENT ON COLUMN "app"."fund_adjustments"."reverses_id" IS '역처리 대상이 되는 같은 종류의 원본 이력 식별자';
COMMENT ON COLUMN "app"."fund_adjustments"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."fund_adjustment_allocations" IS '준비 보정의 소진·역처리 이력';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."adjustment_id" IS 'fund_adjustments 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."amount_cipher" IS '해당 처리에서 소진한 보정액 암호문';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."reverses_id" IS '역처리 대상이 되는 같은 종류의 원본 이력 식별자';
COMMENT ON COLUMN "app"."fund_adjustment_allocations"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."asset_transfers" IS '자산 간 내부 이동';
COMMENT ON COLUMN "app"."asset_transfers"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."from_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."to_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."amount_cipher" IS '출발 자산에서 도착 자산으로 이동한 금액 암호문';
COMMENT ON COLUMN "app"."asset_transfers"."occurred_on" IS '사용자가 확인한 이동의 달력 날짜';
COMMENT ON COLUMN "app"."asset_transfers"."reverses_id" IS '역처리 대상이 되는 같은 종류의 원본 이력 식별자';
COMMENT ON COLUMN "app"."asset_transfers"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."receivables" IS '지출별 회수 대상';
COMMENT ON COLUMN "app"."receivables"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."receivables"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."receivables"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivables"."person_id" IS '지출 실사용자 또는 회수 상대 식별자';
COMMENT ON COLUMN "app"."receivables"."target_cipher" IS '상대방에게 받을 회수 대상 금액 암호문';
COMMENT ON COLUMN "app"."receivables"."source_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivables"."external_source" IS '가계부 외부 계좌에서 송금받았는지 여부';
COMMENT ON COLUMN "app"."receivables"."version" IS '낙관적 동시 수정 검사용 버전 번호';
COMMENT ON COLUMN "app"."receivables"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."receivables"."updated_at" IS '서버가 기록한 마지막 수정 시각';
COMMENT ON COLUMN "app"."receivables"."state" IS 'active: 회수 대상으로 유지 inactive: 입금 이력이 없어 사용자 확인 후 제외 입금 이력이 있으면 바로 제외할 수 없다.';
COMMENT ON TABLE "app"."receivable_receipts" IS '회수 입금과 정정 이력';
COMMENT ON COLUMN "app"."receivable_receipts"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."receivable_id" IS 'receivables 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."from_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."to_asset_id" IS 'assets 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."amount_cipher" IS '해당 상대에게서 받은 회수 입금액 암호문';
COMMENT ON COLUMN "app"."receivable_receipts"."reverses_id" IS '역처리 대상이 되는 같은 종류의 원본 이력 식별자';
COMMENT ON COLUMN "app"."receivable_receipts"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."receivable_receipts"."entry_kind" IS 'receipt: 양수 입금 / correction: 음수 감액 정정';
COMMENT ON TABLE "app"."asset_event_allocations" IS '자산 반영액의 거래별 배분';
COMMENT ON COLUMN "app"."asset_event_allocations"."id" IS '전역 식별자';
COMMENT ON COLUMN "app"."asset_event_allocations"."ledger_id" IS '소속 가계부';
COMMENT ON COLUMN "app"."asset_event_allocations"."asset_event_id" IS '실제 자산 변경 사건';
COMMENT ON COLUMN "app"."asset_event_allocations"."transition_id" IS '금융 작업 내 납부 상태 전이';
COMMENT ON COLUMN "app"."asset_event_allocations"."income_transition_id" IS '수입 상태 전이. 다른 두 출처와 배타';
COMMENT ON COLUMN "app"."asset_event_allocations"."receivable_receipt_id" IS '회수 입금 또는 정정. 다른 두 출처와 배타';
COMMENT ON COLUMN "app"."asset_event_allocations"."allocation_order" IS '납부 확정 시 저장한 거래 순서. 나머지가 같을 때 우선순위로 사용하며 이후 표시 순서 변경에 영향받지 않음';
COMMENT ON COLUMN "app"."asset_event_allocations"."amount_cipher" IS '해당 거래의 실제 자산 반영액 또는 반환액 암호문';
COMMENT ON COLUMN "app"."asset_event_allocations"."reverses_id" IS '역처리할 원배분. 같은 가계부·자산·거래 일치 검증';
COMMENT ON TABLE "app"."import_jobs" IS '거래 가져오기 작업';
COMMENT ON COLUMN "app"."import_jobs"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."import_jobs"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."import_jobs"."operation_id" IS 'operations 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."import_jobs"."import_kind" IS '가져온 자료의 처리 유형';
COMMENT ON COLUMN "app"."import_jobs"."card_id" IS 'cards 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."import_jobs"."status" IS '해당 레코드의 현재 생명주기 또는 처리 상태';
COMMENT ON COLUMN "app"."import_jobs"."result_cipher" IS '재조회 가능한 확정 작업 결과 암호문';
COMMENT ON COLUMN "app"."import_jobs"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON COLUMN "app"."import_jobs"."completed_at" IS '작업이나 할부 완료 시각';
COMMENT ON TABLE "app"."import_matches" IS '가져온 거래의 사용자 확인 연결';
COMMENT ON COLUMN "app"."import_matches"."id" IS '이 테이블 레코드의 전역 고유 식별자';
COMMENT ON COLUMN "app"."import_matches"."ledger_id" IS '소속 가계부 식별자';
COMMENT ON COLUMN "app"."import_matches"."import_job_id" IS 'import_jobs 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."import_matches"."expense_id" IS 'expenses 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."import_matches"."occurrence_id" IS 'expense_occurrences 테이블의 대상 레코드 식별자';
COMMENT ON COLUMN "app"."import_matches"."action" IS 'create: 신규 거래 등록 match: 기존 거래와 연결·대조 adjust: 기존 거래 보정';
COMMENT ON COLUMN "app"."import_matches"."source_metadata_cipher" IS '확정 거래에 필요한 최소 출처 정보 암호문';
COMMENT ON COLUMN "app"."import_matches"."created_at" IS '서버가 기록한 생성 시각';
COMMENT ON TABLE "app"."expense_adjustment_splits" IS '지출 보정의 분류별 배분';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."id" IS '전역 고유 식별자';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."ledger_id" IS '소속 가계부';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."adjustment_id" IS '대상 취소·환불 원작업';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."expense_split_id" IS '취소할 원래 분류별 배분';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."amount_cipher" IS '해당 분류에서 취소하는 할인 전 승인금액 암호문';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."discount_reversal_cipher" IS '사용자가 확인한 해당 분류의 카드사 할인 환원액 암호문. NULL은 미확인, 0원은 확인된 환원 없음';
COMMENT ON COLUMN "app"."expense_adjustment_splits"."created_at" IS '사용자 확인 및 기록 시각';
