-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 23 Dec 2026 for the Rounds fixes (RND-C18): a player who spots a
--   missed penalty after posting a round can change nothing but the round
--   type. Not run on staging or live: only on a throwaway local copy built
--   from supabase/schemas, with
--   supabase/tests/rls/golf_round_corrections.sql.
--
-- Why: a completed round refuses every shot change, so nobody can alter a
--   qualifier score after the fact. That is right for a qualifier and wrong
--   for a practice round, and in both cases there was no way to ask.
--
-- What:
--   golf_round_corrections: one row per corrected hole, with the hole and its
--     shots as they were and as they should be, and the score either side.
--   request_golf_round_correction(round, hole, after, seen shots, seen
--     corrections): the round's own player. The last two say which shot rows
--     and how many corrections of the hole the player was shown. When either
--     has changed since, the request is refused (hole_changed), so a second
--     device with an old screen can't put an older hole over a newer one.
--     A practice round changes at once. A round of a team that is a qualifier
--     or tournament round by its type, its qualifier or its link to a
--     tournament round waits for a coach and its score does not move. A second
--     request for the same hole replaces the one that is waiting. A hole
--     posted with fewer shots than strokes is refused until the missing ones
--     are on it, because its score is counted from the shots afterwards.
--   Which team: the qualifier's, else the linked tournament's, else the
--     round's own (golf_round_counting_team). Some rounds carry no team and
--     still count in a team's event, so the round's own team never decides
--     whether to wait. The correction keeps the team that was asked.
--   No team anywhere, chosen on purpose: the change is made at once, whatever
--     the round's type. No team's results count it and nobody could answer.
--     Counting it in an event afterwards needs a coach, as below.
--   decide_golf_round_correction(correction, yes): a coach of the team that
--     was asked says yes or no; the player can take their own waiting request
--     back. A yes is refused when the hole has changed since it was asked, or
--     when the round now counts for a team that coach does not staff.
--   Either way the hole's shots are replaced, the hole's figures follow them,
--     and the round's totals, strokes gained and stats are worked out again.
--     What the player wrote on a shot stays on that shot. Words on a shot the
--     correction takes away move to the hole's last shot.
--   guard_golf_corrected_round_type and guard_golf_corrected_round_link: a
--     round a player corrected on their own cannot then be turned into a
--     team's qualifier or tournament round, or linked to a tournament round,
--     except by a coach of that team.
--
-- RLS:
--   SELECT: the round's player and the coaches of the team that was asked.
--   No INSERT, UPDATE or DELETE for signed-in accounts: the two functions
--   write. anon holds nothing.
--   No existing policy or grant changes.
--
-- Account deletion: the table points at golf_players, so
--   helm_private.golf_player_unlink_rules() is written again here with one
--   more row: the corrections of a player who deletes their account are
--   deleted. The rounds they corrected stay as corrected.
--
-- Order: after 20261223043000, which creates that function.
--
-- Demo: the table has team_id, so it carries
--   helm_private.golf_demo_write_guard().
--
-- Risk: MEDIUM. The functions rewrite one hole of a completed round under the
--   same transaction-local mark the round submit uses. One new trigger on
--   golf_rounds, on round_type and qualifier_id only, and one on
--   golf_tournament_player_rounds, on inserts and round_id only. The foreign
--   keys and the triggers take brief locks on those tables and golf_players
--   (lock_timeout 3s).
--
-- Code: src/lib/golf/round-correction/ (shapes and reads),
--   src/app/golf/actions/round-correction.ts (write). Everything runs WITHOUT
--   this migration: a missing table reads as no corrections and the player is
--   not offered Correct this hole.
--
-- ROLLBACK:
-- supabase/rollbacks/20261223170000_golf_round_corrections.rollback.sql
--   (drops the triggers, functions and table. Corrected scores stay corrected;
--   the record of what they were goes with the table).
--
-- VERIFY: select 1 where to_regclass('public.golf_round_corrections') is not null;
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid = 'public.golf_round_corrections'::regclass);
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_round_corrections') = 1;
-- VERIFY: select 1 where not has_table_privilege('anon', 'public.golf_round_corrections', 'SELECT');
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_round_corrections', 'INSERT, UPDATE, DELETE');
-- VERIFY: select 1 where not has_function_privilege('anon', 'public.request_golf_round_correction(uuid, integer, jsonb, uuid[], integer)', 'EXECUTE');
-- VERIFY: select 1 where not has_function_privilege('anon', 'public.decide_golf_round_correction(uuid, boolean)', 'EXECUTE');
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'helm_private.apply_golf_round_correction(uuid, integer, jsonb)', 'EXECUTE');
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_rounds'::regclass and tgname = 'guard_golf_corrected_round_type' and not tgisinternal;
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_tournament_player_rounds'::regclass and tgname = 'guard_golf_corrected_round_link' and not tgisinternal;
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'helm_private.golf_round_counting_team(uuid)', 'EXECUTE');
-- VERIFY: select 1 from helm_private.golf_player_unlink_rules() where table_name = 'golf_round_corrections' and action = 'delete';

set local lock_timeout = '3s';

