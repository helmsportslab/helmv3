-- pgTAP contract for 20261223036000_golf_message_bell_rows.sql (held).
--
-- Proves: one bell row per person per message; an edit rewrites the text of the message's bell rows (first 80 characters) and
-- nobody else's, and never reaches a person who left the conversation; a poll's bell words are left alone; a delete by the
-- sender or by a coach removes the rows; rows with no message id are never touched.
--
-- Ids use the 0000...0c3xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(13);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c3001', 'coach@bell.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c3002', 'sender@bell.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c3003', 'reader@bell.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c3004', 'gone@bell.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c3201', 'Bell Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c3301', 'Bell Team', 'GBEL0001', '00000000-0000-0000-0000-0000000c3201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c3401', '00000000-0000-0000-0000-0000000c3001', '00000000-0000-0000-0000-0000000c3201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c3301', '00000000-0000-0000-0000-0000000c3401') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, title, created_by) VALUES
    ('00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3301', TRUE, 'Bell group', '00000000-0000-0000-0000-0000000c3001');
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3001'),
    ('00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3002'),
    ('00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3003');
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, kind, payload) VALUES
    ('00000000-0000-0000-0000-0000000c3601', '00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3002', 'Bus at 6', 'text', NULL),
    ('00000000-0000-0000-0000-0000000c3602', '00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3002', 'Bring rain gear', 'text', NULL),
    ('00000000-0000-0000-0000-0000000c3603', '00000000-0000-0000-0000-0000000c3501', '00000000-0000-0000-0000-0000000c3001', 'Poll: Which van?', 'poll', '{"question":"Which van?","options":[{"id":"a","label":"A"},{"id":"b","label":"B"}]}');
  INSERT INTO public.golf_calendar_notifications (id, user_id, notification_type, title, message, message_id) VALUES
    ('00000000-0000-0000-0000-0000000c3701', '00000000-0000-0000-0000-0000000c3003', 'message', 'Message from S', 'Bus at 6', '00000000-0000-0000-0000-0000000c3601'),
    ('00000000-0000-0000-0000-0000000c3702', '00000000-0000-0000-0000-0000000c3004', 'message', 'Message from S', 'Bus at 6', '00000000-0000-0000-0000-0000000c3601'),
    ('00000000-0000-0000-0000-0000000c3703', '00000000-0000-0000-0000-0000000c3003', 'message', 'Message from S', 'Bring rain gear', '00000000-0000-0000-0000-0000000c3602'),
    ('00000000-0000-0000-0000-0000000c3704', '00000000-0000-0000-0000-0000000c3003', 'message', 'Poll from C', 'Which van? Voting ends in 1 day.', '00000000-0000-0000-0000-0000000c3603'),
    ('00000000-0000-0000-0000-0000000c3705', '00000000-0000-0000-0000-0000000c3003', 'message', 'Message from S', 'An older row', NULL),
    ('00000000-0000-0000-0000-0000000c3706', '00000000-0000-0000-0000-0000000c3003', 'message', 'Message from S', 'Another older row', NULL);
END $$;

SELECT throws_ok(
  $$INSERT INTO public.golf_calendar_notifications (user_id, notification_type, title, message, message_id)
    VALUES ('00000000-0000-0000-0000-0000000c3003', 'message', 'Message from S', 'Bus at 6', '00000000-0000-0000-0000-0000000c3601')$$,
  '23505', NULL, 'a second bell row for the same person and message is refused');
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE user_id = '00000000-0000-0000-0000-0000000c3003' AND message_id IS NULL), 2::bigint, 'rows with no message id never collide');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_messages_sync_bell()', 'EXECUTE'), 'nobody signed in can call the trigger function');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c3002","role":"authenticated"}', TRUE);
UPDATE public.golf_messages SET content = 'Bus at 6:30' WHERE id = '00000000-0000-0000-0000-0000000c3601';
RESET ROLE;
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c3701'), 'Bus at 6:30', 'an edit by its sender reaches the reader''s bell');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c3702'), 'Bus at 6', 'and never a person who is no longer in the conversation');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c3703'), 'Bring rain gear', 'another message''s row stays as it was');

UPDATE public.golf_messages SET content = repeat('a', 90) WHERE id = '00000000-0000-0000-0000-0000000c3601';
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c3701'), repeat('a', 80) || '…', 'a long edit keeps its first 80 characters');

UPDATE public.golf_messages SET notify_anyway = notify_anyway WHERE id = '00000000-0000-0000-0000-0000000c3603';
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c3704'), 'Which van? Voting ends in 1 day.', 'a poll keeps its own bell words');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c3002","role":"authenticated"}', TRUE);
UPDATE public.golf_messages SET is_deleted = TRUE, content = '' WHERE id = '00000000-0000-0000-0000-0000000c3601';
RESET ROLE;
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message_id = '00000000-0000-0000-0000-0000000c3601'), 0::bigint, 'a delete by its sender takes the message out of every bell');
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message_id = '00000000-0000-0000-0000-0000000c3602'), 1::bigint, 'and no other message');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c3001","role":"authenticated"}', TRUE);
SELECT ok(public.golf_moderate_delete_message('00000000-0000-0000-0000-0000000c3602'), 'a coach removes a message');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message_id = '00000000-0000-0000-0000-0000000c3602'), 0::bigint, 'and it leaves the bell too');
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE id IN ('00000000-0000-0000-0000-0000000c3705', '00000000-0000-0000-0000-0000000c3706')), 2::bigint, 'older rows are never touched');

SELECT * FROM finish();
ROLLBACK;
