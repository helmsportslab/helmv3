-- pgTAP contract for 20261216090200_helm_debug_prune_index_bounded_cutoff.sql.
--
-- The prune reads clock_timestamp() once into v_now, so each DELETE's cutoff
-- is an index bound rather than a per-row volatile Filter. What must still
-- hold: rows older than each window are deleted, newer rows stay, the return
-- carries the same deleted_* and cutoff_* keys, and only service_role may
-- call it.
--
-- Plan: 3 structural + 6 behaviour = 9.

BEGIN;
\ir _helpers.sql

SELECT plan(9);

SELECT ok(
  (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'helm_debug_prune_observability') LIKE '%v_now timestamptz := clock_timestamp()%',
  'the prune reads clock_timestamp() once into v_now'
);
SELECT ok(
  (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'helm_debug_prune_observability') NOT LIKE '%< clock_timestamp()%',
  'no DELETE compares a column with clock_timestamp() directly'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.helm_debug_prune_observability(integer, integer, integer, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.helm_debug_prune_observability(integer, integer, integer, integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.helm_debug_prune_observability(integer, integer, integer, integer)', 'EXECUTE'),
  'service_role may execute it; anon and authenticated may not'
);

-- One sample on each side of the 30-day windows, in two of the pruned tables.
INSERT INTO helm_debug.db_table_samples
  (sampled_at, relation_name, n_live_tup, n_dead_tup, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_tup_del, total_bytes, index_bytes)
VALUES
  (now() - interval '40 days', 'pgtap.prune_old', 0, 0, 0, 0, 0, 0, 0, 0, 0),
  (now() - interval '1 day',   'pgtap.prune_new', 0, 0, 0, 0, 0, 0, 0, 0, 0);

INSERT INTO helm_debug.db_statement_samples
  (sampled_at, rank_kind, rank_position, queryid, safe_query_class, source_class, calls, rows, total_exec_ms, mean_exec_ms, max_exec_ms)
VALUES
  (now() - interval '40 days', 'mean', 1, 'pgtap-prune-old', 'pgtap', 'pgtap', 1, 1, 1, 1, 1),
  (now() - interval '1 day',   'mean', 1, 'pgtap-prune-new', 'pgtap', 'pgtap', 1, 1, 1, 1, 1);

CREATE TEMP TABLE _prune_result ON COMMIT DROP AS
  SELECT public.helm_debug_prune_observability() AS r;

SELECT is(
  (SELECT count(*)::int FROM helm_debug.db_table_samples WHERE relation_name = 'pgtap.prune_old'),
  0,
  'a table sample older than 30 days is deleted'
);
SELECT is(
  (SELECT count(*)::int FROM helm_debug.db_table_samples WHERE relation_name = 'pgtap.prune_new'),
  1,
  'a table sample from yesterday stays'
);
SELECT is(
  (SELECT count(*)::int FROM helm_debug.db_statement_samples WHERE queryid = 'pgtap-prune-old'),
  0,
  'a statement sample older than 30 days is deleted'
);
SELECT is(
  (SELECT count(*)::int FROM helm_debug.db_statement_samples WHERE queryid = 'pgtap-prune-new'),
  1,
  'a statement sample from yesterday stays'
);
SELECT ok(
  (SELECT (r ->> 'deleted_db_table_samples')::int >= 1 AND (r ->> 'deleted_db_statement_samples')::int >= 1 FROM _prune_result),
  'the return counts the deleted rows'
);
SELECT ok(
  (SELECT r ?& ARRAY[
      'cutoff_error_events', 'cutoff_health_samples', 'cutoff_stat_deltas', 'cutoff_prior_state',
      'cutoff_lock_incidents', 'cutoff_table_samples', 'cutoff_statement_samples', 'cutoff_analysis_samples',
      'deleted_db_error_events', 'deleted_db_health_samples', 'deleted_db_stat_deltas', 'deleted_db_stat_prior_state',
      'deleted_db_lock_incidents', 'deleted_db_table_samples', 'deleted_db_statement_samples',
      'deleted_db_statement_alert_state', 'deleted_db_analysis_samples'
    ] FROM _prune_result),
  'the return keeps every cutoff_* and deleted_* key the cron reads'
);

SELECT * FROM finish();
ROLLBACK;
