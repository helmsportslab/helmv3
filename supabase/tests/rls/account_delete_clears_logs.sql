-- Deleting an account empties the person out of the logs and leaves one
-- request for each outside company and one for our own logs (settings-06).
-- Run: npm run test:rls
BEGIN;
\ir _helpers.sql

SELECT plan(26);

INSERT INTO auth.users (id, email) VALUES
  ('5e060000-0000-4000-8000-000000000001', 'leaver+x@example.test'),
  ('5e060000-0000-4000-8000-000000000002', 'stayer@example.test');
INSERT INTO public.users (id, email, role) VALUES
  ('5e060000-0000-4000-8000-000000000001', 'leaver+x@example.test', 'coach'),
  ('5e060000-0000-4000-8000-000000000002', 'stayer@example.test', 'coach')
ON CONFLICT (id) DO UPDATE SET email = excluded.email;

INSERT INTO public.admin_events
  (id, event_type, severity, title, message, metadata, user_id, user_email, url, browser_info, session_id)
VALUES
  ('5e060000-0000-4000-8000-0000000000a1', 'error', 'error',
   'Save failed for Leaver+X@example.test', 'leaver+x@example.test could not save',
   '{"ip":"203.0.113.9","userAgent":"Phone","userEmail":"leaver+x@example.test","courseName":"Test Links","note":"asked leaver+x@example.test"}',
   '5e060000-0000-4000-8000-000000000001', 'leaver+x@example.test',
   '/golf/x?email=leaver%2Bx%40example.test', '{"name":"Phone"}', 'sess-1'),
  ('5e060000-0000-4000-8000-0000000000a2', 'auth', 'info', 'Sign-in failed', 'no',
   '{"email":"LEAVER+x@example.test","ip":"203.0.113.9"}', NULL, NULL, NULL, NULL, 'sess-2'),
  ('5e060000-0000-4000-8000-0000000000a3', 'error', 'error', 'Other', 'other',
   '{"ip":"203.0.113.10","userEmail":"stayer@example.test"}',
   '5e060000-0000-4000-8000-000000000002', 'stayer@example.test', '/golf/y?tab=1', '{"name":"Desk"}', 'sess-3');

INSERT INTO public.error_logs (id, message, severity, stack, context, user_agent, ip, url, user_id) VALUES
  ('5e060000-0000-4000-8000-0000000000b1', 'Boom leaver+x@example.test', 'error', 'at x',
   '{"browser":"Phone","userEmail":"leaver+x@example.test","filename":"a.ts"}',
   'Phone', '203.0.113.9', '/golf/x?t=1', '5e060000-0000-4000-8000-000000000001'),
  ('5e060000-0000-4000-8000-0000000000b2', 'Other', 'error', 'at y',
   '{"browser":"Desk"}', 'Desk', '203.0.113.10', '/golf/y', '5e060000-0000-4000-8000-000000000002');

-- Details one level down, where the server logger puts a caller's own: a row
-- tied to the person, a failed sign-up tied to nobody, and one that only holds
-- the account id.
INSERT INTO public.admin_events (id, event_type, severity, title, message, metadata, user_id) VALUES
  ('5e060000-0000-4000-8000-0000000000a4', 'error', 'error', 'Nested', 'no',
   '{"userId":"5e060000-0000-4000-8000-000000000001","metadata":{"ip":"203.0.113.9","step":"team"},"extra":{"userAgent":"Phone","code":"42"}}',
   '5e060000-0000-4000-8000-000000000001'),
  ('5e060000-0000-4000-8000-0000000000a5', 'error', 'error', 'Sign-up failed', 'no',
   '{"userId":null,"metadata":{"email":"leaver+x@example.test","ip":"203.0.113.9","step":"sign-up"}}', NULL),
  ('5e060000-0000-4000-8000-0000000000a6', 'error', 'error', 'By id', 'no',
   '{"metadata":{"userId":"5e060000-0000-4000-8000-000000000001","ip":"203.0.113.9"}}', NULL);
INSERT INTO public.error_logs (id, message, severity, context, user_id) VALUES
  ('5e060000-0000-4000-8000-0000000000b3', 'Sign-up failed', 'error',
   '{"extra":{"email":"leaver+x@example.test","ip":"203.0.113.9","step":"sign-up"}}', NULL);
INSERT INTO public.login_attempts (email, failed_attempts, last_ip, last_user_agent) VALUES
  ('Leaver+X@example.test', 2, '203.0.113.9', 'Phone'),
  ('stayer@example.test', 1, '203.0.113.10', 'Desk');

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '5e060000-0000-4000-8000-000000000001'$$,
  'the account deletes'
);

