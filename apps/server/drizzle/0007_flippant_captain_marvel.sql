ALTER TABLE "app"."ledger_invitations" ALTER COLUMN "expires_at" DROP NOT NULL;--> statement-breakpoint
UPDATE "app"."ledger_invitations" SET "expires_at" = CASE WHEN "sent_at" IS NULL THEN NULL ELSE "sent_at" + interval '7 days' END WHERE "status" = 'pending';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."expires_at" IS '메일 발송 시각부터 7일 후 만료 시각, 발송 전에는 NULL';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."sent_at" IS 'SMTP 발송 요청 시각, 발송 성공 시 기록';
