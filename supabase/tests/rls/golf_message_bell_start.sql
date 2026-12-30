-- pgTAP contract for 20261223221000_golf_message_bell_start.sql (held).
--
-- Proves: when a message is edited, the alert of somebody who left and was
-- added back after it keeps the words it had, and so does the alert of a person
-- whose shared start is later; a member who still reads the message sees the
-- edit, also one whose start is exactly at the message; a second edit is no
-- different; a deleted message still takes every alert away; an alert can still
-- be marked read; alerts about no message are left alone; nobody can call the
-- function.
--
-- Ids use the 0000...0c7xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(17);

DO $$
DECLARE
  g uuid := '00000000-0000-0000-0000-0000000c7502';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c7001', 'coach@bellstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c7002', 'first@bellstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c7003', 'late@bellstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c7004', 'shared@bellstart.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c7201', 'Bell Start Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c7301', 'Bell Start Team', 'GBLST001', '00000000-0000-0000-0000-0000000c7201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c7401', '00000000-0000-0000-0000-0000000c7001', '00000000-0000-0000-0000-0000000c7201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c7412', '00000000-0000-0000-0000-0000000c7002', 'Bell', 'First'),
    ('00000000-0000-0000-0000-0000000c7413', '00000000-0000-0000-0000-0000000c7003', 'Bell', 'Late'),
    ('00000000-0000-0000-0000-0000000c7414', '00000000-0000-0000-0000-0000000c7004', 'Bell', 'Shared') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c7301', '00000000-0000-0000-0000-0000000c7401') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c7301', '00000000-0000-0000-0000-0000000c7412', 'active'),
    ('00000000-0000-0000-0000-0000000c7301', '00000000-0000-0000-0000-0000000c7413', 'active'),
    ('00000000-0000-0000-0000-0000000c7301', '00000000-0000-0000-0000-0000000c7414', 'active') ON CONFLICT DO NOTHING;

  -- A group with the coach and one player in it before anything was said.
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, title, created_by) VALUES
    (g, '00000000-0000-0000-0000-0000000c7301', TRUE, 'Bell start group', '00000000-0000-0000-0000-0000000c7001');
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    (g, '00000000-0000-0000-0000-0000000c7001'),
    (g, '00000000-0000-0000-0000-0000000c7002');

  -- Five lines from the coach, one a minute, the last a minute ago: recent enough to still be edited (15 minutes).
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at)
  SELECT ('00000000-0000-0000-0000-0000000c760' || n)::uuid, g,
         '00000000-0000-0000-0000-0000000c7001', 'Early line ' || n, now() - make_interval(mins => 6 - n)
  FROM generate_series(1, 5) AS n;
END $$;

SELECT has_trigger('public', 'golf_calendar_notifications', 'golf_calendar_notifications_seat_start', 'a changed alert passes the start check');
SELECT ok(NOT has_function_privilege('anon', 'helm_private.golf_calendar_notifications_seat_start()', 'EXECUTE'), 'signed-out callers cannot run it');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_calendar_notifications_seat_start()', 'EXECUTE'), 'nor can signed-in ones');

-- Two more members from the beginning, and everybody's alerts.
INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
  ('00000000-0000-0000-0000-0000000c7502', '00000000-0000-0000-0000-0000000c7003'),
  ('00000000-0000-0000-0000-0000000c7502', '00000000-0000-0000-0000-0000000c7004');
