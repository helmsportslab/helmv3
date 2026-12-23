-- A team can change its timezone and keep every coming event at its clock time.
--
-- Why. An event is saved as a moment. When a coach corrects the team's
-- timezone, a 3:00 PM practice reads as 1:00 PM and every coming event has to
-- be fixed by hand. The app can only ask first; it had no way to move them.
--
-- What. Two new functions, and nothing else. This file changes no row.
-- 1. helm_private.golf_zone_shift_mark(mark, old, new): the times inside an
--    event's "changed" mark, moved the same way, so "moved from 3:00 PM"
--    still says 3:00 PM.
-- 2. golf_team_change_timezone(team, timezone): for a coach of that team. In
--    one step it saves the new timezone and moves the team's coming events so
--    each keeps its clock time; answers how many it moved.
--
-- What it moves: the start, end and reply deadline of events that haven't
-- started, and when a practice plan is set to be shared. Practice plan times
-- and tournament rounds follow their event, by the triggers they have.
-- What it leaves: past events, the day of an all-day event, and class
-- meetings (saved in the player's own timezone).
-- Nobody is told an event changed: it is at the same clock time.
--
-- The app from before this never calls it. The app after it offers the choice
-- and says nothing changed if the function isn't there, so either order with
-- the release is safe; this first is better.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'helm_private.golf_zone_shift_mark(jsonb,text,text)') is not null
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_team_change_timezone(uuid,text)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_team_change_timezone(uuid,text)', 'execute')
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION helm_private.golf_zone_shift_mark(
    p_mark jsonb, p_old text, p_new text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $$
DECLARE
  v_mark jsonb := p_mark;
  v_key  text;
BEGIN
  IF jsonb_typeof(v_mark) IS DISTINCT FROM 'object' OR (v_mark ->> 'v') IS DISTINCT FROM '1' THEN
    RETURN v_mark;
  END IF;
  IF (v_mark -> 'from' ->> 'all_day') IS DISTINCT FROM 'true' THEN
    FOREACH v_key IN ARRAY ARRAY['start_time', 'end_time'] LOOP
      IF (v_mark -> 'from' ->> v_key) IS NOT NULL THEN
        v_mark := jsonb_set(v_mark, ARRAY['from', v_key], to_jsonb(to_char(
          (((v_mark -> 'from' ->> v_key)::timestamptz AT TIME ZONE p_old) AT TIME ZONE p_new) AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
      END IF;
    END LOOP;
  END IF;
  IF v_mark ? 'prior' THEN
    v_mark := jsonb_set(v_mark, '{prior}', helm_private.golf_zone_shift_mark(v_mark -> 'prior', p_old, p_new));
  END IF;
  RETURN v_mark;
END;
$$;

CREATE FUNCTION public.golf_team_change_timezone(
    p_team_id uuid, p_timezone text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_old   text;
  v_now   timestamptz := pg_catalog.now();
  v_moved integer;
BEGIN
  IF auth.uid() IS NULL OR public.is_golf_team_coach(p_team_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'team_timezone_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names AS z WHERE z.name = p_timezone) THEN
    RAISE EXCEPTION 'team_timezone_unknown' USING ERRCODE = '22023';
  END IF;

  -- One change at a time for a team: a second one reads the timezone the first saved.
  PERFORM 1 FROM public.golf_teams AS t WHERE t.id = p_team_id FOR NO KEY UPDATE;
  v_old := public.golf_team_timezone(p_team_id);

  -- Saved before the events move: a tournament reads its days in the team's timezone.
  INSERT INTO public.golf_team_settings AS s (team_id, timezone, updated_at)
  VALUES (p_team_id, p_timezone, v_now)
  ON CONFLICT (team_id) DO UPDATE SET timezone = excluded.timezone, updated_at = excluded.updated_at;

  IF v_old = p_timezone THEN
    RETURN 0;
  END IF;

  -- When a plan is shared moves with its event, so it is read before the event's start is.
  UPDATE public.golf_practice_plans AS p
     SET publish_at = (p.publish_at AT TIME ZONE v_old) AT TIME ZONE p_timezone
    FROM public.golf_events AS e
   WHERE e.id = p.event_id
     AND e.team_id = p_team_id
     AND e.start_time > v_now
     AND p.publish_at > v_now;

  -- The same clock time is no change to tell players about: no "changed" mark is written.
  PERFORM pg_catalog.set_config('helm.change_mark_writer', 'on', true);
  UPDATE public.golf_events AS e
     SET start_time = CASE WHEN e.all_day IS TRUE THEN e.start_time
                           ELSE (e.start_time AT TIME ZONE v_old) AT TIME ZONE p_timezone END,
         -- Never before the start, when the clocks change between the two.
         end_time = CASE WHEN e.all_day IS TRUE OR e.end_time IS NULL THEN e.end_time
                         ELSE GREATEST((e.end_time AT TIME ZONE v_old) AT TIME ZONE p_timezone,
                                       (e.start_time AT TIME ZONE v_old) AT TIME ZONE p_timezone) END,
         rsvp_deadline = (e.rsvp_deadline AT TIME ZONE v_old) AT TIME ZONE p_timezone,
         metadata = CASE WHEN jsonb_typeof(e.metadata) = 'object' AND e.metadata ? 'change'
                         THEN jsonb_set(e.metadata, '{change}', helm_private.golf_zone_shift_mark(e.metadata -> 'change', v_old, p_timezone))
                         ELSE e.metadata END,
         -- A subscribed calendar takes the new moment by this.
         updated_at = v_now
   WHERE e.team_id = p_team_id
     AND e.start_time > v_now
     AND e.event_type IS DISTINCT FROM 'class'
     AND (e.all_day IS NOT TRUE OR e.rsvp_deadline IS NOT NULL);
  GET DIAGNOSTICS v_moved = ROW_COUNT;
  PERFORM pg_catalog.set_config('helm.change_mark_writer', 'off', true);

  RETURN v_moved;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.golf_zone_shift_mark(jsonb, text, text)
FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.golf_team_change_timezone(uuid, text)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_team_change_timezone(uuid, text)
TO authenticated;

COMMENT ON FUNCTION public.golf_team_change_timezone(uuid, text) IS
'A coach changes their team''s timezone and every coming event keeps its clock time. Answers how many events moved.';
