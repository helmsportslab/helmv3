-- pgTAP contract for 20261223050000_golf_message_seats.sql (held).
--
-- Proves: a person added to a group reads from the moment they were added, in
-- the table, the conversation list, the files list and storage; the person who
-- added them can share an earlier start, but never more than they can read
-- themselves, and nobody can choose or move their own; seats made before the
-- first message, and seats that exist today, read everything; a deleted
-- message's file opens only for the person who uploaded it; the creator cannot
-- take somebody out of the Team Channel but still can out of another group.
--
-- Ids use the 0000...0c4xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(34);

DO $$
DECLARE
  g uuid := '00000000-0000-0000-0000-0000000c4502';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c4001', 'coach@seats.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c4002', 'first@seats.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c4003', 'late@seats.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c4004', 'shared@seats.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c4005', 'assistant@seats.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c4201', 'Seats Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c4301', 'Seats Team', 'GSEAT001', '00000000-0000-0000-0000-0000000c4201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c4401', '00000000-0000-0000-0000-0000000c4001', '00000000-0000-0000-0000-0000000c4201'),
    ('00000000-0000-0000-0000-0000000c4405', '00000000-0000-0000-0000-0000000c4005', '00000000-0000-0000-0000-0000000c4201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c4412', '00000000-0000-0000-0000-0000000c4002', 'Seat', 'First'),
    ('00000000-0000-0000-0000-0000000c4413', '00000000-0000-0000-0000-0000000c4003', 'Seat', 'Late'),
    ('00000000-0000-0000-0000-0000000c4414', '00000000-0000-0000-0000-0000000c4004', 'Seat', 'Shared') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c4301', '00000000-0000-0000-0000-0000000c4401'),
    ('00000000-0000-0000-0000-0000000c4301', '00000000-0000-0000-0000-0000000c4405') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c4301', '00000000-0000-0000-0000-0000000c4412', 'active'),
    ('00000000-0000-0000-0000-0000000c4301', '00000000-0000-0000-0000-0000000c4413', 'active'),
    ('00000000-0000-0000-0000-0000000c4301', '00000000-0000-0000-0000-0000000c4414', 'active') ON CONFLICT DO NOTHING;

  -- A new team gets its Team Channel from a trigger; this suite brings its own.
  DELETE FROM public.golf_conversations WHERE team_id = '00000000-0000-0000-0000-0000000c4301';

  -- 1 Team Channel, 2 a coach's group. Both seated before anything was said.
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, is_team_channel, title, created_by) VALUES
    ('00000000-0000-0000-0000-0000000c4501', '00000000-0000-0000-0000-0000000c4301', TRUE, TRUE, 'Seats Team', '00000000-0000-0000-0000-0000000c4001'),
    (g, '00000000-0000-0000-0000-0000000c4301', TRUE, FALSE, 'Travel group', '00000000-0000-0000-0000-0000000c4001');
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c4501', '00000000-0000-0000-0000-0000000c4001'),
    ('00000000-0000-0000-0000-0000000c4501', '00000000-0000-0000-0000-0000000c4002'),
    (g, '00000000-0000-0000-0000-0000000c4001'),
    (g, '00000000-0000-0000-0000-0000000c4002');

  -- Ten lines, one an hour, the last an hour ago. Line 3 is the player's and
  -- carries a file; line 4 is the player's, deleted, and carried one too.
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at, is_deleted)
  SELECT ('00000000-0000-0000-0000-0000000c46' || lpad(n::text, 2, '0'))::uuid, g,
         CASE WHEN n IN (3, 4) THEN '00000000-0000-0000-0000-0000000c4002' ELSE '00000000-0000-0000-0000-0000000c4001' END::uuid,
         'Line ' || n, now() - make_interval(hours => 11 - n), n = 4
  FROM generate_series(1, 10) AS n;
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at) VALUES
    ('00000000-0000-0000-0000-0000000c4650', '00000000-0000-0000-0000-0000000c4501', '00000000-0000-0000-0000-0000000c4001', 'Channel line', now() - interval '2 hours');
  INSERT INTO public.golf_message_attachments (message_id, file_name, file_type, mime_type, file_size, storage_path, url) VALUES
    ('00000000-0000-0000-0000-0000000c4603', 'plan.pdf', 'document', 'application/pdf', 10, '00000000-0000-0000-0000-0000000c4002/' || g || '/plan.pdf', 'x'),
    ('00000000-0000-0000-0000-0000000c4604', 'gone.pdf', 'document', 'application/pdf', 10, '00000000-0000-0000-0000-0000000c4002/' || g || '/gone.pdf', 'x');
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES
    ('golf-attachments', '00000000-0000-0000-0000-0000000c4002/' || g || '/plan.pdf', '00000000-0000-0000-0000-0000000c4002'),
    ('golf-attachments', '00000000-0000-0000-0000-0000000c4002/' || g || '/gone.pdf', '00000000-0000-0000-0000-0000000c4002'),
    ('golf-attachments', '00000000-0000-0000-0000-0000000c4002/' || g || '/unsent.pdf', '00000000-0000-0000-0000-0000000c4002');
