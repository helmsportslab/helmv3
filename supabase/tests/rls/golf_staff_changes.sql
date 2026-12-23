-- pgTAP contract for changing a coach's role and taking a coach off the staff
-- (20261223235500_golf_staff_changes.sql).

BEGIN;
\ir _helpers.sql

SELECT plan(33);

-- Seed. Ids use the 0000...0235xxx range. One program with a men's team (1)
-- and a women's team (2). Coach 1 is head coach of both, coach 2 is head coach
-- of team 1 and its primary, coach 3 is an assistant on team 1 only, coach 4
-- is an assistant on both. Player 1 is on team 1.
DO $$
DECLARE
  o uuid := '00000000-0000-0000-0000-000000235201';
  t1 uuid := '00000000-0000-0000-0000-000000235301';
  t2 uuid := '00000000-0000-0000-0000-000000235302';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000235001', 'c1@staff.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000235002', 'c2@staff.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000235003', 'c3@staff.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000235004', 'c4@staff.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000235011', 'p1@staff.test', 'authenticated');
  INSERT INTO public.organizations (id, name, type) VALUES (o, 'Staff Org', 'college');
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t1, 'Staff One', 'GSTAFF1', o, 'mens'),
    (t2, 'Staff Two', 'GSTAFF2', o, 'womens');
  INSERT INTO public.golf_coaches (id, user_id, organization_id, onboarding_completed) VALUES
    ('00000000-0000-0000-0000-000000235401', '00000000-0000-0000-0000-000000235001', o, true),
    ('00000000-0000-0000-0000-000000235402', '00000000-0000-0000-0000-000000235002', o, true),
    ('00000000-0000-0000-0000-000000235403', '00000000-0000-0000-0000-000000235003', o, true),
    ('00000000-0000-0000-0000-000000235404', '00000000-0000-0000-0000-000000235004', o, true);
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    (t1, '00000000-0000-0000-0000-000000235401', 'head_coach', false),
    (t2, '00000000-0000-0000-0000-000000235401', 'head_coach', true),
    (t1, '00000000-0000-0000-0000-000000235402', 'head_coach', true),
    (t1, '00000000-0000-0000-0000-000000235403', 'assistant_coach', false),
    (t1, '00000000-0000-0000-0000-000000235404', 'assistant_coach', false),
    (t2, '00000000-0000-0000-0000-000000235404', 'assistant_coach', false);
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000235501', '00000000-0000-0000-0000-000000235011', 'P', 'One');
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    (t1, '00000000-0000-0000-0000-000000235501', 'active');
  -- Something coach 3 made, which stays.
  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time, created_by) VALUES
    ('00000000-0000-0000-0000-000000235601', t1, 'Practice', 'practice', now() + interval '3 days', '00000000-0000-0000-0000-000000235403');
END $$;

-- An invite as the app writes one: a url-safe body, a dot and a signature.
CREATE FUNCTION pg_temp.invite(p_nonce text) RETURNS text LANGUAGE sql AS $$
  SELECT rtrim(translate(replace(encode(convert_to(jsonb_build_object('t', 'x', 'n', p_nonce, 'r', 'coach')::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') || '.sig'
$$;
INSERT INTO public.golf_staff_invite_codes (code, token, team_id, organization_id, role, expires_at, created_by_coach_id) VALUES
  ('STF2ONE', pg_temp.invite('two-one~'), '00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235201', 'coach', now() + interval '1 day', '00000000-0000-0000-0000-000000235402'),
  ('STF2OLD', pg_temp.invite('two-old'), '00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235201', 'coach', now() - interval '1 day', '00000000-0000-0000-0000-000000235402'),
  ('STF1ONE', pg_temp.invite('one-one'), '00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235201', 'admin', now() + interval '1 day', '00000000-0000-0000-0000-000000235401');

CREATE FUNCTION pg_temp.be(p_user text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;
GRANT EXECUTE ON FUNCTION pg_temp.be(text) TO authenticated;

-- What the app reads in an invite is what the database reads.
SELECT is(helm_private.golf_staff_invite_nonce(pg_temp.invite('two-one~')), 'two-one~', 'the one-time mark is read out of an invite');
SELECT is(helm_private.golf_staff_invite_nonce('not an invite'), NULL, 'anything else has none');

-- Who may.
SELECT ok(NOT has_function_privilege('anon', 'public.golf_team_remove_coach(uuid,uuid)', 'execute'), 'signed out, nobody removes a coach');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_team_set_coach_role(uuid,uuid,text)', 'execute'), 'signed out, nobody changes a role');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_staff_change_gate(uuid,uuid)', 'execute'), 'the check is not callable by itself');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_staff_invites_stop(uuid,uuid,boolean)', 'execute'), 'nor is stopping invites');

SET LOCAL ROLE authenticated;
SELECT pg_temp.be('00000000-0000-0000-0000-000000235003');
SELECT is((SELECT count(*) FROM public.golf_players WHERE id = '00000000-0000-0000-0000-000000235501'), 1::bigint, 'an assistant reads the team''s players');
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235402')$$,
  '42501', 'staff_change_forbidden', 'an assistant can''t remove a coach');
SELECT throws_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403', 'head_coach')$$,
  '42501', 'staff_change_forbidden', 'an assistant can''t make themselves head coach');
SELECT pg_temp.be('00000000-0000-0000-0000-000000235011');
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403')$$,
  '42501', 'staff_change_forbidden', 'a player can''t remove a coach');
SELECT pg_temp.be('00000000-0000-0000-0000-000000235002');
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235302', '00000000-0000-0000-0000-000000235404')$$,
  '42501', 'staff_change_forbidden', 'the head coach of one team can''t change the other''s staff');

