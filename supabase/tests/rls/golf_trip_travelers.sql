-- pgTAP contract for a trip's own traveler list
-- (20261223080100_golf_trip_travelers.sql): the list outlives the calendar
-- event, only the team's coach writes it, it takes only the team's active
-- players, and a player reads only their own place on it.

BEGIN;
\ir _helpers.sql

SELECT plan(14);

-- Seed. Ids use the 0000...0182xxx range. Coach 1 has team 1 (players 1, 2),
-- coach 2 has team 2 (player 3). Trip 1 is linked to an event, trip 2 is not.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000182001', 'coach1@travelers.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000182002', 'coach2@travelers.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000182011', 'p1@travelers.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000182012', 'p2@travelers.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000182013', 'p3@travelers.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000182201', 'Travelers Org', 'college')
  ON CONFLICT DO NOTHING;
  -- A school has one team per gender, so the two teams differ in it.
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    ('00000000-0000-0000-0000-000000182301', 'Travelers One', 'GTRAVEL1', '00000000-0000-0000-0000-000000182201', 'mens'),
    ('00000000-0000-0000-0000-000000182302', 'Travelers Two', 'GTRAVEL2', '00000000-0000-0000-0000-000000182201', 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000182401', '00000000-0000-0000-0000-000000182001', '00000000-0000-0000-0000-000000182201'),
    ('00000000-0000-0000-0000-000000182402', '00000000-0000-0000-0000-000000182002', '00000000-0000-0000-0000-000000182201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000182301', '00000000-0000-0000-0000-000000182401'),
    ('00000000-0000-0000-0000-000000182302', '00000000-0000-0000-0000-000000182402')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000182501', '00000000-0000-0000-0000-000000182011', 'P', 'One'),
    ('00000000-0000-0000-0000-000000182502', '00000000-0000-0000-0000-000000182012', 'P', 'Two'),
    ('00000000-0000-0000-0000-000000182503', '00000000-0000-0000-0000-000000182013', 'P', 'Three')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000182301', '00000000-0000-0000-0000-000000182501', 'active'),
    ('00000000-0000-0000-0000-000000182301', '00000000-0000-0000-0000-000000182502', 'active'),
    ('00000000-0000-0000-0000-000000182302', '00000000-0000-0000-0000-000000182503', 'active')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time) VALUES
    ('00000000-0000-0000-0000-000000182601', '00000000-0000-0000-0000-000000182301', 'Away event', 'tournament', now() + interval '7 days');
  INSERT INTO public.golf_travel_itineraries (id, team_id, event_id, event_name, departure_date) VALUES
    ('00000000-0000-0000-0000-000000182701', '00000000-0000-0000-0000-000000182301', '00000000-0000-0000-0000-000000182601', 'Linked trip', current_date + 6),
    ('00000000-0000-0000-0000-000000182702', '00000000-0000-0000-0000-000000182301', NULL, 'Plain trip', current_date + 20);
END $$;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000182001", "role": "authenticated"}';

SELECT is(
  (SELECT count(*) FROM public.golf_travel_itineraries
    WHERE team_id = '00000000-0000-0000-0000-000000182301' AND whole_team IS NOT NULL),
  0::bigint, 'a trip nobody chose travelers for says so: no answer is made up');

SELECT lives_ok(
  $$SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', false,
      ARRAY['00000000-0000-0000-0000-000000182501', '00000000-0000-0000-0000-000000182502']::uuid[])$$,
  'the team''s coach sets who travels');
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers WHERE trip_id = '00000000-0000-0000-0000-000000182701'),
  2::bigint, 'both players are on the trip');

SELECT throws_ok(
  $$SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', false,
      ARRAY['00000000-0000-0000-0000-000000182503']::uuid[])$$,
  '42501', NULL, 'a player from another team can''t be put on the trip');
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers WHERE trip_id = '00000000-0000-0000-0000-000000182701'),
  2::bigint, 'and the refused save changed nothing');

-- The event goes, by whichever path. The trip and its travelers stay.
RESET role;
DELETE FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000182601';
SET LOCAL role TO authenticated;
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers AS w
     JOIN public.golf_travel_itineraries AS t ON t.id = w.trip_id
    WHERE t.id = '00000000-0000-0000-0000-000000182701' AND t.event_id IS NULL AND t.whole_team = false),
  2::bigint, 'deleting the calendar event leaves the travelers on the trip');

SELECT lives_ok(
  $$SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', false,
      ARRAY['00000000-0000-0000-0000-000000182501']::uuid[])$$,
  'the coach takes one player off');
SELECT is(
  (SELECT array_agg(player_id) FROM public.golf_trip_travelers WHERE trip_id = '00000000-0000-0000-0000-000000182701'),
  ARRAY['00000000-0000-0000-0000-000000182501']::uuid[], 'only the other is left');

-- Another team's coach.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000182002", "role": "authenticated"}';
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers), 0::bigint,
  'another team''s coach sees no travelers');
SELECT throws_ok(
  $$SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', true, NULL)$$,
  '42501', NULL, 'and can''t change them');

-- The player on the trip, then the one who is not.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000182011", "role": "authenticated"}';
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers), 1::bigint,
  'a traveler reads their own place');
SELECT throws_ok(
  $$SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', true, NULL)$$,
  '42501', NULL, 'a player can''t change the travelers');
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000182012", "role": "authenticated"}';
SELECT is(
  (SELECT count(*) FROM public.golf_trip_travelers), 0::bigint,
  'a player who is not on it reads nobody');

-- Whole team keeps no list.
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000182001", "role": "authenticated"}';
SELECT public.set_golf_trip_travelers('00000000-0000-0000-0000-000000182701', true, NULL);
SELECT is(
  (SELECT t.whole_team::text || ':' || (SELECT count(*) FROM public.golf_trip_travelers AS w WHERE w.trip_id = t.id)
     FROM public.golf_travel_itineraries AS t WHERE t.id = '00000000-0000-0000-0000-000000182701'),
  'true:0', 'whole team is one answer, not a list that goes stale');

SELECT * FROM finish();
ROLLBACK;
