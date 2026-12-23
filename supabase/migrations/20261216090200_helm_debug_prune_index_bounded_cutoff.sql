-- STATUS: WRITTEN, NOT APPLIED. Written 2026-12-16 (slow-statement sweep,
-- Sentry JAVASCRIPT-NEXTJS-1GT, pg_stat_statements queryid
-- -7293405266525888955).
-- Apply from a clean main once merged and reviewed:
--   node scripts/db/apply.mjs
-- noqa: disable=LT05
--   supabase/migrations/20261216090200_helm_debug_prune_index_bounded_cutoff.sql --apply
-- noqa: enable=LT05
-- No db:types needed (same signature, same jsonb keys). No deploy needed.
-- Risk: LOW. Replaces one service_role-only SECURITY DEFINER function with
-- the same signature, owner, grants, tables, windows and return keys.
--
-- ORDER: after 20260906120200_helm_debug_observability_retention_v3.sql. The
-- live body's md5(prosrc) is faf876312a8df573c822b9a2bf71b21f on production
-- and staging (2026-12-16).
--
-- WHY: the daily db-observability-prune cron's RPC took 6,732 ms mean,
-- 8,585 ms max over 40 runs and read 342,609 blocks from disk
-- (pg_stat_statements, production, 2026-12-16). Every DELETE compared its
-- timestamp column with clock_timestamp() - interval. clock_timestamp() is
-- VOLATILE, so the planner cannot use it as an index bound: it walks the
-- whole sampled_at index and tests each row as a Filter. EXPLAIN ANALYZE on
-- production of the same five predicates as SELECT count(*): 2,507 ms,
-- 143,950 rows removed by filter on db_statement_samples alone, 61,961 heap
-- fetches across the five. With a stable cutoff (now() - interval) the same
-- five are Index Cond range scans: 2.2 ms, 268 buffers, all hits.
--
-- WHAT: read clock_timestamp() once into v_now at the top and compare with
-- v_now - make_interval(...). A plpgsql variable is a query parameter, so the
-- cutoff becomes an index bound. The cutoffs move by the few milliseconds the
-- function runs, which nothing reads at that precision; the returned
-- cutoff_* keys now report the exact cutoff each DELETE used.
--
-- WHO MAY CALL IT: unchanged (service_role only; public, anon and
-- authenticated have no EXECUTE). CREATE OR REPLACE keeps the ACL; the grants
-- are restated anyway.
--
-- ROLLBACK: re-run the CREATE OR REPLACE in
-- ROLLBACK: 20260906120200_helm_debug_observability_retention_v3.sql.
--
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'helm_debug_prune_observability'
-- VERIFY: and p.prosrc like '%v_now timestamptz := clock_timestamp()%'
-- VERIFY: and p.prosrc not like '%< clock_timestamp()%';
-- VERIFY: select 1 from (select count(*) as c from pg_proc p
-- VERIFY: join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'helm_debug_prune_observability') s where s.c = 1;
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'helm_debug_prune_observability'
-- VERIFY: and not has_function_privilege('anon', p.oid, 'EXECUTE')
-- VERIFY: and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
-- VERIFY: and has_function_privilege('service_role', p.oid, 'EXECUTE');

