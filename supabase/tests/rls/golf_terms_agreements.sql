-- pgTAP contract for which terms an account agreed to
-- (20261224000000_golf_terms_agreements.sql).

BEGIN;
\ir _helpers.sql

SELECT plan(12);

-- Ids use the 0000...0240xxx range. Two accounts.
INSERT INTO auth.users (id, email, role) VALUES
  ('00000000-0000-0000-0000-000000240001', 'a@terms.test', 'authenticated'),
  ('00000000-0000-0000-0000-000000240002', 'b@terms.test', 'authenticated');

CREATE FUNCTION pg_temp.be(p_user text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;

-- The server saves one for each.
SET LOCAL ROLE service_role;
SELECT lives_ok($$ INSERT INTO public.golf_terms_agreements (user_id, terms_version, privacy_version) VALUES
  ('00000000-0000-0000-0000-000000240001', '2026-12-16', '2026-12-23'),
  ('00000000-0000-0000-0000-000000240002', '2026-12-16', '2026-12-23') $$, 'the server saves an agreement');
SELECT ok((SELECT bool_and(agreed_at = now()) FROM public.golf_terms_agreements), 'with the time it was made');
SELECT throws_ok($$ INSERT INTO public.golf_terms_agreements (user_id, terms_version, privacy_version) VALUES
  ('00000000-0000-0000-0000-000000240001', '2026-12-16', '2026-12-23') $$, '23505', NULL, 'once for the same pages');
SELECT lives_ok($$ INSERT INTO public.golf_terms_agreements (user_id, terms_version, privacy_version) VALUES
  ('00000000-0000-0000-0000-000000240001', '2027-01-01', '2026-12-23') $$, 'and again for a new version');
SELECT throws_ok($$ INSERT INTO public.golf_terms_agreements (user_id, terms_version, privacy_version) VALUES
  ('00000000-0000-0000-0000-000000240009', '2026-12-16', '2026-12-23') $$, '23503', NULL, 'never for an account that does not exist');

-- A person reads their own, and changes none.
RESET ROLE;
SELECT pg_temp.be('00000000-0000-0000-0000-000000240001');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.golf_terms_agreements), 2, 'a person reads their own two');
SELECT is((SELECT count(*)::int FROM public.golf_terms_agreements WHERE user_id = '00000000-0000-0000-0000-000000240002'), 0, 'and nobody else''s');
SELECT throws_ok($$ INSERT INTO public.golf_terms_agreements (user_id, terms_version, privacy_version) VALUES
  ('00000000-0000-0000-0000-000000240001', '2028-01-01', '2028-01-01') $$, '42501', NULL, 'a person can not write one');
SELECT throws_ok($$ UPDATE public.golf_terms_agreements SET agreed_at = now() - interval '1 year' $$, '42501', NULL, 'or change one');
SELECT throws_ok($$ DELETE FROM public.golf_terms_agreements $$, '42501', NULL, 'or remove one');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT 1 FROM public.golf_terms_agreements $$, '42501', NULL, 'a visitor reads none');

-- It goes with the account.
RESET ROLE;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000240001';
SELECT is((SELECT count(*)::int FROM public.golf_terms_agreements WHERE user_id = '00000000-0000-0000-0000-000000240001'), 0, 'an agreement goes with its account');

SELECT * FROM finish();
ROLLBACK;
