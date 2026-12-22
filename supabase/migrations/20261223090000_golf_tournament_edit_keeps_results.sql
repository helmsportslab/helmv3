-- STATUS: WRITTEN — HOLD — NOT APPLIED
-- P016 Clubhouse Tournaments: editing an event never moves a finished result
-- (Dec 22 2026 root causes, tournaments-10). Registered in
-- supabase/migrations/HELD.md.
-- Apply: npm run db:apply -- \
--   supabase/migrations/20261223090000_golf_tournament_edit_keeps_results.sql
-- No BEGIN/COMMIT (db:apply wraps it).
--
-- ORDER: after 20261202130000 (applied). The app may ship before or after it:
--   * old app + this file: it sends no round ids, so rounds still pair by
--     number; an edit that would move a finished round is refused with P0001
--     'reopen_first', which the old app shows as its generic refusal.
--   * new app before this file: the round ids it sends are not read, and the
--     edit behaves as it does today.
--
-- WHAT IT DOES
--   1. golf_tournament_update refuses (P0001 'reopen_first') a change to a
--      finished result: once the event is official, its dates, course, format
--      and rounds; once some rounds are final, the first day, the format and
--      those rounds' own date, course, tee, time and number. The days still to
--      play can move. The name, host, results link, ties, field size and lock
--      time save either way. A value sent unchanged is no change.
--   2. Rounds pair by id (their calendar event) when the payload names them, so
--      a round taken out of the middle is the one removed, and no score ends up
--      on another day. A round with a score of ours, or of another team, can't
--      be removed or change its number ('round_has_scores').
--   3. unique (tournament_id, round_number) becomes DEFERRABLE INITIALLY
--      IMMEDIATE, so rounds can trade places in one statement. Nothing uses it
--      as an ON CONFLICT target or a foreign key.
--
-- DATA: no row is written. Signature, SECURITY INVOKER and grants are as before.
--
-- COUNT (read only, run just before applying and put in the HELD.md row):
--   select count(*) filter (where t.official_at is not null) as official,
--     count(*) filter (where exists (select 1
--       from public.golf_tournament_rounds r
--       where r.tournament_id = t.id and r.status = 'final')) as with_a_final_round,
--     count(*) as events
--   from public.golf_tournaments t;
--
-- VERIFY: select 1 from pg_proc p where p.oid =
-- VERIFY:   'public.golf_tournament_update(uuid, jsonb, integer)'::regprocedure
-- VERIFY:   and not p.prosecdef and p.prosrc like '%reopen_first%'
-- VERIFY:   and not has_function_privilege('anon', p.oid, 'execute')
-- VERIFY:   and has_function_privilege('authenticated', p.oid, 'execute')
-- VERIFY:   and exists (select 1 from pg_constraint c where c.conname =
-- VERIFY:   'golf_tournament_rounds_tournament_id_round_number_key'
-- VERIFY:   and c.condeferrable and not c.condeferred)
-- ROLLBACK: supabase/rollbacks/20261223090000_golf_tournament_edit_keeps_results.rollback.sql

SET LOCAL lock_timeout = '3s';

-- 1. Rounds can trade places in one statement --------------------------------
-- A handful of rows per event: the swap of a small table's constraint is brief.
ALTER TABLE public.golf_tournament_rounds
  DROP CONSTRAINT IF EXISTS golf_tournament_rounds_tournament_id_round_number_key;
-- squawk-ignore disallowed-unique-constraint
ALTER TABLE public.golf_tournament_rounds
  ADD CONSTRAINT golf_tournament_rounds_tournament_id_round_number_key
  UNIQUE (tournament_id, round_number) DEFERRABLE INITIALLY IMMEDIATE;

