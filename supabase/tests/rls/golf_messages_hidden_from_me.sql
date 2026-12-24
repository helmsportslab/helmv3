-- pgTAP contract for 20261223035000_golf_messages_hidden_from_me.sql (held).
--
-- Proves, for a player who blocked a teammate and a coach and reported one
-- message: the teammate's messages and the reported one are hidden from the
-- player and from nobody else; the coach's direct message is hidden but the
-- coach's Team Channel post is not; the player's own messages never are; the
-- conversation list leaves hidden messages out of the last line, the unread
-- count and "back after a delete"; signed out, nothing answers.
--
-- Ids use the 0000...0c2xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(14);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c2001', 'coach@hidden.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c2002', 'me@hidden.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c2003', 'mate@hidden.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c2004', 'friend@hidden.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c2201', 'Hidden Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c2301', 'Hidden Team', 'GHID0001', '00000000-0000-0000-0000-0000000c2201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c2401', '00000000-0000-0000-0000-0000000c2001', '00000000-0000-0000-0000-0000000c2201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c2301', '00000000-0000-0000-0000-0000000c2401') ON CONFLICT DO NOTHING;

  -- A new team gets its Team Channel from a trigger; this suite brings its own.
  DELETE FROM public.golf_conversations WHERE team_id = '00000000-0000-0000-0000-0000000c2301';

  -- 1 Team Channel, 2 a direct one with the coach, 3 a direct one with the teammate (deleted by the player).
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, is_team_channel, title, created_by) VALUES
    ('00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2301', TRUE, TRUE, 'Hidden Team', '00000000-0000-0000-0000-0000000c2001'),
    ('00000000-0000-0000-0000-0000000c2502', '00000000-0000-0000-0000-0000000c2301', FALSE, FALSE, NULL, '00000000-0000-0000-0000-0000000c2001'),
    ('00000000-0000-0000-0000-0000000c2503', '00000000-0000-0000-0000-0000000c2301', FALSE, FALSE, NULL, '00000000-0000-0000-0000-0000000c2003');
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id, last_read_at, hidden_at) VALUES
    ('00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2001', now(), NULL),
    ('00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2002', now() - interval '1 day', NULL),
    ('00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2003', now() - interval '1 day', NULL),
    ('00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2004', now() - interval '1 day', NULL),
    ('00000000-0000-0000-0000-0000000c2502', '00000000-0000-0000-0000-0000000c2001', now(), NULL),
    ('00000000-0000-0000-0000-0000000c2502', '00000000-0000-0000-0000-0000000c2002', now() - interval '1 day', NULL),
    ('00000000-0000-0000-0000-0000000c2503', '00000000-0000-0000-0000-0000000c2003', now(), NULL),
    ('00000000-0000-0000-0000-0000000c2503', '00000000-0000-0000-0000-0000000c2002', now() - interval '1 day', now() - interval '1 hour');
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at) VALUES
    ('00000000-0000-0000-0000-0000000c2601', '00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2001', 'Tee times at 8', now() - interval '50 minutes'),
    ('00000000-0000-0000-0000-0000000c2602', '00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2004', 'See you there', now() - interval '40 minutes'),
    ('00000000-0000-0000-0000-0000000c2603', '00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2004', 'A reported line', now() - interval '30 minutes'),
    ('00000000-0000-0000-0000-0000000c2604', '00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2003', 'From the teammate', now() - interval '20 minutes'),
    ('00000000-0000-0000-0000-0000000c2605', '00000000-0000-0000-0000-0000000c2502', '00000000-0000-0000-0000-0000000c2001', 'A direct line', now() - interval '20 minutes'),
    ('00000000-0000-0000-0000-0000000c2606', '00000000-0000-0000-0000-0000000c2503', '00000000-0000-0000-0000-0000000c2003', 'After the delete', now() - interval '10 minutes'),
    ('00000000-0000-0000-0000-0000000c2607', '00000000-0000-0000-0000-0000000c2502', '00000000-0000-0000-0000-0000000c2002', 'My own', now() - interval '25 minutes');
  INSERT INTO public.golf_user_blocks (blocker_id, blocked_id) VALUES
    ('00000000-0000-0000-0000-0000000c2002', '00000000-0000-0000-0000-0000000c2003'),
    ('00000000-0000-0000-0000-0000000c2002', '00000000-0000-0000-0000-0000000c2001');
  INSERT INTO public.golf_content_reports (reporter_id, message_id, conversation_id, reported_user_id, reason) VALUES
    ('00000000-0000-0000-0000-0000000c2002', '00000000-0000-0000-0000-0000000c2603', '00000000-0000-0000-0000-0000000c2501', '00000000-0000-0000-0000-0000000c2004', 'spam');
END $$;

SELECT ok(NOT has_function_privilege('anon', 'public.hidden_from_me(public.golf_messages)', 'EXECUTE'), 'signed-out callers cannot ask');
SELECT ok(has_function_privilege('authenticated', 'public.hidden_from_me(public.golf_messages)', 'EXECUTE'), 'signed-in callers can');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c2002","role":"authenticated"}', TRUE);

SELECT results_eq(
  $$SELECT right(m.id::text, 1), public.hidden_from_me(m) FROM public.golf_messages m
     WHERE m.id::text LIKE '00000000-0000-0000-0000-0000000c260%' ORDER BY m.id$$,
  $$VALUES ('1', FALSE), ('2', FALSE), ('3', TRUE), ('4', TRUE), ('5', TRUE), ('6', TRUE), ('7', FALSE)$$,
  'the player: the coach''s channel post stays; the reported line, the teammate and the coach''s direct line are hidden; their own is not');
SELECT is((SELECT count(*) FROM public.golf_messages m WHERE m.id::text LIKE '00000000-0000-0000-0000-0000000c260%' AND NOT m.hidden_from_me), 3::bigint, 'reads as a column');

SELECT is((SELECT last_message_content FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2501'), 'See you there', 'the channel''s last line skips the hidden ones');
SELECT is((SELECT unread_count FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2501'), 2::bigint, 'the channel''s unread: the coach''s post and the friend''s');
SELECT is((SELECT last_message_content FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2502'), 'My own', 'the direct line with a blocked coach is not the last line');
SELECT is((SELECT last_message_sender_id FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2502'), '00000000-0000-0000-0000-0000000c2002'::uuid, 'its sender is the shown line''s');
SELECT is((SELECT unread_count FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2502'), 0::bigint, 'nor is it unread');
SELECT is((SELECT count(*) FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2503'), 0::bigint, 'a deleted conversation does not come back for a blocked person''s message');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c2004","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages m WHERE m.conversation_id = '00000000-0000-0000-0000-0000000c2501' AND m.hidden_from_me), 0::bigint, 'another player''s blocks and reports hide nothing here');
SELECT is((SELECT last_message_content FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c2501'), 'From the teammate', 'their list is unchanged');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c2003","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages m WHERE m.conversation_id = '00000000-0000-0000-0000-0000000c2501' AND m.hidden_from_me), 0::bigint, 'the blocked teammate cannot tell');

RESET ROLE;
SELECT set_config('request.jwt.claims', '', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages m WHERE m.id::text LIKE '00000000-0000-0000-0000-0000000c260%' AND public.hidden_from_me(m)), 0::bigint, 'with nobody signed in nothing is hidden');

SELECT * FROM finish();
ROLLBACK;
