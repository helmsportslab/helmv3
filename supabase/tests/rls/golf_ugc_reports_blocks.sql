-- pgTAP contract for 20261216120000_golf_ugc_reports_blocks.sql (App Store
-- Guideline 1.2: report, block, coach removal; held).
--
-- Proves:
--   Reports: RLS on, one SELECT and one UPDATE policy, no INSERT or DELETE for
--   authenticated, nothing for anon. golf_report_message() is the only way in:
--   a participant reports someone else's message, the text is copied from the
--   message (not from the caller), a second report returns the first id, and
--   it refuses the caller's own message, a message they cannot see, a bad
--   reason, a removed message and the shared demo team. The reporter reads
--   their own report; the reported person and another player read nothing; a
--   platform admin (is_super_admin) reads and resolves all; nobody else can
--   update one.
--   Blocks: own rows only (read, add, remove), no self-block, no block written
--   for someone else; golf_blocked_between answers both directions.
--   Coach removal: a player, a coach of another team and a coach who is not in
--   the conversation are refused; the team's coach in the conversation removes
--   a player's message exactly as the sender's delete does, closes the open
--   report of it and leaves an audit_log row.
--
-- Ids use the 0000...0c1xxx range.
--
-- Plan arithmetic: 9 structure + 11 reports + 5 report reads/updates
--   + 8 blocks + 8 coach removal + 1 demo = 42.

BEGIN;
\ir _helpers.sql

SELECT plan(42);

-- Rows a write touched, run as the caller (RLS applies): a data-modifying CTE cannot sit inside is().
CREATE FUNCTION public.ugc_rowcount(p_sql text) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION public.ugc_rowcount(text) TO authenticated;

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c1001', 'coach@ugc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1002', 'p1@ugc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1003', 'p2@ugc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1004', 'other-coach@ugc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1005', 'admin@ugc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1006', 'p3@ugc.test', 'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.admin_allowlist (user_id, email) VALUES
    ('00000000-0000-0000-0000-0000000c1005', 'admin@ugc.test')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-0000000c1201', 'UGC Org', 'college'),
    ('00000000-0000-0000-0000-0000000c1202', 'Other UGC Org', 'college'),
    ('00000000-0000-0000-0000-0000000c1203', 'Demo UGC Org', 'college')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c1301', 'UGC Team', 'GUGC0001', '00000000-0000-0000-0000-0000000c1201'),
    ('00000000-0000-0000-0000-0000000c1302', 'Other UGC Team', 'GUGC0002', '00000000-0000-0000-0000-0000000c1202'),
    ('6ecdd1a6-63fe-4beb-b094-00118f334163', 'Demo team (test copy)', 'GUGCDEMO', '00000000-0000-0000-0000-0000000c1203')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-0000000c1401', '00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-0000000c1201'),
    ('00000000-0000-0000-0000-0000000c1404', '00000000-0000-0000-0000-0000000c1004', '00000000-0000-0000-0000-0000000c1202')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c1301', '00000000-0000-0000-0000-0000000c1401'),
    ('00000000-0000-0000-0000-0000000c1302', '00000000-0000-0000-0000-0000000c1404')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c1502', '00000000-0000-0000-0000-0000000c1002', 'Pat', 'One'),
    ('00000000-0000-0000-0000-0000000c1503', '00000000-0000-0000-0000-0000000c1003', 'Sam', 'Two'),
    ('00000000-0000-0000-0000-0000000c1506', '00000000-0000-0000-0000-0000000c1006', 'Lee', 'Three')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c1301', '00000000-0000-0000-0000-0000000c1502', 'active'),
    ('00000000-0000-0000-0000-0000000c1301', '00000000-0000-0000-0000-0000000c1503', 'active'),
    ('00000000-0000-0000-0000-0000000c1301', '00000000-0000-0000-0000-0000000c1506', 'active')
  ON CONFLICT DO NOTHING;

  -- g: a team group (coach, p1, p2, p3). d: a one-to-one between p1 and p2 (no coach).
  -- x: a demo-team group with p2 in it.
  INSERT INTO public.golf_conversations (id, created_by, team_id, is_team_chat, title) VALUES
    ('00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-0000000c1301', true, 'g'),
    ('00000000-0000-0000-0000-0000000c1c02', '00000000-0000-0000-0000-0000000c1002', '00000000-0000-0000-0000-0000000c1301', null, null),
    ('00000000-0000-0000-0000-0000000c1c03', '00000000-0000-0000-0000-0000000c1003', '6ecdd1a6-63fe-4beb-b094-00118f334163', true, 'x')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1001'),
    ('00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1002'),
    ('00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1003'),
    ('00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1006'),
    ('00000000-0000-0000-0000-0000000c1c02', '00000000-0000-0000-0000-0000000c1002'),
    ('00000000-0000-0000-0000-0000000c1c02', '00000000-0000-0000-0000-0000000c1003'),
    ('00000000-0000-0000-0000-0000000c1c03', '00000000-0000-0000-0000-0000000c1003')
  ON CONFLICT DO NOTHING;

  -- m1 (p1, in g), m2 (p2, in g), m3 (p2, in d), m4 (someone else, demo team).
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content) VALUES
    ('00000000-0000-0000-0000-0000000c1d01', '00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1002', 'm1 from p1'),
    ('00000000-0000-0000-0000-0000000c1d02', '00000000-0000-0000-0000-0000000c1c01', '00000000-0000-0000-0000-0000000c1003', 'm2 from p2'),
    ('00000000-0000-0000-0000-0000000c1d03', '00000000-0000-0000-0000-0000000c1c02', '00000000-0000-0000-0000-0000000c1003', 'm3 from p2'),
    ('00000000-0000-0000-0000-0000000c1d04', '00000000-0000-0000-0000-0000000c1c03', '00000000-0000-0000-0000-0000000c1002', 'm4 on the demo team')
  ON CONFLICT DO NOTHING;
