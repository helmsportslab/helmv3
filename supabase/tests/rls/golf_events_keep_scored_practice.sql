-- PRAC-C11 (20261223030000): an event whose practice has drill scores can't be deleted, on its own or through its series;
-- a practice with a plan and no scores still can; and removing a whole team still removes everything under it.
BEGIN;
\ir _helpers.sql
SELECT plan(9);

-- Team K: coach H, player P. Events: E1 (plan, scored), E2 (plan, no scores), E3 (no plan),
-- R (a series' first event, no plan) with child E4 (plan, scored).
DO $$
DECLARE
  u_h uuid := '00000000-0000-0000-0000-0000f5e00101'; u_p uuid := '00000000-0000-0000-0000-0000f5e00102';
  c_h uuid := '00000000-0000-0000-0000-0000f5e00201'; p_1 uuid := '00000000-0000-0000-0000-0000f5e00301';
  o_1 uuid := '00000000-0000-0000-0000-0000f5e00401'; t_k uuid := '00000000-0000-0000-0000-0000f5e00411';
  d_1 uuid := '00000000-0000-0000-0000-0000f5e00801';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES (u_h, 'keep-h@helm.test', 'authenticated'), (u_p, 'keep-p@helm.test', 'authenticated') ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES (u_h, 'keep-h@helm.test', 'coach'), (u_p, 'keep-p@helm.test', 'player') ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-keep-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id) VALUES (p_1, u_p) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES (t_k, 'pgtap-keep-K', 'PGKEP1', o_1, 'mens') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES (t_k, c_h, 'head_coach', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES (t_k, p_1, 'active') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, created_by, title, event_type, start_time, end_time, all_day, status, parent_event_id) VALUES
    ('00000000-0000-0000-0000-0000f5e00501', t_k, c_h, 'Scored', 'practice', now() - interval '3 days', now() - interval '70 hours', false, 'scheduled', NULL),
    ('00000000-0000-0000-0000-0000f5e00502', t_k, c_h, 'Planned', 'practice', now() + interval '1 day', now() + interval '26 hours', false, 'scheduled', NULL),
    ('00000000-0000-0000-0000-0000f5e00503', t_k, c_h, 'Lift', 'workout', now() + interval '1 day', now() + interval '26 hours', false, 'scheduled', NULL),
    ('00000000-0000-0000-0000-0000f5e00505', t_k, c_h, 'Series', 'practice', now() - interval '9 days', now() - interval '214 hours', false, 'scheduled', NULL),
    ('00000000-0000-0000-0000-0000f5e00504', t_k, c_h, 'Series', 'practice', now() - interval '2 days', now() - interval '46 hours', false, 'scheduled', '00000000-0000-0000-0000-0000f5e00505');
  INSERT INTO public.golf_team_drills (id, team_id, name, area, minutes, created_by) VALUES (d_1, t_k, 'Six-footers', 'putting', 20, u_h);
  INSERT INTO public.golf_practice_plans (id, team_id, kind, event_id, title, status, body, version, published_version, published_at, first_published_at, created_by) VALUES
    ('00000000-0000-0000-0000-0000f5e00701', t_k, 'event', '00000000-0000-0000-0000-0000f5e00501', 'P1', 'published', '{}', 1, 1, now(), now(), u_h),
    ('00000000-0000-0000-0000-0000f5e00702', t_k, 'event', '00000000-0000-0000-0000-0000f5e00502', 'P2', 'published', '{}', 1, 1, now(), now(), u_h),
    ('00000000-0000-0000-0000-0000f5e00704', t_k, 'event', '00000000-0000-0000-0000-0000f5e00504', 'P4', 'published', '{}', 1, 1, now(), now(), u_h);
  INSERT INTO public.golf_practice_plan_versions (plan_id, team_id, kind, event_id, version, title, body, is_live, published_by) VALUES
    ('00000000-0000-0000-0000-0000f5e00701', t_k, 'event', '00000000-0000-0000-0000-0000f5e00501', 1, 'P1', '{}', true, u_h),
    ('00000000-0000-0000-0000-0000f5e00704', t_k, 'event', '00000000-0000-0000-0000-0000f5e00504', 1, 'P4', '{}', true, u_h);
  INSERT INTO public.golf_practice_drill_results (plan_id, team_id, version, block_id, drill_id, player_id, format, attempts, value, entered_by) VALUES
    ('00000000-0000-0000-0000-0000f5e00701', t_k, 1, 'b1', d_1, p_1, 'makes', 10, 8, u_p),
    ('00000000-0000-0000-0000-0000f5e00704', t_k, 1, 'b1', d_1, p_1, 'makes', 10, 6, u_p);
END;
$$;

-- As the coach, the way the app deletes ---------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-0000f5e00101","role":"authenticated"}';
SELECT throws_ok($$ DELETE FROM public.golf_events WHERE id = '00000000-0000-0000-0000-0000f5e00501' $$, 'HG001',
  'practice_event_has_scores', 'an event with drill scores is refused');
SELECT throws_ok($$ DELETE FROM public.golf_events WHERE id IN ('00000000-0000-0000-0000-0000f5e00502', '00000000-0000-0000-0000-0000f5e00501') $$,
  'HG001', 'practice_event_has_scores', 'one scored event refuses the whole delete');
SELECT throws_ok($$ DELETE FROM public.golf_events WHERE id = '00000000-0000-0000-0000-0000f5e00505' $$, 'HG001',
  'practice_event_has_scores', 'the first event of a series is refused when a later one has scores');
SELECT lives_ok($$ DELETE FROM public.golf_events WHERE id = '00000000-0000-0000-0000-0000f5e00502' $$, 'a planned practice with no scores can go');
SELECT lives_ok($$ DELETE FROM public.golf_events WHERE id = '00000000-0000-0000-0000-0000f5e00503' $$, 'an event with no plan can go');
RESET role;
SELECT is((SELECT count(*)::int FROM public.golf_practice_drill_results WHERE team_id = '00000000-0000-0000-0000-0000f5e00411'), 2, 'every score is still there');
SELECT is((SELECT count(*)::int FROM public.golf_practice_plans WHERE team_id = '00000000-0000-0000-0000-0000f5e00411'), 2, 'the unscored plan went with its event');

-- A team that is removed takes everything with it, as before -------------------------------------
SELECT lives_ok($$ DELETE FROM public.golf_teams WHERE id = '00000000-0000-0000-0000-0000f5e00411' $$, 'removing a team still works');
SELECT is((SELECT count(*)::int FROM public.golf_events WHERE id = '00000000-0000-0000-0000-0000f5e00501'), 0, 'and its events went with it');

SELECT * FROM finish();
ROLLBACK;
