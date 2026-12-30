-- Contract for the coach row that completeCoachOnboarding (src/app/golf/actions/onboarding.ts) saves, with e-mail and
-- phone, under the column grants of 20261112090000_golf_players_coaches_contact_columns.sql.
--
-- That migration took SELECT on email and phone away from `authenticated`. An upsert reads each column back through
-- EXCLUDED, which needs SELECT on it, so the upsert sign-up used to run stopped at 42501 for every new head coach. Since
-- 20261223050300 the server adds a new coach's row, never the coach. A plain INSERT for a new coach and a plain UPDATE for a coach whose row already exists both work.
--
-- Plan: 4 grants + 6 for a new coach + 5 as a coach with a row + 1 as someone else = 16.

BEGIN;
\ir _helpers.sql

SELECT plan(16);

DO $$
DECLARE
  u record;
BEGIN
  FOR u IN SELECT * FROM (VALUES
    ('00000000-0000-0000-0000-000000c5a001'::uuid, 'new@coachsave.test'),
    ('00000000-0000-0000-0000-000000c5a002'::uuid, 'started@coachsave.test')
  ) AS t(id, email) LOOP
    INSERT INTO auth.users (id, email, role) VALUES (u.id, u.email, 'authenticated') ON CONFLICT DO NOTHING;
    -- The auth.users insert may already have made the row as a player.
    INSERT INTO public.users (id, email, role) VALUES (u.id, u.email, 'coach')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
  END LOOP;
  -- This coach has a row and never finished setup.
  INSERT INTO public.golf_coaches (id, user_id, onboarding_completed) VALUES
    ('00000000-0000-0000-0000-000000c5c002', '00000000-0000-0000-0000-000000c5a002', false);
END $$;

CREATE FUNCTION pg_temp.as_user(p_user uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
END $$;

-- Grants, as production has them --------------------------------------------------------------------------------------
SELECT ok(NOT has_column_privilege('authenticated', 'public.golf_coaches', 'email', 'SELECT')
      AND NOT has_column_privilege('authenticated', 'public.golf_coaches', 'phone', 'SELECT'),
  'a signed-in account cannot read e-mail or phone on golf_coaches');
SELECT ok(has_column_privilege('authenticated', 'public.golf_coaches', 'id', 'SELECT')
      AND has_column_privilege('authenticated', 'public.golf_coaches', 'user_id', 'SELECT'),
  'it can read the id and the user id, which the save filters on and returns');
SELECT ok(has_table_privilege('authenticated', 'public.golf_coaches', 'INSERT')
      AND has_table_privilege('authenticated', 'public.golf_coaches', 'UPDATE'),
  'it can insert and update every column, e-mail and phone included');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_coaches'::regclass),
  'row level security is on');

-- A brand new head coach ---------------------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000c5a001');

SELECT lives_ok(
  $$INSERT INTO public.organizations (id, name, type)
    VALUES ('00000000-0000-0000-0000-000000c5b001', 'pgTAP Coach Save New', 'college')$$,
  'a new coach creates their program');

SELECT throws_ok(
  $$INSERT INTO public.golf_coaches (user_id, organization_id, full_name, email, phone, onboarding_completed)
    VALUES ('00000000-0000-0000-0000-000000c5a001', '00000000-0000-0000-0000-000000c5b001', 'New Coach',
            'new@coachsave.test', '555-0101', true)
    ON CONFLICT (user_id) DO UPDATE SET organization_id = EXCLUDED.organization_id, full_name = EXCLUDED.full_name,
      email = EXCLUDED.email, phone = EXCLUDED.phone, onboarding_completed = EXCLUDED.onboarding_completed
    RETURNING id$$,
  '42501', NULL, 'an upsert that carries e-mail and phone is refused, so sign-up must not use one');

SELECT throws_ok(
  $$INSERT INTO public.golf_coaches (user_id, organization_id)
    VALUES ('00000000-0000-0000-0000-000000c5a001', '00000000-0000-0000-0000-000000c5b001')$$,
  '42501', NULL, 'a signed-in account cannot add its own coach row (20261223050300)');

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$INSERT INTO public.golf_coaches (user_id, organization_id, full_name, title, email, phone, avatar_url,
      onboarding_completed, updated_at)
    VALUES ('00000000-0000-0000-0000-000000c5a001', '00000000-0000-0000-0000-000000c5b001', 'New Coach', 'Head Coach',
            'new@coachsave.test', '555-0101', NULL, true, now())
    RETURNING id$$,
  'the insert the server runs for a new coach works, and returns the id');

SELECT throws_ok(
  $$INSERT INTO public.golf_coaches (user_id, organization_id)
    VALUES ('00000000-0000-0000-0000-000000c5a001', '00000000-0000-0000-0000-000000c5b001')
    RETURNING id$$,
  '23505', NULL, 'a second insert for the same account is a duplicate key, which sign-up answers with the update');

RESET ROLE;
SELECT is(
  (SELECT concat_ws(' ', organization_id, full_name, title, email, phone, onboarding_completed)
   FROM public.golf_coaches WHERE user_id = '00000000-0000-0000-0000-000000c5a001'),
  '00000000-0000-0000-0000-000000c5b001 New Coach Head Coach new@coachsave.test 555-0101 t',
  'everything the new coach typed is saved');

-- A coach whose row already exists -----------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000c5a002');

SELECT lives_ok(
  $$INSERT INTO public.organizations (id, name, type)
    VALUES ('00000000-0000-0000-0000-000000c5b002', 'pgTAP Coach Save Started', 'college')$$,
  'a coach who stopped half way creates their program');

SELECT results_eq(
  $$UPDATE public.golf_coaches SET user_id = '00000000-0000-0000-0000-000000c5a002',
      organization_id = '00000000-0000-0000-0000-000000c5b002', full_name = 'Started Coach', title = NULL,
      email = 'started@coachsave.test', phone = '555-0102', avatar_url = NULL, onboarding_completed = true,
      updated_at = now()
    WHERE user_id = '00000000-0000-0000-0000-000000c5a002'
    RETURNING id$$,
  $$VALUES ('00000000-0000-0000-0000-000000c5c002'::uuid)$$,
  'the update sign-up runs for them works, and returns the id of the row they had');

SELECT is(
  (SELECT count(*)::int FROM public.golf_coaches WHERE user_id = '00000000-0000-0000-0000-000000c5a002'),
  1, 'they still have one coach row');

SELECT throws_ok(
  $$SELECT email FROM public.golf_coaches WHERE user_id = '00000000-0000-0000-0000-000000c5a002'$$,
  '42501', NULL, 'the e-mail stays unreadable through the table');

RESET ROLE;
SELECT is(
  (SELECT concat_ws(' ', organization_id, full_name, email, phone, onboarding_completed)
   FROM public.golf_coaches WHERE id = '00000000-0000-0000-0000-000000c5c002'),
  '00000000-0000-0000-0000-000000c5b002 Started Coach started@coachsave.test 555-0102 t',
  'everything they typed is saved on that row');

-- Someone else's row -------------------------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-000000c5a001');
SELECT is_empty(
  $$UPDATE public.golf_coaches SET full_name = 'Not yours'
    WHERE user_id = '00000000-0000-0000-0000-000000c5a002' RETURNING id$$,
  'the update never reaches another account''s row');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
