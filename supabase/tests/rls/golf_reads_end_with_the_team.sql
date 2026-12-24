-- pgTAP contract for 20261223231000_golf_reads_end_with_the_team.sql.
--
-- 1. A removed player reads none of the program's coaches; an active, an inactive and a pending one still do, and so do the
--    coaches themselves. A coach with no organization still reads their own row.
-- 2. A coach reads a round's figures only for a round they can read: their team's rounds and a member's round with no team,
--    never a member's round for another team. The player still reads all of their own.
--
-- Made-up people, ids in the 0000...0d7xxx range. CA and CA2 coach team TA in organization A; CB coaches team TB in B. On TA:
-- P1 active, P2 inactive, P3 pending, P4 removed. P1 also played for TB before (a round for TB, and their row there is removed).

BEGIN;
\ir _helpers.sql

SELECT plan(19);

SET LOCAL session_replication_role = replica;
DO $$
DECLARE
  n int;
  u constant text := '00000000-0000-0000-0000-0000000d7';
BEGIN
  FOREACH n IN ARRAY ARRAY[1, 2, 3, 4, 11, 12, 13, 14] LOOP
    INSERT INTO auth.users (id, email, role)
    VALUES ((u || lpad(n::text, 3, '0'))::uuid, 'd7-' || n || '@helm.test', 'authenticated');
    INSERT INTO public.users (id, email, role)
    VALUES ((u || lpad(n::text, 3, '0'))::uuid, 'd7-' || n || '@helm.test', CASE WHEN n < 10 THEN 'coach' ELSE 'player' END::public.user_role)
    ON CONFLICT DO NOTHING;
  END LOOP;
  INSERT INTO public.organizations (id, name, type) VALUES
    ((u || '101')::uuid, 'D7 Org A', 'college'), ((u || '102')::uuid, 'D7 Org B', 'college');
  INSERT INTO public.golf_teams (id, name, join_code, gender, organization_id) VALUES
    ((u || '201')::uuid, 'D7 Team A', 'D7TEAMA1', 'mens', (u || '101')::uuid),
    ((u || '202')::uuid, 'D7 Team B', 'D7TEAMB1', 'mens', (u || '102')::uuid);
  INSERT INTO public.golf_coaches (id, user_id, organization_id, full_name) VALUES
    ((u || '301')::uuid, (u || '001')::uuid, (u || '101')::uuid, 'Coach A'),
    ((u || '302')::uuid, (u || '002')::uuid, (u || '101')::uuid, 'Coach A Two'),
    ((u || '303')::uuid, (u || '003')::uuid, (u || '102')::uuid, 'Coach B'),
    ((u || '304')::uuid, (u || '004')::uuid, NULL, 'Coach Alone');
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    ((u || '201')::uuid, (u || '301')::uuid, 'head_coach', true),
    ((u || '201')::uuid, (u || '302')::uuid, 'assistant_coach', false),
    ((u || '202')::uuid, (u || '303')::uuid, 'head_coach', true);
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ((u || '401')::uuid, (u || '011')::uuid, 'One', 'Active'), ((u || '402')::uuid, (u || '012')::uuid, 'Two', 'Inactive'),
    ((u || '403')::uuid, (u || '013')::uuid, 'Three', 'Pending'), ((u || '404')::uuid, (u || '014')::uuid, 'Four', 'Removed');
  INSERT INTO public.golf_team_members (player_id, team_id, status) VALUES
    ((u || '401')::uuid, (u || '201')::uuid, 'active'), ((u || '402')::uuid, (u || '201')::uuid, 'inactive'),
    ((u || '403')::uuid, (u || '201')::uuid, 'pending'), ((u || '404')::uuid, (u || '201')::uuid, 'removed'),
    ((u || '401')::uuid, (u || '202')::uuid, 'removed');
  INSERT INTO public.golf_rounds (id, player_id, team_id, round_date, status, round_type) VALUES
    ((u || '501')::uuid, (u || '401')::uuid, (u || '201')::uuid, CURRENT_DATE, 'completed', 'tournament'),
    ((u || '502')::uuid, (u || '401')::uuid, NULL, CURRENT_DATE, 'completed', 'tournament'),
    ((u || '503')::uuid, (u || '401')::uuid, (u || '202')::uuid, CURRENT_DATE, 'completed', 'tournament'),
    ((u || '504')::uuid, (u || '402')::uuid, (u || '201')::uuid, CURRENT_DATE, 'completed', 'tournament');
  INSERT INTO public.golf_round_stats_cache (round_id, player_id, total_putts) VALUES
    ((u || '501')::uuid, (u || '401')::uuid, 31), ((u || '502')::uuid, (u || '401')::uuid, 32),
    ((u || '503')::uuid, (u || '401')::uuid, 33), ((u || '504')::uuid, (u || '402')::uuid, 34);
