-- Practice F5, scored drills (20261201140000): the score format's shape, who records a result and for whom,
-- that a player reads only their own results (never a teammate's), and that nothing crosses teams. The record
-- function is 20261203090100's body (replayed after 20261201140000): a coach's score is guarded in the conflict update.
BEGIN;
\ir _helpers.sql
SELECT plan(40);

-- Fixture ----------------------------------------------------------------------------------------
-- Team X: coach H, players P1 and P2. Team Y: coach U, player Q.
-- Plans on team X: A (live, practice ahead), B (live, practice cancelled), C (taken down). Plan Y on team Y.
DO $$
DECLARE
  u_h uuid := '00000000-0000-0000-0000-0000f5d00101'; u_u uuid := '00000000-0000-0000-0000-0000f5d00102';
  u_p1 uuid := '00000000-0000-0000-0000-0000f5d00103'; u_p2 uuid := '00000000-0000-0000-0000-0000f5d00104';
  u_q uuid := '00000000-0000-0000-0000-0000f5d00105';
  c_h uuid := '00000000-0000-0000-0000-0000f5d00201'; c_u uuid := '00000000-0000-0000-0000-0000f5d00202';
  p_1 uuid := '00000000-0000-0000-0000-0000f5d00301'; p_2 uuid := '00000000-0000-0000-0000-0000f5d00302';
  p_q uuid := '00000000-0000-0000-0000-0000f5d00303';
  o_1 uuid := '00000000-0000-0000-0000-0000f5d00401';
  t_x uuid := '00000000-0000-0000-0000-0000f5d00411'; t_y uuid := '00000000-0000-0000-0000-0000f5d00412';
  body_a jsonb := '{"v":2,"title":"A","players":[],"groups":[],"blocks":[
    {"id":"b1","kind":"team","title":"Six-footers","len":20,"coach":null,"note":"","place":"Green",
     "drill":{"src":"team","id":"00000000-0000-0000-0000-0000f5d00801"}},
    {"id":"b2","kind":"stations","title":"Short game","len":30,"coach":null,"note":"","groupIds":[],"turnMin":10,"moveMin":0,"turns":2,"grid":null,
     "stations":[{"id":"s1","place":"Chipping","coach":null,"note":"","drill":{"src":"team","id":"00000000-0000-0000-0000-0000f5d00802"}},
                 {"id":"s2","place":"Bunker","coach":null,"note":"","drill":null}]},
    {"id":"b3","kind":"team","title":"Free putting","len":10,"coach":null,"note":"","place":"Green",
     "drill":{"src":"team","id":"00000000-0000-0000-0000-0000f5d00803"}}]}';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (u_h, 'scores-h@helm.test', 'authenticated'), (u_u, 'scores-u@helm.test', 'authenticated'),
    (u_p1, 'scores-p1@helm.test', 'authenticated'), (u_p2, 'scores-p2@helm.test', 'authenticated'),
    (u_q, 'scores-q@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (u_h, 'scores-h@helm.test', 'coach'), (u_u, 'scores-u@helm.test', 'coach'),
    (u_p1, 'scores-p1@helm.test', 'player'), (u_p2, 'scores-p2@helm.test', 'player'), (u_q, 'scores-q@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-scores-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1), (c_u, u_u, o_1) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id) VALUES (p_1, u_p1), (p_2, u_p2), (p_q, u_q) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t_x, 'pgtap-scores-X', 'PGSCX1', o_1, 'mens'), (t_y, 'pgtap-scores-Y', 'PGSCY1', o_1, 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    (t_x, c_h, 'head_coach', true), (t_y, c_u, 'head_coach', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    (t_x, p_1, 'active'), (t_x, p_2, 'active'), (t_y, p_q, 'active') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, created_by, title, event_type, start_time, end_time, all_day, status) VALUES
    ('00000000-0000-0000-0000-0000f5d00501', t_x, c_h, 'Practice A', 'practice', now() + interval '1 day', now() + interval '1 day 2 hours', false, 'scheduled'),
    ('00000000-0000-0000-0000-0000f5d00502', t_x, c_h, 'Practice B', 'practice', now() + interval '2 days', now() + interval '2 days 2 hours', false, 'cancelled'),
    ('00000000-0000-0000-0000-0000f5d00503', t_x, c_h, 'Practice C', 'practice', now() + interval '3 days', now() + interval '3 days 2 hours', false, 'scheduled'),
    ('00000000-0000-0000-0000-0000f5d00504', t_y, c_u, 'Practice Y', 'practice', now() + interval '1 day', now() + interval '1 day 2 hours', false, 'scheduled');
  INSERT INTO public.golf_team_drills (id, team_id, name, area, minutes, created_by) VALUES
    ('00000000-0000-0000-0000-0000f5d00801', t_x, 'Six-footers', 'putting', 20, u_h),
    ('00000000-0000-0000-0000-0000f5d00802', t_x, 'Up and down', 'short_game', 20, u_h),
    ('00000000-0000-0000-0000-0000f5d00803', t_x, 'Free putting', 'putting', 10, u_h),
    ('00000000-0000-0000-0000-0000f5d00804', t_y, 'Six-footers', 'putting', 20, u_u);
  INSERT INTO public.golf_practice_plans (id, team_id, kind, event_id, title, status, body, version, published_version, published_at, first_published_at, created_by) VALUES
    ('00000000-0000-0000-0000-0000f5d00701', t_x, 'event', '00000000-0000-0000-0000-0000f5d00501', 'A', 'published', '{}', 1, 1, now(), now(), u_h),
    ('00000000-0000-0000-0000-0000f5d00702', t_x, 'event', '00000000-0000-0000-0000-0000f5d00502', 'B', 'published', '{}', 1, 1, now(), now(), u_h),
    ('00000000-0000-0000-0000-0000f5d00703', t_x, 'event', '00000000-0000-0000-0000-0000f5d00503', 'C', 'draft', '{}', 1, 1, now(), now(), u_h),
    ('00000000-0000-0000-0000-0000f5d00704', t_y, 'event', '00000000-0000-0000-0000-0000f5d00504', 'Y', 'published', '{}', 1, 1, now(), now(), u_u);
  INSERT INTO public.golf_practice_plan_versions (plan_id, team_id, kind, event_id, version, title, body, is_live, published_by) VALUES
    ('00000000-0000-0000-0000-0000f5d00701', t_x, 'event', '00000000-0000-0000-0000-0000f5d00501', 1, 'A', body_a, true, u_h),
    ('00000000-0000-0000-0000-0000f5d00702', t_x, 'event', '00000000-0000-0000-0000-0000f5d00502', 1, 'B', body_a, true, u_h),
    ('00000000-0000-0000-0000-0000f5d00703', t_x, 'event', '00000000-0000-0000-0000-0000f5d00503', 1, 'C', body_a, false, u_h),
    ('00000000-0000-0000-0000-0000f5d00704', t_y, 'event', '00000000-0000-0000-0000-0000f5d00504', 1, 'Y',
      '{"v":2,"blocks":[{"id":"b1","kind":"team","title":"Six-footers","len":20,"drill":{"src":"team","id":"00000000-0000-0000-0000-0000f5d00804"}}]}', true, u_u);
END;
$$;

-- 1. The score format's shape --------------------------------------------------------------------
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"makes"}' WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'makes needs a number of attempts');
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"makes","attempts":0}' WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'attempts are at least 1');
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"makes","attempts":"10"}' WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'attempts are a number, not text');
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"time"}' WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'only makes and points are formats');
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"points","extra":1}' WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'a format carries no other keys');
SELECT throws_ok($$UPDATE public.golf_team_drills SET score_format = jsonb_build_object('type', 'points', 'best', repeat('x', 61)) WHERE id = '00000000-0000-0000-0000-0000f5d00801'$$,
  '23514', NULL, 'the best note is 60 characters at most');
