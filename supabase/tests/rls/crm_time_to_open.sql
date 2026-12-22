-- Contract for 20261222010000_crm_time_to_open_after_a_day.sql: every first open
-- lands in one of six ranges, however late it came.

BEGIN;
\ir _helpers.sql

SELECT plan(6);

INSERT INTO auth.users (id, email) VALUES ('d0000000-0000-4000-8000-000000000001', 'admin@open.example.edu');
INSERT INTO public.users (id, email, role) VALUES ('d0000000-0000-4000-8000-000000000001', 'admin@open.example.edu', 'admin')
ON CONFLICT (id) DO UPDATE SET role = 'admin';
INSERT INTO public.crm_coaches (id, name, email, school, conference, division, program, status)
VALUES ('d0000000-0000-4000-8000-0000000000c1', 'Opener', 'opener@open.example.edu', 'Open College', 'Test', 'D3', 'mens', 'new_lead');

CREATE TEMP TABLE before_rows AS SELECT 0 AS bucket_min, 0 AS count WHERE false;
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO before_rows SELECT bucket_min, count FROM public.get_crm_time_to_open('7d');

INSERT INTO public.crm_contact_log (id, coach_id, contact_type, contact_date) VALUES
  ('d0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-0000000000c1', 'email', now() - interval '5 days'),
  ('d0000000-0000-4000-8000-0000000000a2', 'd0000000-0000-4000-8000-0000000000c1', 'email', now() - interval '5 days');
INSERT INTO public.email_events (contact_log_id, resend_message_id, event_type, recipient_email, occurred_at) VALUES
  ('d0000000-0000-4000-8000-0000000000a1', 'open-test-1', 'email.sent',   'opener@open.example.edu', now() - interval '5 days'),
  ('d0000000-0000-4000-8000-0000000000a1', 'open-test-1', 'email.opened', 'opener@open.example.edu', now() - interval '3 days'),
  ('d0000000-0000-4000-8000-0000000000a1', 'open-test-1', 'email.opened', 'opener@open.example.edu', now() - interval '2 days'),
  ('d0000000-0000-4000-8000-0000000000a2', 'open-test-2', 'email.sent',   'opener@open.example.edu', now() - interval '5 days'),
  ('d0000000-0000-4000-8000-0000000000a2', 'open-test-2', 'email.opened', 'opener@open.example.edu', now() - interval '5 days' + interval '5 minutes');

SELECT lives_ok($$ SELECT * FROM public.get_crm_time_to_open('7d') $$, 'an email opened two days later does not fail the call');
SELECT is(
  (SELECT count FROM public.get_crm_time_to_open('7d') WHERE bucket_min = 86400) - coalesce((SELECT count FROM before_rows WHERE bucket_min = 86400), 0),
  1, 'it counts once, in "a day or more", by its first open');
SELECT is((SELECT bucket_max FROM public.get_crm_time_to_open('7d') WHERE bucket_min = 86400), 999999, 'that range has no real end');
SELECT is(
  (SELECT count FROM public.get_crm_time_to_open('7d') WHERE bucket_min = 60) - coalesce((SELECT count FROM before_rows WHERE bucket_min = 60), 0),
  1, 'an email opened in five minutes stays in one to ten minutes');

SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$ SELECT * FROM public.get_crm_time_to_open('7d') $$, '42501', NULL, 'only an admin can read it');
SELECT ok(NOT has_function_privilege('anon', 'public.get_crm_time_to_open(text)', 'execute'), 'nobody signed out can run it');

SELECT * FROM finish();
ROLLBACK;
