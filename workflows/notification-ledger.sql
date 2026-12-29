-- Jalankan di database PostgreSQL khusus notifikasi pada tahap konfigurasi.
-- Gunakan akun pemeliharaan untuk membuat skema, lalu beri role n8n akses terbatas.
CREATE SCHEMA IF NOT EXISTS novaumkm_notifications;

CREATE TABLE IF NOT EXISTS novaumkm_notifications.delivery (
    event_key text PRIMARY KEY,
    state text NOT NULL DEFAULT 'claimed',
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT valid_delivery_state CHECK (state IN ('claimed', 'sent', 'delivery_uncertain')),
    CONSTRAINT valid_event_key CHECK (
        event_key ~ '^(welcome|invitation):[1-9][0-9]{0,15}$'
        OR event_key ~ '^(result|reminder):[1-9][0-9]{0,15}:[1-9][0-9]{0,15}$'
    )
);
