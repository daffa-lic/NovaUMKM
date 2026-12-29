-- Apply after evaluation-report.sql in novaumkm_notifications.
BEGIN;

ALTER TABLE novaumkm_notifications.evaluation_report
    ADD COLUMN IF NOT EXISTS gmail_message_id text
        CHECK (gmail_message_id IS NULL OR (state = 'sent' AND gmail_message_id ~ '^[A-Za-z0-9_-]{1,128}$'));

GRANT SELECT (gmail_message_id), UPDATE (gmail_message_id)
    ON novaumkm_notifications.evaluation_report TO novaumkm_ledger;

COMMIT;