create table if not exists public.golf_round_corrections (
    id uuid primary key default gen_random_uuid(),
    round_id uuid not null references public.golf_rounds (
        id
    ) on delete cascade,
    player_id uuid not null references public.golf_players (
        id
    ) on delete cascade,
    team_id uuid references public.golf_teams (id) on delete set null,
    -- The three below are a hole number and two scores, held small by their checks.
    -- squawk-ignore prefer-bigint-over-int
    hole_number integer not null check (hole_number between 1 and 18),
    status text not null check (
        status in ('applied', 'waiting', 'declined', 'withdrawn')
    ),
    -- {hole, shots, putt_details, approach_details}, as the round submit sends.
    before jsonb not null,
    after jsonb not null,
    -- squawk-ignore prefer-bigint-over-int
    score_before integer not null check (score_before between 1 and 30),
    -- squawk-ignore prefer-bigint-over-int
    score_after integer not null check (score_after between 1 and 20),
    -- Whether a coach had to answer. decided_by empties when that coach deletes
    -- their account, so it cannot tell a coach's yes from the player's own word.
    needs_coach boolean not null,
    requested_by uuid references auth.users (id) on delete set null,
    decided_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    decided_at timestamptz
);

comment on table public.golf_round_corrections is
'Corrections to one hole of a posted round: the hole before and after, who '
'asked and who decided. Written only by request_golf_round_correction and '
'decide_golf_round_correction.';

create unique index if not exists golf_round_corrections_one_waiting_idx
on public.golf_round_corrections (round_id, hole_number)
where status = 'waiting';
create index if not exists golf_round_corrections_round_idx
on public.golf_round_corrections (round_id, created_at desc);
create index if not exists golf_round_corrections_team_waiting_idx
on public.golf_round_corrections (team_id, created_at desc)
where status = 'waiting';
create index if not exists golf_round_corrections_player_idx
on public.golf_round_corrections (player_id);
create index if not exists golf_round_corrections_requested_by_idx
on public.golf_round_corrections (requested_by);
create index if not exists golf_round_corrections_decided_by_idx
on public.golf_round_corrections (decided_by);

alter table public.golf_round_corrections enable row level security;

drop policy if exists golf_round_corrections_select
on public.golf_round_corrections;
create policy golf_round_corrections_select
on public.golf_round_corrections
for select to authenticated
using (
    exists (
        select 1
        from public.golf_players as p
        where
            p.id = golf_round_corrections.player_id
            and p.user_id = (select auth.uid())
    )
    or (team_id is not null and public.is_golf_team_coach(team_id))
);

revoke all on public.golf_round_corrections from anon;
revoke all on public.golf_round_corrections from authenticated;
grant select on public.golf_round_corrections to authenticated;
grant all on public.golf_round_corrections to service_role;

drop trigger if exists golf_demo_write_guard on public.golf_round_corrections;
create trigger golf_demo_write_guard
before insert or update or delete on public.golf_round_corrections
for each row execute function helm_private.golf_demo_write_guard();

-- One hole of a round as the correction stores it. Null when the hole is not
-- on the round or has no shots.
create or replace function helm_private.golf_hole_snapshot(
    p_round_id uuid, p_hole_number integer
) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'hole', jsonb_build_object(
      'hole_number', h.hole_number, 'par', h.par, 'yardage', h.yardage,
      'score', h.score, 'putts', h.putts, 'fairway_hit', h.fairway_hit,
      'gir', h.gir, 'penalty_strokes', h.penalty_strokes,
      'up_and_down', h.up_and_down, 'sand_save', h.sand_save
    ),
    'shots', s.shots,
    'putt_details', coalesce(s.putts, '[]'::jsonb),
    'approach_details', coalesce(s.approaches, '[]'::jsonb)
  )
  from public.golf_holes as h
  cross join lateral (
    select
      jsonb_agg(jsonb_build_object(
        'shot_number', g.shot_number, 'shot_type', g.shot_type,
        'club_type', g.club_type, 'lie_before', g.lie_before,
        'lie_after', g.lie_after,
        'distance_to_hole_before', g.distance_to_hole_before,
        'distance_unit_before', g.distance_unit_before, 'result', g.result,
        'distance_to_hole_after', g.distance_to_hole_after,
        'distance_unit_after', g.distance_unit_after,
        'shot_distance', g.shot_distance, 'miss_direction', g.miss_direction,
        'putt_break', g.putt_break, 'putt_slope', g.putt_slope,
        'putt_distance_feet', g.putt_distance_feet, 'putt_made', g.putt_made,
        'is_penalty', g.is_penalty, 'penalty_type', g.penalty_type,
        'lie_after_recovery', g.lie_after_recovery
      ) order by g.shot_number) as shots,
      jsonb_agg(jsonb_build_object(
        'hole_number', h.hole_number, 'shot_number', g.shot_number,
        'miss_tags', to_jsonb(coalesce(d.miss_tags, '{}'::text[])),
        'break_direction', d.break_direction,
        'estimated_break_inches', d.estimated_break_inches,
        'distance_feet', d.distance_feet, 'made', d.made
      ) order by g.shot_number) filter (where d.shot_id is not null) as putts,
      jsonb_agg(jsonb_build_object(
        'hole_number', h.hole_number, 'shot_number', g.shot_number,
        'miss_direction', a.miss_direction, 'lie_type', a.lie_type,
        'distance_from_green_yards', a.distance_from_green_yards
      ) order by g.shot_number) filter (where a.shot_id is not null)
        as approaches
    from public.golf_shots as g
    left join public.putt_details as d on d.shot_id = g.id
    left join public.approach_miss_details as a on a.shot_id = g.id
    where g.round_id = h.round_id and g.hole_number = h.hole_number
  ) as s
  where h.round_id = p_round_id
    and h.hole_number = p_hole_number
    and s.shots is not null