SELECT lives_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"makes","attempts":10,"best":"Team best 9 of 10"}'
  WHERE id IN ('00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00804')$$, 'makes out of 10 with a best note is a format');
SELECT lives_ok($$UPDATE public.golf_team_drills SET score_format = '{"type":"points"}' WHERE id = '00000000-0000-0000-0000-0000f5d00802'$$,
  'points is a format');

-- 2. A player records and reads their own --------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00103","role":"authenticated"}';
SELECT results_eq($$SELECT block_id, drill_id FROM public.golf_practice_plan_scored_drills('00000000-0000-0000-0000-0000f5d00701')$$,
  $$VALUES ('b1'::text, '00000000-0000-0000-0000-0000f5d00801'::uuid), ('b2'::text, '00000000-0000-0000-0000-0000f5d00802'::uuid)$$,
  'a player sees the scored drills of their live plan, a station drill included and the unscored drill left out');
SELECT lives_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 7)$$, 'a player records their own makes');
SELECT results_eq($$SELECT value, attempts, format, entered_by, version FROM public.golf_practice_drill_results WHERE player_id = '00000000-0000-0000-0000-0000f5d00301'$$,
  $$VALUES (7, 10, 'makes'::text, '00000000-0000-0000-0000-0000f5d00103'::uuid, 1)$$,
  'the result keeps the format, its attempts, the live version and who entered it');
SELECT lives_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 8)$$, 'entering again replaces the result');
SELECT is((SELECT value FROM public.golf_practice_drill_results WHERE player_id = '00000000-0000-0000-0000-0000f5d00301'), 8,
  'one result per block, drill and player');
