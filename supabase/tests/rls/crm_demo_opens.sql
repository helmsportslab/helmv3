-- Contract for 20261223060000_crm_demo_opens.sql: only admins see who opened the
-- demo link, only the server writes it, and it counts as a step on the way to a
-- meeting and as a sign, once per coach and never for a mail scanner.

BEGIN;
\ir _helpers.sql

SELECT plan(14);

INSERT INTO auth.users (id, email) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'admin@opens.example.edu'),
  ('e3000000-0000-4000-8000-000000000002', 'coach@opens.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'admin@opens.example.edu', 'admin'),
  ('e3000000-0000-4000-8000-000000000002', 'coach@opens.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.crm_coaches (id, name, email, school, division, conference, program) VALUES
  ('e3000000-0000-4000-8000-0000000000a1', 'Ada Test', 'ada@opens.example.edu', 'Opens One', 'D3', 'Test', 'both'),
  ('e3000000-0000-4000-8000-0000000000a2', 'Ben Test', 'ben@opens.example.edu', 'Opens Two', 'D3', 'Test', 'both'),
  ('e3000000-0000-4000-8000-0000000000a3', 'Cat Test', 'cat@opens.example.edu', 'Opens Three', 'D3', 'Test', 'both');
INSERT INTO public.crm_demo_opens (coach_id, source, traffic_quality, opened_at) VALUES
  ('e3000000-0000-4000-8000-0000000000a1', 'email', 'likely_human', now() - interval '2 days'),
  ('e3000000-0000-4000-8000-0000000000a1', 'email', 'unknown', now() - interval '1 day'),
  ('e3000000-0000-4000-8000-0000000000a2', 'email', 'automated', now() - interval '1 day');
INSERT INTO public.golf_demo_sessions (name, email, crm_coach_id, entered_at, traffic_quality) VALUES
  ('Cat Test', 'cat@opens.example.edu', 'e3000000-0000-4000-8000-0000000000a3', now() - interval '1 day', 'unknown');

CREATE FUNCTION pg_temp.at_step(wanted text, since timestamptz DEFAULT now() - interval '30 days') RETURNS uuid[] LANGUAGE sql AS $$
  SELECT ARRAY(SELECT unnest(coach_ids) INTERSECT SELECT id FROM public.crm_coaches WHERE school LIKE 'Opens %' ORDER BY 1)
  FROM public.get_crm_meeting_path(since) WHERE step = wanted
$$;

SELECT is(pg_temp.at_step('looked'), ARRAY['e3000000-0000-4000-8000-0000000000a1','e3000000-0000-4000-8000-0000000000a3']::uuid[],
  'two opens count once, a scanner never does, and whoever went in had it open');
SELECT is(pg_temp.at_step('toured'), ARRAY['e3000000-0000-4000-8000-0000000000a3']::uuid[], 'opening the link is not a tour');
SELECT is(coalesce(pg_temp.at_step('answered'), '{}'), '{}'::uuid[], 'nor an answer');
SELECT is((SELECT demo_at FROM public.get_crm_coach_signs() WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a1'), now() - interval '1 day', 'the sign is the last time');
SELECT is((SELECT count(*)::int FROM public.get_crm_coach_signs() WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a2'), 0, 'a scanner is no sign');
SELECT is((SELECT count(*)::int FROM public.v_crm_answers WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a1'), 0, 'a coach who only looked still gets a follow-up');
SELECT throws_ok($$INSERT INTO public.crm_demo_opens (coach_id, traffic_quality) VALUES ('e3000000-0000-4000-8000-0000000000a1', 'person')$$, '23514', NULL, 'the verdict is one of three');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_demo_opens), 0, 'a coach sees nobody''s opens');
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_demo_opens WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a1'), 2, 'an admin does');
SELECT throws_ok($$INSERT INTO public.crm_demo_opens (coach_id) VALUES ('e3000000-0000-4000-8000-0000000000a1')$$, '42501', NULL, 'nobody signed in can write one');
SELECT throws_ok($$SELECT * FROM public.get_crm_coach_signs()$$, '42501', NULL, 'the signs are for the server only');
SELECT throws_ok($$SELECT * FROM public.get_crm_meeting_path()$$, '42501', NULL, 'and so is the path');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.crm_demo_opens$$, '42501', NULL, 'a visitor sees nothing of it');
RESET ROLE;

DELETE FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a1';
SELECT is((SELECT count(*)::int FROM public.crm_demo_opens WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a1'), 0, 'deleting a coach takes their opens along');

SELECT * FROM finish();
ROLLBACK;
