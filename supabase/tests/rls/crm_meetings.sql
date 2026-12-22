-- Contract for 20261223020000_crm_meetings.sql: only admins see who opened the
-- booking page, only the server writes it, and each step on the way to a
-- meeting counts a coach once, without mail scanners or cancelled times.

BEGIN;
\ir _helpers.sql

SELECT plan(25);

INSERT INTO auth.users (id, email) VALUES
  ('e2000000-0000-4000-8000-000000000001', 'admin@meet.example.edu'),
  ('e2000000-0000-4000-8000-000000000002', 'coach@meet.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e2000000-0000-4000-8000-000000000001', 'admin@meet.example.edu', 'admin'),
  ('e2000000-0000-4000-8000-000000000002', 'coach@meet.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.crm_coaches (id, name, email, school, division, conference, program) VALUES
  ('e2000000-0000-4000-8000-0000000000a1', 'Ada Test', 'ada@meet.example.edu', 'Meet One', 'D3', 'Test', 'both'),
  ('e2000000-0000-4000-8000-0000000000a2', 'Ben Test', 'ben@meet.example.edu', 'Meet Two', 'D3', 'Test', 'both'),
  ('e2000000-0000-4000-8000-0000000000a3', 'Cat Test', 'cat@meet.example.edu', 'Meet Three', 'D3', 'Test', 'both');
INSERT INTO public.crm_email_templates (id, name, subject, body, category, format) VALUES
  ('e2000000-0000-4000-8000-0000000000e1', 'Meet test', 'Meet test subject', 'Hi', 'general', 'text');
INSERT INTO public.crm_contact_log (coach_id, contact_type, contact_date, subject, metadata) VALUES
  ('e2000000-0000-4000-8000-0000000000a1', 'email', now() - interval '3 days', 'Meet test subject', '{"template_id":"e2000000-0000-4000-8000-0000000000e1"}'),
  ('e2000000-0000-4000-8000-0000000000a2', 'email', now() - interval '3 days', 'Meet test subject', '{"template_id":"e2000000-0000-4000-8000-0000000000e1"}'),
  ('e2000000-0000-4000-8000-0000000000a3', 'email', now() - interval '3 days', 'Meet test subject', '{"template_id":"e2000000-0000-4000-8000-0000000000e1"}'),
  ('e2000000-0000-4000-8000-0000000000a3', 'meeting', now() - interval '4 days', 'By hand', null);
INSERT INTO public.crm_booking_opens (coach_id, source, traffic_quality, opened_at) VALUES
  ('e2000000-0000-4000-8000-0000000000a1', 'email', 'unknown', now() - interval '2 days'),
  ('e2000000-0000-4000-8000-0000000000a1', 'email', 'unknown', now() - interval '1 day'),
  ('e2000000-0000-4000-8000-0000000000a2', 'email', 'automated', now() - interval '3 days');
INSERT INTO public.crm_events (id, title, event_type, start_time, end_time, coach_id, status, source, booked_at, google_event_id) VALUES
  ('e2000000-0000-4000-8000-0000000000b1', 'Helm Demo', 'demo', now() - interval '2 hours', now() - interval '1 hour', 'e2000000-0000-4000-8000-0000000000a1', 'completed', 'google', now() - interval '1 day', 'meet-test-1'),
  ('e2000000-0000-4000-8000-0000000000b2', 'Helm Demo', 'demo', now() + interval '2 hours', now() + interval '3 hours', 'e2000000-0000-4000-8000-0000000000a2', 'cancelled', 'google', now() - interval '1 day', 'meet-test-2'),
  -- Booked before the email went out, and missed.
  ('e2000000-0000-4000-8000-0000000000b3', 'Helm Demo', 'demo', now() - interval '1 day', now() - interval '23 hours', 'e2000000-0000-4000-8000-0000000000a3', 'no_show', 'google', now() - interval '5 days', 'meet-test-3'),
  ('e2000000-0000-4000-8000-0000000000b4', 'Call', 'call', now() - interval '1 day', now() - interval '23 hours', 'e2000000-0000-4000-8000-0000000000a2', 'no_show', 'crm', null, null),
  ('e2000000-0000-4000-8000-0000000000b5', 'Call', 'call', now() + interval '1 day', now() + interval '25 hours', 'e2000000-0000-4000-8000-0000000000a3', 'scheduled', 'crm', null, null),
  ('e2000000-0000-4000-8000-0000000000b6', 'Old', 'call', now() - interval '40 days', now() - interval '40 days', 'e2000000-0000-4000-8000-0000000000a2', 'scheduled', 'crm', null, null);
INSERT INTO public.demo_requests (email, crm_coach_id, created_at) VALUES ('ben@meet.example.edu', 'e2000000-0000-4000-8000-0000000000a2', now() - interval '1 day');
INSERT INTO public.golf_demo_sessions (name, email, crm_coach_id, entered_at, traffic_quality) VALUES ('Cat Test', 'cat@meet.example.edu', 'e2000000-0000-4000-8000-0000000000a3', now() - interval '1 day', 'unknown');

CREATE FUNCTION pg_temp.at_step(wanted text) RETURNS uuid[] LANGUAGE sql AS $$
  SELECT ARRAY(SELECT unnest(coach_ids) INTERSECT SELECT id FROM public.crm_coaches WHERE school LIKE 'Meet %' ORDER BY 1)
  FROM public.get_crm_meeting_path(now() - interval '30 days') WHERE step = wanted
$$;

SELECT is(pg_temp.at_step('contacted'), ARRAY['e2000000-0000-4000-8000-0000000000a1','e2000000-0000-4000-8000-0000000000a2','e2000000-0000-4000-8000-0000000000a3']::uuid[], 'all were contacted');
SELECT is(pg_temp.at_step('times'), ARRAY['e2000000-0000-4000-8000-0000000000a1']::uuid[], 'two looks at the times count once, and a scanner never does');
SELECT is(pg_temp.at_step('booked'), ARRAY['e2000000-0000-4000-8000-0000000000a1','e2000000-0000-4000-8000-0000000000a3']::uuid[], 'a cancelled time is not booked, a missed one is');
SELECT is(pg_temp.at_step('met'), ARRAY['e2000000-0000-4000-8000-0000000000a1','e2000000-0000-4000-8000-0000000000a3']::uuid[], 'a finished meeting was held, and so was one logged by hand');
SELECT is(pg_temp.at_step('no_show'), ARRAY['e2000000-0000-4000-8000-0000000000a3']::uuid[], 'a call nobody answered is no missed meeting');
SELECT is(pg_temp.at_step('answered'), ARRAY['e2000000-0000-4000-8000-0000000000a2']::uuid[], 'asking for a demo is an answer');
SELECT is(pg_temp.at_step('toured'), ARRAY['e2000000-0000-4000-8000-0000000000a3']::uuid[], 'a visit is a tour');
SELECT is(pg_temp.at_step('none'), NULL, 'a step nobody got to has no row');
SELECT is((SELECT booked FROM public.get_crm_email_results(now() - interval '30 days') WHERE template_id = 'e2000000-0000-4000-8000-0000000000e1'), 1, 'the template led to one booking: one made before the email is not its doing');
SELECT is((SELECT times_at IS NOT NULL AND booked_at = now() - interval '1 day' FROM public.get_crm_coach_signs() WHERE coach_id = 'e2000000-0000-4000-8000-0000000000a1'), true, 'both are signs, dated when they did it');
SELECT is((SELECT meeting_at FROM public.get_crm_coach_signs() WHERE coach_id = 'e2000000-0000-4000-8000-0000000000a3'), now() + interval '1 day', 'a call that is still to come is known');
SELECT is((SELECT num_nonnulls(times_at, booked_at, meeting_at) FROM public.get_crm_coach_signs() WHERE coach_id = 'e2000000-0000-4000-8000-0000000000a2'), 0, 'a scanner, a cancelled time and one from last month are not');

SELECT throws_ok(
  $$INSERT INTO public.crm_events (title, start_time, end_time, google_event_id) VALUES ('Twice', now(), now(), 'meet-test-1')$$,
  '23505', NULL, 'a Google event is in the CRM once');
SELECT lives_ok(
  $$INSERT INTO public.crm_events (title, start_time, end_time) VALUES ('One', now(), now()), ('Two', now(), now())$$,
  'events that are not on Google are not held to that');
SELECT is((SELECT source FROM public.crm_events WHERE title = 'One'), 'crm', 'one made here says so');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_booking_opens), 0, 'a coach sees nobody''s visits to the booking page');
SELECT set_config('request.jwt.claims', '{"sub":"e2000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_booking_opens WHERE coach_id = 'e2000000-0000-4000-8000-0000000000a1'), 2, 'an admin does');
SELECT throws_ok($$INSERT INTO public.crm_booking_opens (source) VALUES ('x')$$, '42501', NULL, 'nobody signed in can write one');
SELECT throws_ok($$SELECT * FROM public.get_crm_meeting_path()$$, '42501', NULL, 'the path is for the server only');
SELECT throws_ok($$SELECT * FROM public.v_crm_answers$$, '42501', NULL, 'and so are the answers');
SELECT is((SELECT source FROM public.get_crm_events_in_range(now() - interval '3 hours', now()) WHERE id = 'e2000000-0000-4000-8000-0000000000b1'), 'google', 'the calendar says who booked it');
SELECT set_config('request.jwt.claims', '{"sub":"e2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$SELECT * FROM public.get_crm_events_in_range(now(), now())$$, '42501', NULL, 'and only to an admin');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.crm_booking_opens$$, '42501', NULL, 'a visitor sees nothing of it');
SELECT throws_ok($$SELECT * FROM public.get_crm_meeting_path()$$, '42501', NULL, 'nor of the path');
SELECT throws_ok($$SELECT * FROM public.get_crm_events_in_range(now(), now())$$, '42501', NULL, 'nor of the calendar');

SELECT * FROM finish();
ROLLBACK;
