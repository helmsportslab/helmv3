-- Two golf_shots reads for the Clubhouse stats loaders, one call each.
--
-- WHY
-- ---
-- Sentry JAVASCRIPT-NEXTJS-17K (GET /golf/dashboard/stats, trace 2fcfa616):
-- seven golf_shots reads for one page. `loadMeasuredRounds` and `loadPutts`
-- (src/clubhouse/data/stats-common.ts) each read raw shot rows through
-- PostgREST and page past its 1,000-row cap (three pages each); the app then
-- reduced the rows itself. These functions return what the app reduces to,
-- as one jsonb value (a scalar, so PostgREST's row cap never applies and
-- nothing pages).
--
-- 1. golf_round_tracked_holes(p_round_ids uuid[]) -> jsonb
--    [{ "round_id", "first", "any" }, ...] for every asked round with at
--    least one usable shot. A usable shot is the app's (and
--    recalculate_round_strokes_gained's) filter: shot_type and lie_before
--    set, distance_to_hole_before > 0, and the shot has an end
--    (distance_to_hole_after set, putt_made true, or result holed/hole).
--    `first` counts distinct holes whose shot 1 is usable (the app's first,
--    narrow pass), `any` distinct holes with any usable shot (its second
--    pass). The app keeps its own coverage floor and picks `first` for a
--    round the first pass settled and `any` otherwise, exactly as the two
--    passes did.
--
-- 2. golf_round_putts(p_round_ids uuid[]) -> jsonb
--    [[round_id, putt_distance_feet, putt_made], ...] ordered by shot id, for
--    every shot with a putt distance of 0 to 120 feet and a putt result: the
--    rows `loadPutts` kept, in the order it read them. Per putt and not
--    per band because the band's Tour rate is a mean over each putt's own
--    distance (`puttBandTourRate`) and callers filter by round.
--
-- SECURITY: SECURITY INVOKER, so golf_shots RLS decides what a caller sees,
-- exactly as the table reads it replaces did; search_path ''; STABLE (reads
-- only). EXECUTE revoked from public and anon, granted to authenticated (the
-- loaders run on the signed-in user's client).
--
-- Reads use idx_golf_shots_round_id_covering (round_id, hole_number,
-- shot_number INCLUDE the shot columns), as the table reads did.
--
-- ROLLBACK: drop function public.golf_round_tracked_holes(uuid[]);
--           drop function public.golf_round_putts(uuid[]);
-- (the app falls back to the paged table reads when either is missing).

create or replace function public.golf_round_tracked_holes(
    p_round_ids uuid[]
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('round_id', t.round_id, 'first', t.first_holes, 'any', t.any_holes)
      order by t.round_id
    ),
    '[]'::jsonb
  )
  from (
    select
      s.round_id,
      count(distinct s.hole_number) filter (where s.shot_number = 1)::integer as first_holes,
      count(distinct s.hole_number)::integer as any_holes
    from public.golf_shots s
    where s.round_id = any(p_round_ids)
      and s.shot_type is not null
      and s.lie_before is not null
      and s.distance_to_hole_before > 0
      and (
        s.distance_to_hole_after is not null
        or s.putt_made = true
        or s.result in ('holed', 'hole')
      )
    group by s.round_id
  ) t;
$$;

comment on function public.golf_round_tracked_holes(uuid[]) is
'Per round: distinct holes with a usable first shot and with any usable shot '
'(the Clubhouse measured-rounds read). '
'SECURITY INVOKER: golf_shots RLS applies.';

create or replace function public.golf_round_putts(
    p_round_ids uuid[]
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(s.round_id, s.putt_distance_feet, s.putt_made)
      order by s.id
    ),
    '[]'::jsonb
  )
  from public.golf_shots s
  where s.round_id = any(p_round_ids)
    and s.putt_made is not null
    and s.putt_distance_feet >= 0
    and s.putt_distance_feet <= 120;
$$;

comment on function public.golf_round_putts(uuid[]) is
'Every putt with a 0-120 ft distance and a result on the given rounds, as '
'[round_id, feet, made] ordered by shot id (the Clubhouse putt-band read). '
'SECURITY INVOKER: golf_shots RLS applies.';

revoke execute on function public.golf_round_tracked_holes(uuid[]) from public;
revoke execute on function public.golf_round_tracked_holes(uuid[]) from anon;
grant execute on function public.golf_round_tracked_holes(
    uuid[]
) to authenticated;

revoke execute on function public.golf_round_putts(uuid[]) from public;
revoke execute on function public.golf_round_putts(uuid[]) from anon;
grant execute on function public.golf_round_putts(uuid[]) to authenticated;

-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY:  where n.nspname = 'public' and p.proname = 'golf_round_tracked_holes' -- noqa: LT05
-- VERIFY:    and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE') -- noqa: LT05
-- VERIFY:    and not has_function_privilege('anon', p.oid, 'EXECUTE');
-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY:  where n.nspname = 'public' and p.proname = 'golf_round_putts'
-- VERIFY:    and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE') -- noqa: LT05
-- VERIFY:    and not has_function_privilege('anon', p.oid, 'EXECUTE');