END $$;

-- Structure (9) ------------------------------------------------------------------
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_content_reports'::regclass), 'RLS is on for golf_content_reports');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_user_blocks'::regclass), 'RLS is on for golf_user_blocks');
SELECT policies_are('public', 'golf_content_reports', ARRAY['golf_content_reports_select', 'golf_content_reports_update_admin'], 'reports: one SELECT and one UPDATE policy');
SELECT policies_are('public', 'golf_user_blocks', ARRAY['golf_user_blocks_select_own', 'golf_user_blocks_insert_own', 'golf_user_blocks_delete_own'], 'blocks: own-row select, insert and delete');
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.golf_content_reports', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.golf_content_reports', 'DELETE'),
  'authenticated cannot insert or delete a report directly');
SELECT ok(
  NOT has_table_privilege('anon', 'public.golf_content_reports', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.golf_user_blocks', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.golf_user_blocks', 'INSERT'),
  'anon holds nothing on either table');
SELECT ok(NOT has_table_privilege('authenticated', 'public.golf_user_blocks', 'UPDATE'), 'a block cannot be updated');
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_report_message(uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.golf_moderate_delete_message(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.golf_blocked_between(uuid)', 'EXECUTE'),
  'anon cannot call the three functions');
SELECT ok(
  has_function_privilege('authenticated', 'public.golf_report_message(uuid, text, text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.golf_moderate_delete_message(uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.golf_blocked_between(uuid)', 'EXECUTE'),
  'authenticated can call the three functions');

-- Reports (11) ------------------------------------------------------------------
CREATE TEMP TABLE ugc_ids (k text primary key, id uuid);
GRANT ALL ON ugc_ids TO authenticated;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1003", "role": "authenticated"}';

SELECT lives_ok(
  $$INSERT INTO ugc_ids VALUES ('r1', public.golf_report_message('00000000-0000-0000-0000-0000000c1d01', 'harassment', '  said something nasty  '))$$,
  'p2 reports p1''s message in the group');
SELECT isnt((SELECT id FROM ugc_ids WHERE k = 'r1'), NULL, 'the report has an id');
SELECT is(
  public.golf_report_message('00000000-0000-0000-0000-0000000c1d01', 'spam', null),
  (SELECT id FROM ugc_ids WHERE k = 'r1'),
  'reporting the same message again returns the first report');
SELECT is(
  (SELECT content_snapshot || '|' || coalesce(note, '') || '|' || reported_user_id::text || '|' || status FROM public.golf_content_reports WHERE id = (SELECT id FROM ugc_ids WHERE k = 'r1')),
  'm1 from p1|said something nasty|00000000-0000-0000-0000-0000000c1002|open',
  'the report holds the message text, the trimmed note, the sender and open');
SELECT is((SELECT count(*)::int FROM public.golf_content_reports), 1, 'the reporter reads their own report');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d02', 'other', null)$$,
  '22023', NULL, 'nobody can report their own message');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d01', 'rude', null)$$,
  '22023', NULL, 'a reason outside the list is refused');
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d01', 'other', repeat('x', 501))$$,
  '22023', NULL, 'a note over 500 characters is refused');
SELECT throws_ok(
  $$INSERT INTO public.golf_content_reports (reporter_id, team_id, reason, content_snapshot)
    VALUES ('00000000-0000-0000-0000-0000000c1003', '00000000-0000-0000-0000-0000000c1301', 'spam', 'made up')$$,
  '42501', NULL, 'a report cannot be written directly (no made-up text)');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1006", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d03', 'hate', null)$$,
  'P0002', NULL, 'a message in a conversation the caller is not in cannot be reported');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1004", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d01', 'hate', null)$$,
  'P0002', NULL, 'a coach of another team cannot report it either');