END $$;

SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND sees_from IS NOT NULL), 0::bigint, 'seats made before anything was said read it all');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_my_seat_starts()', 'EXECUTE'), 'signed-out callers cannot ask for seat starts');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_message_file_readable(text, uuid)', 'EXECUTE'), 'nor whether a file opens');
SELECT ok(NOT has_column_privilege('authenticated', 'public.golf_conversation_participants', 'sees_from', 'UPDATE'), 'no member can move a start');

-- The coach adds a player with nothing shared, then one from line 8 on.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4001","role":"authenticated"}', TRUE);
SELECT lives_ok(
  $$INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES ('00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4003')$$,
  'the coach adds a player');
SELECT lives_ok(
  $$INSERT INTO public.golf_conversation_participants (conversation_id, user_id, sees_from) VALUES ('00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4004', now() - interval '3 hours')$$,
  'and another, sharing from line 8');
SELECT is((SELECT count(*) FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502'), 10::bigint, 'the coach still reads all ten');

-- Line 11, after both were added.
RESET ROLE;
INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at) VALUES
  ('00000000-0000-0000-0000-0000000c4611', '00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4001', 'Line 11', now() + interval '1 second'),
  ('00000000-0000-0000-0000-0000000c4612', '00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4002', 'Line 12', now() + interval '2 seconds');
SET LOCAL ROLE authenticated;

-- The player added with nothing shared.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4003","role":"authenticated"}', TRUE);
SELECT results_eq(
  $$SELECT content FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' ORDER BY created_at$$,
  $$VALUES ('Line 11'), ('Line 12')$$,
  'added after line 10, they read from line 11 on');
SELECT is((SELECT unread_count FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c4502'), 2::bigint, 'only what they can read counts as unread');
SELECT throws_ok(
  $$SELECT * FROM public.get_golf_message_attachments('00000000-0000-0000-0000-0000000c4603')$$,
  '42501', NULL, 'the files of an earlier message are refused');
SELECT is((SELECT count(*) FROM public.golf_message_attachments WHERE message_id = '00000000-0000-0000-0000-0000000c4603'), 0::bigint, 'and not listed in the table');
SELECT is((SELECT count(*) FROM storage.objects WHERE name LIKE '%0000000c4502/%'), 0::bigint, 'nor do any earlier files open');

-- The player the coach shared the end with.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4004","role":"authenticated"}', TRUE);
SELECT results_eq(
  $$SELECT content FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' ORDER BY created_at$$,
  $$VALUES ('Line 8'), ('Line 9'), ('Line 10'), ('Line 11'), ('Line 12')$$,
  'shared from line 8, they read from line 8 on');

-- The player there from the start: everything, and their own files.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4002","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502'), 12::bigint, 'a seat from before reads all of it');
SELECT is((SELECT count(*) FROM storage.objects WHERE name LIKE '%0000000c4502/%'), 3::bigint, 'the person who uploaded the files opens all of them');

-- Another member: the sent file opens, the deleted and the unsent do not.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4001","role":"authenticated"}', TRUE);
SELECT results_eq(
  $$SELECT right(name, 8) FROM storage.objects WHERE name LIKE '%0000000c4502/%'$$,
  $$VALUES ('plan.pdf')$$,
  'a deleted message''s file, and one never sent, open for nobody else');
SELECT is((SELECT count(*) FROM public.get_golf_message_attachments('00000000-0000-0000-0000-0000000c4603')), 1::bigint, 'the sent one is still listed');

-- A row that names somebody else's file does not open it.
RESET ROLE;
INSERT INTO public.golf_message_attachments (message_id, file_name, file_type, mime_type, file_size, storage_path, url) VALUES
  ('00000000-0000-0000-0000-0000000c4610', 'gone.pdf', 'document', 'application/pdf', 10, '00000000-0000-0000-0000-0000000c4002/00000000-0000-0000-0000-0000000c4502/gone.pdf', 'x'),
  ('00000000-0000-0000-0000-0000000c4650', 'plan.pdf', 'document', 'application/pdf', 10, '00000000-0000-0000-0000-0000000c4002/00000000-0000-0000-0000-0000000c4502/plan.pdf', 'x');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM storage.objects WHERE name LIKE '%/gone.pdf'), 0::bigint, 'another sender''s message that names the file does not open it');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4003","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM storage.objects WHERE name LIKE '%/plan.pdf'), 0::bigint, 'nor does a message in another conversation');

