-- pgTAP contract for 20261211150000_golf_coachhelm_ask_digests.sql (CoachHelm
-- Ask digests, held).
--
-- A digest is the coach's own: the coach it was written for reads it; a second
-- coach on the same team does not read the
-- first coach's row; a coach of another team, a player on the team and anon
-- read nothing; a coach who has left the
-- team's staff no longer reads it; authenticated cannot insert, update or
-- delete (service role only). The service role
-- (the cron) writes, and a second digest of the same event for the same coach
-- is refused by the unique key (23505), which
-- is what makes the cron safe to re-run.
--
-- Plan arithmetic: 3 structure + 1 own + 1 same-team other coach + 1 other team
-- + 1 player + 3 writes refused
--   + 1 left staff + 2 anon + 1 service-role insert + 1 duplicate refused = 15.

BEGIN;
\ir _helpers.sql

SELECT plan(15);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000931001', 'coach@digest.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000931002', 'assistant@digest.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000931003', 'other@digest.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000931004', 'player@digest.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000931201', 'Digest Org', 'college'),
    ('00000000-0000-0000-0000-000000931202', 'Other Digest Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000000931301', 'Digest Team', 'GDIGST1', '00000000-0000-0000-0000-000000931201'),
    ('00000000-0000-0000-0000-000000931302', 'Other Digest Team', 'GDIGST2', '00000000-0000-0000-0000-000000931202')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000931401', '00000000-0000-0000-0000-000000931001', '00000000-0000-0000-0000-000000931201'),
    ('00000000-0000-0000-0000-000000931402', '00000000-0000-0000-0000-000000931002', '00000000-0000-0000-0000-000000931201'),
    ('00000000-0000-0000-0000-000000931403', '00000000-0000-0000-0000-000000931003', '00000000-0000-0000-0000-000000931202')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931401'),
    ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931402'),
    ('00000000-0000-0000-0000-000000931302', '00000000-0000-0000-0000-000000931403')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000931504', '00000000-0000-0000-0000-000000931004', 'Digest', 'Player')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931504', 'active')
  ON CONFLICT DO NOTHING;

  -- The head coach's digest of one event. The assistant gets their own row in
  -- production; none is written here, so the
  -- assistant reading zero rows proves they cannot read the head coach's.
  INSERT INTO public.golf_coachhelm_ask_digests (id, team_id, coach_id, event_kind, event_id, event_name, finished_at, lines) VALUES
    ('00000000-0000-0000-0000-000000931601', '00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931401',
     'tournament', '00000000-0000-0000-0000-000000931701', 'Spring Invitational', now(), '[{"id":"l1","text":"x","question":"y"}]');
END $$;

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_coachhelm_ask_digests'::regclass), 'RLS is on for golf_coachhelm_ask_digests');
SELECT policies_are('public', 'golf_coachhelm_ask_digests', ARRAY['golf_coachhelm_ask_digests_select_own'], 'one policy: the coach reads their own digest');
SELECT ok(
  (SELECT qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_ask_digests' AND policyname = 'golf_coachhelm_ask_digests_select_own') LIKE '%current_coach_id()%is_golf_team_coach(team_id)%',
  'the read policy is the coach''s own row, while on the team''s staff');

SET LOCAL role TO authenticated;

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931001", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coachhelm_ask_digests), 1, 'the coach reads their own digest');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931002", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coachhelm_ask_digests), 0, 'another coach on the same team cannot read it');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931003", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coachhelm_ask_digests), 0, 'a coach of another team reads nothing');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931004", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coachhelm_ask_digests), 0, 'a player on the team reads nothing');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931001", "role": "authenticated"}';
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_ask_digests (team_id, coach_id, event_kind, event_id, event_name, finished_at, lines)
    VALUES ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931401', 'qualifier',
            '00000000-0000-0000-0000-000000931702', 'Fall qualifier', now(), '[]')$$,
  '42501', NULL, 'even the coach cannot write a digest (service role only)');
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_ask_digests SET event_name = 'changed' WHERE id = '00000000-0000-0000-0000-000000931601'$$,
  '42501', NULL, 'the coach cannot change a digest');
SELECT throws_ok(
  $$DELETE FROM public.golf_coachhelm_ask_digests WHERE id = '00000000-0000-0000-0000-000000931601'$$,
  '42501', NULL, 'the coach cannot delete a digest');

RESET role;
DELETE FROM public.golf_team_coach_staff
WHERE team_id = '00000000-0000-0000-0000-000000931301' AND coach_id = '00000000-0000-0000-0000-000000931401';
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000931001", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coachhelm_ask_digests), 0, 'a coach who left the team''s staff no longer reads it');

RESET role;
SELECT ok(NOT has_table_privilege('anon', 'public.golf_coachhelm_ask_digests', 'SELECT'), 'anon cannot read golf_coachhelm_ask_digests');
SELECT ok(NOT has_table_privilege('anon', 'public.golf_coachhelm_ask_digests', 'INSERT'), 'anon cannot write golf_coachhelm_ask_digests');

SET LOCAL role TO service_role;
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_ask_digests (team_id, coach_id, event_kind, event_id, event_name, finished_at, lines)
    VALUES ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931402', 'tournament',
            '00000000-0000-0000-0000-000000931701', 'Spring Invitational', now(), '[]')$$,
  'the service role writes a digest');
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_ask_digests (team_id, coach_id, event_kind, event_id, event_name, finished_at, lines)
    VALUES ('00000000-0000-0000-0000-000000931301', '00000000-0000-0000-0000-000000931402', 'tournament',
            '00000000-0000-0000-0000-000000931701', 'Spring Invitational', now(), '[]')$$,
  '23505', NULL, 'a second digest of the same event for the same coach is refused');
RESET role;

SELECT * FROM finish();
ROLLBACK;
