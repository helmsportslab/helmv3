-- pgTAP contract for the migration of the same name (Messages fixes, 23 Dec 2026).
BEGIN;
\ir _helpers.sql

SELECT plan(11);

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
SELECT lives_ok($$INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at) VALUES ('00000000-0000-0000-0000-000000190701', '00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', '  On my way  ', now() - interval '3 days')$$, 'a message');
SELECT is((SELECT content FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-000000190701'), 'On my way', 'is trimmed');
SELECT ok((SELECT created_at > now() - interval '1 minute' FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-000000190701'), 'and sent when the server says');
SELECT throws_ok($$INSERT INTO public.golf_messages (conversation_id, sender_id, content) VALUES ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', E' \n\t ')$$, '23514', NULL, 'not blank');
SELECT lives_ok($$INSERT INTO public.golf_messages (conversation_id, sender_id, content, has_attachments) VALUES ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', '', true)$$, 'a file needs no words');
SELECT throws_ok($$INSERT INTO public.golf_messages (conversation_id, sender_id, content) VALUES ('00000000-0000-0000-0000-000000190601', '00000000-0000-0000-0000-000000190011', repeat('x', 5001))$$, '23514', NULL, 'at most 5,000');
SELECT throws_ok($$UPDATE public.golf_messages SET content = '  ' WHERE id = '00000000-0000-0000-0000-000000190701'$$, '23514', NULL, 'an edit may not blank it');
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-000000190602' AND user_id = '00000000-0000-0000-0000-000000190011';
SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-000000190602' AND user_id = '00000000-0000-0000-0000-000000190011'), 1::bigint, 'a chat of two cannot be left');
DELETE FROM public.golf_conversation_participants WHERE user_id = '00000000-0000-0000-0000-000000190011' AND conversation_id IN (SELECT id FROM public.golf_conversations WHERE is_team_channel);
SELECT is((SELECT count(*) FROM public.golf_conversation_participants p JOIN public.golf_conversations c ON c.id = p.conversation_id WHERE p.user_id = '00000000-0000-0000-0000-000000190011' AND c.is_team_channel), 1::bigint, 'nor the Team Channel');
SELECT lives_ok($$DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-000000190601' AND user_id = '00000000-0000-0000-0000-000000190011'$$, 'a group can be left');
SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-000000190601' AND user_id = '00000000-0000-0000-0000-000000190011'), 0::bigint, 'and is');

SELECT * FROM finish();
ROLLBACK;
