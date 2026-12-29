-- Apply in novaumkm_notifications. One reservation per active UMKM and WIB month.
BEGIN;

CREATE TABLE IF NOT EXISTS novaumkm_notifications.reminder_delivery (
    umkm_id bigint NOT NULL CHECK (umkm_id BETWEEN 1 AND 4294967295),
    period_month date NOT NULL CHECK (isfinite(period_month) AND EXTRACT(DAY FROM period_month) = 1),
    state text NOT NULL DEFAULT 'delivery_uncertain' CHECK (state IN ('delivery_uncertain', 'sent')),
    gmail_message_id text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (umkm_id, period_month),
    CHECK ((state = 'delivery_uncertain' AND gmail_message_id IS NULL) OR
           (state = 'sent' AND gmail_message_id IS NOT NULL AND gmail_message_id ~ '^[A-Za-z0-9_-]{1,128}$'))
);

GRANT SELECT ON novaumkm_notifications.reminder_delivery TO novaumkm_ledger;
GRANT INSERT (umkm_id, period_month), UPDATE (state, gmail_message_id, updated_at)
    ON novaumkm_notifications.reminder_delivery TO novaumkm_ledger;

CREATE OR REPLACE FUNCTION novaumkm_notifications.reserve_reminder(p_umkm_id bigint, p_period_month date)
RETURNS boolean
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    WITH reserved AS (
        INSERT INTO novaumkm_notifications.reminder_delivery (umkm_id, period_month)
        VALUES (p_umkm_id, p_period_month)
        ON CONFLICT (umkm_id, period_month) DO NOTHING
        RETURNING umkm_id
    )
    SELECT EXISTS (SELECT 1 FROM reserved);
$$;

REVOKE ALL ON FUNCTION novaumkm_notifications.reserve_reminder(bigint, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION novaumkm_notifications.reserve_reminder(bigint, date) TO novaumkm_ledger;

COMMIT;
