-- Contract for 20261221230000_crm_contact_log_touches_coach.sql: logging a
-- contact is what marks a coach contacted, whichever path wrote the log. Then
-- 20261221230200_crm_activity_skips_automated_visits.sql: only a person's demo
-- visit is a signal.

BEGIN;
\ir _helpers.sql

SELECT plan(19);

INSERT INTO public.crm_coaches (id, name, email, school, conference, division, program, status, last_contacted_at, is_archived)
VALUES
  ('c0000000-0000-4000-8000-000000000001', 'New Lead',  'a@touch.example.edu', 'Touch A', 'Test', 'D3', 'mens', 'new_lead',  NULL, false),
  ('c0000000-0000-4000-8000-000000000002', 'Engaged',   'b@touch.example.edu', 'Touch B', 'Test', 'D3', 'mens', 'engaged',   now() - interval '10 days', false),
  ('c0000000-0000-4000-8000-000000000003', 'Archived',  'c@touch.example.edu', 'Touch C', 'Test', 'D3', 'mens', 'new_lead',  NULL, true),
  ('c0000000-0000-4000-8000-000000000004', 'Note only', 'd@touch.example.edu', 'Touch D', 'Test', 'D3', 'mens', 'new_lead',  NULL, false),
  ('c0000000-0000-4000-8000-000000000005', 'Booked',    'e@touch.example.edu', 'Touch E', 'Test', 'D3', 'mens', 'new_lead',  NULL, false);

INSERT INTO public.crm_contact_log (coach_id, contact_type, contact_date) VALUES
  ('c0000000-0000-4000-8000-000000000001', 'email',   now() - interval '2 days'),
  ('c0000000-0000-4000-8000-000000000002', 'email',   now() - interval '1 day'),
  ('c0000000-0000-4000-8000-000000000003', 'email',   now() - interval '1 day'),
  ('c0000000-0000-4000-8000-000000000004', 'note',    now()),
  ('c0000000-0000-4000-8000-000000000005', 'meeting', now() + interval '3 days');

CREATE TEMP TABLE c AS SELECT * FROM public.crm_coaches WHERE id::text LIKE 'c0000000-0000-4000-8000-%';

SELECT is((SELECT status::text FROM c WHERE name = 'New Lead'), 'contacted', 'a logged email takes a new lead to contacted');
SELECT is((SELECT last_contacted_at FROM c WHERE name = 'New Lead'), now() - interval '2 days', 'the coach carries the date of the email, not of the sync');
SELECT is((SELECT next_follow_up_at FROM c WHERE name = 'New Lead'), now() + interval '1 day', 'a follow-up is set three days after the email');
SELECT is((SELECT status::text FROM c WHERE name = 'Engaged'), 'engaged', 'a later stage is never moved back');
SELECT is((SELECT last_contacted_at FROM c WHERE name = 'Engaged'), now() - interval '1 day', 'a newer contact moves the date forward');
SELECT is((SELECT next_follow_up_at FROM c WHERE name = 'Engaged'), NULL, 'no follow-up is invented for a coach already in progress');
SELECT is((SELECT status::text FROM c WHERE name = 'Archived'), 'new_lead', 'an archived coach keeps its status');
SELECT is((SELECT last_contacted_at FROM c WHERE name = 'Note only'), NULL, 'a note is not a contact');
SELECT is((SELECT status::text FROM c WHERE name = 'Booked'), 'new_lead', 'a meeting in the future is not a contact yet');

INSERT INTO public.crm_contact_log (coach_id, contact_type, contact_date)
VALUES ('c0000000-0000-4000-8000-000000000002', 'email', now() - interval '30 days');
SELECT is(
  (SELECT last_contacted_at FROM public.crm_coaches WHERE id = 'c0000000-0000-4000-8000-000000000002'),
  now() - interval '1 day', 'importing an older email does not move the date back');

SELECT is(
  (SELECT count(*)::int FROM public.crm_stage_transitions
    WHERE coach_id = 'c0000000-0000-4000-8000-000000000001' AND from_status = 'new_lead' AND to_status = 'contacted'),
  1, 'the stage change is in the history once');

SELECT ok(NOT has_function_privilege('authenticated', 'public.crm_contact_log_touch_coach()', 'EXECUTE'),
  'signed-in users cannot call the trigger function');
SELECT ok(pg_get_functiondef('public.get_crm_weekly_kpis(integer)'::regprocedure) LIKE '%contact_log_id IS NOT NULL%',
  'weekly opens and clicks count CRM email only');

-- The app writes as a signed-in admin, not as the owner.
INSERT INTO auth.users (id, email, role)
VALUES ('c0000000-0000-4000-8000-0000000000a1', 'admin@touch.example.edu', 'authenticated');
INSERT INTO public.users (id, email, role)
VALUES ('c0000000-0000-4000-8000-0000000000a1', 'admin@touch.example.edu', 'admin')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
INSERT INTO public.crm_coaches (id, name, email, school, conference, division, program, status)
VALUES ('c0000000-0000-4000-8000-000000000006', 'Signed in', 'f@touch.example.edu', 'Touch F', 'Test', 'D3', 'mens', 'new_lead');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', 'c0000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT lives_ok($$INSERT INTO public.crm_contact_log (coach_id, contact_type, contact_date)
  VALUES ('c0000000-0000-4000-8000-000000000006', 'call', now())$$, 'an admin can log a contact');
SELECT is((SELECT status::text FROM public.crm_coaches WHERE id = 'c0000000-0000-4000-8000-000000000006'), 'contacted',
  'and it moves the coach under the admin''s own rights');
RESET ROLE;

-- 20261221230200: a mail filter opening the demo link is not a visit.
INSERT INTO public.golf_demo_sessions (name, email, school, crm_coach_id, traffic_quality) VALUES
  ('F', 'f@touch.example.edu', 'Touch F', 'c0000000-0000-4000-8000-000000000006', 'automated'),
  ('F', 'f@touch.example.edu', 'Touch F', 'c0000000-0000-4000-8000-000000000006', 'likely_human'),
  ('F', 'f@touch.example.edu', 'Touch F', 'c0000000-0000-4000-8000-000000000006', 'unknown'),
  ('F', 'f@touch.example.edu', 'Touch F', 'c0000000-0000-4000-8000-000000000006', NULL),
  ('E', 'e@touch.example.edu', 'Touch E', 'c0000000-0000-4000-8000-000000000005', 'automated');
SELECT is((SELECT demo_visits::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'c0000000-0000-4000-8000-000000000006'),
  3, 'automated visits are left out; unknown and unclassified ones count');
SELECT is((SELECT demo_visits::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'c0000000-0000-4000-8000-000000000005'),
  0, 'a coach whose only visit was automated has none');
SELECT is((SELECT intent_score::int FROM public.v_crm_coach_signal_summary WHERE coach_id = 'c0000000-0000-4000-8000-000000000005'),
  0, 'and no intent score from it');
SELECT is((SELECT reloptions::text FROM pg_class WHERE oid = 'public.v_crm_coach_activity'::regclass),
  '{security_invoker=true}', 'the view still runs with the reader''s rights');

SELECT * FROM finish();
ROLLBACK;
