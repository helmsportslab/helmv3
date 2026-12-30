-- pgTAP contract for
-- 20261223235000_three_missing_checks.sql (held).
--
-- Proves:
--   Messages: an admin who is not in a conversation reads none of its messages
--   and still reads the reports; an admin who is in one reads it; the people
--   in it and a stranger see what they saw before.
--   Player marks: a player cannot set or clear is_test or anonymized_at on
--   their own row, nor create a row that has either; their other edits still
--   save; the server sets both; an unlink still marks the player.
--   Staff invites: only the account an invitation was sent to accepts it,
--   whatever the letter case; revoking one and the server's own work still go
--   through.
--
-- Ids use the 0000...0e20xx range.
--
-- Plan arithmetic: 5 structure + 6 messages + 9 player marks + 7 invites = 27.

BEGIN;
\ir _helpers.sql

SELECT plan(27);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000e2001', 'coach@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2002', 'player@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2003', 'admin@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2004', 'stranger@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2005', 'New.Coach@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2006', 'other@checks.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000e2007', 'fresh@checks.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000e2003', 'admin@checks.test', 'admin')
  ON CONFLICT (id) DO UPDATE SET role = 'admin';
  INSERT INTO public.admin_allowlist (user_id, email) VALUES
    ('00000000-0000-0000-0000-0000000e2003', 'admin@checks.test')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000e2101', 'Checks Org', 'college')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000e2102', 'Checks Team', 'GCHK0001', '00000000-0000-0000-0000-0000000e2101')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000e2202', '00000000-0000-0000-0000-0000000e2002', 'Pat', 'One')
  ON CONFLICT DO NOTHING;

  -- g: coach and player. a: coach and the admin.
  INSERT INTO public.golf_conversations (id, created_by, team_id) VALUES
    ('00000000-0000-0000-0000-0000000e2301', '00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e2102'),
    ('00000000-0000-0000-0000-0000000e2302', '00000000-0000-0000-0000-0000000e2001', '00000000-0000-0000-0000-0000000e2102')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000e2301', '00000000-0000-0000-0000-0000000e2001'),
    ('00000000-0000-0000-0000-0000000e2301', '00000000-0000-0000-0000-0000000e2002'),
    ('00000000-0000-0000-0000-0000000e2302', '00000000-0000-0000-0000-0000000e2001'),
    ('00000000-0000-0000-0000-0000000e2302', '00000000-0000-0000-0000-0000000e2003')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content) VALUES
    ('00000000-0000-0000-0000-0000000e2401', '00000000-0000-0000-0000-0000000e2301', '00000000-0000-0000-0000-0000000e2001', 'one in g'),
    ('00000000-0000-0000-0000-0000000e2402', '00000000-0000-0000-0000-0000000e2302', '00000000-0000-0000-0000-0000000e2001', 'one in a')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.baseball_coaches (id, user_id, coach_type, full_name) VALUES
    ('00000000-0000-0000-0000-0000000e2505', '00000000-0000-0000-0000-0000000e2005', 'college', 'New Coach'),
    ('00000000-0000-0000-0000-0000000e2506', '00000000-0000-0000-0000-0000000e2006', 'college', 'Other Coach')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.baseball_teams (id, organization_id, name, team_type, join_code) VALUES
    ('00000000-0000-0000-0000-0000000e2103', '00000000-0000-0000-0000-0000000e2101', 'Checks Baseball', 'college', 'BCHK0001')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.baseball_staff_invitations (id, team_id, email, token) VALUES
    ('00000000-0000-0000-0000-0000000e2601', '00000000-0000-0000-0000-0000000e2103', ' new.coach@checks.test', 'pgtap-checks-1'),
    ('00000000-0000-0000-0000-0000000e2602', '00000000-0000-0000-0000-0000000e2103', 'new.coach@checks.test', 'pgtap-checks-2'),
    ('00000000-0000-0000-0000-0000000e2603', '00000000-0000-0000-0000-0000000e2103', 'new.coach@checks.test', 'pgtap-checks-3')
  ON CONFLICT DO NOTHING;
END $$;

-- Structure (5) ----------------------------------------------------------------
SELECT is(
  (SELECT permissive || ' ' || cmd FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'golf_messages'
      AND policyname = 'golf_messages_admin_in_conversation'),
  'RESTRICTIVE SELECT', 'the message rule only narrows reads');
SELECT has_trigger('public', 'golf_players', 'golf_players_server_marks', 'golf_players has the marks trigger');
SELECT has_trigger('public', 'baseball_staff_invitations', 'baseball_staff_invitations_accept_owner', 'staff invitations have the accept trigger');
SELECT is(
  (SELECT count(*)::int FROM unnest(ARRAY['anon', 'authenticated']) AS r
    CROSS JOIN unnest(ARRAY['helm_private.golf_players_server_marks()', 'helm_private.baseball_staff_invite_accept_owner()']) AS f
    WHERE has_function_privilege(r, f, 'EXECUTE')),
  0, 'no client role can call either function');