END $$;
SET LOCAL session_replication_role = origin;

-- The rules that were there are still there, untouched.
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'golf_coaches' AND cmd = 'SELECT' AND permissive = 'PERMISSIVE'), 1, 'golf_coaches keeps its one reading rule');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'golf_round_stats_cache' AND permissive = 'PERMISSIVE'), 3, 'golf_round_stats_cache keeps its three rules');
SELECT ok(NOT has_function_privilege('anon', to_regprocedure('public.golf_organization_is_current(uuid)'), 'execute'), 'a signed-out visitor cannot call the check');

-- 1. Coaches ----------------------------------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7014", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coaches), 0, 'a removed player reads no coach');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7011", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coaches WHERE organization_id = '00000000-0000-0000-0000-0000000d7101'), 2, 'an active player reads their program''s coaches');
SELECT is((SELECT count(*)::int FROM public.golf_coaches WHERE organization_id = '00000000-0000-0000-0000-0000000d7102'), 0, 'and none of the program they were removed from');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7012", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coaches), 2, 'an inactive player still reads their coaches');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7013", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coaches), 2, 'a pending player still reads their coaches');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7001", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_coaches), 2, 'a coach reads themselves and their colleague');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7004", "role": "authenticated"}';
SELECT is((SELECT full_name FROM public.golf_coaches), 'Coach Alone', 'a coach with no organization reads their own row');
UPDATE public.golf_coaches SET title = 'Head Coach' WHERE user_id = '00000000-0000-0000-0000-0000000d7004';
SELECT is((SELECT title FROM public.golf_coaches), 'Head Coach', 'and still changes it');

-- 2. Round figures ----------------------------------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7001", "role": "authenticated"}';
SELECT is((SELECT total_putts::int FROM public.golf_round_stats_cache WHERE round_id = '00000000-0000-0000-0000-0000000d7501'), 31, 'a coach reads the figures of a round for their team');
SELECT is((SELECT total_putts::int FROM public.golf_round_stats_cache WHERE round_id = '00000000-0000-0000-0000-0000000d7502'), 32, 'and of a member''s round with no team');
SELECT is((SELECT count(*)::int FROM public.golf_round_stats_cache WHERE round_id = '00000000-0000-0000-0000-0000000d7503'), 0, 'but not of a member''s round for another team');
SELECT is((SELECT total_putts::int FROM public.golf_round_stats_cache WHERE round_id = '00000000-0000-0000-0000-0000000d7504'), 34, 'an inactive member''s round for the team still reads');
SELECT is((SELECT count(*)::int FROM public.golf_round_stats_cache c WHERE NOT EXISTS (SELECT 1 FROM public.golf_rounds r WHERE r.id = c.round_id)), 0, 'no figures are read for a round that is not');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7003", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_stats_cache), 0, 'the old team''s coach reads none for a player who left');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d7011", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_stats_cache), 3, 'the player reads all three of their own');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.golf_round_stats_cache WHERE player_id = '00000000-0000-0000-0000-0000000d7401'), 3, 'and no row was changed or lost');

SELECT * FROM finish();
ROLLBACK;
