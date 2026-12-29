BEGIN;

ALTER TABLE novaumkm_notifications.delivery
    ADD COLUMN IF NOT EXISTS invitation_gmail_message_id text
    CHECK (invitation_gmail_message_id IS NULL OR
        (event_key LIKE 'invitation:%' AND state = 'sent' AND invitation_gmail_message_id ~ '^[A-Za-z0-9_-]{1,128}$'));

GRANT SELECT (invitation_gmail_message_id), UPDATE (invitation_gmail_message_id)
    ON novaumkm_notifications.delivery TO novaumkm_ledger;

COMMIT;