SELECT is(
  (SELECT count(*)::int FROM pg_proc WHERE oid = 'helm_private.golf_players_server_marks()'::regprocedure AND NOT prosecdef),
  1, 'the marks function runs as the caller, or it could not tell the server from a session');

-- Messages (6) -------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2003", "role": "authenticated"}';
SELECT ok(public.is_admin(), 'the admin in this suite is one');
SELECT is((SELECT count(*)::int FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000e2301'),
  0, 'an admin who is not in the conversation reads none of its messages');
SELECT is((SELECT count(*)::int FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000e2302'),
  1, 'an admin reads a conversation they are in');
SELECT lives_ok($$SELECT count(*) FROM public.golf_content_reports$$, 'an admin still reads the reports');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2002", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000e2301'),
  1, 'someone in the conversation reads it as before');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2004", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_messages),
  0, 'a stranger reads nothing, as before');

-- Player marks (9) --------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2002", "role": "authenticated"}';
SELECT throws_ok(
  $$UPDATE public.golf_players SET is_test = true WHERE id = '00000000-0000-0000-0000-0000000e2202'$$,
  '42501', 'golf_players_server_marks', 'a player cannot mark themselves as a test player');
SELECT throws_ok(
  $$UPDATE public.golf_players SET anonymized_at = now() WHERE id = '00000000-0000-0000-0000-0000000e2202'$$,
  '42501', 'golf_players_server_marks', 'a player cannot mark themselves as removed');
SELECT lives_ok(
  $$UPDATE public.golf_players SET hometown = 'Raleigh', is_test = false, anonymized_at = null WHERE id = '00000000-0000-0000-0000-0000000e2202'$$,
  'a player''s other edits save, also when the marks are sent unchanged');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2007", "role": "authenticated"}';
SELECT throws_ok(
  $$INSERT INTO public.golf_players (user_id, first_name, is_test) VALUES ('00000000-0000-0000-0000-0000000e2007', 'Fresh', true)$$,
  '42501', 'golf_players_server_marks', 'a new player cannot be created as a test player');
SELECT throws_ok(
  $$INSERT INTO public.golf_players (user_id, first_name, anonymized_at) VALUES ('00000000-0000-0000-0000-0000000e2007', 'Fresh', now())$$,
  '42501', 'golf_players_server_marks', 'nor as a removed one');
SELECT lives_ok(
  $$INSERT INTO public.golf_players (user_id, first_name) VALUES ('00000000-0000-0000-0000-0000000e2007', 'Fresh')$$,
  'a new player is still created');

SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$UPDATE public.golf_players SET is_test = true WHERE id = '00000000-0000-0000-0000-0000000e2202'$$,
  'the server sets the test mark');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2002", "role": "authenticated"}';
SELECT throws_ok(
  $$UPDATE public.golf_players SET is_test = false WHERE id = '00000000-0000-0000-0000-0000000e2202'$$,
  '42501', 'golf_players_server_marks', 'and a player cannot clear it');
RESET ROLE;
UPDATE public.golf_players SET user_id = NULL WHERE id = '00000000-0000-0000-0000-0000000e2202';
SELECT isnt(
  (SELECT anonymized_at FROM public.golf_players WHERE id = '00000000-0000-0000-0000-0000000e2202'),
  NULL, 'an unlink still marks the player as removed');

-- Staff invites (7) -------------------------------------------------------------
-- As the table's owner, the way a definer function would do it, for the person
-- in the claims.
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2006", "role": "authenticated"}';
SELECT throws_ok(
  $$UPDATE public.baseball_staff_invitations SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-0000000e2601'$$,
  '42501', 'staff_invite_wrong_email', 'another account cannot accept it, whichever function asks');
SELECT is(
  (SELECT status FROM public.baseball_staff_invitations WHERE id = '00000000-0000-0000-0000-0000000e2601'),
  'pending', 'and it is still waiting for the right person');
SELECT lives_ok(
  $$UPDATE public.baseball_staff_invitations SET status = 'revoked' WHERE id = '00000000-0000-0000-0000-0000000e2603'$$,
  'revoking one is not affected');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000e2005", "role": "authenticated"}';
SELECT lives_ok(
  $$UPDATE public.baseball_staff_invitations SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-0000000e2601'$$,
  'the account it was sent to accepts it, letter case and spaces aside');
SET LOCAL ROLE authenticated;
SELECT is(
  public.baseball_accept_staff_invite('pgtap-checks-2') ->> 'ok',
  'true', 'the app''s own accept still works for that account');
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.baseball_team_coach_staff
    WHERE team_id = '00000000-0000-0000-0000-0000000e2103' AND coach_id = '00000000-0000-0000-0000-0000000e2505'),
  1, 'and puts them on the staff');
SET LOCAL request.jwt.claims TO '';
SELECT lives_ok(
  $$UPDATE public.baseball_staff_invitations SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-0000000e2603'$$,
  'the server''s own work passes');

SELECT * FROM finish();
ROLLBACK;