-- Never themselves, so the last head coach can't go.
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235402')$$,
  '22023', 'staff_change_self', 'a head coach can''t remove themselves');
SELECT throws_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235402', 'assistant_coach')$$,
  '22023', 'staff_change_self', 'nor make themselves an assistant');
SELECT throws_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403', 'owner')$$,
  '22023', 'staff_change_role_unknown', 'only the two roles there are');
SELECT throws_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', NULL, 'head_coach')$$,
  'P0002', 'staff_change_not_on_staff', 'someone not on the staff has no role to change');

-- Up, and down again.
SELECT lives_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403', 'head_coach')$$,
  'a head coach makes an assistant a head coach');
SELECT is((SELECT role FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-000000235301' AND coach_id = '00000000-0000-0000-0000-000000235403'), 'head_coach', 'the role is saved');

-- Coach 1 makes the primary head coach an assistant.
SELECT pg_temp.be('00000000-0000-0000-0000-000000235001');
SELECT lives_ok(
  $$SELECT public.golf_team_set_coach_role('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235402', 'assistant_coach')$$,
  'a head coach makes another head coach an assistant');
RESET ROLE;
SELECT is(
  (SELECT string_agg(coach_id::text, ',') FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-000000235301' AND is_primary),
  '00000000-0000-0000-0000-000000235401', 'the team still has one primary coach');
SELECT is(
  (SELECT string_agg(nonce, ',') FROM public.golf_staff_invite_redemptions WHERE team_id = '00000000-0000-0000-0000-000000235301'),
  'two-one~', 'the invite they had open stops working; an expired one and other coaches'' are left alone');
SELECT is((SELECT redeemed_by FROM public.golf_staff_invite_redemptions WHERE nonce = 'two-one~'), NULL, 'nobody is written down as having used it');
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('00000000-0000-0000-0000-000000235002');
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403')$$,
  '42501', 'staff_change_forbidden', 'and now they can''t change the staff');

-- Removing.
SELECT pg_temp.be('00000000-0000-0000-0000-000000235001');
SELECT is(public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403'), true, 'off their only team, a coach leaves the program');
SELECT throws_ok(
  $$SELECT public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235403')$$,
  'P0002', 'staff_change_not_on_staff', 'a second press finds nobody to remove');
SELECT is(public.golf_team_remove_coach('00000000-0000-0000-0000-000000235301', '00000000-0000-0000-0000-000000235404'), false, 'a coach with another team here stays in the program');
SELECT is((SELECT count(*) FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-000000235302' AND coach_id = '00000000-0000-0000-0000-000000235404'), 1::bigint, 'and on that team');
SELECT is((SELECT count(*) FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000235601' AND created_by = '00000000-0000-0000-0000-000000235403'), 1::bigint, 'what they added stays, under their name');

SELECT pg_temp.be('00000000-0000-0000-0000-000000235003');
SELECT is((SELECT count(*) FROM public.golf_players WHERE id = '00000000-0000-0000-0000-000000235501'), 0::bigint, 'a removed coach no longer reads the players');
SELECT is((SELECT count(*) FROM public.golf_events WHERE team_id = '00000000-0000-0000-0000-000000235301'), 0::bigint, 'nor the calendar');
SELECT is((SELECT count(*) FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-000000235301'), 0::bigint, 'nor the staff');
SELECT is((SELECT count(*) FROM public.golf_team_members WHERE team_id = '00000000-0000-0000-0000-000000235301'), 0::bigint, 'nor the roster');
RESET ROLE;
SELECT ok((SELECT organization_id IS NULL AND onboarding_completed FROM public.golf_coaches WHERE id = '00000000-0000-0000-0000-000000235403'), 'their account stays, in no program');
SELECT is((SELECT count(*) FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-000000235301' AND role = 'head_coach'), 1::bigint, 'the team has its head coach');

SELECT * FROM finish();
ROLLBACK;
