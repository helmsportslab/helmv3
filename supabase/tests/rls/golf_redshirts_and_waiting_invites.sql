-- pgTAP contract for 20261223210000_golf_redshirts_and_waiting_invites.sql.
--
-- 1. Everyone starts as not a redshirt. A coach of the team can set it; the player, a teammate and another team's coach can't. It
--    changes neither the member's status nor their availability.
-- 2. An invite is read, written, sent again and removed by the team's coaches only, and only under the caller's own name.
--
-- Made-up people, ids in the 0000...0d8xxx range. CA and CA2 coach team TA; CB coaches TB. P1 and P2 are active on TA.

BEGIN;
\ir _helpers.sql

SELECT plan(21);

SET LOCAL session_replication_role = replica;
DO $$
DECLARE
  n int;
  u constant text := '00000000-0000-0000-0000-0000000d8';
BEGIN
  FOREACH n IN ARRAY ARRAY[1, 2, 3, 11, 12] LOOP
    INSERT INTO auth.users (id, email, role)
    VALUES ((u || lpad(n::text, 3, '0'))::uuid, 'd8-' || n || '@helm.test', 'authenticated');
    INSERT INTO public.users (id, email, role)
    VALUES ((u || lpad(n::text, 3, '0'))::uuid, 'd8-' || n || '@helm.test', CASE WHEN n < 10 THEN 'coach' ELSE 'player' END::public.user_role)
    ON CONFLICT DO NOTHING;
  END LOOP;
  INSERT INTO public.organizations (id, name, type) VALUES
    ((u || '101')::uuid, 'D8 Org A', 'college'), ((u || '102')::uuid, 'D8 Org B', 'college');
  INSERT INTO public.golf_teams (id, name, join_code, gender, organization_id) VALUES
    ((u || '201')::uuid, 'D8 Team A', 'D8TEAMA1', 'mens', (u || '101')::uuid),
    ((u || '202')::uuid, 'D8 Team B', 'D8TEAMB1', 'mens', (u || '102')::uuid);
  INSERT INTO public.golf_coaches (id, user_id, organization_id, full_name) VALUES
    ((u || '301')::uuid, (u || '001')::uuid, (u || '101')::uuid, 'Coach A'),
    ((u || '302')::uuid, (u || '002')::uuid, (u || '101')::uuid, 'Coach A Two'),
    ((u || '303')::uuid, (u || '003')::uuid, (u || '102')::uuid, 'Coach B');
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    ((u || '201')::uuid, (u || '301')::uuid, 'head_coach', true),
    ((u || '201')::uuid, (u || '302')::uuid, 'assistant_coach', false),
    ((u || '202')::uuid, (u || '303')::uuid, 'head_coach', true);
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ((u || '401')::uuid, (u || '011')::uuid, 'One', 'Active'), ((u || '402')::uuid, (u || '012')::uuid, 'Two', 'Active');
  INSERT INTO public.golf_team_members (player_id, team_id, status) VALUES
    ((u || '401')::uuid, (u || '201')::uuid, 'active'), ((u || '402')::uuid, (u || '201')::uuid, 'active');
END $$;
SET LOCAL session_replication_role = origin;

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.golf_player_invites')), 'row security is on for the invites');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'golf_player_invites'), 4, 'one rule for each command');
SELECT ok(NOT has_table_privilege('anon', 'public.golf_player_invites', 'select'), 'a signed-out visitor has no access to the invites');
SELECT is((SELECT count(*)::int FROM public.golf_team_members WHERE redshirt), 0, 'nobody starts as a redshirt');

-- 1. Redshirt ---------------------------------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8011", "role": "authenticated"}';
UPDATE public.golf_team_members SET redshirt = true WHERE player_id = '00000000-0000-0000-0000-0000000d8401';
UPDATE public.golf_team_members SET redshirt = true WHERE player_id = '00000000-0000-0000-0000-0000000d8402';
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8003", "role": "authenticated"}';
UPDATE public.golf_team_members SET redshirt = true WHERE team_id = '00000000-0000-0000-0000-0000000d8201';
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.golf_team_members WHERE redshirt), 0, 'a player cannot mark themselves or a teammate, nor another team''s coach');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8002", "role": "authenticated"}';
UPDATE public.golf_team_members SET redshirt = true WHERE player_id = '00000000-0000-0000-0000-0000000d8401';
SELECT is((SELECT redshirt FROM public.golf_team_members WHERE player_id = '00000000-0000-0000-0000-0000000d8401'), true, 'any coach of the team can mark a redshirt');
SELECT is((SELECT status::text || ' ' || availability FROM public.golf_team_members WHERE player_id = '00000000-0000-0000-0000-0000000d8401'), 'active available', 'their status and availability are as they were');
UPDATE public.golf_team_members SET redshirt = false WHERE player_id = '00000000-0000-0000-0000-0000000d8401';
SELECT is((SELECT count(*)::int FROM public.golf_team_members WHERE redshirt), 0, 'and can end it');

-- 2. Invites ----------------------------------------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8001", "role": "authenticated"}';
SELECT lives_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by) VALUES ('00000000-0000-0000-0000-0000000d8201', 'eli@helm.test', '00000000-0000-0000-0000-0000000d8001')$$, 'a coach records an invite for their team');
SELECT throws_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by) VALUES ('00000000-0000-0000-0000-0000000d8202', 'eli@helm.test', '00000000-0000-0000-0000-0000000d8001')$$, '42501', NULL, 'never for another team');
SELECT throws_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by) VALUES ('00000000-0000-0000-0000-0000000d8201', 'mia@helm.test', '00000000-0000-0000-0000-0000000d8002')$$, '42501', NULL, 'never under someone else''s name');
SELECT throws_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by) VALUES ('00000000-0000-0000-0000-0000000d8201', 'Eli@Helm.test', '00000000-0000-0000-0000-0000000d8001')$$, '23514', NULL, 'an address is kept in one form, so it is listed once');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8002", "role": "authenticated"}';
SELECT is((SELECT string_agg(email, ',') FROM public.golf_player_invites), 'eli@helm.test', 'the team''s other coach sees it');
SELECT lives_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by, sent_at) VALUES ('00000000-0000-0000-0000-0000000d8201', 'eli@helm.test', '00000000-0000-0000-0000-0000000d8002', now()) ON CONFLICT (team_id, email) DO UPDATE SET invited_by = excluded.invited_by, sent_at = excluded.sent_at$$, 'and can send it again');
SELECT is((SELECT count(*)::int FROM public.golf_player_invites), 1, 'which keeps one row for the address');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8003", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_player_invites), 0, 'another team''s coach sees none');
DELETE FROM public.golf_player_invites;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8011", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_player_invites), 0, 'a player on the team sees none');
SELECT throws_ok($$INSERT INTO public.golf_player_invites (team_id, email, invited_by) VALUES ('00000000-0000-0000-0000-0000000d8201', 'zed@helm.test', '00000000-0000-0000-0000-0000000d8011')$$, '42501', NULL, 'and cannot add one');
DELETE FROM public.golf_player_invites;
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.golf_player_invites), 1, 'neither can remove one');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000d8001", "role": "authenticated"}';
SELECT lives_ok($$DELETE FROM public.golf_player_invites WHERE email = 'eli@helm.test'$$, 'a coach of the team can');
SELECT is((SELECT count(*)::int FROM public.golf_player_invites), 0, 'and it is gone');

SELECT * FROM finish();
ROLLBACK;
