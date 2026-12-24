-- pgTAP contract for 20261216090300_helm_debug_db_table_snapshot_latest_prior.sql.
--
-- The prior-sample lookup is now a LATERAL newest-row probe per relation in
-- place of DISTINCT ON over every stored sample. What must still hold: prior
-- carries, for each current relation that has samples, its NEWEST sample's
-- counters under the same six keys (no relation_name, no sampled_at); only
-- service_role may call it.
--
-- Plan: 2 structural + 4 behaviour = 6.

BEGIN;
\ir _helpers.sql

SELECT plan(6);

SELECT ok(
  (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'helm_debug_db_table_snapshot') LIKE '%cross join lateral%'
  AND (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'helm_debug_db_table_snapshot') NOT LIKE '%distinct on%',
  'the prior lookup is a per-relation LATERAL probe, not DISTINCT ON over every sample'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.helm_debug_db_table_snapshot()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.helm_debug_db_table_snapshot()', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.helm_debug_db_table_snapshot()', 'EXECUTE'),
  'service_role may execute it; anon and authenticated may not'
);

-- For every relation the snapshot reports now, an older sample (n_dead_tup 1)
-- and a newer one (n_dead_tup 2). Dated ahead of now so they are the newest
-- rows whatever the table already holds.
CREATE TEMP TABLE _current ON COMMIT DROP AS
  SELECT jsonb_array_elements(public.helm_debug_db_table_snapshot() -> 'current') ->> 'relation_name' AS relation_name;

INSERT INTO helm_debug.db_table_samples
  (sampled_at, relation_name, n_live_tup, n_dead_tup, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_tup_del, total_bytes, index_bytes)
SELECT now() + v.ahead, c.relation_name, 0, v.dead, 10, 20, 30, 40, 50, 0, 0
FROM _current c
CROSS JOIN (VALUES (interval '1 hour', 1), (interval '2 hours', 2)) AS v(ahead, dead);

CREATE TEMP TABLE _snap ON COMMIT DROP AS
  SELECT public.helm_debug_db_table_snapshot() AS s;

SELECT cmp_ok(
  (SELECT count(*)::int FROM _snap, jsonb_object_keys(s -> 'prior')),
  '>',
  0,
  'prior has an entry for the sampled relations'
);
SELECT ok(
  (SELECT bool_and((e.value ->> 'n_dead_tup')::int = 2) FROM _snap, jsonb_each(s -> 'prior') AS e),
  'each entry is the newest sample (n_dead_tup 2), not the older one'
);
SELECT ok(
  (SELECT bool_and(e.key IN (SELECT relation_name FROM _current)) FROM _snap, jsonb_each(s -> 'prior') AS e),
  'prior holds only relations the snapshot reported'
);
SELECT ok(
  (SELECT bool_and(
      (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(e.value) AS k)
      = ARRAY['idx_scan', 'n_dead_tup', 'n_tup_del', 'n_tup_ins', 'n_tup_upd', 'seq_scan'])
   FROM _snap, jsonb_each(s -> 'prior') AS e),
  'each entry carries the same six counters, without relation_name or sampled_at'
);

SELECT * FROM finish();
ROLLBACK;