$$;

alter function helm_private.golf_hole_snapshot(uuid, integer)
owner to postgres;
revoke all on function helm_private.golf_hole_snapshot(uuid, integer)
from public, anon, authenticated;

-- Replace one hole's shots, then everything counted from them. The caller has
-- locked the round and checked who is asking.
create or replace function helm_private.apply_golf_round_correction(
    p_round_id uuid, p_hole_number integer, p_after jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_hole_id uuid;
  v_shots_before jsonb;
BEGIN
  SELECT h.id INTO STRICT v_hole_id
  FROM public.golf_holes AS h
  WHERE h.round_id = p_round_id AND h.hole_number = p_hole_number;

  -- Kept for the words written on each shot, which p_after does not carry.
  SELECT jsonb_agg(to_jsonb(s)) INTO v_shots_before
  FROM public.golf_shots AS s
  WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number;

  -- Transaction-local, as submit_round_atomic sets it: the guards on a
  -- completed round's rows let postgres through under this mark only.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  -- The totals are written once, after the hole is whole again.
  PERFORM set_config('helm.defer_round_totals', 'on', true);

  -- Putt and approach details go with their shot (ON DELETE CASCADE).
  DELETE FROM public.golf_shots AS s
  WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number;

  INSERT INTO public.golf_shots (
    round_id, hole_id, hole_number, shot_number,
    shot_type, club_type, lie_before, lie_after, lie_after_recovery,
    distance_to_hole_before, distance_unit_before,
    result, distance_to_hole_after, distance_unit_after,
    shot_distance, miss_direction,
    putt_break, putt_slope, putt_distance_feet, putt_made,
    is_penalty, penalty_type
  )
  SELECT
    p_round_id, v_hole_id, p_hole_number, (s.shot ->> 'shot_number')::integer,
    s.shot ->> 'shot_type', s.shot ->> 'club_type',
    s.shot ->> 'lie_before', s.shot ->> 'lie_after',
    (s.shot ->> 'lie_after_recovery')::boolean,
    (s.shot ->> 'distance_to_hole_before')::numeric,
    s.shot ->> 'distance_unit_before',
    s.shot ->> 'result',
    (s.shot ->> 'distance_to_hole_after')::numeric,
    s.shot ->> 'distance_unit_after',
    (s.shot ->> 'shot_distance')::numeric, s.shot ->> 'miss_direction',
    s.shot ->> 'putt_break', s.shot ->> 'putt_slope',
    (s.shot ->> 'putt_distance_feet')::numeric,
    (s.shot ->> 'putt_made')::boolean,
    coalesce((s.shot ->> 'is_penalty')::boolean, false),
    s.shot ->> 'penalty_type'
  FROM jsonb_array_elements(p_after -> 'shots') AS s (shot)
  ORDER BY (s.shot ->> 'shot_number')::integer;

  -- What was written on a shot stays with that shot. It is found again by what
  -- it was, else by its place among the strokes (or the penalties) of the
  -- hole. Words on a shot that is gone go to the hole's last shot.
  WITH was AS (
    SELECT
      o.shot_number, o.notes, coalesce(o.is_penalty, false) AS penalty,
      jsonb_build_array(
        o.shot_type, o.lie_before, o.distance_to_hole_before,
        o.distance_unit_before, o.result, o.distance_to_hole_after,
        o.distance_unit_after
      ) AS content
    FROM jsonb_populate_recordset(null::public.golf_shots, v_shots_before) AS o
  ), now_is AS (
    SELECT
      g.id, g.shot_number, coalesce(g.is_penalty, false) AS penalty,
      jsonb_build_array(
        g.shot_type, g.lie_before, g.distance_to_hole_before,
        g.distance_unit_before, g.result, g.distance_to_hole_after,
        g.distance_unit_after
      ) AS content
    FROM public.golf_shots AS g
    WHERE g.round_id = p_round_id AND g.hole_number = p_hole_number
  ), was_placed AS (
    SELECT
      w.*,
      row_number() OVER (PARTITION BY w.penalty, w.content ORDER BY w.shot_number) AS twin,
      row_number() OVER (PARTITION BY w.penalty ORDER BY w.shot_number) AS place
    FROM was AS w
  ), now_placed AS (
    SELECT
      n.*,
      row_number() OVER (PARTITION BY n.penalty, n.content ORDER BY n.shot_number) AS twin,
      row_number() OVER (PARTITION BY n.penalty ORDER BY n.shot_number) AS place
    FROM now_is AS n
  ), carried AS (
    SELECT
      coalesce(
        (SELECT n.id FROM now_placed AS n WHERE n.penalty = w.penalty AND n.content = w.content AND n.twin = w.twin),
        (SELECT n.id FROM now_placed AS n WHERE n.penalty = w.penalty AND n.place = w.place),
        (SELECT n.id FROM now_placed AS n ORDER BY n.shot_number DESC LIMIT 1)
      ) AS id,
      w.shot_number, w.notes
    FROM was_placed AS w
    WHERE w.notes IS NOT NULL AND btrim(w.notes) <> ''
  )
  UPDATE public.golf_shots AS g
  SET notes = c.notes
  FROM (
    SELECT k.id, string_agg(k.notes, E'\n' ORDER BY k.shot_number) AS notes
    FROM carried AS k
    GROUP BY k.id
  ) AS c
  WHERE g.id = c.id;

  -- The same limits submit_round_atomic puts on the details.
  INSERT INTO public.putt_details (
    shot_id, miss_tags, break_direction, estimated_break_inches,
    distance_feet, made
  )
  SELECT
    g.id,
    ARRAY(SELECT jsonb_array_elements_text(coalesce(d.putt -> 'miss_tags', '[]'::jsonb))),
    CASE WHEN d.putt ->> 'break_direction' IN ('left_to_right', 'right_to_left', 'straight', 'multiple')
      THEN d.putt ->> 'break_direction' END,
    -- greatest() and least() skip nulls, so "not recorded" is kept apart.
    CASE WHEN d.putt ->> 'estimated_break_inches' IS NOT NULL
      THEN greatest(0, least(120, (d.putt ->> 'estimated_break_inches')::integer)) END,
    CASE WHEN d.putt ->> 'distance_feet' IS NOT NULL
      THEN greatest(0, least(500, (d.putt ->> 'distance_feet')::numeric)) END,
    coalesce((d.putt ->> 'made')::boolean, false)
  FROM jsonb_array_elements(coalesce(p_after -> 'putt_details', '[]'::jsonb)) AS d (putt)
  INNER JOIN public.golf_shots AS g
    ON g.round_id = p_round_id
    AND g.hole_number = p_hole_number
    AND g.shot_number = (d.putt ->> 'shot_number')::integer;

  INSERT INTO public.approach_miss_details (
    shot_id, miss_direction, lie_type, distance_from_green_yards
  )
  SELECT
    g.id,
    CASE WHEN d.miss ->> 'miss_direction' IN ('short', 'long', 'left', 'right', 'short_left', 'short_right', 'long_left', 'long_right')
      THEN d.miss ->> 'miss_direction' END,
    CASE WHEN d.miss ->> 'lie_type' IN ('fairway', 'rough', 'sand', 'bunker', 'recovery', 'hazard', 'green', 'tee', 'other', 'penalty', 'deep_rough')
      THEN d.miss ->> 'lie_type' END,
    CASE WHEN d.miss ->> 'distance_from_green_yards' IS NOT NULL
      THEN greatest(0, (d.miss ->> 'distance_from_green_yards')::numeric) END
  FROM jsonb_array_elements(coalesce(p_after -> 'approach_details', '[]'::jsonb)) AS d (miss)
  INNER JOIN public.golf_shots AS g
    ON g.round_id = p_round_id
    AND g.hole_number = p_hole_number
    AND g.shot_number = (d.miss ->> 'shot_number')::integer;

  -- Score, putts and penalties are counted from the shots, never taken from
  -- the caller. Par and yardage stay. The gir flag is the hole's own trigger's.
  UPDATE public.golf_holes AS h
  SET
    score = c.strokes,
    putts = c.putts,
    penalty_strokes = c.penalties,
    fairway_hit = (p_after #>> '{hole,fairway_hit}')::boolean,
    up_and_down = (p_after #>> '{hole,up_and_down}')::boolean,
    sand_save = (p_after #>> '{hole,sand_save}')::boolean
  FROM (
    SELECT
      count(*)::integer AS strokes,
      (count(*) FILTER (WHERE s.shot_type = 'putting' AND s.is_penalty IS NOT TRUE))::integer AS putts,
      (count(*) FILTER (WHERE s.is_penalty))::integer AS penalties
    FROM public.golf_shots AS s
    WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number
  ) AS c
  WHERE h.id = v_hole_id;

  PERFORM set_config('helm.defer_round_totals', '', true);
  PERFORM public.recompute_golf_round_totals(p_round_id);
  PERFORM public.recalculate_round_strokes_gained(p_round_id);

  -- Both calls above end the mark they set, so it is set again here.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);

  -- The figures recompute_golf_round_totals leaves alone. Naming status fires
  -- the stats cache even when only a sand save or a penalty changed.
  UPDATE public.golf_rounds AS r
  SET
    status = r.status,
    front_nine = t.front_nine,
    back_nine = t.back_nine,
    total_penalties = t.penalties
  FROM (
    SELECT
      sum(h.score) FILTER (WHERE h.hole_number <= 9) AS front_nine,
      sum(h.score) FILTER (WHERE h.hole_number > 9) AS back_nine,
      coalesce(sum(h.penalty_strokes), 0) AS penalties
    FROM public.golf_holes AS h
    WHERE h.round_id = p_round_id
  ) AS t
  WHERE r.id = p_round_id;

  PERFORM set_config('helm.golf_lifecycle_write', '', true);
END;
$$;

alter function helm_private.apply_golf_round_correction(uuid, integer, jsonb)
owner to postgres;
revoke all on function helm_private.apply_golf_round_correction(
    uuid, integer, jsonb
) from public, anon, authenticated;

-- Is this hole one that can be stored? Every stroke is a shot row, in order,
-- and the last one goes in.
create or replace function helm_private.golf_correction_is_whole(
    p_hole_number integer, p_after jsonb
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p_after) = 'object'
    and jsonb_typeof(p_after -> 'hole') = 'object'
    and jsonb_typeof(p_after -> 'shots') = 'array'
    and (p_after #>> '{hole,hole_number}')::integer = p_hole_number
    and jsonb_array_length(p_after -> 'shots') between 1 and 20
    and (p_after #>> '{hole,score}')::integer
      = jsonb_array_length(p_after -> 'shots')
    and p_after -> 'shots' -> -1 ->> 'result' = 'hole'
    and not exists (
      select 1
      from jsonb_array_elements(p_after -> 'shots')
        with ordinality as s (shot, place)
      where (s.shot ->> 'shot_number')::integer is distinct from s.place
        or (s.shot ->> 'result' = 'hole'
          and s.place < jsonb_array_length(p_after -> 'shots'))
    ),
    false
  )
$$;

alter function helm_private.golf_correction_is_whole(integer, jsonb)
owner to postgres;
revoke all on function helm_private.golf_correction_is_whole(integer, jsonb)
from public, anon, authenticated;

-- The team whose results a round counts in: its qualifier's, else the linked
-- tournament's, else the round's own. Null when no team counts it.
create or replace function helm_private.golf_round_counting_team(
    p_round_id uuid
) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(q.team_id, pr.team_id, r.team_id)
  from public.golf_rounds as r
  left join public.golf_qualifiers as q on q.id = r.qualifier_id
  left join public.golf_tournament_player_rounds as pr on pr.round_id = r.id
  where r.id = p_round_id
$$;

alter function helm_private.golf_round_counting_team(uuid)
owner to postgres;
revoke all on function helm_private.golf_round_counting_team(uuid)
from public, anon, authenticated;

create or replace function public.request_golf_round_correction(
    p_round_id uuid,
    p_hole_number integer,
    p_after jsonb,
    p_seen_shots uuid[],
    p_seen_corrections integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_uid uuid := auth.uid();
  v_round public.golf_rounds%ROWTYPE;
  v_before jsonb;
  v_team uuid;
  v_waits boolean;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;

  PERFORM set_config('lock_timeout', '3s', true);
  BEGIN
    SELECT r.* INTO v_round
    FROM public.golf_rounds AS r
    WHERE r.id = p_round_id
    FOR UPDATE;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'busy');
  END;

  -- Someone else's round answers as a missing one does.
  IF v_round.id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.golf_players AS p
    WHERE p.id = v_round.player_id AND p.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;
  IF v_round.status IS DISTINCT FROM 'completed' THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_finished');
  END IF;

  v_before := helm_private.golf_hole_snapshot(p_round_id, p_hole_number);
  IF v_before IS NULL OR v_before #>> '{hole,score}' IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'no_shots');
  END IF;
  -- The player answers for the hole they were shown. A correction gives every
  -- shot a new row, and one that waits is a new correction, so a screen opened
  -- before either would put an older hole over the newer one.
  IF (
    SELECT array_agg(s.id ORDER BY s.id) FROM public.golf_shots AS s
    WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number
  ) IS DISTINCT FROM (
    SELECT array_agg(x.id ORDER BY x.id) FROM unnest(p_seen_shots) AS x (id)
  ) OR (
    SELECT count(*) FROM public.golf_round_corrections AS c
    WHERE c.round_id = p_round_id AND c.hole_number = p_hole_number
  ) IS DISTINCT FROM p_seen_corrections::bigint THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'hole_changed');
  END IF;
  -- recompute_golf_round_totals leaves the score alone on a card that is not
  -- whole, and a hole that moves under a score that does not is worse than none.
  IF (
    SELECT count(*) FILTER (WHERE h.score IS NOT NULL)
    FROM public.golf_holes AS h WHERE h.round_id = p_round_id
  ) IS DISTINCT FROM v_round.holes_played::bigint
  OR EXISTS (
    SELECT 1 FROM public.golf_holes AS h
    WHERE h.round_id = p_round_id AND h.score IS NULL
  ) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'card_not_whole');
  END IF;
  IF NOT helm_private.golf_correction_is_whole(p_hole_number, p_after) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_whole');
  END IF;
  -- Posted with fewer shots than strokes: the score is counted from the shots
  -- from here on, so a stroke whose shot was never saved must not drop out.
  -- A shot that ended in a penalty with no penalty of its own counts as two.
  IF jsonb_array_length(p_after -> 'shots')
      < (v_before #>> '{hole,score}')::integer
    AND (
      SELECT count(*) + greatest(0,
        count(*) FILTER (WHERE s.shot ->> 'result' = 'penalty'
          AND (s.shot ->> 'is_penalty')::boolean IS NOT TRUE)
        - count(*) FILTER (WHERE (s.shot ->> 'is_penalty')::boolean))
      FROM jsonb_array_elements(v_before -> 'shots') AS s (shot)
    ) < (v_before #>> '{hole,score}')::integer THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'shots_missing');
  END IF;

  -- With no team anywhere there is nobody to ask and no result to protect.
  v_team := helm_private.golf_round_counting_team(p_round_id);
  v_waits := v_team IS NOT NULL AND (
    v_round.round_type IN ('qualifier', 'qualifying', 'tournament')
    OR v_round.qualifier_id IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM public.golf_tournament_player_rounds AS pr
      WHERE pr.round_id = p_round_id
    )
  );

  UPDATE public.golf_round_corrections AS c
  SET status = 'withdrawn', decided_at = now(), decided_by = v_uid
  WHERE c.round_id = p_round_id
    AND c.hole_number = p_hole_number
    AND c.status = 'waiting';

  INSERT INTO public.golf_round_corrections (
    round_id, player_id, team_id, hole_number, status, before, after,
    score_before, score_after, needs_coach, requested_by, decided_at
  ) VALUES (
    p_round_id, v_round.player_id, v_team, p_hole_number,
    CASE WHEN v_waits THEN 'waiting' ELSE 'applied' END,
    v_before, p_after,
    (v_before #>> '{hole,score}')::integer,
    jsonb_array_length(p_after -> 'shots'),
    v_waits,
    v_uid,
    CASE WHEN v_waits THEN NULL ELSE now() END
  )
  RETURNING id INTO v_id;

  IF NOT v_waits THEN
    PERFORM helm_private.apply_golf_round_correction(
      p_round_id, p_hole_number, p_after
    );
  END IF;

  RETURN jsonb_build_object(
    'result', CASE WHEN v_waits THEN 'waiting' ELSE 'applied' END,
    'correction_id', v_id,
    'score_before', (v_before #>> '{hole,score}')::integer,
    'score_after', jsonb_array_length(p_after -> 'shots')
  );
END;
$$;

alter function public.request_golf_round_correction(
    uuid, integer, jsonb, uuid [], integer
) owner to postgres;
revoke all on function public.request_golf_round_correction(
    uuid, integer, jsonb, uuid [], integer
) from public, anon;
grant execute on function public.request_golf_round_correction(
    uuid, integer, jsonb, uuid [], integer
) to authenticated, service_role;

create or replace function public.decide_golf_round_correction(
    p_correction_id uuid, p_approve boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.golf_round_corrections%ROWTYPE;
  v_round public.golf_rounds%ROWTYPE;
  v_team uuid;
  v_is_coach boolean;
  v_is_owner boolean;
  v_status text;
BEGIN
  SELECT c.* INTO v_row
  FROM public.golf_round_corrections AS c
  WHERE c.id = p_correction_id;
  IF v_uid IS NULL OR v_row.id IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;

  PERFORM set_config('lock_timeout', '3s', true);
  BEGIN
    SELECT r.* INTO v_round
    FROM public.golf_rounds AS r
    WHERE r.id = v_row.round_id
    FOR UPDATE;
    -- Read again under the lock: another coach may have answered.
    SELECT c.* INTO v_row
    FROM public.golf_round_corrections AS c
    WHERE c.id = p_correction_id
    FOR UPDATE;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'busy');
  END;

  -- The coaches of the team that was asked. A yes also needs a coach of the
  -- team the round counts for now, should that have changed since.
  v_team := coalesce(
    helm_private.golf_round_counting_team(v_row.round_id), v_row.team_id
  );
  v_is_coach := v_row.team_id IS NOT NULL
    AND coalesce(public.is_golf_team_coach(v_row.team_id), false)
    AND (p_approve IS NOT TRUE OR v_team = v_row.team_id
      OR coalesce(public.is_golf_team_coach(v_team), false));
  v_is_owner := EXISTS (
    SELECT 1 FROM public.golf_players AS p
    WHERE p.id = v_row.player_id AND p.user_id = v_uid
  );
  -- A player never answers their own request, a coach's hat included.
  IF p_approve IS NULL
    OR NOT (v_is_coach OR v_is_owner)
    OR (p_approve AND (v_is_owner OR NOT v_is_coach)) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;
  IF v_row.status IS DISTINCT FROM 'waiting' THEN
    RETURN jsonb_build_object(
      'result', 'refused', 'reason', 'already_decided', 'status', v_row.status
    );
  END IF;

  IF NOT p_approve THEN
    v_status := CASE WHEN v_is_owner THEN 'withdrawn' ELSE 'declined' END;
  ELSIF v_round.status IS DISTINCT FROM 'completed'
    OR helm_private.golf_hole_snapshot(v_row.round_id, v_row.hole_number)
      IS DISTINCT FROM v_row.before THEN
    -- The coach would be saying yes to a hole that is no longer there.
    UPDATE public.golf_round_corrections AS c
    SET status = 'withdrawn', decided_at = now(), decided_by = v_uid
    WHERE c.id = p_correction_id;
    RETURN jsonb_build_object('result', 'refused', 'reason', 'hole_changed');
  ELSE
    v_status := 'applied';
    PERFORM helm_private.apply_golf_round_correction(
      v_row.round_id, v_row.hole_number, v_row.after
    );
  END IF;

  UPDATE public.golf_round_corrections AS c
  SET status = v_status, decided_at = now(), decided_by = v_uid
  WHERE c.id = p_correction_id;

  RETURN jsonb_build_object(
    'result', v_status,
    'correction_id', p_correction_id,
    'round_id', v_row.round_id,
    'player_id', v_row.player_id,
    'qualifier_id', v_round.qualifier_id,
    'score_before', v_row.score_before,
    'score_after', v_row.score_after
  );
END;
$$;

alter function public.decide_golf_round_correction(uuid, boolean)
owner to postgres;
revoke all on function public.decide_golf_round_correction(uuid, boolean)
from public, anon;
grant execute on function public.decide_golf_round_correction(uuid, boolean)
to authenticated, service_role;

-- A round no coach has to answer for changes on the player's word alone, so it
-- cannot then be counted in an event on the player's word alone.
create or replace function helm_private.golf_round_self_corrected(
    p_round_id uuid
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.golf_round_corrections as c
    where c.round_id = p_round_id
      and c.status = 'applied'
      and not c.needs_coach
  )
$$;

alter function helm_private.golf_round_self_corrected(uuid)
owner to postgres;
revoke all on function helm_private.golf_round_self_corrected(uuid)
from public, anon, authenticated;

create or replace function helm_private.guard_golf_corrected_round_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_team uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT (coalesce(NEW.round_type IN ('qualifier', 'qualifying', 'tournament'), false) OR NEW.qualifier_id IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF NEW.round_type IS NOT DISTINCT FROM OLD.round_type
    AND NEW.qualifier_id IS NOT DISTINCT FROM OLD.qualifier_id THEN
    RETURN NEW;
  END IF;
  -- The new qualifier's team, which the round itself may not carry. With no
  -- team anywhere the type counts in nobody's results.
  v_team := coalesce(
    (SELECT q.team_id FROM public.golf_qualifiers AS q WHERE q.id = NEW.qualifier_id),
    NEW.team_id
  );
  IF v_team IS NULL OR coalesce(public.is_golf_team_coach(v_team), false) THEN
    RETURN NEW;
  END IF;
  IF helm_private.golf_round_self_corrected(NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'corrected_round',
      DETAIL = 'The player corrected this round, so a coach has to count it.';
  END IF;
  RETURN NEW;
END;
$$;

alter function helm_private.guard_golf_corrected_round_type()
owner to postgres;
revoke all on function helm_private.guard_golf_corrected_round_type()
from public, anon, authenticated;

drop trigger if exists guard_golf_corrected_round_type on public.golf_rounds;
create trigger guard_golf_corrected_round_type
before update of round_type, qualifier_id on public.golf_rounds
for each row execute function helm_private.guard_golf_corrected_round_type();

-- The same rule for a link to a tournament round. The app's own player link is
-- always to a round it has just made, which has no correction.
create or replace function helm_private.guard_golf_corrected_round_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
BEGIN
  IF auth.uid() IS NULL OR NEW.round_id IS NULL
    OR coalesce(public.is_golf_team_coach(NEW.team_id), false) THEN
    RETURN NEW;
  END IF;
  -- Behind a correction still being made, so neither misses the other. The
  -- foreign key takes this same lock a moment later.
  PERFORM 1 FROM public.golf_rounds AS r
  WHERE r.id = NEW.round_id
  FOR KEY SHARE;
  IF helm_private.golf_round_self_corrected(NEW.round_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'corrected_round',
      DETAIL = 'The player corrected this round, so a coach has to count it.';
  END IF;
  RETURN NEW;
END;
$$;

alter function helm_private.guard_golf_corrected_round_link()
owner to postgres;
revoke all on function helm_private.guard_golf_corrected_round_link()
from public, anon, authenticated;

drop trigger if exists guard_golf_corrected_round_link
on public.golf_tournament_player_rounds;
create trigger guard_golf_corrected_round_link
before insert or update of round_id on public.golf_tournament_player_rounds
for each row execute function helm_private.guard_golf_corrected_round_link();

-- The list 20261223043000 wrote, with golf_round_corrections added.
create or replace function helm_private.golf_player_unlink_rules()
returns table (table_name text, column_name text, action text)
language sql
immutable
set search_path = ''
as $$
    values
        ('golf_qualifier_entries', 'player_id', 'keep'),
        ('golf_qualifier_score_corrections', 'player_id', 'keep'),
        ('golf_qualifier_selections', 'player_id', 'keep'),
        ('golf_round_stats_cache', 'player_id', 'keep'),
        ('golf_rounds', 'player_id', 'keep'),
        ('golf_tournament_entries', 'player_id', 'keep'),
        ('golf_tournament_player_rounds', 'player_id', 'keep'),
        ('golf_tournament_round_lineups', 'player_id', 'keep'),
        ('golf_coachhelm_llm_calls', 'player_id', 'detach'),
        ('golf_tournament_coach_presence', 'with_player_id', 'detach'),
        ('golf_tournament_round_lineups', 'substituted_for', 'keep'),
        ('ask_credit_requests', 'player_id', 'delete'),
        ('ask_usage_weekly', 'player_id', 'delete'),
        ('golf_academic_exclusions', 'player_id', 'delete'),
        ('golf_announcement_acknowledgements', 'player_id', 'delete'),
        ('golf_announcement_recipients', 'player_id', 'delete'),
        ('golf_attendance_summary', 'player_id', 'delete'),
        ('golf_calendar_feeds', 'player_id', 'delete'),
        ('golf_causal_relationships', 'player_id', 'delete'),
        ('golf_class_exceptions', 'player_id', 'delete'),
        ('golf_coach_insights', 'player_id', 'delete'),
        ('golf_coach_player_intent', 'player_id', 'delete'),
        ('golf_coach_read_feedback', 'player_id', 'delete'),
        ('golf_coach_read_focus', 'player_id', 'delete'),
        ('golf_coach_reads', 'player_id', 'delete'),
        ('golf_coachhelm_action_runs', 'player_id', 'delete'),
        ('golf_coachhelm_chat_conversations', 'player_id', 'delete'),
        ('golf_coachhelm_chat_feedback', 'player_id', 'delete'),
        ('golf_coachhelm_corrections', 'player_id', 'delete'),
        ('golf_coachhelm_player_state', 'player_id', 'delete'),
        ('golf_coachhelm_run_log', 'player_id', 'delete'),
        ('golf_event_attendance', 'player_id', 'delete'),
        ('golf_focus_area_criteria', 'player_id', 'delete'),
        ('golf_focus_area_practice_sessions', 'player_id', 'delete'),
        ('golf_goal_suggestions', 'player_id', 'delete'),
        ('golf_goals', 'player_id', 'delete'),
        ('golf_ingest_connections', 'player_id', 'delete'),
        ('golf_ingest_sync_log', 'player_id', 'delete'),
        ('golf_insight_action', 'player_id', 'delete'),
        ('golf_insight_exposure', 'player_id', 'delete'),
        ('golf_insight_generation_log', 'player_id', 'delete'),
        ('golf_insight_outcome', 'player_id', 'delete'),
        ('golf_insight_player_feedback', 'player_id', 'delete'),
        ('golf_patterns_v2', 'player_id', 'delete'),
        ('golf_player_availability_coach_notes', 'player_id', 'delete'),
        ('golf_player_class_settings', 'player_id', 'delete'),
        ('golf_player_classes', 'player_id', 'delete'),
        ('golf_player_courses', 'player_id', 'delete'),
        ('golf_player_focus_areas', 'player_id', 'delete'),
        ('golf_player_genome', 'player_id', 'delete'),
        ('golf_player_notification_state', 'player_id', 'delete'),
        ('golf_player_standing', 'player_id', 'delete'),
        ('golf_player_standing_season', 'player_id', 'delete'),
        ('golf_player_stats_cache', 'player_id', 'delete'),
        ('golf_practice_drill_results', 'player_id', 'delete'),
        ('golf_practice_plan_line_done', 'player_id', 'delete'),
        ('golf_practice_plan_lines', 'player_id', 'delete'),
        ('golf_practice_plan_opens', 'player_id', 'delete'),
        ('golf_practice_plan_versions', 'for_player_id', 'delete'),
        ('golf_practice_plans', 'for_player_id', 'delete'),
        ('golf_practice_sessions', 'player_id', 'delete'),
        ('golf_prediction_validations', 'player_id', 'delete'),
        ('golf_predictions', 'player_id', 'delete'),
        ('golf_qualifier_entry_reasons', 'player_id', 'delete'),
        ('golf_qualifier_exemptions', 'player_id', 'delete'),
        ('golf_review_events', 'player_id', 'delete'),
        ('golf_roster_exemptions', 'player_id', 'delete'),
        ('golf_round_corrections', 'player_id', 'delete'),
        ('golf_round_live', 'player_id', 'delete'),
        ('golf_round_live_prefs', 'player_id', 'delete'),
        ('golf_round_recap_provenance', 'player_id', 'delete'),
        ('golf_round_reviews', 'player_id', 'delete'),
        ('golf_task_assignments', 'player_id', 'delete'),
        ('golf_tasks', 'assigned_to', 'delete'),
        ('golf_team_join_requests', 'player_id', 'delete'),
        ('golf_team_members', 'player_id', 'delete'),
        ('golf_tournament_entry_notes', 'player_id', 'delete'),
        ('golf_tournament_player_notes', 'player_id', 'delete'),
        ('golf_tournament_reflections', 'player_id', 'delete'),
        ('golf_tournament_score_notes', 'player_id', 'delete'),
        ('golf_trip_travelers', 'player_id', 'delete')
$$;