-- Nobody gives more than they have, and nobody picks their own start.
RESET ROLE;
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4001';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4001","role":"authenticated"}', TRUE);
SELECT lives_ok(
  $$INSERT INTO public.golf_conversation_participants (conversation_id, user_id, sees_from) VALUES ('00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4001', '-infinity')$$,
  'the creator, out of the group, comes back in');
SELECT is((SELECT sees_from FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4001'), now(), 'from now, whatever they asked for');
SELECT lives_ok(
  $$DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4004'$$,
  'the creator removes a member of the group');
SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4004'), 0::bigint, 'and they are out');
INSERT INTO public.golf_conversation_participants (conversation_id, user_id, sees_from) VALUES ('00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4004', '-infinity');
SELECT is((SELECT sees_from FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4004'), now(), 'somebody added back reads no further back than the person adding them');
SELECT throws_ok(
  $$UPDATE public.golf_conversation_participants SET sees_from = NULL WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = auth.uid()$$,
  '42501', NULL, 'nobody clears their own start');

-- A start in the future is now.
RESET ROLE;
SELECT set_config('request.jwt.claims', '', TRUE);
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4004';
INSERT INTO public.golf_conversation_participants (conversation_id, user_id, sees_from) VALUES ('00000000-0000-0000-0000-0000000c4502', '00000000-0000-0000-0000-0000000c4004', 'infinity');
SELECT is((SELECT sees_from FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4004'), now(), 'a start after now is now');

-- The Team Channel follows the roster.
INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES ('00000000-0000-0000-0000-0000000c4501', '00000000-0000-0000-0000-0000000c4003') ON CONFLICT DO NOTHING;
SELECT is((SELECT sees_from FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4501' AND user_id = '00000000-0000-0000-0000-0000000c4003'), now(), 'joining the channel later reads from then on');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4001","role":"authenticated"}', TRUE);
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4501' AND user_id = '00000000-0000-0000-0000-0000000c4002';
SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4501' AND user_id = '00000000-0000-0000-0000-0000000c4002'), 1::bigint, 'the creator cannot take somebody out of the Team Channel');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4003","role":"authenticated"}', TRUE);
SELECT is((SELECT last_message_content FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c4501'), NULL, 'a channel with nothing they can read shows no last line');
SELECT is((SELECT unread_count FROM public.get_golf_conversations_with_details(auth.uid()) WHERE id = '00000000-0000-0000-0000-0000000c4501'), 0::bigint, 'and nothing unread');
DELETE FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = '00000000-0000-0000-0000-0000000c4003';
SELECT is((SELECT count(*) FROM public.golf_conversation_participants WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502' AND user_id = auth.uid()), 0::bigint, 'a member leaves a group on their own');

-- Somebody outside both reads nothing.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c4005","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c4502'), 0::bigint, 'a coach who is not in the group reads none of it');
SELECT is((SELECT count(*) FROM storage.objects WHERE name LIKE '%0000000c4502/%'), 0::bigint, 'and opens none of its files');
SELECT is(public.golf_my_seat_starts(), '{}'::jsonb, 'somebody with no start gets an empty answer');

SELECT * FROM finish();
ROLLBACK;