SELECT lives_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b2',
  '00000000-0000-0000-0000-0000f5d00802', '00000000-0000-0000-0000-0000f5d00301', 15)$$, 'a player records points for a station drill');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 11)$$, 'P0001', 'practice_score_value', 'makes above the attempts are refused');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', -1)$$, 'P0001', 'practice_score_value', 'negative makes are refused');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00302', 5)$$, '42501', 'practice_score_forbidden', 'a player cannot record for a teammate');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b3',
  '00000000-0000-0000-0000-0000f5d00803', '00000000-0000-0000-0000-0000f5d00301', 5)$$, 'P0001', 'practice_score_unavailable', 'an unscored drill takes no result');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b2',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 5)$$, 'P0001', 'practice_score_unavailable', 'a drill not in that block takes no result');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00702', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 5)$$, 'P0001', 'practice_score_unavailable', 'a cancelled practice takes no player result');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00703', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 5)$$, 'P0001', 'practice_score_unavailable', 'a plan taken down takes no result');
SELECT throws_ok($$INSERT INTO public.golf_practice_drill_results (team_id, plan_id, version, block_id, drill_id, player_id, format, value, attempts, entered_by)
  VALUES ('00000000-0000-0000-0000-0000f5d00411', '00000000-0000-0000-0000-0000f5d00701', 1, 'b1', '00000000-0000-0000-0000-0000f5d00801',
  '00000000-0000-0000-0000-0000f5d00301', 'makes', 10, 10, '00000000-0000-0000-0000-0000f5d00103')$$, '42501', NULL, 'no direct insert');
SELECT throws_ok($$UPDATE public.golf_practice_drill_results SET value = 10$$, '42501', NULL, 'no direct update');
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 2, 'a player reads their own two results');

-- 3. A teammate reads none of them ---------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00104","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 0, 'a teammate reads none of another player''s results');
SELECT is((SELECT count(*)::int FROM public.golf_practice_plan_scored_drills('00000000-0000-0000-0000-0000f5d00701')), 2,
  'a teammate still sees which drills are scored');

-- 4. The team's coach ----------------------------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00101","role":"authenticated"}';
SELECT lives_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00302', 5)$$, 'a coach records for any player on the team');
SELECT lives_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 9)$$, 'a coach corrects a player''s result');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00303', 5)$$, 'P0001', 'practice_score_player_not_on_team',
  'a coach cannot record for a player on another team');
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 3, 'a coach reads every result on the team');

-- 5. A player never replaces their coach's entry -------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00103","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00301', 3)$$, 'P0001', 'practice_score_coach_entered',
  'a player cannot overwrite a result their coach entered');
SELECT results_eq($$SELECT value, entered_by FROM public.golf_practice_drill_results
    WHERE player_id = '00000000-0000-0000-0000-0000f5d00301' AND block_id = 'b1'$$,
  $$VALUES (9, '00000000-0000-0000-0000-0000f5d00101'::uuid)$$, 'the coach''s score and their name on it stay');
-- Codex review of PR #2718 (20261203090100): the refusal above is the conflict update's own WHERE (there is no read before the insert), so it
--   also holds when the coach's first score and the player's arrive together: the player's insert waits on the coach's row,
--   then finds it and is refused. One pgTAP session cannot race two writers, so this pins where the check lives.
RESET role;
SELECT ok(pg_catalog.pg_get_functiondef('public.golf_practice_drill_result_record(uuid, text, uuid, uuid, integer)'::regprocedure)
    ~ 'DO UPDATE.*WHERE v_coach OR r\.entered_by = v_uid.*RETURNING r\.id INTO v_id'
  AND pg_catalog.pg_get_functiondef('public.golf_practice_drill_result_record(uuid, text, uuid, uuid, integer)'::regprocedure)
    !~ 'FOR UPDATE',
  'who may replace a score is decided in the conflict update itself, not by a read before it');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00103","role":"authenticated"}';
DELETE FROM public.golf_practice_drill_results;
RESET role;
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 3, 'a player deletes nothing, their own results included');

-- 6. Nothing crosses teams -----------------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00102","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 0, 'another team''s coach reads nothing');
SELECT is((SELECT count(*)::int FROM public.golf_practice_plan_scored_drills('00000000-0000-0000-0000-0000f5d00701')), 0,
  'another team''s coach sees no scored drills of this plan');
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00303', 5)$$, 'P0001', 'practice_score_unavailable',
  'another team''s coach cannot record on this plan');
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00105","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_drill_result_record('00000000-0000-0000-0000-0000f5d00701', 'b1',
  '00000000-0000-0000-0000-0000f5d00801', '00000000-0000-0000-0000-0000f5d00303', 5)$$, 'P0001', 'practice_score_unavailable',
  'a player on another team cannot record on this plan');

-- 7. The coach deletes; anon gets nothing --------------------------------------------------------
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5d00101","role":"authenticated"}';
DELETE FROM public.golf_practice_drill_results WHERE player_id = '00000000-0000-0000-0000-0000f5d00302';
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results), 2, 'a coach clears a wrong entry');
RESET role;
SET LOCAL role TO anon;
SELECT throws_ok($$SELECT * FROM public.golf_practice_drill_results$$, '42501', NULL, 'anon cannot read results');

SELECT * FROM finish();
ROLLBACK;
