-- Run as a maintainer in novaumkm_notifications. No changes to delivery.
BEGIN;

CREATE TABLE IF NOT EXISTS novaumkm_notifications.evaluation_history (
    result_id bigint PRIMARY KEY CHECK (result_id > 0),
    umkm_name text NOT NULL CHECK (char_length(umkm_name) BETWEEN 1 AND 150),
    period_name text NOT NULL CHECK (char_length(period_name) BETWEEN 1 AND 120),
    score_on_5 numeric(3,2) NOT NULL CHECK (score_on_5 BETWEEN 0 AND 5),
    health_category text NOT NULL CHECK (health_category IN ('SANGAT BAIK', 'BAIK', 'CUKUP', 'PERLU PERHATIAN')),
    status text NOT NULL CHECK (status = 'published'),
    ins numeric(5,4) NOT NULL CHECK (ins BETWEEN 0 AND 1),
    ov  numeric(5,4) NOT NULL CHECK (ov  BETWEEN 0 AND 1),
    ldi numeric(5,4) NOT NULL CHECK (ldi BETWEEN 0 AND 1),
    weq numeric(5,4) NOT NULL CHECK (weq BETWEEN 0 AND 1),
    ops numeric(5,4) NOT NULL CHECK (ops BETWEEN 0 AND 1),
    ect numeric(5,4) NOT NULL CHECK (ect BETWEEN 0 AND 1),
    recorded_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT (result_id, umkm_name, period_name, score_on_5, health_category, status, ins, ov, ldi, weq, ops, ect),
      SELECT (result_id, score_on_5, health_category, status)
    ON novaumkm_notifications.evaluation_history TO novaumkm_ledger;

COMMIT;
