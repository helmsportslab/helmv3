-- pgTAP contract for 20261223220000_golf_message_report_start.sql (held).
--
-- Proves: a person whose reading starts partway through a conversation cannot
-- report a message from before their start, and no copy of its text is saved;
-- the answer is the one a message they cannot see already gives; they can
-- report anything from their start on, the first line exactly at it included;
-- a member who reads everything reports any message; an earlier start somebody
-- shared with them counts; reporting twice still returns the first report, also
-- one saved before the start moved past it; nobody can call the function.
--
-- Ids use the 0000...0c5xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(19);

DO $$
DECLARE
  g uuid := '00000000-0000-0000-0000-0000000c5502';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c5001', 'coach@reportstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c5002', 'first@reportstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c5003', 'late@reportstart.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c5004', 'shared@reportstart.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c5201', 'Report Start Org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c5301', 'Report Start Team', 'GRPST001', '00000000-0000-0000-0000-0000000c5201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c5401', '00000000-0000-0000-0000-0000000c5001', '00000000-0000-0000-0000-0000000c5201') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c5412', '00000000-0000-0000-0000-0000000c5002', 'Report', 'First'),
    ('00000000-0000-0000-0000-0000000c5413', '00000000-0000-0000-0000-0000000c5003', 'Report', 'Late'),
    ('00000000-0000-0000-0000-0000000c5414', '00000000-0000-0000-0000-0000000c5004', 'Report', 'Shared') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c5301', '00000000-0000-0000-0000-0000000c5401') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c5301', '00000000-0000-0000-0000-0000000c5412', 'active'),
    ('00000000-0000-0000-0000-0000000c5301', '00000000-0000-0000-0000-0000000c5413', 'active'),
    ('00000000-0000-0000-0000-0000000c5301', '00000000-0000-0000-0000-0000000c5414', 'active') ON CONFLICT DO NOTHING;

  -- A group with the coach and one player in it before anything was said.
  INSERT INTO public.golf_conversations (id, team_id, is_team_chat, title, created_by) VALUES
    (g, '00000000-0000-0000-0000-0000000c5301', TRUE, 'Report start group', '00000000-0000-0000-0000-0000000c5001');
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    (g, '00000000-0000-0000-0000-0000000c5001'),
    (g, '00000000-0000-0000-0000-0000000c5002');

  -- Five lines from the coach, one an hour, the last an hour ago.
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at)
  SELECT ('00000000-0000-0000-0000-0000000c560' || n)::uuid, g,
         '00000000-0000-0000-0000-0000000c5001', 'Early line ' || n, now() - make_interval(hours => 6 - n)
  FROM generate_series(1, 5) AS n;
END $$;

SELECT has_trigger('public', 'golf_content_reports', 'golf_content_reports_seat_start', 'new reports pass the start check');
SELECT ok(NOT has_function_privilege('anon', 'helm_private.golf_content_reports_seat_start()', 'EXECUTE'), 'signed-out callers cannot run it');
SELECT ok(NOT has_function_privilege('authenticated', 'helm_private.golf_content_reports_seat_start()', 'EXECUTE'), 'nor can signed-in ones');

-- The coach adds one player with nothing shared and one from line 4 on.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c5001","role":"authenticated"}', TRUE);
INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
  ('00000000-0000-0000-0000-0000000c5502', '00000000-0000-0000-0000-0000000c5003');
INSERT INTO public.golf_conversation_participants (conversation_id, user_id, sees_from) VALUES
  ('00000000-0000-0000-0000-0000000c5502', '00000000-0000-0000-0000-0000000c5004', now() - interval '2 hours');
RESET ROLE;

-- One line exactly at the late player's start, one after it.
INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, created_at) VALUES
  ('00000000-0000-0000-0000-0000000c5606', '00000000-0000-0000-0000-0000000c5502', '00000000-0000-0000-0000-0000000c5001', 'Line at the start', now()),
  ('00000000-0000-0000-0000-0000000c5607', '00000000-0000-0000-0000-0000000c5502', '00000000-0000-0000-0000-0000000c5001', 'Line after it', now() + interval '1 second');

-- The late player.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c5003","role":"authenticated"}', TRUE);
SELECT is((SELECT count(*) FROM public.golf_messages WHERE conversation_id = '00000000-0000-0000-0000-0000000c5502'), 2::bigint, 'the late player reads two lines');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5601', 'other', NULL)$$,
  'P0002', 'Message not found', 'the first line cannot be reported');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5605', 'spam', 'A note')$$,
  'P0002', 'Message not found', 'nor can the last line before the start');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c56ff', 'other', NULL)$$,
  'P0002', 'Message not found', 'a message that does not exist gets the same answer');
SELECT is((SELECT count(*) FROM public.golf_content_reports), 0::bigint, 'the late player holds no report');
SELECT lives_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5606', 'other', NULL)$$,
  'a line exactly at the start can be reported');
SELECT lives_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5607', 'other', NULL)$$,
  'and so can one after it');
SELECT is(
  (SELECT array_agg(content_snapshot ORDER BY message_created_at) FROM public.golf_content_reports),
  ARRAY['Line at the start', 'Line after it'], 'their reports hold only lines they can read');

-- The player who was shared the last lines.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c5004","role":"authenticated"}', TRUE);
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5603', 'other', NULL)$$,
  'P0002', 'Message not found', 'a line before the shared start cannot be reported');
SELECT lives_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5604', 'other', NULL)$$,
  'a shared line can');

-- The player who was there from the beginning.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c5002","role":"authenticated"}', TRUE);
SELECT lives_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5601', 'other', NULL)$$,
  'a member who reads everything reports the first line');
SELECT is(
  public.golf_report_message('00000000-0000-0000-0000-0000000c5601', 'spam', NULL),
  (SELECT id FROM public.golf_content_reports WHERE message_id = '00000000-0000-0000-0000-0000000c5601'),
  'a second report returns the first');
RESET ROLE;

-- They leave and are added back: the start is now, the saved report stays.
UPDATE public.golf_conversation_participants SET sees_from = now()
WHERE conversation_id = '00000000-0000-0000-0000-0000000c5502' AND user_id = '00000000-0000-0000-0000-0000000c5002';
SET LOCAL ROLE authenticated;
SELECT isnt(public.golf_report_message('00000000-0000-0000-0000-0000000c5601', 'spam', NULL), NULL::uuid, 'a report made while they could read it is still returned');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c5602', 'other', NULL)$$,
  'P0002', 'Message not found', 'a new report of an earlier line is refused');
RESET ROLE;

-- Whoever writes the row, the message itself decides.
SELECT throws_ok(
  $$INSERT INTO public.golf_content_reports (reporter_id, team_id, content_type, message_id, conversation_id, reported_user_id, reason, content_snapshot, snapshot_has_attachments, message_created_at)
    VALUES ('00000000-0000-0000-0000-0000000c5003', '00000000-0000-0000-0000-0000000c5301', 'message', '00000000-0000-0000-0000-0000000c5601', '00000000-0000-0000-0000-0000000c5502', '00000000-0000-0000-0000-0000000c5001', 'other', 'x', FALSE, now())$$,
  'P0002', 'Message not found', 'a later date on the report does not get past it');
SELECT is((SELECT count(*) FROM public.golf_content_reports WHERE reporter_id = '00000000-0000-0000-0000-0000000c5003' AND message_id IN ('00000000-0000-0000-0000-0000000c5601', '00000000-0000-0000-0000-0000000c5605')), 0::bigint, 'no refused report left a copy');

SELECT * FROM finish();
ROLLBACK;
