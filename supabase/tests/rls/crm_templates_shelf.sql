-- Contract for 20261223010000_crm_templates_shelf_and_mail_history.sql: a
-- template that is put away is kept and is nobody's usual one, and only an
-- admin can put one away or set the daily number.

BEGIN;
\ir _helpers.sql

SELECT plan(10);

INSERT INTO auth.users (id, email) VALUES
  ('e1000000-0000-4000-8000-000000000001', 'admin@shelf.example.edu'),
  ('e1000000-0000-4000-8000-000000000002', 'coach@shelf.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e1000000-0000-4000-8000-000000000001', 'admin@shelf.example.edu', 'admin'),
  ('e1000000-0000-4000-8000-000000000002', 'coach@shelf.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.crm_email_templates (id, name, subject, body, category, format, is_default) VALUES
  ('e1000000-0000-4000-8000-0000000000e1', 'Shelf test', 'Hello', 'Hi', 'general', 'text', true);

SELECT throws_ok(
  $$UPDATE public.crm_email_templates SET archived_at = now() WHERE id = 'e1000000-0000-4000-8000-0000000000e1'$$,
  '23514', NULL, 'the usual one cannot be put away and stay the usual one');
SELECT lives_ok(
  $$UPDATE public.crm_email_templates SET archived_at = now(), is_default = false WHERE id = 'e1000000-0000-4000-8000-0000000000e1'$$,
  'it can when it stops being the usual one');
SELECT is((SELECT count(*)::int FROM public.crm_email_templates WHERE archived_at IS NOT NULL AND is_default), 0, 'nothing put away is a usual one');

SELECT col_not_null('public', 'crm_settings', 'older_mail_tries', 'the hourly job can always count its tries');
SELECT throws_ok($$INSERT INTO public.crm_settings (id, daily_goal) VALUES (true, 51) ON CONFLICT (id) DO UPDATE SET daily_goal = 51$$, '23514', NULL, 'no more a day than Gmail sends');
SELECT lives_ok($$INSERT INTO public.crm_settings (id, daily_goal) VALUES (true, 20) ON CONFLICT (id) DO UPDATE SET daily_goal = 20$$, 'twenty a day is fine');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_email_templates), 0, 'a coach sees no templates');
UPDATE public.crm_email_templates SET archived_at = NULL WHERE id = 'e1000000-0000-4000-8000-0000000000e1';
SELECT set_config('request.jwt.claims', '{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT isnt((SELECT archived_at FROM public.crm_email_templates WHERE id = 'e1000000-0000-4000-8000-0000000000e1'), NULL, 'a coach cannot bring one back');
UPDATE public.crm_email_templates SET archived_at = NULL WHERE id = 'e1000000-0000-4000-8000-0000000000e1';
SELECT is((SELECT archived_at FROM public.crm_email_templates WHERE id = 'e1000000-0000-4000-8000-0000000000e1'), NULL, 'an admin can');
SELECT is((SELECT count(*)::int FROM public.crm_contact_log WHERE subject IS NULL AND contact_type = 'email' AND notes ~ '^Sent via Gmail \(BCC\): "[^"(][^"]*"$'), 0, 'no logged email keeps its subject only in the note');

SELECT * FROM finish();
ROLLBACK;
