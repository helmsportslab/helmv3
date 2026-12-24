-- Contract for 20261223050300_users_role_server_only.sql.
-- Only the server makes someone a coach. An account cannot do it by changing
-- its own row, by adding that row itself, by adding its own coach record or by
-- the role it sends when it signs up. The server still can.

BEGIN;
\ir _helpers.sql

SELECT plan(22);

-- p player · c coach · n new sign-up that asks for coach · b new baseball
-- player · k new baseball sign-up that asks for coach · x sign-up whose
-- public row is missing.
INSERT INTO auth.users (id, email, role, raw_user_meta_data) VALUES
  ('00000000-0000-0000-0000-00000c130001', 'p@rolecheck.test', 'authenticated', '{"role":"player"}'),
  ('00000000-0000-0000-0000-00000c130002', 'c@rolecheck.test', 'authenticated', '{"role":"player"}'),
  ('00000000-0000-0000-0000-00000c130003', 'n@rolecheck.test', 'authenticated', '{"role":"coach","sport":"golf"}'),
  ('00000000-0000-0000-0000-00000c130004', 'b@rolecheck.test', 'authenticated', '{"role":"player","sport":"baseball"}'),
  ('00000000-0000-0000-0000-00000c130005', 'k@rolecheck.test', 'authenticated', '{"role":"coach","sport":"baseball"}'),
  ('00000000-0000-0000-0000-00000c130006', 'x@rolecheck.test', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-00000c130007', 'a@rolecheck.test', 'authenticated', '{"role":"admin"}');
UPDATE public.users SET role = 'coach' WHERE id = '00000000-0000-0000-0000-00000c130002';
DELETE FROM public.users WHERE id = '00000000-0000-0000-0000-00000c130006';

INSERT INTO public.organizations (id, name, type) VALUES
  ('00000000-0000-0000-0000-00000c13b001', 'pgTAP Role Check', 'college');

CREATE FUNCTION pg_temp.as_user(p_user uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
END $$;

CREATE FUNCTION pg_temp.role_of(p_user uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT role::text FROM public.users WHERE id = p_user;
$$;

-- Sign-up -------------------------------------------------------------------
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130003'), 'player',
  'a sign-up that asks for coach starts as a player');
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130005'), 'player',
  'so does a baseball one');
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130007'), 'player',
  'and one that asks for admin');
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130001'), 'player',
  'a player sign-up is a player');
SELECT is(
  (SELECT count(*)::int FROM public.baseball_players WHERE user_id = '00000000-0000-0000-0000-00000c130004'),
  1, 'a baseball player still gets a player card');
SELECT is(
  (SELECT count(*)::int FROM public.baseball_players WHERE user_id = '00000000-0000-0000-0000-00000c130005'),
  0, 'a baseball sign-up that asks for coach still gets none');

-- A player ------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000c130001');

SELECT throws_ok(
  $$UPDATE public.users SET role = 'coach' WHERE id = '00000000-0000-0000-0000-00000c130001'$$,
  'P0001', 'role cannot be self-escalated to coach', 'a player cannot make themselves a coach');
SELECT throws_ok(
  $$UPDATE public.users SET role = 'admin' WHERE id = '00000000-0000-0000-0000-00000c130001'$$,
  'P0001', 'role cannot be self-escalated to admin', 'or an admin');
SELECT throws_ok(
  $$INSERT INTO public.users (id, email, role)
    VALUES ('00000000-0000-0000-0000-00000c130001', 'p@rolecheck.test', 'coach')
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role$$,
  'P0001', NULL, 'or a coach by saving their row again');
SELECT throws_ok(
  $$INSERT INTO public.golf_coaches (user_id) VALUES ('00000000-0000-0000-0000-00000c130001')$$,
  '42501', NULL, 'a player cannot add their own golf coach record');
SELECT throws_ok(
  $$INSERT INTO public.baseball_coaches (user_id, coach_type)
    VALUES ('00000000-0000-0000-0000-00000c130001', 'college')$$,
  '42501', NULL, 'or a baseball one');
SELECT lives_ok(
  $$UPDATE public.users SET role = 'player', updated_at = now() WHERE id = '00000000-0000-0000-0000-00000c130001'$$,
  'saving the same role still works');
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130001'), 'player', 'they are still a player');

-- An account whose row is missing -------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000c130006');
SELECT throws_ok(
  $$INSERT INTO public.users (id, email, role)
    VALUES ('00000000-0000-0000-0000-00000c130006', 'x@rolecheck.test', 'coach')$$,
  'P0001', NULL, 'an account cannot add its own row as a coach');
SELECT throws_ok(
  $$INSERT INTO public.users (id, email, role)
    VALUES ('00000000-0000-0000-0000-00000c130006', 'x@rolecheck.test', 'admin')$$,
  'P0001', NULL, 'or as an admin');
SELECT lives_ok(
  $$INSERT INTO public.users (id, email, role)
    VALUES ('00000000-0000-0000-0000-00000c130006', 'x@rolecheck.test', 'player')$$,
  'it can still add it as a player');

-- A coach -------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000c130002');
SELECT lives_ok(
  $$UPDATE public.users SET role = 'player' WHERE id = '00000000-0000-0000-0000-00000c130002'$$,
  'a coach can still step down to player');
SELECT throws_ok(
  $$UPDATE public.users SET role = 'coach' WHERE id = '00000000-0000-0000-0000-00000c130002'$$,
  'P0001', NULL, 'but cannot step back up without the server');

-- The server ----------------------------------------------------------------
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$UPDATE public.users SET role = 'coach' WHERE id = '00000000-0000-0000-0000-00000c130003' AND role = 'player'$$,
  'the server can make a new account a coach');
SELECT lives_ok(
  $$INSERT INTO public.golf_coaches (user_id, organization_id)
    VALUES ('00000000-0000-0000-0000-00000c130003', '00000000-0000-0000-0000-00000c13b001')$$,
  'and add its golf coach record');
SELECT lives_ok(
  $$INSERT INTO public.baseball_coaches (user_id, coach_type, organization_id)
    VALUES ('00000000-0000-0000-0000-00000c130005', 'college', '00000000-0000-0000-0000-00000c13b001')$$,
  'or its baseball one');
SELECT is(pg_temp.role_of('00000000-0000-0000-0000-00000c130003'), 'coach', 'the new coach is a coach');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
