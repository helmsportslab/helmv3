-- pgTAP contract for 20261223090000_golf_tournament_edit_keeps_results.sql
-- (Dec 22 2026 root causes, tournaments-10). Held: runs only on a stack that
-- has the file applied (npm run test:rls).
--
-- Cases: rounds pair by id, so taking out the first of three empty rounds
-- keeps the other two as themselves; two empty rounds can trade places; an id
-- that is not of this event is refused; a scored round can't be removed or
-- renumbered; with round 1 final its day, the first day and the format are
-- refused while round 2 can still move a day; official refuses any move of a
-- day; a name and host save on an official event with everything else sent
-- unchanged; no score changes round; a payload with no ids still pairs by
-- number.
--
-- Plan: 3 ids + 1 unknown id + 2 scored + 4 one round final + 6 official
-- + 1 no ids = 17.

BEGIN;
\ir _helpers.sql

SELECT plan(17);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000239001', 'coach@editkeeps.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000239002', 'p2@editkeeps.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000239201', 'Edit Org', 'college')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000000239301', 'Edit Team', 'GEDITKTM', '00000000-0000-0000-0000-000000239201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000239401', '00000000-0000-0000-0000-000000239001', '00000000-0000-0000-0000-000000239201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000239301', '00000000-0000-0000-0000-000000239401')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000239502', '00000000-0000-0000-0000-000000239002', 'P', 'Two')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000239301', '00000000-0000-0000-0000-000000239502', 'active')
  ON CONFLICT DO NOTHING;
END $$;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000239001", "role": "authenticated"}';

-- An edit on the event's current version; rounds are 'id date' (id 'new' or '-' sends none).
CREATE FUNCTION pg_temp.edit(p_extra jsonb, VARIADIC p_rounds text[]) RETURNS integer LANGUAGE sql AS $$
  SELECT public.golf_tournament_update(t.id,
    jsonb_build_object('name', t.name, 'start_date', t.start_date, 'end_date', t.end_date, 'course_id', t.course_id,
      'format', t.format, 'players_per_team', t.players_per_team, 'counting', t.counting, 'holes_per_round', t.holes_per_round,
      'rounds', (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', CASE WHEN split_part(x, ' ', 1) IN ('new', '-') THEN NULL ELSE split_part(x, ' ', 1) END,
          'date', split_part(x, ' ', 2), 'start_type', 'tee_times')) ORDER BY o)
        FROM unnest(p_rounds) WITH ORDINALITY AS u(x, o))) || p_extra,
    t.version)
  FROM public.golf_tournaments t WHERE t.id = current_setting('tour.id')::uuid
$$;
-- The rounds as they stand: 'a:1:2026-11-02 b:2:...', by the letter each was given.
CREATE FUNCTION pg_temp.now_rounds() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(
    CASE r.round_event_id::text WHEN current_setting('tour.a') THEN 'a' WHEN current_setting('tour.b') THEN 'b' WHEN current_setting('tour.c') THEN 'c' ELSE 'new' END
    || ':' || r.round_number || ':' || to_char(e.start_time AT TIME ZONE 'UTC', 'MM-DD'), ' ' ORDER BY r.round_number)
  FROM public.golf_tournament_rounds r JOIN public.golf_events e ON e.id = r.round_event_id
  WHERE r.tournament_id = current_setting('tour.id')::uuid
$$;

DO $$
BEGIN
  PERFORM set_config('tour.id', public.golf_tournament_create('{"team_id": "00000000-0000-0000-0000-000000239301", "name": "Edit Classic", "start_date": "2026-11-02", "end_date": "2026-11-04", "rounds": [{"date": "2026-11-02"}, {"date": "2026-11-03"}, {"date": "2026-11-04"}]}'::jsonb)::text, true);
  PERFORM set_config('tour.' || (ARRAY['a', 'b', 'c'])[r.round_number], r.round_event_id::text, true)
  FROM public.golf_tournament_rounds r WHERE r.tournament_id = current_setting('tour.id')::uuid;
  PERFORM public.golf_tournament_set_entries(current_setting('tour.id')::uuid,
    '[{"player_id": "00000000-0000-0000-0000-000000239502", "role": "lineup", "slot": 1}]'::jsonb, NULL);
END $$;

-- 1. Rounds are themselves by id.
SELECT lives_ok(
  $$SELECT pg_temp.edit('{"start_date": "2026-11-03"}', current_setting('tour.b') || ' 2026-11-03', current_setting('tour.c') || ' 2026-11-04')$$,
  'the first of three empty rounds can be taken out'
);
SELECT is(pg_temp.now_rounds(), 'b:1:11-03 c:2:11-04', 'the round taken out is the one removed; the others are still themselves');
DO $$
BEGIN
  PERFORM pg_temp.edit('{}', current_setting('tour.c') || ' 2026-11-03', current_setting('tour.b') || ' 2026-11-04');
