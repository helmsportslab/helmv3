-- pgTAP contract for what a player may read
-- (20261223080200_golf_players_read_their_own.sql): their own tasks and trips
-- and the published posts sent to them; a coach reads what they did before.

BEGIN;
\ir _helpers.sql

SELECT plan(22);

-- Seed. Ids use the 0000...0183xxx range. Coach 1 has team 1 (players 1, 2),
-- coach 2 has team 2 (player 3). Player 2 is the one left out of everything
-- meant for player 1. Player 4 asked to join team 1 and is still pending.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000183001', 'coach1@ownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000183002', 'coach2@ownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000183011', 'p1@ownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000183012', 'p2@ownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000183013', 'p3@ownreads.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000183014', 'p4@ownreads.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000183201', 'Own reads Org', 'college')
  ON CONFLICT DO NOTHING;
  -- A school has one team per gender, so the two teams differ in it.
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    ('00000000-0000-0000-0000-000000183301', 'Own reads One', 'GOWNRD1', '00000000-0000-0000-0000-000000183201', 'mens'),
    ('00000000-0000-0000-0000-000000183302', 'Own reads Two', 'GOWNRD2', '00000000-0000-0000-0000-000000183201', 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000183401', '00000000-0000-0000-0000-000000183001', '00000000-0000-0000-0000-000000183201'),
    ('00000000-0000-0000-0000-000000183402', '00000000-0000-0000-0000-000000183002', '00000000-0000-0000-0000-000000183201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000183301', '00000000-0000-0000-0000-000000183401'),
    ('00000000-0000-0000-0000-000000183302', '00000000-0000-0000-0000-000000183402')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000183501', '00000000-0000-0000-0000-000000183011', 'P', 'One'),
    ('00000000-0000-0000-0000-000000183502', '00000000-0000-0000-0000-000000183012', 'P', 'Two'),
    ('00000000-0000-0000-0000-000000183503', '00000000-0000-0000-0000-000000183013', 'P', 'Three'),
    ('00000000-0000-0000-0000-000000183504', '00000000-0000-0000-0000-000000183014', 'P', 'Four')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000183301', '00000000-0000-0000-0000-000000183501', 'active'),
    ('00000000-0000-0000-0000-000000183301', '00000000-0000-0000-0000-000000183502', 'active'),
    ('00000000-0000-0000-0000-000000183302', '00000000-0000-0000-0000-000000183503', 'active'),
    ('00000000-0000-0000-0000-000000183301', '00000000-0000-0000-0000-000000183504', 'pending')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time) VALUES
    ('00000000-0000-0000-0000-000000183601', '00000000-0000-0000-0000-000000183301', 'Away event', 'tournament', now() + interval '7 days');
  INSERT INTO public.golf_event_attendance (event_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000183601', '00000000-0000-0000-0000-000000183501', 'pending');
  INSERT INTO public.golf_travel_itineraries (id, team_id, event_id, event_name, departure_date, whole_team, room_assignments) VALUES
    ('00000000-0000-0000-0000-000000183701', '00000000-0000-0000-0000-000000183301', '00000000-0000-0000-0000-000000183601', 'By its event', current_date + 6, NULL, '{"text": "Room 1"}'),
    ('00000000-0000-0000-0000-000000183702', '00000000-0000-0000-0000-000000183301', NULL, 'By its list', current_date + 20, false, '{"text": "Room 2"}'),
    ('00000000-0000-0000-0000-000000183703', '00000000-0000-0000-0000-000000183301', NULL, 'Whole team', current_date + 30, true, NULL),
    ('00000000-0000-0000-0000-000000183704', '00000000-0000-0000-0000-000000183301', NULL, 'Nobody chose', current_date + 40, NULL, NULL);
  INSERT INTO public.golf_trip_travelers (trip_id, player_id) VALUES
    ('00000000-0000-0000-0000-000000183702', '00000000-0000-0000-0000-000000183501');
  INSERT INTO public.golf_tasks (id, team_id, title, assigned_by) VALUES
    ('00000000-0000-0000-0000-000000183801', '00000000-0000-0000-0000-000000183301', 'For player 1', '00000000-0000-0000-0000-000000183401');
  INSERT INTO public.golf_task_assignments (task_id, player_id) VALUES
    ('00000000-0000-0000-0000-000000183801', '00000000-0000-0000-0000-000000183501');
  INSERT INTO public.golf_announcements (id, team_id, title, body, created_by, published_at) VALUES
    ('00000000-0000-0000-0000-000000183901', '00000000-0000-0000-0000-000000183301', 'To player 1', 'x', '00000000-0000-0000-0000-000000183401', now()),
    ('00000000-0000-0000-0000-000000183902', '00000000-0000-0000-0000-000000183301', 'To everyone', 'x', '00000000-0000-0000-0000-000000183401', now()),
    ('00000000-0000-0000-0000-000000183903', '00000000-0000-0000-0000-000000183301', 'Not published', 'x', '00000000-0000-0000-0000-000000183401', NULL);
  INSERT INTO public.golf_announcement_recipients (announcement_id, player_id) VALUES
    ('00000000-0000-0000-0000-000000183901', '00000000-0000-0000-0000-000000183501');
END $$;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000183011", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_tasks
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  1::bigint, 'a player reads a task assigned to them'
);
SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  4::bigint, 'a player reads every trip they are on, by event, list or whole team'
);
SELECT is(
  (SELECT count(*) FROM public.golf_team_trips_in_brief('00000000-0000-0000-0000-000000183301')),
  0::bigint, 'and has no other trip to hear of'
);
SELECT is(
  (SELECT count(*) FROM public.golf_announcements
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  2::bigint, 'a player reads published posts sent to them, not the unpublished one'
);
SELECT lives_ok(
  $q$INSERT INTO public.golf_announcement_acknowledgements (announcement_id, player_id) VALUES ('00000000-0000-0000-0000-000000183901', '00000000-0000-0000-0000-000000183501')$q$,
  'a player acknowledges a post sent to them'
);
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000183012", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_tasks
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  0::bigint, 'a player reads no task given only to a teammate'
);
SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  2::bigint, 'a player left off reads the whole team trips only'
);
SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301' AND room_assignments IS NOT NULL),
  0::bigint, 'and no rooms of the others'
);
SELECT is(
  (SELECT string_agg(event_name || ' ' || (departure_date - current_date), ', ')
    FROM public.golf_team_trips_in_brief('00000000-0000-0000-0000-000000183301')),
  'By its event 6, By its list 20', 'the others are told by name and date'
);
SELECT is(
  (SELECT count(*) FROM public.golf_announcements
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  1::bigint, 'a player reads no post sent to a teammate, nor an unpublished one'
);
SELECT throws_ok(
  $q$INSERT INTO public.golf_announcement_acknowledgements (announcement_id, player_id) VALUES ('00000000-0000-0000-0000-000000183901', '00000000-0000-0000-0000-000000183502')$q$,
  '42501', NULL, 'a player can''t acknowledge a post sent to a teammate'
);
SELECT throws_ok(
  $q$INSERT INTO public.golf_announcement_acknowledgements (announcement_id, player_id) VALUES ('00000000-0000-0000-0000-000000183903', '00000000-0000-0000-0000-000000183502')$q$,
  '42501', NULL, 'a player can''t acknowledge an unpublished post'
);
SELECT lives_ok(
  $q$INSERT INTO public.golf_announcement_acknowledgements (announcement_id, player_id) VALUES ('00000000-0000-0000-0000-000000183902', '00000000-0000-0000-0000-000000183502')$q$,
  'a player still acknowledges a post to everyone'
);
SELECT throws_ok(
  $q$INSERT INTO public.golf_task_assignments (task_id, player_id) VALUES ('00000000-0000-0000-0000-000000183801', '00000000-0000-0000-0000-000000183502')$q$,
  '42501', NULL, 'a player can''t put themselves on a teammate''s task'
);
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000183013", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_team_trips_in_brief('00000000-0000-0000-0000-000000183301')),
  0::bigint, 'another team hears nothing of these trips'
);
SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  0::bigint, 'nor reads them'
);
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000183014", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  0::bigint, 'a member who isn''t active reads no trip, a whole team one included'
);
SELECT is(
  (SELECT count(*) FROM public.golf_team_trips_in_brief('00000000-0000-0000-0000-000000183301')),
  0::bigint, 'nor hears of one'
);
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000183001", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_tasks
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  1::bigint, 'the coach still reads every task'
);
SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  4::bigint, 'the coach still reads every trip'
);
SELECT is(
  (SELECT count(*) FROM public.golf_announcements
    WHERE team_id = '00000000-0000-0000-0000-000000183301'),
  3::bigint, 'the coach still reads every post, unpublished too'
);
RESET role;
SET LOCAL role TO anon;
SELECT throws_ok(
  $q$SELECT * FROM public.golf_team_trips_in_brief('00000000-0000-0000-0000-000000183301')$q$,
  '42501', NULL, 'nobody signed out can ask'
);
RESET role;

SELECT * FROM finish();
ROLLBACK;
