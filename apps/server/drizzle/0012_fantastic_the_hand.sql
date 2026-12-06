CREATE TABLE "app"."ai_usage_operations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"status" text NOT NULL,
	"cost" bigint NOT NULL,
	"actor_member_id" uuid NOT NULL,
	"request_hash" "bytea" NOT NULL,
	"request_hash_key_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_operations_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "ai_usage_operations_idempotency_unique" UNIQUE("ledger_id","idempotency_key"),
	CONSTRAINT "ai_usage_operations_status_check" CHECK ("app"."ai_usage_operations"."status" IN ('pending', 'completed', 'failed', 'restored')),
	CONSTRAINT "ai_usage_operations_cost_check" CHECK ("app"."ai_usage_operations"."cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."billing_periods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"anchor_date" date NOT NULL,
	"next_anchor_date" date NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_periods_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "billing_periods_ledger_anchor_unique" UNIQUE("ledger_id","anchor_date"),
	CONSTRAINT "billing_periods_dates_check" CHECK ("app"."billing_periods"."next_anchor_date" > "app"."billing_periods"."anchor_date")
);
--> statement-breakpoint
CREATE TABLE "app"."credit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"grant_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"reverses_event_id" uuid,
	"ai_usage_operation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_events_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "credit_events_grant_operation_kind_unique" UNIQUE("grant_id","operation_id","kind"),
	CONSTRAINT "credit_events_kind_check" CHECK ("app"."credit_events"."kind" IN ('grant', 'debit', 'restore', 'expire', 'revoke')),
	CONSTRAINT "credit_events_amount_check" CHECK ("app"."credit_events"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."credit_grants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"granted" bigint NOT NULL,
	"remaining" bigint NOT NULL,
	"expires_at" timestamp with time zone,
	"payment_id" uuid,
	"subscription_period_start" timestamp with time zone,
	"source_kind" text NOT NULL,
	"issuance_key" uuid NOT NULL,
	"trial_use_id" uuid,
	"supersedes_grant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_grants_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "credit_grants_issuance_key_unique" UNIQUE("ledger_id","issuance_key"),
	CONSTRAINT "credit_grants_kind_check" CHECK ("app"."credit_grants"."kind" IN ('event', 'monthly', 'purchased')),
	CONSTRAINT "credit_grants_amount_check" CHECK ("app"."credit_grants"."granted" >= 0 AND "app"."credit_grants"."remaining" >= 0 AND "app"."credit_grants"."remaining" <= "app"."credit_grants"."granted"),
	CONSTRAINT "credit_grants_expiry_check" CHECK ("app"."credit_grants"."kind" <> 'purchased' OR "app"."credit_grants"."expires_at" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."free_credit_eligibility_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"ledger_id" uuid,
	"kind" text NOT NULL,
	"payment_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "free_credit_eligibility_kind_check" CHECK ("app"."free_credit_eligibility_events"."kind" IN ('issued', 'qualifying_payment'))
);
--> statement-breakpoint
CREATE TABLE "app"."invitation_delivery_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"candidate_token_hash" "bytea",
	"candidate_email_cipher" "bytea",
	"status" text NOT NULL,
	"provider_idempotency_key" uuid NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_delivery_attempts_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "invitation_delivery_attempts_provider_key_unique" UNIQUE("provider_idempotency_key"),
	CONSTRAINT "invitation_delivery_attempts_status_check" CHECK ("app"."invitation_delivery_attempts"."status" IN ('pending', 'uncertain', 'succeeded', 'failed', 'canceled'))
);
--> statement-breakpoint
CREATE TABLE "app"."ledger_notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"recipient_member_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "ledger_notifications_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "ledger_notifications_invitation_kind_unique" UNIQUE("invitation_id","kind"),
	CONSTRAINT "ledger_notifications_kind_check" CHECK ("app"."ledger_notifications"."kind" IN ('invitation_expired'))
);
--> statement-breakpoint
CREATE TABLE "app"."ledger_subscriptions" (
	"ledger_id" uuid PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"status" text NOT NULL,
	"anchor_day" smallint,
	"period_start" timestamp with time zone,
	"next_billing_date" date,
	"version" bigint DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_subscriptions_plan_check" CHECK ("app"."ledger_subscriptions"."plan" IN ('free', 'basic', 'plus')),
	CONSTRAINT "ledger_subscriptions_status_check" CHECK ("app"."ledger_subscriptions"."status" IN ('free', 'trial', 'paid')),
	CONSTRAINT "ledger_subscriptions_anchor_check" CHECK ("app"."ledger_subscriptions"."anchor_day" IS NULL OR "app"."ledger_subscriptions"."anchor_day" BETWEEN 1 AND 31),
	CONSTRAINT "ledger_subscriptions_version_check" CHECK ("app"."ledger_subscriptions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."payment_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"attempt_no" smallint NOT NULL,
	"status" text NOT NULL,
	"attempted_at" timestamp with time zone NOT NULL,
	"result_code" text,
	"payer_user_id" uuid,
	"payment_method_id" uuid,
	"provider_idempotency_key" uuid NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "payment_attempts_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "payment_attempts_number_unique" UNIQUE("payment_id","attempt_no"),
	CONSTRAINT "payment_attempts_provider_key_unique" UNIQUE("provider_idempotency_key"),
	CONSTRAINT "payment_attempts_status_check" CHECK ("app"."payment_attempts"."status" IN ('pending', 'uncertain', 'succeeded', 'failed')),
	CONSTRAINT "payment_attempts_number_check" CHECK ("app"."payment_attempts"."attempt_no" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."payment_methods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"reference_cipher" "bytea" NOT NULL,
	"status" text NOT NULL,
	"consented_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payment_methods_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "payment_methods_status_check" CHECK ("app"."payment_methods"."status" IN ('active', 'inactive'))
);
--> statement-breakpoint
CREATE TABLE "app"."payment_refunds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"credit_grant_id" uuid,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"amount_cipher" "bytea",
	"idempotency_key" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "payment_refunds_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "payment_refunds_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "payment_refunds_kind_check" CHECK ("app"."payment_refunds"."kind" IN ('subscription_cancel', 'credit_refund', 'review')),
	CONSTRAINT "payment_refunds_status_check" CHECK ("app"."payment_refunds"."status" IN ('requested', 'pending', 'uncertain', 'succeeded', 'failed', 'review'))
);
--> statement-breakpoint
CREATE TABLE "app"."payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"payer_user_id" uuid,
	"kind" text NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	"status" text NOT NULL,
	"provider_reference" text,
	"provider" text NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"billing_period_id" uuid,
	"previous_payment_id" uuid,
	"request_hash" "bytea" NOT NULL,
	"request_hash_key_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"succeeded_at" timestamp with time zone,
	CONSTRAINT "payments_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "payments_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "payments_kind_check" CHECK ("app"."payments"."kind" IN ('subscription', 'upgrade', 'credit_purchase')),
	CONSTRAINT "payments_status_check" CHECK ("app"."payments"."status" IN ('pending', 'succeeded', 'failed', 'canceled'))
);
--> statement-breakpoint
CREATE TABLE "app"."subscription_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"target_plan" text NOT NULL,
	"status" text NOT NULL,
	"retain_member_id" uuid,
	"effective_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_changes_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "subscription_changes_plan_check" CHECK ("app"."subscription_changes"."target_plan" IN ('basic', 'free')),
	CONSTRAINT "subscription_changes_status_check" CHECK ("app"."subscription_changes"."status" IN ('pending', 'applied', 'canceled'))
);
--> statement-breakpoint
CREATE TABLE "app"."trial_uses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid,
	"user_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "trial_uses_ledger_id_id_unique" UNIQUE("ledger_id","id")
);
--> statement-breakpoint
ALTER TABLE "app"."ai_usage_operations" ADD CONSTRAINT "ai_usage_operations_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ai_usage_operations" ADD CONSTRAINT "ai_usage_operations_ledger_actorMemberId_fk" FOREIGN KEY ("ledger_id","actor_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."billing_periods" ADD CONSTRAINT "billing_periods_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_events" ADD CONSTRAINT "credit_events_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_events" ADD CONSTRAINT "credit_events_ledger_grantId_fk" FOREIGN KEY ("ledger_id","grant_id") REFERENCES "app"."credit_grants"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_events" ADD CONSTRAINT "credit_events_ledger_aiUsageOperationId_fk" FOREIGN KEY ("ledger_id","ai_usage_operation_id") REFERENCES "app"."ai_usage_operations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_events" ADD CONSTRAINT "credit_events_reverses_fk" FOREIGN KEY ("ledger_id","reverses_event_id") REFERENCES "app"."credit_events"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_ledger_paymentId_fk" FOREIGN KEY ("ledger_id","payment_id") REFERENCES "app"."payments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_ledger_trialUseId_fk" FOREIGN KEY ("ledger_id","trial_use_id") REFERENCES "app"."trial_uses"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_supersedes_fk" FOREIGN KEY ("ledger_id","supersedes_grant_id") REFERENCES "app"."credit_grants"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."free_credit_eligibility_events" ADD CONSTRAINT "free_credit_eligibility_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."free_credit_eligibility_events" ADD CONSTRAINT "free_credit_eligibility_events_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."free_credit_eligibility_events" ADD CONSTRAINT "free_credit_eligibility_events_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "app"."payments"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."invitation_delivery_attempts" ADD CONSTRAINT "invitation_delivery_attempts_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."invitation_delivery_attempts" ADD CONSTRAINT "invitation_delivery_attempts_ledger_invitationId_fk" FOREIGN KEY ("ledger_id","invitation_id") REFERENCES "app"."ledger_invitations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_notifications" ADD CONSTRAINT "ledger_notifications_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_notifications" ADD CONSTRAINT "ledger_notifications_ledger_recipientMemberId_fk" FOREIGN KEY ("ledger_id","recipient_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_notifications" ADD CONSTRAINT "ledger_notifications_ledger_invitationId_fk" FOREIGN KEY ("ledger_id","invitation_id") REFERENCES "app"."ledger_invitations"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" ADD CONSTRAINT "ledger_subscriptions_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_attempts" ADD CONSTRAINT "payment_attempts_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_attempts" ADD CONSTRAINT "payment_attempts_payer_user_id_users_id_fk" FOREIGN KEY ("payer_user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_attempts" ADD CONSTRAINT "payment_attempts_ledger_paymentId_fk" FOREIGN KEY ("ledger_id","payment_id") REFERENCES "app"."payments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_attempts" ADD CONSTRAINT "payment_attempts_method_owner_fk" FOREIGN KEY ("payer_user_id","payment_method_id") REFERENCES "app"."payment_methods"("user_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_methods" ADD CONSTRAINT "payment_methods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_ledger_paymentId_fk" FOREIGN KEY ("ledger_id","payment_id") REFERENCES "app"."payments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_ledger_creditGrantId_fk" FOREIGN KEY ("ledger_id","credit_grant_id") REFERENCES "app"."credit_grants"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_payer_user_id_users_id_fk" FOREIGN KEY ("payer_user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_ledger_billingPeriodId_fk" FOREIGN KEY ("ledger_id","billing_period_id") REFERENCES "app"."billing_periods"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_previous_payment_fk" FOREIGN KEY ("ledger_id","previous_payment_id") REFERENCES "app"."payments"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."subscription_changes" ADD CONSTRAINT "subscription_changes_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."subscription_changes" ADD CONSTRAINT "subscription_changes_ledger_retainMemberId_fk" FOREIGN KEY ("ledger_id","retain_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."trial_uses" ADD CONSTRAINT "trial_uses_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."trial_uses" ADD CONSTRAINT "trial_uses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_grants_one_purchase" ON "app"."credit_grants" USING btree ("payment_id") WHERE "app"."credit_grants"."kind" = 'purchased' AND "app"."credit_grants"."payment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_grants_one_creation" ON "app"."credit_grants" USING btree ("ledger_id") WHERE "app"."credit_grants"."source_kind" = 'ledger_creation';--> statement-breakpoint
CREATE INDEX "credit_grants_kind_expiry_idx" ON "app"."credit_grants" USING btree ("ledger_id","kind","expires_at");--> statement-breakpoint
CREATE INDEX "free_credit_eligibility_user_time_idx" ON "app"."free_credit_eligibility_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "free_credit_eligibility_payment_unique" ON "app"."free_credit_eligibility_events" USING btree ("payment_id") WHERE "app"."free_credit_eligibility_events"."kind" = 'qualifying_payment' AND "app"."free_credit_eligibility_events"."payment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "free_credit_eligibility_issued_ledger_unique" ON "app"."free_credit_eligibility_events" USING btree ("ledger_id") WHERE "app"."free_credit_eligibility_events"."kind" = 'issued' AND "app"."free_credit_eligibility_events"."ledger_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_delivery_attempts_one_pending" ON "app"."invitation_delivery_attempts" USING btree ("invitation_id") WHERE "app"."invitation_delivery_attempts"."status" IN ('pending', 'uncertain');--> statement-breakpoint
CREATE INDEX "ledger_notifications_recipient_read_idx" ON "app"."ledger_notifications" USING btree ("ledger_id","recipient_member_id","read_at");--> statement-breakpoint
CREATE INDEX "payment_methods_user_status_idx" ON "app"."payment_methods" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_refunds_one_active" ON "app"."payment_refunds" USING btree ("payment_id") WHERE "app"."payment_refunds"."status" IN ('pending', 'uncertain');--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_reference_unique" ON "app"."payments" USING btree ("provider","provider_reference") WHERE "app"."payments"."provider_reference" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_period_kind_live_unique" ON "app"."payments" USING btree ("ledger_id","billing_period_id","kind") WHERE "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."status" IN ('pending', 'succeeded');--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_changes_one_pending" ON "app"."subscription_changes" USING btree ("ledger_id") WHERE "app"."subscription_changes"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "trial_uses_one_ledger" ON "app"."trial_uses" USING btree ("ledger_id") WHERE "app"."trial_uses"."ledger_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "trial_uses_one_user" ON "app"."trial_uses" USING btree ("user_id") WHERE "app"."trial_uses"."user_id" IS NOT NULL;
--> statement-breakpoint
COMMENT ON TABLE "app"."ai_usage_operations" IS 'AI 사용 차감과 실패 복구 작업';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."idempotency_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."cost" IS '예약 또는 확정 크레딧';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."actor_member_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."request_hash" IS '요청 HMAC';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."request_hash_key_version" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ai_usage_operations"."updated_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."billing_periods" IS '가계부 구독 결제 주기';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."anchor_date" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."next_anchor_date" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."started_at" IS '주기 시작 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."credit_events" IS '지급 묶음별 크레딧 변동';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."grant_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."operation_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."amount" IS '변동 수량';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."reverses_event_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."ai_usage_operation_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_events"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."credit_grants" IS '가계부별 이벤트·월간·충전 크레딧 지급 묶음';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."granted" IS '지급 수량';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."remaining" IS '잔여 수량';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."expires_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."payment_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."subscription_period_start" IS '해당 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."source_kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."issuance_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."trial_use_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."supersedes_grant_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."free_credit_eligibility_events" IS '계정별 무료 크레딧 지급 자격 이력';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."user_id" IS '소유 계정; 탈퇴 시 연결 해제';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."ledger_id" IS '대상 가계부; 삭제 시 연결 해제';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."payment_id" IS '대상 결제; 삭제 시 연결 해제';
--> statement-breakpoint
COMMENT ON COLUMN "app"."free_credit_eligibility_events"."occurred_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."invitation_delivery_attempts" IS '초대 발송 결과 및 임시 후보';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."invitation_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."candidate_token_hash" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."candidate_email_cipher" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."provider_idempotency_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."sent_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."invitation_delivery_attempts"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."ledger_notifications" IS '초대 만료 등 가계부 알림';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."recipient_member_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."invitation_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_notifications"."read_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."ledger_subscriptions" IS '가계부 현재 구독 상태';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."ledger_id" IS '대상 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."plan" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."anchor_day" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."period_start" IS '해당 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."next_billing_date" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."version" IS '동시성 제어 버전';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."updated_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."payment_attempts" IS '정기 결제 및 외부 결제 시도';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."payment_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."attempt_no" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."attempted_at" IS '시도 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."result_code" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."payer_user_id" IS '결제 책임 계정';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."payment_method_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."provider_idempotency_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_attempts"."resolved_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."payment_methods" IS '계정에 귀속된 결제수단';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."user_id" IS '결제수단 소유 계정';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."provider" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."reference_cipher" IS '결제수단 참조 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_methods"."consented_at" IS '정기 결제 동의 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."payment_refunds" IS '구독 취소 및 크레딧 팩 환불 요청';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."payment_id" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."credit_grant_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."amount_cipher" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."idempotency_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."requested_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."resolved_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."payments" IS '가계부 결제 원장';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."payer_user_id" IS '결제 당시 책임 계정';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."kind" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."amount_cipher" IS '실제 결제금액 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."provider_reference" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."provider" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."idempotency_key" IS '대상 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."billing_period_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."previous_payment_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."request_hash" IS '정규화 요청 HMAC';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."request_hash_key_version" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."succeeded_at" IS '해당 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."subscription_changes" IS '구독 하향 및 해지 예약';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."ledger_id" IS '소속 가계부';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."target_plan" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."status" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."retain_member_id" IS '연결 정보 또는 선택 값';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."effective_date" IS '상태 또는 구분';
--> statement-breakpoint
COMMENT ON COLUMN "app"."subscription_changes"."created_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON TABLE "app"."trial_uses" IS '베이직 무료 체험 사용 이력';
--> statement-breakpoint
COMMENT ON COLUMN "app"."trial_uses"."id" IS '고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."trial_uses"."ledger_id" IS '체험 가계부; 삭제 시 연결 해제';
--> statement-breakpoint
COMMENT ON COLUMN "app"."trial_uses"."user_id" IS '체험 사용 계정; 탈퇴 시 연결 해제';
--> statement-breakpoint
COMMENT ON COLUMN "app"."trial_uses"."started_at" IS '기록 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."trial_uses"."ended_at" IS '해당 시각';