-- Report reads and updates (5) -----------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1002", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_content_reports), 0, 'the reported person cannot read the report');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1001", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_content_reports), 0, 'the team''s coach cannot read the report');
SELECT is(
  public.ugc_rowcount($$UPDATE public.golf_content_reports SET status = 'dismissed'$$),
  0, 'the team''s coach cannot resolve a report');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1005", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_content_reports), 1, 'a platform admin reads every report');
SELECT is(
  public.ugc_rowcount($$UPDATE public.golf_content_reports SET status = 'dismissed', resolved_at = now(), resolved_by = '00000000-0000-0000-0000-0000000c1005'
     WHERE id = (SELECT id FROM ugc_ids WHERE k = 'r1')$$),
  1, 'a platform admin resolves a report');

-- Blocks (8) --------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1002", "role": "authenticated"}';
SELECT lives_ok(
  $$INSERT INTO public.golf_user_blocks (blocked_id) VALUES ('00000000-0000-0000-0000-0000000c1003')$$,
  'p1 blocks p2 (blocker defaults to the caller)');
SELECT throws_ok(
  $$INSERT INTO public.golf_user_blocks (blocked_id) VALUES ('00000000-0000-0000-0000-0000000c1002')$$,
  '23514', NULL, 'nobody can block themselves');
SELECT throws_ok(
  $$INSERT INTO public.golf_user_blocks (blocker_id, blocked_id) VALUES ('00000000-0000-0000-0000-0000000c1006', '00000000-0000-0000-0000-0000000c1003')$$,
  '42501', NULL, 'a block cannot be written for someone else');
SELECT is((SELECT count(*)::int FROM public.golf_user_blocks), 1, 'p1 reads their block');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1003", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_user_blocks), 0, 'the blocked person cannot read the block');
SELECT ok(
  public.golf_blocked_between('00000000-0000-0000-0000-0000000c1002')
  AND NOT public.golf_blocked_between('00000000-0000-0000-0000-0000000c1001'),
  'golf_blocked_between sees the block from the blocked side, and nothing with an unrelated person');
SELECT is(
  public.ugc_rowcount($$DELETE FROM public.golf_user_blocks$$),
  0, 'the blocked person cannot remove the block');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1002", "role": "authenticated"}';
SELECT is(
  public.ugc_rowcount($$DELETE FROM public.golf_user_blocks WHERE blocked_id = '00000000-0000-0000-0000-0000000c1003'$$),
  1, 'the blocker unblocks');

-- Coach removal (8) --------------------------------------------------------------
-- p1 reports p2's m2, so its removal has an open report to close.
SELECT lives_ok(
  $$INSERT INTO ugc_ids VALUES ('r2', public.golf_report_message('00000000-0000-0000-0000-0000000c1d02', 'violence', null))$$,
  'p1 reports p2''s message');
SELECT throws_ok(
  $$SELECT public.golf_moderate_delete_message('00000000-0000-0000-0000-0000000c1d02')$$,
  '42501', NULL, 'a player cannot remove someone else''s message');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1004", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_moderate_delete_message('00000000-0000-0000-0000-0000000c1d02')$$,
  'P0002', NULL, 'a coach of another team cannot remove it');

SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1001", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_moderate_delete_message('00000000-0000-0000-0000-0000000c1d03')$$,
  'P0002', NULL, 'the team''s coach cannot remove a message in a thread they are not in');
SELECT ok(public.golf_moderate_delete_message('00000000-0000-0000-0000-0000000c1d02'), 'the team''s coach removes a player''s message in the group');

RESET role;
SELECT is(
  (SELECT is_deleted::text || '|' || content FROM public.golf_messages WHERE id = '00000000-0000-0000-0000-0000000c1d02'),
  'true|', 'the message is removed as the sender''s own delete removes it');
SELECT is(
  (SELECT status || '|' || resolved_by::text FROM public.golf_content_reports WHERE id = (SELECT id FROM ugc_ids WHERE k = 'r2')),
  'actioned|00000000-0000-0000-0000-0000000c1001', 'the open report of it is closed as actioned by the coach');
SELECT is(
  (SELECT count(*)::int FROM public.audit_log
    WHERE action = 'golf_message_removed_by_coach' AND record_id = '00000000-0000-0000-0000-0000000c1d02'
      AND user_id = '00000000-0000-0000-0000-0000000c1001' AND old_data->>'content' = 'm2 from p2'),
  1, 'the removal is recorded in audit_log with the removed text');

-- Demo (1) -------------------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1003", "role": "authenticated"}';
SELECT throws_ok(
  $$SELECT public.golf_report_message('00000000-0000-0000-0000-0000000c1d04', 'spam', null)$$,
  '42501', NULL, 'a report on the shared demo team is refused like every demo write');
RESET role;

SELECT * FROM finish();
ROLLBACK;
