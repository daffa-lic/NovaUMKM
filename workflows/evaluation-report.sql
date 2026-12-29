-- Apply after evaluation-history.sql in novaumkm_notifications.
BEGIN;

CREATE TABLE IF NOT EXISTS novaumkm_notifications.evaluation_report (
    result_id bigint PRIMARY KEY REFERENCES novaumkm_notifications.evaluation_history(result_id),
    state text NOT NULL CHECK (state IN ('processing', 'ready', 'sending', 'sent', 'delivery_uncertain')),
    attempt integer NOT NULL CHECK (attempt > 0),
    lease_until timestamptz,
    report jsonb,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (state = 'processing' AND lease_until IS NOT NULL AND report IS NULL)
        OR (state <> 'processing' AND lease_until IS NULL AND report IS NOT NULL AND jsonb_typeof(report) = 'object')
    )
);

GRANT SELECT (umkm_name, period_name, ins, ov, ldi, weq, ops, ect)
    ON novaumkm_notifications.evaluation_history TO novaumkm_ledger;
GRANT SELECT (result_id, state, attempt, lease_until, report),
      INSERT (result_id, state, attempt, lease_until),
      UPDATE (state, attempt, lease_until, report, updated_at)
    ON novaumkm_notifications.evaluation_report TO novaumkm_ledger;

CREATE OR REPLACE FUNCTION novaumkm_notifications.reserve_evaluation_report(p_result_id bigint)
RETURNS TABLE (result_id bigint, report jsonb)
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    UPDATE novaumkm_notifications.evaluation_report AS job
    SET state = 'sending', updated_at = now()
    WHERE job.result_id = p_result_id AND job.state = 'ready'
    RETURNING job.result_id, job.report;
$$;

REVOKE ALL ON FUNCTION novaumkm_notifications.reserve_evaluation_report(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION novaumkm_notifications.reserve_evaluation_report(bigint) TO novaumkm_ledger;

COMMIT;
