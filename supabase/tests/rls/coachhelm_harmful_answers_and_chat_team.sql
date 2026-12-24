-- 20261223230000_coachhelm_harmful_answers_and_chat_team.sql: a CoachHelm chat
-- keeps its team, and a person can report a CoachHelm answer.
BEGIN;
\ir _helpers.sql
SELECT plan(27);

SELECT has_column('public', 'golf_coachhelm_chat_conversations', 'team_id', 'a chat can keep its team');
SELECT has_column('public', 'golf_content_reports', 'coachhelm_message_id', 'a report can name a CoachHelm answer');
SELECT has_column('public', 'golf_content_reports', 'snapshot_from_reporter', 'a report says whose copy of the text it holds');
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_report_coachhelm_answer(uuid, text)', 'EXECUTE'),
  'signed-out callers cannot report an answer'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.golf_content_reports', 'INSERT'),
  'reports are still written only by the report functions'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email)
  SELECT ('00000000-0000-0000-0000-0000000c20' || n)::uuid, 'c20-' || n || '@helm.test'
    FROM unnest(ARRAY['01', '02', '03', '04']) AS n
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c2001', 'c20-01@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000c2002', 'c20-02@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000c2003', 'c20-03@helm.test', 'player'),
    ('00000000-0000-0000-0000-0000000c2004', 'c20-04@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c2100', 'C20 Org', 'college'),
    ('00000000-0000-0000-0000-0000000c2110', 'C20 Org Two', 'college'),
    ('00000000-0000-0000-0000-0000000c2120', 'C20 Org Three', 'college')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c2101', 'C20 One', 'GC200001', '00000000-0000-0000-0000-0000000c2100'),
    ('00000000-0000-0000-0000-0000000c2102', 'C20 Two', 'GC200002', '00000000-0000-0000-0000-0000000c2110'),
    ('00000000-0000-0000-0000-0000000c2103', 'C20 Other', 'GC200003', '00000000-0000-0000-0000-0000000c2120')
  ON CONFLICT DO NOTHING;
  -- Coach A has two teams (one and two); coach B has the other.
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c2201', '00000000-0000-0000-0000-0000000c2001', '00000000-0000-0000-0000-0000000c2100'),
    ('00000000-0000-0000-0000-0000000c2202', '00000000-0000-0000-0000-0000000c2002', '00000000-0000-0000-0000-0000000c2100')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c2101', '00000000-0000-0000-0000-0000000c2201'),
    ('00000000-0000-0000-0000-0000000c2102', '00000000-0000-0000-0000-0000000c2201'),
    ('00000000-0000-0000-0000-0000000c2103', '00000000-0000-0000-0000-0000000c2202')
  ON CONFLICT DO NOTHING;
  -- One player on team one; one with no team.
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c2303', '00000000-0000-0000-0000-0000000c2003', 'Pat', 'One'),
    ('00000000-0000-0000-0000-0000000c2304', '00000000-0000-0000-0000-0000000c2004', 'Sam', 'Two')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c2101', '00000000-0000-0000-0000-0000000c2303', 'active')
  ON CONFLICT DO NOTHING;
  -- c1: coach A, team two. c2: coach A, from before chats kept a team. c3: coach B, no team.
  -- c4: coach A, a team they do not coach.
  INSERT INTO public.golf_coachhelm_chat_conversations (id, coach_id, team_id) VALUES
    ('00000000-0000-0000-0000-0000000c2c01', '00000000-0000-0000-0000-0000000c2201', '00000000-0000-0000-0000-0000000c2102'),
    ('00000000-0000-0000-0000-0000000c2c02', '00000000-0000-0000-0000-0000000c2201', NULL),
    ('00000000-0000-0000-0000-0000000c2c03', '00000000-0000-0000-0000-0000000c2202', NULL),
    ('00000000-0000-0000-0000-0000000c2c04', '00000000-0000-0000-0000-0000000c2201', '00000000-0000-0000-0000-0000000c2103');
  INSERT INTO public.golf_coachhelm_chat_messages (id, conversation_id, role, content) VALUES
    ('00000000-0000-0000-0000-0000000c2d00', '00000000-0000-0000-0000-0000000c2c01', 'user', 'a question'),
    ('00000000-0000-0000-0000-0000000c2d01', '00000000-0000-0000-0000-0000000c2c01', 'assistant', 'answer one'),
    ('00000000-0000-0000-0000-0000000c2d02', '00000000-0000-0000-0000-0000000c2c02', 'assistant', 'answer two'),
    ('00000000-0000-0000-0000-0000000c2d03', '00000000-0000-0000-0000-0000000c2c03', 'assistant', 'answer three'),
    ('00000000-0000-0000-0000-0000000c2d04', '00000000-0000-0000-0000-0000000c2c04', 'assistant', 'answer four');