SELECT results_eq(
  $$SELECT company FROM public.account_deletion_requests
    WHERE user_id = '5e060000-0000-4000-8000-000000000001' AND done_at IS NULL
      AND email = 'leaver+x@example.test' AND due_at = requested_at + interval '30 days'
    ORDER BY company$$,
  $$VALUES ('datadog'), ('own_logs'), ('posthog'), ('resend'), ('sentry')$$,
  'five requests wait, one for each outside company and one for our own logs, due in 30 days'
);

-- Rows tied to the account are clear at once.
SELECT is(
  (SELECT count(*)::int FROM public.admin_events e
   WHERE e.id IN ('5e060000-0000-4000-8000-0000000000a1', '5e060000-0000-4000-8000-0000000000a4')
     AND row_to_json(e)::text ~* 'leaver|203\.0\.113\.9"|5e060000-0000-4000-8000-000000000001')
  + (SELECT count(*)::int FROM public.error_logs e
     WHERE e.id = '5e060000-0000-4000-8000-0000000000b1'
       AND row_to_json(e)::text ~* 'leaver|203\.0\.113\.9"|5e060000-0000-4000-8000-000000000001'),
  0, 'rows tied to the account are clear as soon as it is deleted'
);

-- The same email signs up again before the nightly job: the new account's own
-- row stays, a row from before the delete does not.
INSERT INTO auth.users (id, email) VALUES ('5e060000-0000-4000-8000-000000000004', 'leaver+x@example.test');
INSERT INTO public.users (id, email, role)
VALUES ('5e060000-0000-4000-8000-000000000004', 'leaver+x@example.test', 'coach')
ON CONFLICT (id) DO UPDATE SET email = excluded.email;
INSERT INTO public.admin_events (id, event_type, severity, title, message, metadata, user_id, user_email, created_at) VALUES
  ('5e060000-0000-4000-8000-0000000000a7', 'auth', 'info', 'Back', 'hello',
   '{"userEmail":"leaver+x@example.test"}', '5e060000-0000-4000-8000-000000000004', 'leaver+x@example.test',
   now() + interval '1 hour');

SELECT results_eq(
  $$SELECT public.clear_deleted_person_from_logs(r.id) FROM public.account_deletion_requests r
    WHERE r.user_id = '5e060000-0000-4000-8000-000000000001' AND r.company = 'own_logs'$$,
  $$VALUES (4)$$,
  'the nightly job clears the rows tied to nobody'
);
SELECT results_eq(
  $$SELECT user_id, user_email, metadata->>'userEmail' FROM public.admin_events
    WHERE id = '5e060000-0000-4000-8000-0000000000a7'$$,
  $$VALUES ('5e060000-0000-4000-8000-000000000004'::uuid, 'leaver+x@example.test', 'leaver+x@example.test')$$,
  'a new account with the same email keeps its rows'
);
DELETE FROM public.admin_events WHERE id = '5e060000-0000-4000-8000-0000000000a7';
SELECT results_eq(
  $$SELECT user_id, email, answer, public.clear_deleted_person_from_logs(id)
    FROM public.account_deletion_requests WHERE company = 'own_logs' AND requested_at = now()$$,
  $$VALUES (NULL::uuid, NULL::text, '4 log rows cleared', 0)$$,
  'its request is finished and forgets the person; a second run does nothing'
);

SELECT is(
  (SELECT count(*)::int FROM public.admin_events e
   WHERE row_to_json(e)::text ~* 'leaver(\+|%2B)x(@|%40)example'),
  0, 'no admin_events row holds the email'
);
SELECT is(
  (SELECT count(*)::int FROM public.error_logs e
   WHERE row_to_json(e)::text ~* 'leaver(\+|%2B)x(@|%40)example'),
  0, 'no error_logs row holds the email'
);
SELECT is(
  (SELECT count(*)::int FROM public.admin_events e WHERE row_to_json(e)::text LIKE '%203.0.113.9"%')
  + (SELECT count(*)::int FROM public.error_logs e WHERE row_to_json(e)::text LIKE '%203.0.113.9"%'),
  0, 'no log row holds the network address'
);
SELECT results_eq(
  $$SELECT user_id, user_email, browser_info, session_id, metadata ? 'userAgent', metadata->>'courseName', url
    FROM public.admin_events WHERE id = '5e060000-0000-4000-8000-0000000000a1'$$,
  $$VALUES (NULL::uuid, NULL::text, NULL::jsonb, NULL::text, false, 'Test Links', '/golf/x')$$,
  'the device and the link details go; what broke stays'
);
SELECT results_eq(
  $$SELECT user_id, user_agent, ip, context ? 'browser', context->>'filename', url
    FROM public.error_logs WHERE id = '5e060000-0000-4000-8000-0000000000b1'$$,
  $$VALUES (NULL::uuid, NULL::text, NULL::text, false, 'a.ts', '/golf/x')$$,
  'the same for error_logs'
);
SELECT results_eq(
  $$SELECT user_email, metadata->>'ip', session_id, url FROM public.admin_events
    WHERE id = '5e060000-0000-4000-8000-0000000000a3'$$,
  $$VALUES ('stayer@example.test', '203.0.113.10', 'sess-3', '/golf/y?tab=1')$$,
  'another person''s row is not touched'
);
SELECT results_eq(
  $$SELECT ip, user_agent FROM public.error_logs WHERE id = '5e060000-0000-4000-8000-0000000000b2'$$,
  $$VALUES ('203.0.113.10', 'Desk')$$,
  'nor is their error_logs row'
);

