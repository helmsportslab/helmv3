-- STATUS: WRITTEN, NOT APPLIED. Written 2026-12-16 (slow-statement sweep,
-- Sentry JAVASCRIPT-NEXTJS-1GV, pg_stat_statements queryid
-- -4872906434165332750).
-- Apply from a clean main once merged and reviewed:
--   node scripts/db/apply.mjs
-- noqa: disable=LT05
--   supabase/migrations/20261216090300_helm_debug_db_table_snapshot_latest_prior.sql --apply
-- noqa: enable=LT05
-- No db:types needed (same signature, same jsonb shape). No deploy needed.
-- Risk: LOW. Replaces one service_role-only, read-only SECURITY DEFINER
-- function with the same signature, owner, grants and output.
--
-- ORDER: after 20260903191100_helm_debug_db_table_samples.sql. The live
-- body's md5(prosrc) is cac305ba9cfbab0aed17a0ff32a39792 on production and
-- staging (2026-12-16).
--
-- WHY: the hourly db-table-health cron's RPC took 681 ms mean, 2,582 ms max
-- over 949 calls (pg_stat_statements, production, 2026-12-16). Half of it is
-- the prior-sample lookup: DISTINCT ON (relation_name) ... ORDER BY
-- relation_name, sampled_at DESC reads and sorts every stored sample (a Seq
-- Scan of 29,240 rows, hash-joined to the 40 names, then sorted) to keep 40.
-- EXPLAIN ANALYZE on production of the old shape: 412 ms in all, about
-- 250 ms of it in that scan, join and sort.
--
-- WHAT: the newest sample per relation as a LATERAL ... ORDER BY sampled_at
-- DESC LIMIT 1, one short index probe per name. EXPLAIN ANALYZE on
-- production, same data: 179 ms in all, the 40 probes 0.6 ms and 144
-- buffers. The rest is pg_total_relation_size over the 353 public and
-- helm_debug tables, which the function exists to report and is unchanged.
-- Same keys, same rows: the newest sample per relation (ties on sampled_at
-- were arbitrary before and are arbitrary now).
--
-- WHO MAY CALL IT: unchanged (service_role only). CREATE OR REPLACE keeps
-- the ACL; the grants are restated anyway.
--
-- ROLLBACK: re-run the CREATE OR REPLACE of helm_debug_db_table_snapshot in
-- ROLLBACK: 20260903191100_helm_debug_db_table_samples.sql.
--
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'helm_debug_db_table_snapshot'
-- VERIFY: and p.prosrc like '%cross join lateral%'
-- VERIFY: and p.prosrc not like '%distinct on%';
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'helm_debug_db_table_snapshot'
-- VERIFY: and not has_function_privilege('anon', p.oid, 'EXECUTE')
-- VERIFY: and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
-- VERIFY: and has_function_privilege('service_role', p.oid, 'EXECUTE');

create or replace function public.helm_debug_db_table_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, helm_debug
as $$
declare
  v_current jsonb;
  v_prior jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_current
  from (
    select
      s.schemaname || '.' || s.relname as relation_name,
      coalesce(s.n_live_tup, 0) as n_live_tup,
      coalesce(s.n_dead_tup, 0) as n_dead_tup,
      s.last_autovacuum,
      s.last_autoanalyze,
      coalesce(s.seq_scan, 0) as seq_scan,
      coalesce(s.idx_scan, 0) as idx_scan,
      coalesce(s.n_tup_ins, 0) as n_tup_ins,
      coalesce(s.n_tup_upd, 0) as n_tup_upd,
      coalesce(s.n_tup_del, 0) as n_tup_del,
      pg_total_relation_size(s.relid) as total_bytes,
      pg_indexes_size(s.relid) as index_bytes
    from pg_stat_user_tables s
    where s.schemaname in ('public', 'helm_debug')
    order by pg_total_relation_size(s.relid) desc
    limit 40
  ) t;

  -- The newest stored sample for each of those relations: one index probe
  -- per name, not a sort of every sample (20261216090300).
  select coalesce(jsonb_object_agg(p.relation_name, to_jsonb(p) - 'relation_name' - 'sampled_at'), '{}'::jsonb)
  into v_prior
  from (
    select l.relation_name, l.sampled_at, l.n_dead_tup, l.seq_scan, l.idx_scan, l.n_tup_ins, l.n_tup_upd, l.n_tup_del
    from (
      select distinct jsonb_array_elements(v_current) ->> 'relation_name' as relation_name
    ) as c
    cross join lateral (
      select ts.relation_name, ts.sampled_at, ts.n_dead_tup, ts.seq_scan, ts.idx_scan, ts.n_tup_ins, ts.n_tup_upd, ts.n_tup_del
      from helm_debug.db_table_samples as ts
      where ts.relation_name = c.relation_name
      order by ts.sampled_at desc
      limit 1
    ) as l
  ) p;

  return jsonb_build_object('current', v_current, 'prior', v_prior);
end;
$$;

revoke execute on function public.helm_debug_db_table_snapshot()
from public, anon, authenticated;
grant execute on function public.helm_debug_db_table_snapshot()
to service_role;
