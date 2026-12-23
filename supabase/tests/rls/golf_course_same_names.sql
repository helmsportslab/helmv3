-- pgTAP contract for 20261223160000_golf_course_same_names.sql
-- (Rounds: two spellings of one course, a list a coach keeps).
--
-- Who may read a team's list, who may change it, and what each constraint
-- refuses. Each refusal is paired with the permission it must not take away.

BEGIN;
\ir _helpers.sql

SELECT plan(18);

-- Test helper (rolled back with the transaction): rows touched by a statement.
CREATE FUNCTION public.csn_rows_affected(p_sql text) RETURNS integer
LANGUAGE plpgsql AS $f$
DECLARE n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $f$;

-- Seed. Ids use the 0000...0c23xx range.
--   coach A 01, player 03 and former player 05 on team A (21); coach B 02 and player 04 on team B (22)
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c2301', 'coacha@csn.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c2302', 'coachb@csn.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c2303', 'p1@csn.test',     'authenticated'),
    ('00000000-0000-0000-0000-0000000c2304', 'p2@csn.test',     'authenticated'),
    ('00000000-0000-0000-0000-0000000c2305', 'p3@csn.test',     'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000c2321', 'Course Names Team A', 'CSNAMA01'),
    ('00000000-0000-0000-0000-0000000c2322', 'Course Names Team B', 'CSNAMB01')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c2311', '00000000-0000-0000-0000-0000000c2301'),
    ('00000000-0000-0000-0000-0000000c2312', '00000000-0000-0000-0000-0000000c2302')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c2321', '00000000-0000-0000-0000-0000000c2311'),
    ('00000000-0000-0000-0000-0000000c2322', '00000000-0000-0000-0000-0000000c2312')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c2331', '00000000-0000-0000-0000-0000000c2303', 'Pat', 'One'),
    ('00000000-0000-0000-0000-0000000c2332', '00000000-0000-0000-0000-0000000c2304', 'Pat', 'Two'),
    ('00000000-0000-0000-0000-0000000c2333', '00000000-0000-0000-0000-0000000c2305', 'Pat', 'Three')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c2321', '00000000-0000-0000-0000-0000000c2331', 'active'),
    ('00000000-0000-0000-0000-0000000c2322', '00000000-0000-0000-0000-0000000c2332', 'active'),
    ('00000000-0000-0000-0000-0000000c2321', '00000000-0000-0000-0000-0000000c2333', 'inactive')
  ON CONFLICT DO NOTHING;
END $$;

-- Structural
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_course_same_names'::regclass),
  'the list has row level security on'
);
SELECT ok(
  NOT has_table_privilege('anon', 'public.golf_course_same_names', 'select'),
  'anon cannot read the list'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.golf_course_same_names', 'update')
  AND NOT has_table_privilege('authenticated', 'public.golf_course_same_names', 'truncate'),
  'a signed-in user has no update or truncate on it'
);

-- A coach of team A
SET LOCAL role authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2301", "role": "authenticated"}';

SELECT lives_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-pine', 'Pine', 'n-pine%20hollow', 'Pine Hollow')$$,
  'a coach can join two spellings for their team'
);
SELECT is(
  (SELECT created_by FROM public.golf_course_same_names WHERE from_key = 'n-pine'),
  '00000000-0000-0000-0000-0000000c2301'::uuid,
  'the row says which coach did it'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-pine', 'Pine', 'n-pine%20valley', 'Pine Valley')$$,
  '23505', NULL,
  'a spelling counts as one course at a time'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name, same_course)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-pine', 'Pine', 'n-pine%20valley', 'Pine Valley', false)$$,
  'and may still be marked as different from another'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-oak', 'Oak', 'n-oak', 'Oak')$$,
  '23514', NULL,
  'a course cannot be joined to itself'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2321', '00000000-0000-0000-0000-0000000c2399', 'Oak', 'n-oak', 'Oak')$$,
  '23514', NULL,
  'a library course is never the one that moves'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2322', 'n-elm', 'Elm', 'n-elm%20park', 'Elm Park')$$,
  '42501', NULL,
  'a coach cannot change another team''s list'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name, created_by)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-elm', 'Elm', 'n-elm%20park', 'Elm Park', '00000000-0000-0000-0000-0000000c2302')$$,
  '42501', NULL,
  'nor write a row in another coach''s name'
);

-- A player of team A
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2303", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_course_same_names),
  2,
  'a player reads their own team''s list'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_course_same_names (team_id, from_key, from_name, to_key, to_name)
    VALUES ('00000000-0000-0000-0000-0000000c2321', 'n-elm', 'Elm', 'n-elm%20park', 'Elm Park')$$,
  '42501', NULL,
  'a player cannot add to it'
);
SELECT is(
  public.csn_rows_affected($$DELETE FROM public.golf_course_same_names$$),
  0,
  'or take anything off it'
);

-- A player who has left team A
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2305", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_course_same_names),
  0,
  'a player who has left the team does not read it'
);

-- Another team
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2302", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_course_same_names)
  + public.csn_rows_affected($$DELETE FROM public.golf_course_same_names$$),
  0,
  'another team''s coach neither reads the list nor removes from it'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2304", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_course_same_names),
  0,
  'another team''s player does not read it'
);

-- And back
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c2301", "role": "authenticated"}';
SELECT is(
  public.csn_rows_affected($$DELETE FROM public.golf_course_same_names WHERE same_course$$),
  1,
  'the coach can separate them again'
);

RESET role;
SELECT * FROM finish();
ROLLBACK;