SELECT results_eq(
  $$SELECT metadata FROM public.admin_events
    WHERE id IN ('5e060000-0000-4000-8000-0000000000a4', '5e060000-0000-4000-8000-0000000000a5', '5e060000-0000-4000-8000-0000000000a6')
    ORDER BY id$$,
  $$VALUES ('{"metadata":{"step":"team"},"extra":{"code":"42"}}'::jsonb), ('{"metadata":{"step":"sign-up"}}'), ('{"metadata":{}}')$$,
  'details one level down go too, on rows tied to the person or to nobody'
);
SELECT results_eq(
  $$SELECT context FROM public.error_logs WHERE id = '5e060000-0000-4000-8000-0000000000b3'$$,
  $$VALUES ('{"extra":{"step":"sign-up"}}'::jsonb)$$,
  'the same one level down in error_logs'
);
SELECT is(
  (SELECT count(*)::int FROM public.admin_events e
   WHERE row_to_json(e)::text LIKE '%5e060000-0000-4000-8000-000000000001%')
  + (SELECT count(*)::int FROM public.error_logs e
     WHERE row_to_json(e)::text LIKE '%5e060000-0000-4000-8000-000000000001%'),
  0, 'no log row holds the account id'
);
SELECT results_eq(
  $$SELECT email FROM public.login_attempts WHERE last_ip LIKE '203.0.113.%'$$,
  $$VALUES ('stayer@example.test')$$,
  'their failed sign-ins go; another person''s stay'
);

SELECT lives_ok(
  $$SELECT public.finish_account_deletion_request(r.id, 'Confirmed by the company')
    FROM public.account_deletion_requests r
    WHERE r.user_id = '5e060000-0000-4000-8000-000000000001' AND r.company = 'sentry'$$,
  'a request can be finished'
);
SELECT results_eq(
  $$SELECT user_id, email, answer FROM public.account_deletion_requests WHERE company = 'sentry'$$,
  $$VALUES (NULL::uuid, NULL::text, 'Confirmed by the company')$$,
  'a finished request keeps the answer and forgets the person'
);
SELECT throws_ok(
  $$UPDATE public.account_deletion_requests SET done_at = now() WHERE done_at IS NULL$$,
  '23514', NULL,
  'a request cannot be finished while it still names the person'
);

SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.account_deletion_requests'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.account_deletion_requests'::regclass),
  'row security is on with no policy'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.account_deletion_requests', 'select, insert, update, delete')
  AND NOT has_table_privilege('anon', 'public.account_deletion_requests', 'select, insert, update, delete'),
  'nobody signed in can read or change the requests'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.finish_account_deletion_request(uuid, text)', 'execute')
  AND NOT has_function_privilege('anon', 'public.finish_account_deletion_request(uuid, text)', 'execute'),
  'nor finish one'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.clear_deleted_person_from_logs(uuid)', 'execute')
  AND NOT has_function_privilege('anon', 'public.clear_deleted_person_from_logs(uuid)', 'execute')
  AND has_function_privilege('service_role', 'public.clear_deleted_person_from_logs(uuid)', 'execute'),
  'nor clear the logs; only the server can'
);

-- A person with no email still deletes.
INSERT INTO auth.users (id, email) VALUES ('5e060000-0000-4000-8000-000000000003', 'blank@example.test');
INSERT INTO public.users (id, email, role)
VALUES ('5e060000-0000-4000-8000-000000000003', '', 'player')
ON CONFLICT (id) DO UPDATE SET email = '';
SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '5e060000-0000-4000-8000-000000000003'$$,
  'an account with an empty email deletes'
);
SELECT lives_ok(
  $$SELECT public.clear_deleted_person_from_logs(id) FROM public.account_deletion_requests
    WHERE user_id = '5e060000-0000-4000-8000-000000000003' AND company = 'own_logs'$$,
  'and its logs clear'
);

SELECT * FROM finish();
ROLLBACK;
