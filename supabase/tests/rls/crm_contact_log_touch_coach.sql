-- Contract for 20261221230000_crm_contact_log_touches_coach.sql: logging a
-- contact is what marks a coach contacted, whichever path wrote the log.

BEGIN;
\ir _helpers.sql

SELECT plan(13);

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

SELECT * FROM finish();
ROLLBACK;