END $$;
SELECT is(pg_temp.now_rounds(), 'c:1:11-03 b:2:11-04', 'two empty rounds trade places');
SELECT throws_ok(
  $$SELECT pg_temp.edit('{}', '00000000-0000-0000-0000-000000239999 2026-11-03', current_setting('tour.b') || ' 2026-11-04')$$,
  'P0001', 'invalid', 'a round of another event is refused'
);

-- 2. A score keeps its round where it is.
INSERT INTO public.golf_tournament_player_rounds (round_event_id, team_id, player_id, entered_total)
VALUES (current_setting('tour.c')::uuid, '00000000-0000-0000-0000-000000239301', '00000000-0000-0000-0000-000000239502', 72);
SELECT throws_ok(
  $$SELECT pg_temp.edit('{"start_date": "2026-11-04"}', current_setting('tour.b') || ' 2026-11-04')$$,
  'P0001', 'round_has_scores', 'a scored round can''t be removed'
);
SELECT throws_ok(
  $$SELECT pg_temp.edit('{}', current_setting('tour.b') || ' 2026-11-03', current_setting('tour.c') || ' 2026-11-04')$$,
  'P0001', 'round_has_scores', 'a scored round can''t change its number'
);

-- 3. Round 1 final, round 2 still to play.
DO $$
BEGIN
  PERFORM public.golf_tournament_set_round_status(current_setting('tour.c')::uuid, 'live', NULL);
  PERFORM public.golf_tournament_set_round_status(current_setting('tour.c')::uuid, 'final', NULL);
END $$;
SELECT throws_ok(
  $$SELECT pg_temp.edit('{"start_date": "2026-11-02"}', current_setting('tour.c') || ' 2026-11-02', current_setting('tour.b') || ' 2026-11-04')$$,
  'P0001', 'reopen_first', 'a finished round can''t move to another day'
);
SELECT throws_ok(
  $$SELECT pg_temp.edit('{"counting": 3}', current_setting('tour.c') || ' 2026-11-03', current_setting('tour.b') || ' 2026-11-04')$$,
  'P0001', 'reopen_first', 'the format can''t change under a finished round'
);
SELECT lives_ok(
  $$SELECT pg_temp.edit('{"end_date": "2026-11-05"}', current_setting('tour.c') || ' 2026-11-03', current_setting('tour.b') || ' 2026-11-05')$$,
  'the round still to play can move a day'
);
SELECT is(pg_temp.now_rounds(), 'c:1:11-03 b:2:11-05', 'only that round moved');

-- 4. Official.
DO $$
BEGIN
  PERFORM public.golf_tournament_set_round_status(current_setting('tour.b')::uuid, 'live', NULL);
  PERFORM public.golf_tournament_set_round_status(current_setting('tour.b')::uuid, 'final', NULL);
  PERFORM public.golf_tournament_mark(current_setting('tour.id')::uuid, 'official', NULL);
END $$;
SELECT throws_ok(
  $$SELECT pg_temp.edit('{"start_date": "2026-11-04", "end_date": "2026-11-06"}', current_setting('tour.c') || ' 2026-11-04', current_setting('tour.b') || ' 2026-11-06')$$,
  'P0001', 'reopen_first', 'an official event can''t move by a day'
);
SELECT throws_ok(
  $$SELECT pg_temp.edit('{}', current_setting('tour.c') || ' 2026-11-03', current_setting('tour.b') || ' 2026-11-05', 'new 2026-11-05')$$,
  'P0001', 'reopen_first', 'an official event takes no new round'
);
SELECT lives_ok(
  $$SELECT pg_temp.edit('{"name": "Edit Invitational", "host": "Host College"}', current_setting('tour.c') || ' 2026-11-03', current_setting('tour.b') || ' 2026-11-05')$$,
  'a new name and host save on an official event'
);
SELECT is(
  (SELECT name || '/' || host FROM public.golf_tournaments WHERE id = current_setting('tour.id')::uuid),
  'Edit Invitational/Host College', 'the name and host are saved'
);
SELECT is(
  (SELECT string_agg(title, ', ' ORDER BY title) FROM public.golf_events WHERE id IN (current_setting('tour.b')::uuid, current_setting('tour.c')::uuid)),
  'Edit Invitational · R1, Edit Invitational · R2', 'the calendar shows the new name'
);
SELECT is(
  (SELECT string_agg(r.round_number || ':' || pr.entered_total, ' ') FROM public.golf_tournament_player_rounds pr JOIN public.golf_tournament_rounds r USING (round_event_id) WHERE r.tournament_id = current_setting('tour.id')::uuid)
  || ' ' || pg_temp.now_rounds(),
  '1:72 c:1:11-03 b:2:11-05', 'no score changed round and no day moved'
);

-- 5. A payload with no ids (an app from before this file) pairs by number.
SELECT lives_ok(
  $$SELECT pg_temp.edit('{"name": "Edit Classic"}', '- 2026-11-03', '- 2026-11-05')$$,
  'with no ids and nothing moved, the name still saves'
);

SELECT * FROM finish();
ROLLBACK;
