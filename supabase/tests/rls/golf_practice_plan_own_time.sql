-- Practice O-2, a plan-only time (20261217200000): only a team's coaches set or clear a plan's own time, without
-- bumping its version; coaches and (once published) the team's players read it; moving the practice carries it; a
-- publish writes it into the version body; the chat card shows it.
BEGIN;
\ir _helpers.sql
SELECT plan(30);

-- Fixture: Team X with head coach H, assistant A and players P1, P2. Team Y with head coach U.
DO $$
DECLARE
  u_h uuid := '00000000-0000-0000-0000-000000e23101'; u_a uuid := '00000000-0000-0000-0000-000000e23102';
  u_u uuid := '00000000-0000-0000-0000-000000e23103'; u_p1 uuid := '00000000-0000-0000-0000-000000e23104';
  u_p2 uuid := '00000000-0000-0000-0000-000000e23105';
  c_h uuid := '00000000-0000-0000-0000-000000e23201'; c_a uuid := '00000000-0000-0000-0000-000000e23202';
  c_u uuid := '00000000-0000-0000-0000-000000e23203';
  p_1 uuid := '00000000-0000-0000-0000-000000e23301'; p_2 uuid := '00000000-0000-0000-0000-000000e23302';
  o_1 uuid := '00000000-0000-0000-0000-000000e23401';
  t_x uuid := '00000000-0000-0000-0000-000000e23411'; t_y uuid := '00000000-0000-0000-0000-000000e23412';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (u_h, 'owntime-h@helm.test', 'authenticated'), (u_a, 'owntime-a@helm.test', 'authenticated'),
    (u_u, 'owntime-u@helm.test', 'authenticated'), (u_p1, 'owntime-p1@helm.test', 'authenticated'),
    (u_p2, 'owntime-p2@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (u_h, 'owntime-h@helm.test', 'coach'), (u_a, 'owntime-a@helm.test', 'coach'), (u_u, 'owntime-u@helm.test', 'coach'),
    (u_p1, 'owntime-p1@helm.test', 'player'), (u_p2, 'owntime-p2@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-owntime-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1), (c_a, u_a, o_1), (c_u, u_u, o_1)
    ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id) VALUES (p_1, u_p1), (p_2, u_p2) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t_x, 'pgtap-owntime-X', 'PGOTX1', o_1, 'mens'), (t_y, 'pgtap-owntime-Y', 'PGOTY1', o_1, 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    (t_x, c_h, 'head_coach', true), (t_x, c_a, 'assistant_coach', false), (t_y, c_u, 'head_coach', true)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES (t_x, p_1, 'active'), (t_x, p_2, 'active')
    ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, created_by, title, event_type, location, start_time, end_time, all_day) VALUES
    ('00000000-0000-0000-0000-000000e23501', t_x, c_h, 'Wednesday practice', 'practice', 'Range',
      now() + interval '2 days', now() + interval '2 days 4 hours', false);
END;
$$;

CREATE TEMP TABLE fx (k text PRIMARY KEY, j jsonb NOT NULL);
GRANT SELECT ON fx TO authenticated, anon, service_role;
INSERT INTO fx (k, j) VALUES
('ok', '{"v":2,"focus":"","notes":"","place":"","arrivalBufferMin":15,"bring":[],
  "players":["00000000-0000-0000-0000-000000e23301","00000000-0000-0000-0000-000000e23302"],"groups":[],
  "variants":{"main":{"blocks":[{"id":"b1","kind":"team","title":"Putting","len":30,"coach":null,"note":"","place":"Green","drill":null}]},"rain":null}}'),
('ok2', '{"v":2,"focus":"","notes":"","place":"","arrivalBufferMin":15,"bring":[],
  "players":["00000000-0000-0000-0000-000000e23301","00000000-0000-0000-0000-000000e23302"],"groups":[],
  "variants":{"main":{"blocks":[{"id":"b1","kind":"team","title":"Putting","len":45,"coach":null,"note":"","place":"Green","drill":null}]},"rain":null}}');

-- The head coach makes the plan (version 1).
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT lives_ok($$SELECT public.golf_practice_plan_save('00000000-0000-0000-0000-000000e23501', NULL, NULL, NULL, 'blocks', (SELECT j FROM fx WHERE k = 'ok'))$$,
  'the head coach makes the plan');
RESET role;
UPDATE public.golf_practice_plans SET id = '00000000-0000-0000-0000-000000e23701'
  WHERE event_id = '00000000-0000-0000-0000-000000e23501';


-- 1. Who may call what ---------------------------------------------------------------------------
SELECT ok(NOT has_function_privilege('anon', 'public.golf_practice_plan_set_time(uuid, timestamptz, timestamptz)', 'EXECUTE'),
  'anon cannot set a plan''s time');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_practice_plan_windows(uuid[])', 'EXECUTE'),
  'anon cannot read plan times');
SELECT ok(NOT has_function_privilege('authenticated', 'public.golf_events_shift_practice_plan_time()', 'EXECUTE'),
  'the event trigger''s function is not callable');
