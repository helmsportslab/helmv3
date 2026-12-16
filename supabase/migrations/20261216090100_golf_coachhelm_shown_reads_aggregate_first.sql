-- STATUS: WRITTEN, NOT APPLIED. Written 2026-12-16 (slow-statement sweep,
-- Sentry issue for pg_stat_statements queryid -6494640770659571229).
-- Apply from a clean main once merged and reviewed:
--   node scripts/db/apply.mjs
-- noqa: disable=LT05
--   supabase/migrations/20261216090100_golf_coachhelm_shown_reads_aggregate_first.sql --apply
-- noqa: enable=LT05
-- No db:types needed (same signature). No deploy needed.
-- Risk: LOW. Replaces one read-only SECURITY DEFINER function with the same
-- signature, owner, grants, comment, coach check and rows. No table, policy
-- or data change.
--
-- ORDER: after 20261115141500_golf_coachhelm_shown_reads_seen_only.sql
-- (applied 2026-11-16). The live body's md5(prosrc) is
-- 568e3962d029b2fde9d1b84927ee91ee on production and staging (2026-12-16).
--
-- WHY: the Track record's read (src/clubhouse/data/coachhelm-track-record.ts)
-- took 935 ms mean, 4.5 s max over 106 calls, and wrote 30,550 temp blocks
-- (pg_stat_statements, production, 2026-12-16). DISTINCT ON (insight_id)
-- ORDER BY insight_id, shown_at DESC sorts every exposure row of the team's
-- players with its rank_factors->>'ladder' carried along: 77,134 rows for
-- the largest team to keep 91, an external merge sort on disk (work_mem is
-- 3.5 MB). EXPLAIN ANALYZE on production, same parameters: 2,004 ms.
--
-- WHAT: find each read's newest exposure first (max(shown_at) per insight,
-- a 49 kB hash aggregate that never reads rank_factors), then read the ladder
-- off that one exposure (index golf_insight_exposure_player_idx on
-- player_id, shown_at). EXPLAIN ANALYZE on production, same parameters:
-- 80 ms, no temp. Old and new bodies, run as plain SELECTs over the three
-- largest teams since 2026-08-01, return the same 539 rows (EXCEPT both ways
-- empty). Ties on shown_at for one read were arbitrary before and are
-- arbitrary now (LIMIT 1), as DISTINCT ON was.
--
-- WHO MAY CALL IT: unchanged (an authenticated coach of p_team_id; anon and
-- public have no EXECUTE). CREATE OR REPLACE keeps the ACL; the grants are
-- restated anyway.
--
-- ROLLBACK: re-run the CREATE OR REPLACE in
-- ROLLBACK: 20261115141500_golf_coachhelm_shown_reads_seen_only.sql.
--
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'golf_coachhelm_shown_reads'
-- VERIFY: and p.prosrc like '%max(e.shown_at)%'
-- VERIFY: and p.prosrc like '%hub_signal%'
-- VERIFY: and p.prosrc like '%is_golf_team_coach%';
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY: where n.nspname = 'public'
-- VERIFY: and p.proname = 'golf_coachhelm_shown_reads'
-- VERIFY: and not has_function_privilege('anon', p.oid, 'EXECUTE')
-- VERIFY: and has_function_privilege('authenticated', p.oid, 'EXECUTE');

create or replace function public.golf_coachhelm_shown_reads(
    p_team_id uuid,
    p_since timestamptz
)
returns table (
    insight_id uuid,
    last_shown_at timestamptz,
    shown_ladder text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with latest as (
    select e.insight_id, max(e.shown_at) as last_shown_at
    from public.golf_insight_exposure as e
    join public.golf_team_members as gtm
      on gtm.player_id = e.player_id
     and gtm.team_id = p_team_id
     and gtm.status = 'active'::public.team_member_status
    where public.is_golf_team_coach(p_team_id)
      and e.shown_at >= p_since
      and e.insight_id is not null
      and (e.surface is null or e.surface not in ('hub_signal'))
    group by e.insight_id
  )
  select
    l.insight_id,
    l.last_shown_at,
    (
      select x.rank_factors ->> 'ladder'
      from public.golf_insight_exposure as x
      join public.golf_team_members as g
        on g.player_id = x.player_id
       and g.team_id = p_team_id
       and g.status = 'active'::public.team_member_status
      where x.insight_id = l.insight_id
        and x.shown_at = l.last_shown_at
        and (x.surface is null or x.surface not in ('hub_signal'))
      limit 1
    ) as shown_ladder
  from latest as l;
$function$;

comment on function public.golf_coachhelm_shown_reads(uuid, timestamptz) is
'CoachHelm Track record (Slice 6b, flag coachhelm_track_record_v1): one row '
'per read shown to the team since p_since, with its newest exposure time and '
'the ladder that exposure recorded. Leaves out hub_signal exposures, which '
'no screen drew (DF-P-04). Coaches of the team only; no rows for anyone else.';

revoke all on function public.golf_coachhelm_shown_reads(uuid, timestamptz)
from public, anon;
grant execute on function public.golf_coachhelm_shown_reads(uuid, timestamptz)
to authenticated, service_role;
