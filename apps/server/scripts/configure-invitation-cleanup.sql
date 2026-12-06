-- 만료된 초대의 식별 정보를 삭제하고 초대자에게 알림을 남긴다.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

SELECT cron.schedule(
  'miriondon-expire-invitation-email',
  '*/15 * * * *',
  $job$
  WITH expired AS (
    UPDATE app.ledger_invitations
    SET status = 'expired', email_cipher = NULL, token_hash = NULL, processed_at = now()
    WHERE status = 'pending' AND sent_at IS NOT NULL AND expires_at <= now()
    RETURNING id, ledger_id, created_by
  )
  INSERT INTO app.ledger_notifications (id, ledger_id, recipient_member_id, invitation_id, kind)
  SELECT gen_random_uuid(), ledger_id, created_by, id, 'invitation_expired' FROM expired
  ON CONFLICT (invitation_id, kind) DO NOTHING;
  $job$
);