create or replace function public.helm_debug_prune_observability(
    p_error_events_retention_days integer default 30,
    p_health_samples_retention_days integer default 30,
    p_stat_deltas_retention_days integer default 14,
    p_prior_state_retention_days integer default 14
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, helm_debug
as $$
declare
  -- Read once: clock_timestamp() inside a WHERE clause is volatile and turns
  -- every DELETE below into a full index walk (20261216090200).
  v_now timestamptz := clock_timestamp();
  v_error_events_days integer := greatest(1, least(coalesce(p_error_events_retention_days, 30), 3650));
  v_health_days integer := greatest(1, least(coalesce(p_health_samples_retention_days, 30), 3650));
  v_stat_days integer := greatest(1, least(coalesce(p_stat_deltas_retention_days, 14), 3650));
  v_prior_days integer := greatest(1, least(coalesce(p_prior_state_retention_days, 14), 3650));
  v_lock_incidents_days constant integer := 30;
  v_table_samples_days constant integer := 30;
  -- Fixed internal constants for the two Database Tab (D5) tables — NOT new
  -- parameters, same reasoning as v2's two constants above.
  v_statement_samples_days constant integer := 30;
  v_analysis_samples_days constant integer := 30;
  v_deleted_error_events bigint := 0;
  v_deleted_health_samples bigint := 0;
  v_deleted_stat_deltas bigint := 0;
  v_deleted_prior_state bigint := 0;
  v_deleted_lock_incidents bigint := 0;
  v_deleted_table_samples bigint := 0;
  v_deleted_statement_samples bigint := 0;
  v_deleted_statement_alert_state bigint := 0;
  v_deleted_analysis_samples bigint := 0;
begin
  with deleted as (
    delete from helm_debug.db_error_events
    where occurred_at < v_now - make_interval(days => v_error_events_days)
    returning 1
  )
  select count(*) into v_deleted_error_events from deleted;

  with deleted as (
    delete from helm_debug.db_health_samples
    where sampled_at < v_now - make_interval(days => v_health_days)
    returning 1
  )
  select count(*) into v_deleted_health_samples from deleted;

  with deleted as (
    delete from helm_debug.db_stat_deltas
    where sampled_at < v_now - make_interval(days => v_stat_days)
    returning 1
  )
  select count(*) into v_deleted_stat_deltas from deleted;

  with deleted as (
    delete from helm_debug.db_stat_prior_state
    where last_seen_at < v_now - make_interval(days => v_prior_days)
    returning 1
  )
  select count(*) into v_deleted_prior_state from deleted;

  with deleted as (
    delete from helm_debug.db_lock_incidents
    where detected_at < v_now - make_interval(days => v_lock_incidents_days)
    returning 1
  )
  select count(*) into v_deleted_lock_incidents from deleted;

  with deleted as (
    delete from helm_debug.db_table_samples
    where sampled_at < v_now - make_interval(days => v_table_samples_days)
    returning 1
  )
  select count(*) into v_deleted_table_samples from deleted;

  with deleted as (
    delete from helm_debug.db_statement_samples
    where sampled_at < v_now - make_interval(days => v_statement_samples_days)
    returning 1
  )
  select count(*) into v_deleted_statement_samples from deleted;

  with deleted as (
    delete from helm_debug.db_statement_alert_state
    where last_paged_at < v_now - make_interval(days => v_statement_samples_days)
    returning 1
  )
  select count(*) into v_deleted_statement_alert_state from deleted;

  with deleted as (
    delete from helm_debug.db_analysis_samples
    where sampled_at < v_now - make_interval(days => v_analysis_samples_days)
    returning 1
  )
  select count(*) into v_deleted_analysis_samples from deleted;

  return jsonb_build_object(
    'cutoff_error_events', v_now - make_interval(days => v_error_events_days),
    'cutoff_health_samples', v_now - make_interval(days => v_health_days),
    'cutoff_stat_deltas', v_now - make_interval(days => v_stat_days),
    'cutoff_prior_state', v_now - make_interval(days => v_prior_days),
    'cutoff_lock_incidents', v_now - make_interval(days => v_lock_incidents_days),
    'cutoff_table_samples', v_now - make_interval(days => v_table_samples_days),
    'cutoff_statement_samples', v_now - make_interval(days => v_statement_samples_days),
    'cutoff_analysis_samples', v_now - make_interval(days => v_analysis_samples_days),
    'deleted_db_error_events', v_deleted_error_events,
    'deleted_db_health_samples', v_deleted_health_samples,
    'deleted_db_stat_deltas', v_deleted_stat_deltas,
    'deleted_db_stat_prior_state', v_deleted_prior_state,
    'deleted_db_lock_incidents', v_deleted_lock_incidents,
    'deleted_db_table_samples', v_deleted_table_samples,
    'deleted_db_statement_samples', v_deleted_statement_samples,
    'deleted_db_statement_alert_state', v_deleted_statement_alert_state,
    'deleted_db_analysis_samples', v_deleted_analysis_samples
  );
end;
$$;

revoke execute on function public.helm_debug_prune_observability(
    integer, integer, integer, integer
)
from public, anon, authenticated;
grant execute on function public.helm_debug_prune_observability(
    integer, integer, integer, integer
)
to service_role;
