-- golf_events.plan_id (20261217220000, held): an event may name the practice plan it runs, the plan
-- must belong to the event's team, and deleting the plan leaves the event.
BEGIN;
\ir _helpers.sql
SELECT plan(8);

-- Fixture ----------------------------------------------------------------------------------------
-- Team X: coach H, event E1 and E2. Team Y: coach U, plan PY. Plan PX is team X's.
DO $$
DECLARE
  u_h uuid := '00000000-0000-0000-0000-000000e29101'; u_u uuid := '00000000-0000-0000-0000-000000e29102';
  c_h uuid := '00000000-0000-0000-0000-000000e29201'; c_u uuid := '00000000-0000-0000-0000-000000e29202';
  o_1 uuid := '00000000-0000-0000-0000-000000e29401';
  t_x uuid := '00000000-0000-0000-0000-000000e29411'; t_y uuid := '00000000-0000-0000-0000-000000e29412';
  e_1 uuid := '00000000-0000-0000-0000-000000e29501'; e_2 uuid := '00000000-0000-0000-0000-000000e29502';
  e_y uuid := '00000000-0000-0000-0000-000000e29503';
  pl_x uuid := '00000000-0000-0000-0000-000000e29701'; pl_y uuid := '00000000-0000-0000-0000-000000e29702';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (u_h, 'evplan-h@helm.test', 'authenticated'), (u_u, 'evplan-u@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (u_h, 'evplan-h@helm.test', 'coach'), (u_u, 'evplan-u@helm.test', 'coach')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-evplan-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1), (c_u, u_u, o_1) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t_x, 'pgtap-evplan-X', 'PGEPX1', o_1, 'mens'), (t_y, 'pgtap-evplan-Y', 'PGEPY1', o_1, 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    (t_x, c_h, 'head_coach', true), (t_y, c_u, 'head_coach', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_events (id, team_id, created_by, title, event_type, start_time, end_time, all_day) VALUES
    (e_1, t_x, c_h, 'Practice', 'practice', now() + interval '1 day', now() + interval '1 day 2 hours', false),
    (e_2, t_x, c_h, 'Practice', 'practice', now() + interval '2 days', now() + interval '2 days 2 hours', false),
    (e_y, t_y, c_u, 'Practice', 'practice', now() + interval '1 day', now() + interval '1 day 2 hours', false);
  INSERT INTO public.golf_practice_plans (id, team_id, kind, event_id, title, body, created_by) VALUES
    (pl_x, t_x, 'event', e_2, 'Plan X', '{}', u_h), (pl_y, t_y, 'event', e_y, 'Plan Y', '{}', u_u);
END $$;

-- Structure --------------------------------------------------------------------------------------
SELECT has_column('public', 'golf_events', 'plan_id', 'golf_events has plan_id');
SELECT col_is_null('public', 'golf_events', 'plan_id', 'plan_id is nullable');
SELECT has_trigger('public', 'golf_events', 'golf_events_plan_same_team', 'the same-team trigger exists');

-- Behaviour (as the table owner: the trigger, not RLS, is under test) ----------------------------
SELECT is((SELECT plan_id FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e29501'), NULL::uuid,
  'an existing event reads NULL');
SELECT lives_ok(
  $$UPDATE public.golf_events SET plan_id = '00000000-0000-0000-0000-000000e29701'
      WHERE id = '00000000-0000-0000-0000-000000e29501'$$,
  'an event may name its own team''s plan');
SELECT throws_ok(
  $$UPDATE public.golf_events SET plan_id = '00000000-0000-0000-0000-000000e29702'
      WHERE id = '00000000-0000-0000-0000-000000e29502'$$,
  '23514', NULL, 'an event cannot name another team''s plan');

-- The same refusal for a coach: the trigger reads the plan the coach cannot read.
SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-000000e29101", "role": "authenticated"}';
SELECT throws_ok(
  $$UPDATE public.golf_events SET plan_id = '00000000-0000-0000-0000-000000e29702'
      WHERE id = '00000000-0000-0000-0000-000000e29502'$$,
  '23514', NULL, 'a coach cannot link an event to another team''s plan');
RESET role;

-- Deleting the plan leaves the event and clears the link.
DELETE FROM public.golf_practice_plans WHERE id = '00000000-0000-0000-0000-000000e29701';
SELECT is((SELECT plan_id FROM public.golf_events WHERE id = '00000000-0000-0000-0000-000000e29501'), NULL::uuid,
  'deleting the plan clears the link and keeps the event');

SELECT * FROM finish();
ROLLBACK;
