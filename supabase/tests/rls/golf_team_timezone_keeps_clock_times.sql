-- pgTAP contract for changing a team's timezone and keeping the clock times
-- (20261223234500_golf_team_timezone_keeps_clock_times.sql).

BEGIN;
\ir _helpers.sql

SELECT plan(24);

-- Seed. Ids use the 0000...0200xxx range. Coach 1 has team 1 (player 1),
-- coach 2 has team 2. Team 1 is on Eastern time and moves to Arizona, which
-- never changes its clocks: the two are 2 or 3 hours apart by the date.
DO $$
DECLARE
  -- Midnight today on the team's clock, before the change.
  d timestamp := date_trunc('day', now() AT TIME ZONE 'America/New_York');
  z text := 'America/New_York';
  t uuid := '00000000-0000-0000-0000-000000200301';
  c uuid := '00000000-0000-0000-0000-000000200401';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000200001', 'coach1@zone.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000200002', 'coach2@zone.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000200011', 'p1@zone.test', 'authenticated');
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000200201', 'Zone Org', 'college');
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t, 'Zone One', 'GZONE01', '00000000-0000-0000-0000-000000200201', 'mens'),
    ('00000000-0000-0000-0000-000000200302', 'Zone Two', 'GZONE02', '00000000-0000-0000-0000-000000200201', 'womens');
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    (c, '00000000-0000-0000-0000-000000200001', '00000000-0000-0000-0000-000000200201'),
    ('00000000-0000-0000-0000-000000200402', '00000000-0000-0000-0000-000000200002', '00000000-0000-0000-0000-000000200201');
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    (t, c),
    ('00000000-0000-0000-0000-000000200302', '00000000-0000-0000-0000-000000200402');
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000200501', '00000000-0000-0000-0000-000000200011', 'P', 'One');
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    (t, '00000000-0000-0000-0000-000000200501', 'active');
  INSERT INTO public.golf_team_settings (team_id, timezone, default_tees) VALUES (t, z, 'gold')
  ON CONFLICT (team_id) DO UPDATE SET timezone = excluded.timezone, default_tees = excluded.default_tees;

  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time, end_time, all_day, rsvp_deadline) VALUES
    ('00000000-0000-0000-0000-000000200601', t, 'Practice', 'practice', (d + interval '10 days 15 hours') AT TIME ZONE z, (d + interval '10 days 17 hours') AT TIME ZONE z, false, (d + interval '9 days 20 hours') AT TIME ZONE z),
    ('00000000-0000-0000-0000-000000200602', t, 'Half a year on', 'meeting', (d + interval '182 days 7 hours') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200603', t, 'Moved lately', 'meeting', (d + interval '12 days 9 hours') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200604', t, 'Past', 'practice', (d - interval '3 days') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200605', t, 'All day', 'travel', ((d + interval '14 days')::date)::timestamp AT TIME ZONE 'UTC', NULL, true, (d + interval '13 days 18 hours') AT TIME ZONE z),
    ('00000000-0000-0000-0000-000000200606', t, 'A class', 'class', (d + interval '5 days 10 hours') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200607', '00000000-0000-0000-0000-000000200302', 'The other team', 'practice', (d + interval '10 days 15 hours') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200611', t, 'Round 1', 'tournament', (d + interval '20 days 8 hours') AT TIME ZONE z, NULL, false, NULL),
    ('00000000-0000-0000-0000-000000200612', t, 'Round 2', 'tournament', (d + interval '21 days 8 hours') AT TIME ZONE z, NULL, false, NULL);
  -- The coach moved one from 9:00 to 10:00 before this: players see "moved".
  UPDATE public.golf_events SET start_time = (d + interval '12 days 10 hours') AT TIME ZONE z
   WHERE id = '00000000-0000-0000-0000-000000200603';

  INSERT INTO public.golf_practice_plans (id, team_id, event_id, title, body, created_by, starts_at, ends_at, publish_at, publish_at_set_by) VALUES
    ('00000000-0000-0000-0000-000000200701', t, '00000000-0000-0000-0000-000000200601', 'Plan', '{}', '00000000-0000-0000-0000-000000200001', (d + interval '10 days 15 hours 30 minutes') AT TIME ZONE z, (d + interval '10 days 16 hours 30 minutes') AT TIME ZONE z, (d + interval '9 days 18 hours') AT TIME ZONE z, '00000000-0000-0000-0000-000000200001');

  INSERT INTO public.golf_tournaments (id, team_id, name, start_date, end_date) VALUES
    ('00000000-0000-0000-0000-000000200801', t, 'Open', (d + interval '20 days')::date, (d + interval '21 days')::date);
  INSERT INTO public.golf_tournament_rounds (round_event_id, tournament_id, team_id, round_number, first_tee_at)
  SELECT e.id, '00000000-0000-0000-0000-000000200801', t, row_number() OVER (ORDER BY e.start_time), e.start_time
    FROM public.golf_events e WHERE e.event_type = 'tournament' AND e.team_id = t;
END $$;

-- Every time as it stood, on the clock the team read it by.
CREATE TEMP TABLE zone_was AS
SELECT id, start_time, end_time, rsvp_deadline, metadata,
       start_time AT TIME ZONE 'America/New_York' AS at,
       end_time AT TIME ZONE 'America/New_York' AS until,
       rsvp_deadline AT TIME ZONE 'America/New_York' AS reply_by
  FROM public.golf_events WHERE id::text LIKE '00000000-0000-0000-0000-0000002006%';
GRANT SELECT ON zone_was TO authenticated;

SELECT ok(
  (SELECT metadata ? 'change' FROM zone_was WHERE id = '00000000-0000-0000-0000-000000200603'),
  'the seed has an event players are being told was moved'
);

SELECT ok(NOT has_function_privilege('anon', 'public.golf_team_change_timezone(uuid,text)', 'execute'), 'a visitor cannot call it');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_zone_shift_mark(jsonb,text,text)', 'execute'), 'nobody signed in calls the helper');

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000200011", "role": "authenticated"}';
SELECT throws_ok(
  $q$SELECT public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'America/Phoenix')$q$,
  '42501', 'team_timezone_forbidden', 'a player cannot change the team timezone'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000200002", "role": "authenticated"}';
SELECT throws_ok(
  $q$SELECT public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'America/Phoenix')$q$,
  '42501', 'team_timezone_forbidden', 'nor can another team''s coach'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000200001", "role": "authenticated"}';
SELECT throws_ok(
  $q$SELECT public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'Mars/Olympus')$q$,
  '22023', 'team_timezone_unknown', 'a timezone that does not exist is refused'
);
SELECT is(
  public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'America/New_York'),
  0, 'the timezone it has already moves nothing'
);
SELECT is(
  public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'America/Phoenix'),
  6, 'the coach changes it: five timed events, and the all-day one for its reply deadline'
);
RESET role;
-- What a commit would run: tournament rounds follow their events.
SET CONSTRAINTS ALL IMMEDIATE;