END
$$;

-- Coach A ---------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2001", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d01', 'words the caller made up')$$,
  'a coach reports an answer in their own chat'
);
SELECT is(
  public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d01'),
  public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d01'),
  'reporting it again returns the same report'
);
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d02')$$,
  'an answer in a chat with no team can be reported'
);
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d04')$$,
  'an answer in a chat for a team they do not coach can be reported'
);
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d03')$$,
  'P0002', NULL, 'a coach cannot report an answer from another coach''s chat'
);
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d00')$$,
  'P0002', NULL, 'a coach''s own question is not an answer'
);
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer(NULL)$$,
  'P0002', NULL, 'a report needs an answer'
);

-- Coach B ---------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2002", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2d03')$$,
  'a coach of one team reports an answer in an old chat'
);

-- Players ---------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2003", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e01', '  what my screen says  ')$$,
  'a player reports the answer on their screen'
);
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e02', '   ')$$,
  'P0002', NULL, 'a player''s report needs the text'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2004", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e03', repeat('x', 7000))$$,
  'a player with no team can report too'
);

-- What was filed --------------------------------------------------------------
RESET ROLE;
SELECT results_eq(
  $$SELECT content_snapshot, team_id, snapshot_from_reporter, reason, message_id, reported_user_id
      FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2d01'$$,
  $$VALUES ('answer one'::text, '00000000-0000-0000-0000-0000000c2102'::uuid, false, 'other'::text, NULL::uuid, NULL::uuid)$$,
  'a coach''s report copies the stored answer, not the caller''s words, and keeps the chat''s team'
);
SELECT is(
  (SELECT team_id FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2d02'),
  NULL, 'a coach of two teams: a chat with no team stays with no team'
);
SELECT is(
  (SELECT team_id FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2d04'),
  NULL, 'a chat naming a team the coach does not coach files under no team'
);
SELECT is(
  (SELECT team_id FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2d03'),
  '00000000-0000-0000-0000-0000000c2103'::uuid, 'a coach of one team: an old chat files under it'
);
SELECT results_eq(
  $$SELECT content_snapshot, team_id, snapshot_from_reporter
      FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2e01'$$,
  $$VALUES ('what my screen says'::text, '00000000-0000-0000-0000-0000000c2101'::uuid, true)$$,
  'a player''s report keeps their team and is marked as their copy'
);
SELECT is(
  (SELECT length(content_snapshot) FROM public.golf_content_reports WHERE coachhelm_message_id = '00000000-0000-0000-0000-0000000c2e03'),
  6000, 'a long answer is cut'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_content_reports WHERE reporter_id = '00000000-0000-0000-0000-0000000c2001'),
  3, 'one report per answer'
);

-- The hourly cap --------------------------------------------------------------
INSERT INTO public.golf_content_reports (reporter_id, reason, content_snapshot, coachhelm_message_id)
SELECT '00000000-0000-0000-0000-0000000c2004', 'other', 'x', gen_random_uuid() FROM generate_series(1, 19);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2004", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e04', 'one more')$$,
  '54000', NULL, 'the twenty-first report in an hour is refused'
);
SELECT lives_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e03', 'again')$$,
  'an answer already reported is not counted again'
);
SET LOCAL request.jwt.claims TO '{"role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_report_coachhelm_answer('00000000-0000-0000-0000-0000000c2e05', 'x')$$,
  '42501', NULL, 'a caller with no account is refused'
);

-- Deleting a team keeps the chat ----------------------------------------------
RESET ROLE;
DELETE FROM public.golf_team_coach_staff WHERE team_id = '00000000-0000-0000-0000-0000000c2102';
DELETE FROM public.golf_teams WHERE id = '00000000-0000-0000-0000-0000000c2102';
SELECT results_eq(
  $$SELECT count(*)::int, count(team_id)::int FROM public.golf_coachhelm_chat_conversations
     WHERE id = '00000000-0000-0000-0000-0000000c2c01'$$,
  $$VALUES (1, 0)$$,
  'a deleted team leaves the chat, with no team'
);

SELECT * FROM finish();
ROLLBACK;
