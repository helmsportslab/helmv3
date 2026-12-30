-- pgTAP contract for 20261224050000_golf_ai_consent_read.sql.
--
-- Proves: the function returns each account's stored CoachHelm AI choice (a no,
-- a yes, or none), leaves out accounts not asked about and ids with no account,
-- still answers for an account whose token columns are NULL, and only the
-- service role may run it.
--
-- Ids use the 0000...0e30xx range.

BEGIN;
\ir _helpers.sql

SELECT plan(7);

INSERT INTO auth.users (id, email, role, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-0000000e3001', 'no@consent.test', 'authenticated',
   '{"coachhelm_ai_consent": {"status": "declined"}, "other": "x"}'),
  ('00000000-0000-0000-0000-0000000e3002', 'yes@consent.test', 'authenticated',
   '{"coachhelm_ai_consent": {"status": "granted"}}'),
  ('00000000-0000-0000-0000-0000000e3003', 'unasked@consent.test', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000e3004', 'notasked@consent.test', 'authenticated', '{}')
ON CONFLICT DO NOTHING;

UPDATE auth.users SET confirmation_token = NULL, recovery_token = NULL
WHERE id = '00000000-0000-0000-0000-0000000e3001';

SELECT results_eq(
  $$ SELECT user_id, consent ->> 'status' FROM public.golf_ai_consent_of(ARRAY[
       '00000000-0000-0000-0000-0000000e3001',
       '00000000-0000-0000-0000-0000000e3002',
       '00000000-0000-0000-0000-0000000e3003',
       '00000000-0000-0000-0000-0000000e3999']::uuid[]) ORDER BY user_id $$,
  $$ VALUES
       ('00000000-0000-0000-0000-0000000e3001'::uuid, 'declined'),
       ('00000000-0000-0000-0000-0000000e3002'::uuid, 'granted'),
       ('00000000-0000-0000-0000-0000000e3003'::uuid, NULL::text) $$,
  'each account asked about answers with its stored choice, NULL token columns included'
);

SELECT is(
  (SELECT consent FROM public.golf_ai_consent_of(ARRAY['00000000-0000-0000-0000-0000000e3001']::uuid[])),
  '{"status": "declined"}'::jsonb,
  'nothing but the choice is returned'
);

SELECT ok(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.golf_ai_consent_of(uuid[])'::regprocedure),
  'it runs as its owner, so it can read the accounts'
);
SELECT ok(has_function_privilege('service_role', 'public.golf_ai_consent_of(uuid[])', 'execute'), 'the server can run it');
SELECT ok(NOT has_function_privilege('authenticated', 'public.golf_ai_consent_of(uuid[])', 'execute'), 'a signed-in user cannot');
SELECT ok(NOT has_function_privilege('anon', 'public.golf_ai_consent_of(uuid[])', 'execute'), 'a visitor cannot');

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$ SELECT * FROM public.golf_ai_consent_of(ARRAY['00000000-0000-0000-0000-0000000e3001']::uuid[]) $$,
  '42501',
  NULL,
  'calling it as a signed-in user is refused'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
