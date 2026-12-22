-- Contract for 20261222230000_crm_people_not_scanners.sql: an open or a click
-- counts from two minutes after delivery, an answer belongs to the last email
-- before it, an automatic reply is no answer, and only an admin can read or save
-- the sender's details.

BEGIN;
\ir _helpers.sql

SELECT plan(39);

INSERT INTO auth.users (id, email) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'admin@people.example.edu'),
  ('e0000000-0000-4000-8000-000000000002', 'coach@people.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'admin@people.example.edu', 'admin'),
  ('e0000000-0000-4000-8000-000000000002', 'coach@people.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

-- What the weekly numbers said before any of this mail.
SELECT set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
CREATE TEMP TABLE before_mail AS
  SELECT sum((w->>'opened')::int) AS opened, sum((w->>'clicked')::int) AS clicked
  FROM jsonb_array_elements(public.get_crm_weekly_kpis(8)) w;

INSERT INTO public.crm_coaches (id, name, email, school, conference, division, program, status) VALUES
  ('e0000000-0000-4000-8000-0000000000c1', 'Reader',  'reader@people.example.edu',  'People College', 'Test', 'D3', 'mens', 'new_lead'),
  ('e0000000-0000-4000-8000-0000000000c2', 'Scanned', 'scanned@people.example.edu', 'Filter State',   'Test', 'D3', 'mens', 'new_lead');
INSERT INTO public.crm_email_templates (id, name, subject, body, category, format, usage_count) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'People test',        'Hello from {school}', 'Hi', 'general', 'html', 5),
  ('e0000000-0000-4000-8000-0000000000e2', 'People test (copy)', 'Hello from {school}', 'Hi', 'general', 'html', 0);

INSERT INTO public.crm_contact_log (id, coach_id, contact_type, contact_date, subject, resend_message_id, metadata) VALUES
  -- Matched by the template it was sent with, by its subject, and by nothing.
  ('e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000c1', 'email', now() - interval '10 days', 'Anything', 'people-1', '{"template_id":"e0000000-0000-4000-8000-0000000000e1"}'),
  ('e0000000-0000-4000-8000-0000000000a2', 'e0000000-0000-4000-8000-0000000000c2', 'email', now() - interval '10 days', 'Hello from Filter State', 'people-2', '{}'),
  ('e0000000-0000-4000-8000-0000000000a3', 'e0000000-0000-4000-8000-0000000000c1', 'email', now() - interval '3 days',  'About People College, by hand', NULL, '{}');
INSERT INTO public.email_events (contact_log_id, resend_message_id, event_type, recipient_email, occurred_at) VALUES
  ('e0000000-0000-4000-8000-0000000000a1', 'people-1', 'email.delivered', 'reader@people.example.edu',  now() - interval '10 days'),
  ('e0000000-0000-4000-8000-0000000000a1', 'people-1', 'email.clicked',   'reader@people.example.edu',  now() - interval '10 days' + interval '5 seconds'),
  ('e0000000-0000-4000-8000-0000000000a1', 'people-1', 'email.opened',    'reader@people.example.edu',  now() - interval '10 days' + interval '2 minutes'),
  ('e0000000-0000-4000-8000-0000000000a2', 'people-2', 'email.delivered', 'scanned@people.example.edu', now() - interval '10 days'),
  ('e0000000-0000-4000-8000-0000000000a2', 'people-2', 'email.opened',    'scanned@people.example.edu', now() - interval '10 days' + interval '119 seconds'),
  ('e0000000-0000-4000-8000-0000000000a2', 'people-2', 'email.clicked',   'scanned@people.example.edu', now() - interval '10 days' + interval '3 seconds'),
  -- Nothing says when this one arrived.
  (NULL, 'people-9', 'email.opened', 'scanned@people.example.edu', now() - interval '1 day');
INSERT INTO public.golf_demo_sessions (name, email, school, crm_coach_id, traffic_quality, entered_at) VALUES
  ('Reader',  'reader@people.example.edu',  'People College', NULL, 'likely_human', now() - interval '9 days'),
  ('Scanned', 'scanned@people.example.edu', 'Filter State', 'e0000000-0000-4000-8000-0000000000c2', 'automated', now() - interval '9 days');
INSERT INTO public.crm_replies (coach_id, message_id, from_address, subject, received_at) VALUES
  ('e0000000-0000-4000-8000-0000000000c1', 'people-reply', 'reader@people.example.edu',  'Re: About People College', now() - interval '1 day'),
  ('e0000000-0000-4000-8000-0000000000c2', 'people-auto',  'scanned@people.example.edu', 'Automatic reply: Hello',   now() - interval '9 days'),
  ('e0000000-0000-4000-8000-0000000000c2', 'people-away',  'scanned@people.example.edu', 'I am out of the office',    now() - interval '9 days');
INSERT INTO public.demo_requests (name, email, interest_type, status, created_at) VALUES
  ('Reader', 'READER@people.example.edu', 'golf_coach', 'pending', now() - interval '2 days');

SELECT results_eq(
  $$SELECT resend_message_id, event_type FROM public.v_crm_people_events WHERE resend_message_id LIKE 'people-%'$$,
  $$VALUES ('people-1', 'email.opened')$$, 'only the open two minutes after delivery is a person');
SELECT is((SELECT opens::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'e0000000-0000-4000-8000-0000000000c1'), 1, 'it counts as interest');
SELECT is((SELECT opens::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'e0000000-0000-4000-8000-0000000000c2'), 0, 'a scanner’s open does not');
SELECT is((SELECT delivered::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'e0000000-0000-4000-8000-0000000000c2'), 1, 'deliveries still count');

SELECT results_eq(
  $$SELECT template_name, sent, tracked, delivered, bounced, opens_reported, opened, clicked, visited, answered
    FROM public.get_crm_email_results() WHERE template_id::text LIKE 'e0000000-%'$$,
  $$VALUES ('People test', 2, 2, 2, 0, true, 1, 0, 1, 0)$$,
  'one row per template: sent with it or with its subject, never counted for its copy as well');
SELECT results_eq(
  $$SELECT sent, tracked, answered, visited FROM public.get_crm_email_results()
    WHERE template_id IS NULL AND subject = 'About {school}, by hand'$$,
  $$VALUES (1, 0, 1, 0)$$, 'an email without a template goes by its subject, and gets the answers that followed it, once');
SELECT is((SELECT count(*)::int FROM public.get_crm_email_results(now() - interval '5 days') WHERE template_id::text LIKE 'e0000000-%'),
  0, 'emails before the date are left out');

SELECT results_eq(
  $$SELECT coach_id::text, asked_at, replied_at, toured_at, opened_at FROM public.get_crm_coach_signs() WHERE coach_id::text LIKE 'e0000000-%'$$,
  $$VALUES ('e0000000-0000-4000-8000-0000000000c1', now() - interval '2 days', now() - interval '1 day', now() - interval '9 days', now() - interval '10 days' + interval '2 minutes')$$,
  'a coach’s signs, with nothing for one who only had a scanner, an automated visit and automatic replies');

-- A second coach's mail: read late, delivered twice, bounced, and answered after three weeks.
INSERT INTO public.crm_coaches (id, name, email, school, conference, division, program, status) VALUES
  ('e0000000-0000-4000-8000-0000000000c3', 'Late', 'late@people.example.edu', 'Later College', 'Test', 'D3', 'mens', 'new_lead');
INSERT INTO public.crm_contact_log (id, coach_id, contact_type, contact_date, subject, resend_message_id, metadata) VALUES
  ('e0000000-0000-4000-8000-0000000000a4', 'e0000000-0000-4000-8000-0000000000c3', 'email', now() - interval '26 days', 'People: read late',      'people-4', '{}'),
  ('e0000000-0000-4000-8000-0000000000a5', 'e0000000-0000-4000-8000-0000000000c3', 'email', now() - interval '40 days', 'People: arrived twice', 'people-5', '{}'),
  ('e0000000-0000-4000-8000-0000000000a6', 'e0000000-0000-4000-8000-0000000000c3', 'email', now() - interval '41 days', 'People: bounced',       'people-6', '{}');
INSERT INTO public.email_events (contact_log_id, resend_message_id, event_type, recipient_email, occurred_at) VALUES
  ('e0000000-0000-4000-8000-0000000000a4', 'people-4', 'email.delivered', 'late@people.example.edu', now() - interval '26 days'),
  ('e0000000-0000-4000-8000-0000000000a4', 'people-4', 'email.clicked',   'late@people.example.edu', now() - interval '26 days' + interval '1 hour'),
  ('e0000000-0000-4000-8000-0000000000a4', 'people-4', 'email.clicked',   'late@people.example.edu', now() - interval '26 days' + interval '2 hours'),
  ('e0000000-0000-4000-8000-0000000000a5', 'people-5', 'email.delivered', 'late@people.example.edu', now() - interval '40 days'),
  ('e0000000-0000-4000-8000-0000000000a5', 'people-5', 'email.delivered', 'late@people.example.edu', now() - interval '40 days' + interval '1 hour'),
  ('e0000000-0000-4000-8000-0000000000a5', 'people-5', 'email.opened',    'late@people.example.edu', now() - interval '40 days' + interval '1 hour 10 seconds'),
  ('e0000000-0000-4000-8000-0000000000a6', 'people-6', 'email.bounced',   'late@people.example.edu', now() - interval '41 days'),
  -- The product's own mail, which no CRM email stands behind.
  (NULL, 'people-8', 'email.delivered', 'late@people.example.edu', now() - interval '12 days'),
  (NULL, 'people-8', 'email.opened',    'late@people.example.edu', now() - interval '11 days');
INSERT INTO public.golf_demo_sessions (name, email, school, crm_coach_id, traffic_quality, entered_at) VALUES
  ('Late', 'late@people.example.edu', 'Later College', 'e0000000-0000-4000-8000-0000000000c3', 'unknown', now() - interval '4 days');

SELECT results_eq(
  $$SELECT subject, delivered, bounced, opened, clicked, visited FROM public.get_crm_email_results() WHERE subject LIKE 'People: %' ORDER BY subject$$,
  $$VALUES ('People: arrived twice', 1, 0, 1, 0, 0), ('People: bounced', 0, 1, 0, 0, 0), ('People: read late', 1, 0, 1, 1, 0)$$,
  'read is measured from the first delivery, a bounce is counted, and a visit after three weeks belongs to no email');
SELECT is((SELECT toured_at FROM public.get_crm_coach_signs() WHERE coach_id = 'e0000000-0000-4000-8000-0000000000c3'), now() - interval '4 days', 'a visit nobody could classify is a sign');
SELECT results_eq(
  $$SELECT sum((w->>'opened')::int) - (SELECT opened FROM before_mail), sum((w->>'clicked')::int) - (SELECT clicked FROM before_mail) FROM jsonb_array_elements(public.get_crm_weekly_kpis(8)) w$$,
  $$VALUES (2::bigint, 1::bigint)$$, 'the weekly numbers count each email once, without scanners and without the product''s own mail');

-- Mail that opened and then came back is a bounce and nothing else; mail marked as spam did arrive.
INSERT INTO public.crm_contact_log (id, coach_id, contact_type, contact_date, subject, resend_message_id, metadata) VALUES
  ('e0000000-0000-4000-8000-0000000000a9', 'e0000000-0000-4000-8000-0000000000c3', 'email', now() - interval '42 days', 'Ended: came back late', 'people-9', '{}'),
  ('e0000000-0000-4000-8000-0000000000aa', 'e0000000-0000-4000-8000-0000000000c3', 'email', now() - interval '43 days', 'Ended: marked as spam', 'people-10', '{}');
INSERT INTO public.email_events (contact_log_id, resend_message_id, event_type, recipient_email, occurred_at) VALUES
  ('e0000000-0000-4000-8000-0000000000a9', 'people-9', 'email.delivered', 'late@people.example.edu', now() - interval '42 days'),
  ('e0000000-0000-4000-8000-0000000000a9', 'people-9', 'email.opened',    'late@people.example.edu', now() - interval '42 days' + interval '1 hour'),
  ('e0000000-0000-4000-8000-0000000000a9', 'people-9', 'email.bounced',   'late@people.example.edu', now() - interval '42 days' + interval '2 hours'),
  ('e0000000-0000-4000-8000-0000000000aa', 'people-10', 'email.delivered',  'late@people.example.edu', now() - interval '43 days'),
  ('e0000000-0000-4000-8000-0000000000aa', 'people-10', 'email.complained', 'late@people.example.edu', now() - interval '43 days' + interval '1 hour');
SELECT results_eq(
  $$SELECT subject, delivered, bounced, opened, clicked FROM public.get_crm_email_results() WHERE subject LIKE 'Ended: %' ORDER BY subject$$,
  $$VALUES ('Ended: came back late', 0, 1, 0, 0), ('Ended: marked as spam', 1, 0, 0, 0)$$,
  'an email that came back counts as nothing else, and one marked as spam was delivered');

SELECT is((SELECT count(*)::int FROM pg_class WHERE relname IN ('v_crm_people_events', 'v_crm_answers', 'v_crm_coach_activity') AND reloptions @> ARRAY['security_invoker=true']), 3, 'the views read with the rights of whoever asks');
SELECT ok(NOT has_function_privilege('authenticated', 'public.get_crm_coach_signs()', 'execute'), 'signed-in users cannot run the signs');
SELECT ok(NOT has_function_privilege('anon', 'public.get_crm_coach_signs()', 'execute'), 'nor can anyone signed out');
SELECT ok(has_function_privilege('service_role', 'public.get_crm_coach_signs()', 'execute'), 'the server can');
SELECT ok(NOT has_table_privilege('authenticated', 'public.v_crm_answers', 'select'), 'signed-in users cannot read the answers');
SELECT ok(NOT has_table_privilege('anon', 'public.v_crm_answers', 'select'), 'nor can anyone signed out');
SELECT ok(NOT has_function_privilege('authenticated', 'public.get_crm_email_results(timestamptz)', 'execute'), 'signed-in users cannot run the results');
SELECT ok(NOT has_function_privilege('anon', 'public.get_crm_email_results(timestamptz)', 'execute'), 'nor can anyone signed out');
SELECT ok(has_function_privilege('service_role', 'public.get_crm_email_results(timestamptz)', 'execute'), 'the server can');
SELECT ok(NOT has_table_privilege('anon', 'public.v_crm_people_events', 'select'), 'nobody signed out can read opens');
SELECT ok(NOT has_table_privilege('anon', 'public.crm_settings', 'select'), 'nor the sender''s details');

SELECT ok(has_table_privilege('service_role', 'public.v_crm_answers', 'select'), 'the server can read the answers');
SELECT ok(has_table_privilege('service_role', 'public.v_crm_people_events', 'select'), 'and the opens');
SELECT ok(has_table_privilege('service_role', 'public.crm_settings', 'select'), 'and the sender''s details');
SELECT ok(NOT has_table_privilege('authenticated', 'public.crm_settings', 'delete'), 'signed-in users cannot delete the details');
SELECT ok(NOT has_table_privilege('authenticated', 'public.crm_settings', 'truncate'), 'or empty the table');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_settings'::regclass), 'row security is on');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE tablename = 'crm_settings'), 1, 'with one policy');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.get_crm_weekly_kpis(8)$$, 'an admin can read the weekly numbers');
SELECT lives_ok($$INSERT INTO public.crm_settings (sign_off, booking_url, postal_address) VALUES ('Pat', 'https://cal.example.com/pat', '1 Main St')
  ON CONFLICT (id) DO UPDATE SET sign_off = EXCLUDED.sign_off, booking_url = EXCLUDED.booking_url, postal_address = EXCLUDED.postal_address$$, 'an admin can save the details');
SELECT is((SELECT sign_off FROM public.crm_settings), 'Pat', 'and read them back');
SELECT throws_ok($$INSERT INTO public.crm_settings (id) VALUES (false)$$, '23514', NULL, 'there is only one row');
SELECT throws_ok($$UPDATE public.crm_settings SET booking_url = 'javascript:alert(1)'$$, '23514', NULL, 'a booking link is a web address');

SELECT set_config('request.jwt.claims', '{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_settings), 0, 'a coach cannot read them');
SELECT is((SELECT count(*)::int FROM public.v_crm_people_events), 0, 'or anyone’s opens');
SELECT throws_ok($$INSERT INTO public.crm_settings (id) VALUES (true)$$, '42501', NULL, 'or save them');
SELECT throws_ok($$SELECT public.get_crm_weekly_kpis(8)$$, 'P0001', 'Forbidden', 'or read the weekly numbers');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