UPDATE public.golf_conversation_participants SET sees_from = NULL WHERE conversation_id = '00000000-0000-0000-0000-0000000c7502';
INSERT INTO public.golf_calendar_notifications (id, user_id, notification_type, title, message, message_id) VALUES
  ('00000000-0000-0000-0000-0000000c7702', '00000000-0000-0000-0000-0000000c7002', 'message', 'Message from C', 'Early line 1', '00000000-0000-0000-0000-0000000c7601'),
  ('00000000-0000-0000-0000-0000000c7703', '00000000-0000-0000-0000-0000000c7003', 'message', 'Message from C', 'Early line 1', '00000000-0000-0000-0000-0000000c7601'),
  ('00000000-0000-0000-0000-0000000c7704', '00000000-0000-0000-0000-0000000c7004', 'message', 'Message from C', 'Early line 1', '00000000-0000-0000-0000-0000000c7601'),
  ('00000000-0000-0000-0000-0000000c7714', '00000000-0000-0000-0000-0000000c7004', 'message', 'Message from C', 'Early line 4', '00000000-0000-0000-0000-0000000c7604'),
  ('00000000-0000-0000-0000-0000000c7712', '00000000-0000-0000-0000-0000000c7002', 'message', 'Message from C', 'An older alert', NULL);

-- One player leaves and the coach adds them back.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7002","role":"authenticated"}', TRUE);
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c7502' AND user_id = '00000000-0000-0000-0000-0000000c7002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7001","role":"authenticated"}', TRUE);
INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
  ('00000000-0000-0000-0000-0000000c7502', '00000000-0000-0000-0000-0000000c7002');
RESET ROLE;
-- Another reads from line 4 on, exactly.
UPDATE public.golf_conversation_participants SET sees_from = now() - interval '2 minutes'
WHERE conversation_id = '00000000-0000-0000-0000-0000000c7502' AND user_id = '00000000-0000-0000-0000-0000000c7004';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7002","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-0000000c7601'), 0::bigint, 'the player who came back cannot read the first line');

-- The coach edits line 1, twice, and line 4.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7001","role":"authenticated"}', TRUE);
UPDATE public.golf_messages SET content = 'New words' WHERE id = '00000000-0000-0000-0000-0000000c7601';
UPDATE public.golf_messages SET content = 'New words for line 4' WHERE id = '00000000-0000-0000-0000-0000000c7604';
RESET ROLE;
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7702'), 'Early line 1', 'their old alert keeps the words it had');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7703'), 'New words', 'a member who reads the message sees the edit');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7704'), 'Early line 1', 'a member with a later start does not');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7714'), 'New words for line 4', 'a message exactly at the start is edited in the alert');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7001","role":"authenticated"}', TRUE);
UPDATE public.golf_messages SET content = 'Newer words' WHERE id = '00000000-0000-0000-0000-0000000c7601';
RESET ROLE;
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7702'), 'Early line 1', 'a second edit does not reach them either');
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7703'), 'Newer words', 'and does reach the member who reads it');

-- The player's own use of the bell.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7002","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message IN ('New words', 'Newer words')), 0::bigint, 'no alert they can read holds the new words');
UPDATE public.golf_calendar_notifications SET read_at = now() WHERE id = '00000000-0000-0000-0000-0000000c7702';
SELECT ok((SELECT read_at IS NOT NULL FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7702'), 'they can still mark the alert read');
RESET ROLE;
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7702'), 'Early line 1', 'which leaves its words alone');
UPDATE public.golf_calendar_notifications SET message = 'Changed' WHERE id = '00000000-0000-0000-0000-0000000c7712';
SELECT is((SELECT message FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7712'), 'Changed', 'an alert about no message changes as before');

-- A delete still clears every alert.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c7001","role":"authenticated"}', TRUE);
UPDATE public.golf_messages SET is_deleted = TRUE, content = '' WHERE id = '00000000-0000-0000-0000-0000000c7601';
RESET ROLE;
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message_id = '00000000-0000-0000-0000-0000000c7601'), 0::bigint, 'a deleted message leaves every bell');
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE message_id = '00000000-0000-0000-0000-0000000c7604'), 1::bigint, 'and no other message');
SELECT is((SELECT count(*) FROM public.golf_calendar_notifications WHERE id = '00000000-0000-0000-0000-0000000c7712'), 1::bigint, 'nor an alert about no message');

SELECT * FROM finish();
ROLLBACK;