SELECT is(
  (SELECT timezone || ' ' || default_tees FROM public.golf_team_settings WHERE team_id = '00000000-0000-0000-0000-000000200301'),
  'America/Phoenix gold', 'the timezone is saved and the other settings are as they were'
);
SELECT is(
  (SELECT count(*) FROM public.golf_events e JOIN zone_was w USING (id)
    WHERE w.id::text ~ '(601|602|603|611|612)$'
      AND e.start_time AT TIME ZONE 'America/Phoenix' = w.at
      AND e.start_time <> w.start_time),
  5::bigint, 'five coming events read at the same clock time, so each is a new moment'
);
SELECT is(
  (SELECT e.end_time AT TIME ZONE 'America/Phoenix' FROM public.golf_events e WHERE e.id = '00000000-0000-0000-0000-000000200601'),
  (SELECT until FROM zone_was WHERE id = '00000000-0000-0000-0000-000000200601'), 'the end keeps its clock time'
);
SELECT is(
  (SELECT count(*) FROM public.golf_events e JOIN zone_was w USING (id)
    WHERE w.id::text ~ '(601|605)$' AND e.rsvp_deadline AT TIME ZONE 'America/Phoenix' = w.reply_by),
  2::bigint, 'and so does the reply deadline, an all-day event''s too'
);
SELECT is(
  (SELECT count(*) FROM public.golf_events e JOIN zone_was w USING (id)
    WHERE w.id::text ~ '(604|605|606|607)$' AND e.start_time = w.start_time),
  4::bigint, 'a past event, an all-day one, a class and the other team''s practice stay where they are'
);
SELECT is(
  (SELECT count(*) FROM public.golf_events e JOIN zone_was w USING (id)
    WHERE w.id::text !~ '603$' AND e.metadata ? 'change'),
  0::bigint, 'no event is marked as changed'
);
SELECT is(
  (SELECT (e.metadata -> 'change' -> 'from' ->> 'start_time')::timestamptz AT TIME ZONE 'America/Phoenix' FROM public.golf_events e WHERE e.id = '00000000-0000-0000-0000-000000200603'),
  (SELECT (w.metadata -> 'change' -> 'from' ->> 'start_time')::timestamptz AT TIME ZONE 'America/New_York' FROM zone_was w WHERE w.id = '00000000-0000-0000-0000-000000200603'),
  'an event already marked as moved still says the clock time it moved from'
);
SELECT is(
  (SELECT (e.metadata -> 'change') - 'from'::text FROM public.golf_events e WHERE e.id = '00000000-0000-0000-0000-000000200603'),
  (SELECT (w.metadata -> 'change') - 'from'::text FROM zone_was w WHERE w.id = '00000000-0000-0000-0000-000000200603'),
  'and nothing else in its mark'
);
SELECT ok(
  (SELECT bool_and(updated_at >= now()) FROM public.golf_events WHERE id::text ~ '(601|602|603|611|612)$' AND team_id = '00000000-0000-0000-0000-000000200301'),
  'a subscribed calendar sees each moved event as updated'
);
SELECT is(
  (SELECT to_char(starts_at AT TIME ZONE 'America/Phoenix', 'HH24:MI') || ' ' || to_char(ends_at AT TIME ZONE 'America/Phoenix', 'HH24:MI') || ' ' || to_char(publish_at AT TIME ZONE 'America/Phoenix', 'HH24:MI')
     FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000200701'),
  '15:30 16:30 18:00', 'the practice plan moved once, and is shared at the clock time the coach set'
);
SELECT is(
  (SELECT count(*) FROM public.golf_tournament_rounds r JOIN public.golf_events e ON e.id = r.round_event_id
    WHERE r.tournament_id = '00000000-0000-0000-0000-000000200801' AND r.first_tee_at = e.start_time
      AND to_char(r.first_tee_at AT TIME ZONE 'America/Phoenix', 'HH24:MI') = '08:00'),
  2::bigint, 'both tournament rounds tee off at the same clock time'
);
SELECT is(
  (SELECT end_date - start_date FROM public.golf_tournaments WHERE id = '00000000-0000-0000-0000-000000200801'),
  1, 'and the tournament keeps its two days'
);

-- And back: the times and the mark are exactly as they were.
SET LOCAL role TO authenticated;
SELECT is(
  public.golf_team_change_timezone('00000000-0000-0000-0000-000000200301', 'America/New_York'),
  6, 'the coach changes it back'
);
RESET role;
SELECT is(
  (SELECT count(*) FROM public.golf_events e JOIN zone_was w USING (id)
    WHERE e.start_time = w.start_time AND e.end_time IS NOT DISTINCT FROM w.end_time
      AND e.rsvp_deadline IS NOT DISTINCT FROM w.rsvp_deadline AND e.metadata = w.metadata),
  9::bigint, 'changing back puts every event where it was'
);

-- An edit after it is a change again: the quiet is only for the move.
UPDATE public.golf_events SET start_time = start_time + interval '1 hour' WHERE id = '00000000-0000-0000-0000-000000200602';
SELECT ok(
  (SELECT metadata ? 'change' FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000200602'),
  'a real edit after it is marked as usual'
);
SELECT is(
  (SELECT timezone FROM public.golf_team_settings WHERE team_id = '00000000-0000-0000-0000-000000200302'),
  NULL, 'the other team''s settings are untouched'
);

SELECT * FROM finish();
ROLLBACK;
