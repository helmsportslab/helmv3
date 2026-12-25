-- pgTAP contract for who reads golf_prediction_validations
-- (20261222210305_golf_prediction_validations_team_scope.sql).
--
-- The old policy asked for the coach role and never for the team. GROUP 2 fails
-- on it and passes after the migration. GROUP 3 pairs every refusal with a
-- caller who must still read, so a rule that refuses everyone fails too.
--
-- Plan arithmetic: 2 structural + 3 coach A + 2 no-team coach + 1 player
-- + 1 coach B + 1 admin + 1 signed out + 5 writes + 1 service role = 17.

BEGIN;
\ir _helpers.sql

SELECT plan(17);

-- Seed. Ids use the 0000...0173xxx range. Two schools, two teams.
--   users: coach A 01, coach B 02, coach with no team 03, admin 04,
--          player A 05, player B 06
--   rows:  701 and 702 for player A, 703 for player B
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000173001', 'coacha@predscope.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000173002', 'coachb@predscope.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000173003', 'noteam@predscope.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000173004', 'admin@predscope.test',  'authenticated'),
    ('00000000-0000-0000-0000-000000173005', 'playera@predscope.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000173006', 'playerb@predscope.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  -- The sign-up trigger may already have made these rows, all as players.
  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000173001', 'coacha@predscope.test', 'coach'),
    ('00000000-0000-0000-0000-000000173002', 'coachb@predscope.test', 'coach'),
    ('00000000-0000-0000-0000-000000173003', 'noteam@predscope.test', 'coach'),
    ('00000000-0000-0000-0000-000000173004', 'admin@predscope.test',  'admin'),
    ('00000000-0000-0000-0000-000000173005', 'playera@predscope.test', 'player'),
    ('00000000-0000-0000-0000-000000173006', 'playerb@predscope.test', 'player')
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000173201', 'Pred Scope Org A', 'college'),
    ('00000000-0000-0000-0000-000000173202', 'Pred Scope Org B', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000000173301', 'Pred Scope Team A', 'GPREDSCA', '00000000-0000-0000-0000-000000173201'),
    ('00000000-0000-0000-0000-000000173302', 'Pred Scope Team B', 'GPREDSCB', '00000000-0000-0000-0000-000000173202')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000173401', '00000000-0000-0000-0000-000000173001', '00000000-0000-0000-0000-000000173201'),
    ('00000000-0000-0000-0000-000000173402', '00000000-0000-0000-0000-000000173002', '00000000-0000-0000-0000-000000173202')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000173301', '00000000-0000-0000-0000-000000173401'),
    ('00000000-0000-0000-0000-000000173302', '00000000-0000-0000-0000-000000173402')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000173505', '00000000-0000-0000-0000-000000173005', 'Made', 'Up A'),
    ('00000000-0000-0000-0000-000000173506', '00000000-0000-0000-0000-000000173006', 'Made', 'Up B')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000173301', '00000000-0000-0000-0000-000000173505', 'active'),
    ('00000000-0000-0000-0000-000000173302', '00000000-0000-0000-0000-000000173506', 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_prediction_validations
    (id, player_id, predicted_value, actual_value, error, direction) VALUES
    ('00000000-0000-0000-0000-000000173701', '00000000-0000-0000-0000-000000173505', 3, 5, 2, 'underestimate'),
    ('00000000-0000-0000-0000-000000173702', '00000000-0000-0000-0000-000000173505', 4, 4, 0, 'accurate'),
    ('00000000-0000-0000-0000-000000173703', '00000000-0000-0000-0000-000000173506', 1, 6, 5, 'underestimate')
  ON CONFLICT DO NOTHING;
END $$;

-- Rows of this test the current caller can read, as the last three digits.
CREATE FUNCTION pg_temp.seen() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(right(id::text, 3), ',' ORDER BY id), '')
  FROM public.golf_prediction_validations
  WHERE id::text LIKE '00000000-0000-0000-0000-0000001737%'
$$;

-- GROUP 1: structure
SELECT is(
  (SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.golf_prediction_validations'::regclass),
  true, 'row security is on');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_prediction_validations'
      AND (cmd <> 'SELECT' OR roles::text <> '{authenticated}')),
  0, 'only signed-in read rules, no write rule');

-- GROUP 2: refused across teams
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173001", "role": "authenticated"}';
SELECT is(pg_temp.seen(), '701,702', 'coach A reads team A and nothing else');
SELECT is(
  (SELECT count(*)::int FROM public.golf_prediction_validations
    WHERE player_id = '00000000-0000-0000-0000-000000173506'),
  0, 'coach A asking for team B''s player by id gets nothing');
SELECT is(public.is_golf_team_coach('00000000-0000-0000-0000-000000173301'), true,
  'coach A is a coach of team A (the seed is real)');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173003", "role": "authenticated"}';
SELECT is((SELECT role::text FROM public.users WHERE id = '00000000-0000-0000-0000-000000173003'),
  'coach', 'the caller with no team does hold the coach role');
SELECT is(pg_temp.seen(), '', 'a coach login with no team reads nothing');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173005", "role": "authenticated"}';
SELECT is(pg_temp.seen(), '', 'a player reads nothing, as before');

-- GROUP 3: still allowed
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173002", "role": "authenticated"}';
SELECT is(pg_temp.seen(), '703', 'coach B still reads team B');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173004", "role": "authenticated"}';
SELECT is(pg_temp.seen(), '701,702,703', 'an admin still reads every team');

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims TO '{"role": "anon"}';
SELECT is(pg_temp.seen(), '', 'a signed-out caller reads nothing');

-- GROUP 4: nobody but the service role writes
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000173001", "role": "authenticated"}';
SELECT throws_ok(
  $$INSERT INTO public.golf_prediction_validations (player_id, predicted_value, actual_value, error)
    VALUES ('00000000-0000-0000-0000-000000173505', 1, 1, 0)$$,
  '42501', NULL, 'a coach cannot add a row, even for their own player');
UPDATE public.golf_prediction_validations SET actual_value = 99
  WHERE id = '00000000-0000-0000-0000-000000173701';
DELETE FROM public.golf_prediction_validations
  WHERE id = '00000000-0000-0000-0000-000000173702';
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims TO '{"role": "anon"}';
SELECT throws_ok(
  $$INSERT INTO public.golf_prediction_validations (player_id, predicted_value, actual_value, error)
    VALUES ('00000000-0000-0000-0000-000000173505', 1, 1, 0)$$,
  '42501', NULL, 'a signed-out caller cannot add a row');
DELETE FROM public.golf_prediction_validations;
RESET ROLE;
SELECT is((SELECT actual_value::int FROM public.golf_prediction_validations
    WHERE id = '00000000-0000-0000-0000-000000173701'), 5, 'a coach''s change did not land');
SELECT is((SELECT count(*)::int FROM public.golf_prediction_validations
    WHERE id = '00000000-0000-0000-0000-000000173702'), 1, 'a coach''s delete did not land');
SELECT is((SELECT count(*)::int FROM public.golf_prediction_validations
    WHERE id::text LIKE '00000000-0000-0000-0000-0000001737%'), 3, 'a signed-out delete did not land');

-- GROUP 5: the jobs that own this table
SET LOCAL ROLE service_role;
INSERT INTO public.golf_prediction_validations (id, player_id, predicted_value, actual_value, error)
  VALUES ('00000000-0000-0000-0000-000000173704', '00000000-0000-0000-0000-000000173506', 1, 1, 0);
SELECT is(pg_temp.seen(), '701,702,703,704', 'the service role still reads and writes every row');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
