-- pgTAP contract for the migration of the same name (Messages fixes, 23 Dec 2026).
BEGIN;
\ir _helpers.sql

SELECT plan(10);

-- Seed (ids in the 0000...019xxxx range): coach 1 and coach 2 staff team 1; players 1 and 2 are on it; player 3 is on
-- team 2. A group made by coach 1 (coach 2, players 1 and 2), the Team Channel, and a chat of two (coach 1, player 1).
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000190001', 'c1@seed.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000190002', 'c2@seed.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000190011', 'p1@seed.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000190012', 'p2@seed.test', 'authenticated'),
    ('00000000-0000-0000-0000-000000190013', 'p3@seed.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES ('00000000-0000-0000-0000-000000190201', 'Seed Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    ('00000000-0000-0000-0000-000000190301', 'Seed One', 'GSEED001', '00000000-0000-0000-0000-000000190201', 'mens'),
    ('00000000-0000-0000-0000-000000190302', 'Seed Two', 'GSEED002', '00000000-0000-0000-0000-000000190201', 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000190401', '00000000-0000-0000-0000-000000190001', '00000000-0000-0000-0000-000000190201'),
    ('00000000-0000-0000-0000-000000190402', '00000000-0000-0000-0000-000000190002', '00000000-0000-0000-0000-000000190201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000190301', '00000000-0000-0000-0000-000000190401'),
    ('00000000-0000-0000-0000-000000190301', '00000000-0000-0000-0000-000000190402')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000000190501', '00000000-0000-0000-0000-000000190011', 'P', 'One'),
    ('00000000-0000-0000-0000-000000190502', '00000000-0000-0000-0000-000000190012', 'P', 'Two'),
    ('00000000-0000-0000-0000-000000190503', '00000000-0000-0000-0000-000000190013', 'P', 'Three')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000000190301', '00000000-0000-0000-0000-000000190501', 'active'),
    ('00000000-0000-0000-0000-000000190301', '00000000-0000-0000-0000-000000190502', 'active'),
    ('00000000-0000-0000-0000-000000190302', '00000000-0000-0000-0000-000000190503', 'active')
  ON CONFLICT DO NOTHING;
  -- The roster inserts above made the Team Channel and seated the team in it.
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, is_team_channel, title, created_by) VALUES
    ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190301', true, false, 'Travel squad', '00000000-0000-0000-0000-000000190001'),
    ('00000000-0000-0000-0000-000000190602', '00000000-0000-0000-0000-000000190301', false, false, NULL, '00000000-0000-0000-0000-000000190001')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190001'),
    ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190002'),
    ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011'),
    ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190012'),
    ('00000000-0000-0000-0000-000000190602', '00000000-0000-0000-0000-000000190001'),
    ('00000000-0000-0000-0000-000000190602', '00000000-0000-0000-0000-000000190011')
  ON CONFLICT DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p_id text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

SET LOCAL role TO authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000190011');
SELECT lives_ok($$INSERT INTO public.golf_messages (id, conversation_id, sender_id, content) VALUES ('00000000-0000-0000-0000-000000190701', '00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', 'Before')$$, 'a member writes before being suspended');
SELECT is((SELECT count(*) FROM public.golf_account_suspensions), 0::bigint, 'a member reads no suspension');
SELECT throws_ok($$INSERT INTO public.golf_account_suspensions (user_id) VALUES ('00000000-0000-0000-0000-000000190012')$$, '42501', NULL, 'a member suspends nobody');
RESET role;
INSERT INTO public.golf_account_suspensions (user_id) VALUES ('00000000-0000-0000-0000-000000190011');
SET LOCAL role TO authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000190011');
SELECT throws_ok($$INSERT INTO public.golf_messages (conversation_id, sender_id, content) VALUES ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', 'After')$$, '42501', NULL, 'a suspended account sends no message');
SELECT throws_ok($$INSERT INTO public.golf_message_reactions (message_id, user_id, emoji) VALUES ('00000000-0000-0000-0000-000000190701', '00000000-0000-0000-0000-000000190011', '👍')$$, '42501', NULL, 'nor a reaction');
SELECT throws_ok($$INSERT INTO public.golf_conversations (team_id, created_by, is_team_chat) VALUES ('00000000-0000-0000-0000-000000190301', '00000000-0000-0000-0000-000000190011', false)$$, '42501', NULL, 'nor a new chat');
UPDATE public.golf_messages SET content = 'Changed' WHERE id = '00000000-0000-0000-0000-000000190701';
SELECT is((SELECT content FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-000000190701'), 'Before', 'nor edits what they wrote');
SET LOCAL role TO authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000190012');
SELECT lives_ok($$INSERT INTO public.golf_messages (conversation_id, sender_id, content) VALUES ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190012', 'Still here')$$, 'everyone else is untouched');
RESET role;
SELECT is((SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE '%\_not\_suspended' AND permissive = 'RESTRICTIVE'), 5::bigint, 'five restrictive rules');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_is_suspended()', 'execute'), 'signed out cannot ask');

SELECT * FROM finish();
ROLLBACK;
