-- ROLLBACK for 20261223090000_golf_tournament_edit_keeps_results.sql.
-- Restores golf_tournament_update as 20261202130000 left it, and the round
-- number constraint without DEFERRABLE. The body below is copied from that
-- migration file, not captured from production: before applying the forward
-- file, compare it with
--   select pg_get_functiondef('public.golf_tournament_update(uuid, jsonb, integer)'::regprocedure);
-- and replace it here if they differ.
-- Run with npm run db:apply -- <this file> (no BEGIN/COMMIT here).
--
-- COST: an edit can move the dates of a finished event again. No data changes.
--
-- VERIFY: select 1 from pg_proc p where p.oid =
-- VERIFY:   'public.golf_tournament_update(uuid, jsonb, integer)'::regprocedure
-- VERIFY:   and p.prosrc not like '%reopen_first%'

SET LOCAL lock_timeout = '3s';

ALTER TABLE public.golf_tournament_rounds
  DROP CONSTRAINT IF EXISTS golf_tournament_rounds_tournament_id_round_number_key;
ALTER TABLE public.golf_tournament_rounds
  ADD CONSTRAINT golf_tournament_rounds_tournament_id_round_number_key
  UNIQUE (tournament_id, round_number);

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
    -- Rounds past the new count go only when nothing was played or scored.
    FOR v_gone IN
      SELECT r.round_event_id, r.status, r.event_adopted
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.round_number > v_n
    LOOP
      IF v_gone.status <> 'upcoming' OR EXISTS (
        SELECT 1 FROM public.golf_tournament_player_rounds pr
        WHERE pr.round_event_id = v_gone.round_event_id
          AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL)) THEN
        RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
      END IF;
      DELETE FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_gone.round_event_id;
      IF NOT v_gone.event_adopted THEN
        DELETE FROM public.golf_events e WHERE e.id = v_gone.round_event_id;
      END IF;
    END LOOP;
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
    v_tz := public.golf_team_timezone(v_t.team_id);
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
      SELECT r.round_event_id INTO v_event
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.round_number = v_i;
      IF FOUND THEN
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