SELECT ok(NOT has_function_privilege('authenticated', 'public.golf_practice_plan_versions_own_time()', 'EXECUTE'),
  'the version trigger''s function is not callable');

-- 2. Setting it ----------------------------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT lives_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '3 hours')$$,
  'the head coach sets the plan''s own time');
RESET role;
SELECT is((SELECT starts_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour', 'the start is stored');
SELECT is((SELECT ends_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '3 hours', 'the end is stored');
SELECT is((SELECT version FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), 1,
  'setting the time does not bump the version, so the builder''s next save is not stale');

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '2 hours', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour')$$,
  'P0001', 'practice_plan_time_shape', 'an end before the start is refused');
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', NULL, (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501'))$$,
  'P0001', 'practice_plan_time_shape', 'an end with no start is refused');
SELECT throws_ok($$UPDATE public.golf_practice_plans SET starts_at = now() WHERE id = '00000000-0000-0000-0000-000000e23701'$$,
  '42501', NULL, 'a coach cannot write the column directly');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23103","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501'), NULL)$$,
  '42501', 'practice_plan_forbidden', 'another team''s coach cannot set it');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23104","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501'), NULL)$$,
  '42501', 'practice_plan_forbidden', 'a player cannot set it');

-- 3. Reading it ----------------------------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23102","role":"authenticated"}';
SELECT is((SELECT starts_at FROM public.golf_practice_plan_windows(ARRAY['00000000-0000-0000-0000-000000e23501']::uuid[])), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour',
  'an assistant coach of the team reads the plan''s time');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23103","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_practice_plan_windows(ARRAY['00000000-0000-0000-0000-000000e23501']::uuid[])), 0,
  'another team''s coach reads nothing');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23104","role":"authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_practice_plan_windows(ARRAY['00000000-0000-0000-0000-000000e23501']::uuid[])), 0,
  'a player reads nothing before the plan is published');

-- 4. Publishing carries it -----------------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT is((SELECT published_version FROM public.golf_practice_plan_publish('00000000-0000-0000-0000-000000e23701', 1, '[]', false)), 1,
  'the head coach publishes the plan');
RESET role;
SELECT is((SELECT (body ->> 'eventStart')::timestamptz FROM public.golf_practice_plan_versions WHERE plan_id = '00000000-0000-0000-0000-000000e23701' AND is_live),
  (SELECT starts_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), 'the published body carries the plan''s start');
SELECT is((SELECT (body ->> 'eventEnd')::timestamptz FROM public.golf_practice_plan_versions WHERE plan_id = '00000000-0000-0000-0000-000000e23701' AND is_live),
  (SELECT ends_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), 'and its end');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23104","role":"authenticated"}';
SELECT is((SELECT starts_at FROM public.golf_practice_plan_windows(ARRAY['00000000-0000-0000-0000-000000e23501']::uuid[])), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour',
  'a player on the team reads the published plan''s time');
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT is((SELECT event_start FROM public.golf_practice_plan_cards(ARRAY['00000000-0000-0000-0000-000000e23701']::uuid[])), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour',
  'the chat card shows the plan''s start');
SELECT is((SELECT event_end FROM public.golf_practice_plan_cards(ARRAY['00000000-0000-0000-0000-000000e23701']::uuid[])), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '3 hours',
  'and its end');

-- 5. Moving the practice carries it --------------------------------------------------------------
RESET role;
UPDATE public.golf_events SET start_time = start_time + interval '1 day', end_time = end_time + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000e23501';
SELECT is((SELECT starts_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour',
  'moving the practice a day moves the plan''s start with it');
SELECT is((SELECT ends_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '3 hours',
  'and its end');
UPDATE public.golf_events SET end_time = end_time + interval '1 hour' WHERE id = '00000000-0000-0000-0000-000000e23501';
SELECT is((SELECT starts_at FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e23701'), (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501') + interval '1 hour',
  'changing only the practice''s end leaves the plan''s time');

-- 6. Clearing it, and what is refused ------------------------------------------------------------
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT lives_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', NULL, NULL)$$, 'the coach clears the plan''s time');
SELECT is((SELECT count(*)::int FROM public.golf_practice_plan_windows(ARRAY['00000000-0000-0000-0000-000000e23501']::uuid[])), 0,
  'a cleared plan follows its event again');
RESET role;
UPDATE public.golf_events SET all_day = true WHERE id = '00000000-0000-0000-0000-000000e23501';
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501'), NULL)$$,
  'P0001', 'practice_plan_all_day', 'an all-day practice is refused');
RESET role;
UPDATE public.golf_events SET all_day = false, status = 'cancelled' WHERE id = '00000000-0000-0000-0000-000000e23501';
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub":"00000000-0000-0000-0000-000000e23101","role":"authenticated"}';
SELECT throws_ok($$SELECT public.golf_practice_plan_set_time('00000000-0000-0000-0000-000000e23701', (SELECT start_time FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e23501'), NULL)$$,
  'P0001', 'practice_plan_event_cancelled', 'a cancelled practice is refused');

RESET role;
SELECT * FROM finish();
ROLLBACK;