-- 2. The edit ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.golf_tournament_update(p_id uuid, p_payload jsonb, p_version integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
  v_coach uuid;
  v_tz text;
  v_rounds jsonb := p_payload->'rounds';
  v_n integer;
  v_round jsonb;
  v_i integer := 0;
  v_event uuid;
  v_date date;
  v_tee timestamptz;
  v_course uuid;
  v_gone record;
  v_name text;
  v_by_id boolean := false;
  v_finished boolean;
  v_old record;
  v_status text;
BEGIN
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF p_version IS NULL OR v_t.version <> p_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001',
      DETAIL = format('version is %s, the edit was made on %s', v_t.version, p_version);
  END IF;
  v_name := CASE WHEN p_payload ? 'name' THEN btrim(p_payload->>'name') ELSE v_t.name END;
  IF coalesce(v_name, '') = '' THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'a name is required';
  END IF;

  IF v_rounds IS NOT NULL THEN
    v_n := CASE WHEN jsonb_typeof(v_rounds) = 'array' THEN jsonb_array_length(v_rounds) ELSE 0 END;
    IF v_n < 1 OR v_n > 6 THEN
      RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'one to six rounds are required';
    END IF;
    -- A round is itself by its id (its calendar event), not by its place in the list: a payload that names any
    -- round by id names every saved round it keeps, and the ones without an id are new. A payload with no ids
    -- (an app from before this file) still pairs by number.
    v_by_id := EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_rounds) AS e(value)
      WHERE nullif(e.value->>'id', '') IS NOT NULL);
    IF v_by_id AND (
      (SELECT count(*) <> count(DISTINCT e.value->>'id')
       FROM jsonb_array_elements(v_rounds) AS e(value)
       WHERE nullif(e.value->>'id', '') IS NOT NULL)
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_rounds) AS e(value)
        WHERE nullif(e.value->>'id', '') IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.golf_tournament_rounds r
          WHERE r.tournament_id = p_id AND r.round_event_id = (e.value->>'id')::uuid))) THEN
      RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'a round in the list is not one of this event';
    END IF;
  END IF;

  v_tz := coalesce(public.golf_team_timezone(v_t.team_id), 'America/New_York');
  -- Finished results stay where they are. Official: nothing about the dates, course, format or rounds moves.
  -- Some rounds finished: the format and each finished round stay, and the days still to play can move
  -- (weather). The name, host, links, ties and the rest save either way. The payload always carries every
  -- field, so only a real difference is refused.
  v_finished := v_t.official_at IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.golf_tournament_rounds r WHERE r.tournament_id = p_id AND r.status = 'final');
  IF v_finished AND (
    coalesce((p_payload->>'start_date')::date, v_t.start_date) IS DISTINCT FROM v_t.start_date
    OR coalesce(p_payload->>'format', v_t.format) IS DISTINCT FROM v_t.format
    OR coalesce((p_payload->>'players_per_team')::smallint, v_t.players_per_team) IS DISTINCT FROM v_t.players_per_team
    OR coalesce((p_payload->>'counting')::smallint, v_t.counting) IS DISTINCT FROM v_t.counting
    OR coalesce((p_payload->>'holes_per_round')::smallint, v_t.holes_per_round) IS DISTINCT FROM v_t.holes_per_round
    OR (v_t.official_at IS NOT NULL AND (
      coalesce((p_payload->>'end_date')::date, v_t.end_date) IS DISTINCT FROM v_t.end_date
      OR (p_payload ? 'course_id' AND nullif(p_payload->>'course_id', '')::uuid IS DISTINCT FROM v_t.course_id)
      OR (v_rounds IS NOT NULL AND v_n <> (
        SELECT count(*) FROM public.golf_tournament_rounds r WHERE r.tournament_id = p_id))))) THEN
    RAISE EXCEPTION 'reopen_first' USING ERRCODE = 'P0001',
      DETAIL = 'finished rounds keep their dates and format; reopen the results first';
  END IF;

  IF v_rounds IS NOT NULL THEN
    -- Each saved round with what the payload asks of it (new_number is null when the payload leaves it out).
    FOR v_old IN
      SELECT r.round_event_id, r.round_number, r.status, r.course_id, r.tee_id, r.start_type, r.first_tee_at,
        CASE WHEN e.all_day THEN (e.start_time AT TIME ZONE 'UTC')::date
             ELSE (e.start_time AT TIME ZONE v_tz)::date END AS on_date,
        n.ordinality AS new_number, n.value AS ask,
        (EXISTS (
          SELECT 1 FROM public.golf_tournament_player_rounds pr
          WHERE pr.round_event_id = r.round_event_id
            AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL))
         OR EXISTS (
          SELECT 1 FROM public.golf_tournament_field_scores fs
          JOIN public.golf_tournament_field_teams ft ON ft.id = fs.field_team_id
          WHERE ft.tournament_id = p_id AND fs.round_number = r.round_number AND fs.total IS NOT NULL)) AS scored
      FROM public.golf_tournament_rounds r
      JOIN public.golf_events e ON e.id = r.round_event_id
      LEFT JOIN jsonb_array_elements(v_rounds) WITH ORDINALITY AS n(value, ordinality)
        ON CASE WHEN v_by_id THEN n.value->>'id' = r.round_event_id::text ELSE n.ordinality = r.round_number END
      WHERE r.tournament_id = p_id
      ORDER BY r.round_number
    LOOP
      IF (v_t.official_at IS NOT NULL OR v_old.status = 'final') AND (
        v_old.new_number IS DISTINCT FROM v_old.round_number
        OR (v_old.ask->>'date')::date IS DISTINCT FROM v_old.on_date
        OR coalesce(
          nullif(v_old.ask->>'course_id', '')::uuid,
          nullif(p_payload->>'course_id', '')::uuid,
          v_t.course_id) IS DISTINCT FROM coalesce(v_old.course_id, v_t.course_id)
        OR nullif(v_old.ask->>'tee_id', '')::uuid IS DISTINCT FROM v_old.tee_id
        OR coalesce(nullif(v_old.ask->>'start_type', ''), v_old.start_type) IS DISTINCT FROM v_old.start_type
        OR date_trunc('minute', nullif(v_old.ask->>'first_tee_at', '')::timestamptz)
          IS DISTINCT FROM date_trunc('minute', v_old.first_tee_at)) THEN
        RAISE EXCEPTION 'reopen_first' USING ERRCODE = 'P0001',
          DETAIL = format('round %s is finished; reopen the results first', v_old.round_number);
      END IF;
      -- The other teams' scores are kept by round number, so a scored round also keeps its number.
      IF v_old.new_number IS DISTINCT FROM v_old.round_number
        AND (v_old.scored OR (v_old.new_number IS NULL AND v_old.status <> 'upcoming')) THEN
        RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
      END IF;
    END LOOP;

    -- The rounds left out (nothing was played or scored in them, checked above).
    FOR v_gone IN
      SELECT r.round_event_id, r.event_adopted
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id
        AND CASE WHEN v_by_id THEN NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements(v_rounds) AS e(value)
              WHERE e.value->>'id' = r.round_event_id::text)
            ELSE r.round_number > v_n END
    LOOP
      DELETE FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_gone.round_event_id;
      IF NOT v_gone.event_adopted THEN
        DELETE FROM public.golf_events e WHERE e.id = v_gone.round_event_id;
      END IF;
    END LOOP;

    -- The kept rounds take their new places in one statement (the unique constraint is checked at its end).
    IF v_by_id THEN
      UPDATE public.golf_tournament_rounds r SET round_number = n.ordinality
      FROM jsonb_array_elements(v_rounds) WITH ORDINALITY AS n(value, ordinality)
      WHERE r.tournament_id = p_id
        AND n.value->>'id' = r.round_event_id::text
        AND r.round_number <> n.ordinality;
    END IF;
  END IF;

  UPDATE public.golf_tournaments t SET
    name = v_name,
    start_date = coalesce((p_payload->>'start_date')::date, t.start_date),
    end_date = coalesce((p_payload->>'end_date')::date, t.end_date),
    course_id = CASE WHEN p_payload ? 'course_id' THEN nullif(p_payload->>'course_id', '')::uuid ELSE t.course_id END,
    format = coalesce(p_payload->>'format', t.format),
    players_per_team = coalesce((p_payload->>'players_per_team')::smallint, t.players_per_team),
    counting = coalesce((p_payload->>'counting')::smallint, t.counting),
    holes_per_round = coalesce((p_payload->>'holes_per_round')::smallint, t.holes_per_round),
    rounds_count = coalesce(v_n, t.rounds_count),
    event_kind = coalesce(p_payload->>'event_kind', t.event_kind),
    tiebreak = coalesce(p_payload->>'tiebreak', t.tiebreak),
    field_size = CASE WHEN p_payload ? 'field_size' THEN (p_payload->>'field_size')::smallint ELSE t.field_size END,
    line_kind = CASE WHEN p_payload ? 'line_kind' THEN nullif(p_payload->>'line_kind', '') ELSE t.line_kind END,
    line_value = CASE WHEN p_payload ? 'line_value' THEN (p_payload->>'line_value')::smallint ELSE t.line_value END,
    substitutions = coalesce((p_payload->>'substitutions')::boolean, t.substitutions),
    lock_minutes = coalesce((p_payload->>'lock_minutes')::smallint, t.lock_minutes),
    results_url = CASE WHEN p_payload ? 'results_url' THEN nullif(p_payload->>'results_url', '') ELSE t.results_url END,
    host = CASE WHEN p_payload ? 'host' THEN nullif(p_payload->>'host', '') ELSE t.host END
  WHERE t.id = p_id;

  IF v_rounds IS NOT NULL THEN
    -- P-5's guard (040000) locks a round event's title, place and course
    -- unless the transaction marks itself as a tournament write. 040100's
    -- sync triggers have already moved the title and course by the time the
    -- UPDATE below runs; marking the write lets it through and keeps P-14's
    -- change marks from calling it a rename. Cleared after the loop.
    PERFORM set_config('helm.tournament_write', 'rounds', true);
    SELECT c.id INTO v_coach
    FROM public.golf_team_coach_staff s
    JOIN public.golf_coaches c ON c.id = s.coach_id
    WHERE s.team_id = v_t.team_id AND c.user_id = (SELECT auth.uid())
    LIMIT 1;
    FOR v_round IN SELECT value FROM jsonb_array_elements(v_rounds) LOOP
      v_i := v_i + 1;
      v_date := (v_round->>'date')::date;
      v_tee := nullif(v_round->>'first_tee_at', '')::timestamptz;
      v_course := coalesce(
        nullif(v_round->>'course_id', '')::uuid,
        nullif(p_payload->>'course_id', '')::uuid,
        v_t.course_id
      );
      SELECT r.round_event_id, r.status INTO v_event, v_status
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.round_number = v_i;
      IF FOUND AND (v_t.official_at IS NOT NULL OR v_status = 'final') THEN
        -- Unchanged (checked above): only the event's name reaches a finished round's calendar event.
        UPDATE public.golf_events e SET title = v_name || ' · R' || v_i
        WHERE e.id = v_event AND e.event_type = 'tournament' AND e.title <> v_name || ' · R' || v_i;
      ELSIF v_event IS NOT NULL THEN
        UPDATE public.golf_tournament_rounds r SET
          course_id = v_course,
          tee_id = nullif(v_round->>'tee_id', '')::uuid,
          start_type = coalesce(nullif(v_round->>'start_type', ''), r.start_type),
          first_tee_at = v_tee
        WHERE r.round_event_id = v_event;
        -- end_time moves with start_time and keeps the event's own length, so a calendar-made all-day
        -- round (end = start at T00:00Z) never ends before its new noon start (golf_events_end_after_start).
        UPDATE public.golf_events e SET
          start_time = coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York')),
          end_time = CASE WHEN e.end_time IS NULL THEN NULL
                          ELSE coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York'))
                               + greatest(e.end_time - e.start_time, interval '0') END,
          all_day = v_tee IS NULL,
          course_id = v_course,
          title = CASE WHEN e.event_type = 'tournament' THEN v_name || ' · R' || v_i ELSE e.title END
        WHERE e.id = v_event;
      ELSE
        INSERT INTO public.golf_events (
          team_id, title, event_type, start_time, all_day, course_id, created_by)
        VALUES (
          v_t.team_id, v_name || ' · R' || v_i, 'tournament',
          coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York')),
          v_tee IS NULL, v_course, v_coach)
        RETURNING id INTO v_event;
        INSERT INTO public.golf_tournament_rounds (
          round_event_id, tournament_id, team_id, round_number, course_id,
          tee_id, start_type, first_tee_at)
        VALUES (
          v_event, p_id, v_t.team_id, v_i, v_course,
          nullif(v_round->>'tee_id', '')::uuid,
          coalesce(nullif(v_round->>'start_type', ''), 'tee_times'), v_tee);
      END IF;
    END LOOP;
    PERFORM set_config('helm.tournament_write', '', true);
  END IF;

  RETURN (SELECT t.version FROM public.golf_tournaments t WHERE t.id = p_id);
END $function$;
