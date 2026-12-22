-- pgTAP contracts for 20261223050200_golf_course_library_edit_scope.sql.
--
-- New rounds take their pars from the shared course list, so a course is
-- changed only by the school that added it. This suite acts as real users
-- through request.jwt.claims and counts the rows each statement changed, since
-- a refused change and a missing row both read as "nothing changed".
--
-- People: "head" added a course for school A. "helper" is an assistant on the
-- same team. "sister" coaches school A's other team. "player" is on the team
-- and added a course with a round. "outsider" coaches school B. "loose" is a
-- coach with no team. "admin" is a super admin.
--
-- Plan: 13 refused + 14 kept + 3 on the library's own rows = 30.

BEGIN;
\ir _helpers.sql

SELECT plan(30);

CREATE FUNCTION pg_temp.rows_changed(p_sql text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE FUNCTION pg_temp.act_as(p_user text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

DO $$
DECLARE
  u text := '00000000-0000-0000-0000-0001223040';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ((u || '01')::uuid, 'head@courses.test',     'authenticated'),
    ((u || '02')::uuid, 'helper@courses.test',   'authenticated'),
    ((u || '03')::uuid, 'sister@courses.test',   'authenticated'),
    ((u || '04')::uuid, 'player@courses.test',   'authenticated'),
    ((u || '05')::uuid, 'outsider@courses.test', 'authenticated'),
    ((u || '06')::uuid, 'loose@courses.test',    'authenticated'),
    ((u || '07')::uuid, 'admin@courses.test',    'authenticated');
  INSERT INTO public.admin_allowlist (user_id, email) VALUES ((u || '07')::uuid, 'admin@courses.test');

  INSERT INTO public.organizations (id, name, type) VALUES
    ((u || '11')::uuid, 'Course School A', 'college'),
    ((u || '12')::uuid, 'Course School B', 'college');
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ((u || '21')::uuid, (u || '01')::uuid, (u || '11')::uuid),
    ((u || '22')::uuid, (u || '02')::uuid, (u || '11')::uuid),
    ((u || '23')::uuid, (u || '03')::uuid, (u || '11')::uuid),
    ((u || '25')::uuid, (u || '05')::uuid, (u || '12')::uuid),
    -- Says school A on their own row, but no head coach has added them.
    ((u || '26')::uuid, (u || '06')::uuid, (u || '11')::uuid);
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, created_by, gender) VALUES
    ((u || '31')::uuid, 'Course Men A',   'CRSEA001', (u || '11')::uuid, (u || '21')::uuid, 'mens'),
    ((u || '32')::uuid, 'Course Women A', 'CRSEA002', (u || '11')::uuid, (u || '23')::uuid, 'womens'),
    ((u || '33')::uuid, 'Course Men B',   'CRSEB001', (u || '12')::uuid, (u || '25')::uuid, 'mens');
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    ((u || '31')::uuid, (u || '21')::uuid, 'head_coach', true),
    ((u || '31')::uuid, (u || '22')::uuid, 'assistant',  false),
    ((u || '32')::uuid, (u || '23')::uuid, 'head_coach', true),
    ((u || '33')::uuid, (u || '25')::uuid, 'head_coach', true);
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ((u || '41')::uuid, (u || '04')::uuid, 'Course', 'Player');
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ((u || '31')::uuid, (u || '41')::uuid, 'active');

  -- 51 added by the head coach, 52 by the player (no team saved), 53 library.
  INSERT INTO public.golf_courses (id, name, normalized_name, created_by_user_id, created_by_team_id) VALUES
    ((u || '51')::uuid, 'Scope Coach Course',   'scope coach course',   (u || '01')::uuid, (u || '31')::uuid),
    ((u || '52')::uuid, 'Scope Player Course',  'scope player course',  (u || '04')::uuid, NULL),
    ((u || '53')::uuid, 'Scope Library Course', 'scope library course', NULL, NULL);
  INSERT INTO public.golf_course_tees (id, course_id, tee_name, normalized_tee_name, created_by_user_id, created_by_team_id) VALUES
    ((u || '61')::uuid, (u || '51')::uuid, 'Blue', 'blue', (u || '01')::uuid, (u || '31')::uuid),
    ((u || '62')::uuid, (u || '52')::uuid, 'Blue', 'blue', (u || '04')::uuid, NULL),
    ((u || '63')::uuid, (u || '53')::uuid, 'Blue', 'blue', NULL, NULL);
  INSERT INTO public.golf_course_tee_holes (tee_id, hole_number, par, yardage)
    SELECT t.id, h.n, 4, 400
    FROM (VALUES ((u || '61')::uuid), ((u || '62')::uuid), ((u || '63')::uuid)) t(id),
         generate_series(1, 9) h(n);
END $$;

-- Statements, by the course they touch (1 coach's, 2 player's, 3 library's).
CREATE FUNCTION pg_temp.change(p_what text, p_n text) RETURNS text
LANGUAGE sql AS $$
  SELECT CASE p_what
    WHEN 'course' THEN format('UPDATE public.golf_courses SET city = %L WHERE id = %L', 'Raleigh', '00000000-0000-0000-0000-00012230405' || p_n)
    WHEN 'tee' THEN format('UPDATE public.golf_course_tees SET slope_rating = 130, last_edited_by_user_id = auth.uid() WHERE id = %L', '00000000-0000-0000-0000-00012230406' || p_n)
    WHEN 'par' THEN format('UPDATE public.golf_course_tee_holes SET par = 5 WHERE hole_number = 1 AND tee_id = %L', '00000000-0000-0000-0000-00012230406' || p_n)
    WHEN 'remove' THEN format('DELETE FROM public.golf_course_tee_holes WHERE hole_number = 9 AND tee_id = %L', '00000000-0000-0000-0000-00012230406' || p_n)
    WHEN 'add' THEN format('INSERT INTO public.golf_course_tee_holes (tee_id, hole_number, par) VALUES (%L, %s, 3)', '00000000-0000-0000-0000-00012230406' || p_n, (SELECT max(hole_number) + 1 FROM public.golf_course_tee_holes WHERE tee_id = ('00000000-0000-0000-0000-00012230406' || p_n)::uuid))
  END;
$$;
CREATE FUNCTION pg_temp.try_it(p_what text, p_n text) RETURNS integer
LANGUAGE sql AS $$ SELECT pg_temp.rows_changed(pg_temp.change(p_what, p_n)) $$;

SET LOCAL role TO authenticated;

-- Refused: a coach at another school, and a coach with no team --------------

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304005');
SELECT is(pg_temp.try_it('par', '1'), 0, 'another school cannot change a hole''s par');
SELECT is(pg_temp.try_it('remove', '1'), 0, 'another school cannot remove a hole');
SELECT throws_ok(pg_temp.change('add', '1'), '42501', NULL, 'another school cannot add a hole');
SELECT is(pg_temp.try_it('tee', '1'), 0, 'another school cannot change a tee');
SELECT is(pg_temp.try_it('course', '1'), 0, 'another school cannot change a course');
SELECT is(pg_temp.try_it('par', '2'), 0, 'another school cannot change the par on a player''s course');
SELECT is(pg_temp.try_it('course', '2'), 0, 'another school cannot change a player''s course');
SELECT throws_ok($q$INSERT INTO public.golf_course_holes (course_id, hole_number, par) VALUES ('00000000-0000-0000-0000-000122304051', 1, 5)$q$,
  '42501', NULL, 'no coach writes the older holes table');
SELECT throws_ok($q$INSERT INTO public.golf_courses (name, normalized_name, created_by_user_id) VALUES ('Scope Other Name', 'scope other name', '00000000-0000-0000-0000-000122304001')$q$,
  '42501', NULL, 'a new course cannot carry someone else as its creator');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304006');
SELECT is(pg_temp.try_it('par', '1'), 0, 'a coach no team has added cannot change a par, whatever school they typed');
SELECT is(pg_temp.try_it('course', '1'), 0, 'a coach no team has added cannot change a course');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304004');
SELECT is(pg_temp.try_it('par', '1'), 0, 'a player cannot change the coach''s par');
SELECT throws_ok(pg_temp.change('add', '1'), '42501', NULL, 'a player cannot add a hole to the coach''s tee');

-- Kept: the school's own coaches ---------------------------------------------

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304001');
SELECT is(pg_temp.try_it('course', '1'), 1, 'the coach who added a course can change it');
SELECT is(pg_temp.try_it('tee', '1'), 1, 'the coach who added a tee can change it');
SELECT is(pg_temp.try_it('par', '1'), 1, 'the coach who added a tee can fix a par');
SELECT is(pg_temp.try_it('remove', '1'), 1, 'the coach who added a tee can remove a hole');
SELECT is(pg_temp.try_it('add', '1'), 1, 'the coach who added a tee can add a hole');
SELECT is(pg_temp.try_it('par', '2'), 1, 'a player''s coach can fix the par on that player''s course');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304002');
SELECT is(pg_temp.try_it('par', '1'), 1, 'an assistant on the team can fix a par');
SELECT is(pg_temp.try_it('course', '1'), 1, 'an assistant on the team can change the course');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304003');
SELECT is(pg_temp.try_it('par', '1'), 1, 'the school''s other head coach can fix a par');

-- Kept: adding, by a coach at any school and by a player ---------------------

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304005');
SELECT is(pg_temp.rows_changed($q$INSERT INTO public.golf_courses (id, name, normalized_name, created_by_user_id, created_by_team_id) VALUES ('00000000-0000-0000-0000-000122304054', 'Scope B Course', 'scope b course', '00000000-0000-0000-0000-000122304005', '00000000-0000-0000-0000-000122304033')$q$), 1,
  'any coach can add a course');
SELECT is(pg_temp.rows_changed($q$INSERT INTO public.golf_course_tees (id, course_id, tee_name, normalized_tee_name, created_by_user_id, created_by_team_id) VALUES ('00000000-0000-0000-0000-000122304064', '00000000-0000-0000-0000-000122304051', 'Green', 'green', '00000000-0000-0000-0000-000122304005', '00000000-0000-0000-0000-000122304033')$q$), 1,
  'any coach can add their own tee to a course another school added');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304004');
SELECT is(pg_temp.rows_changed($q$INSERT INTO public.golf_course_tees (id, course_id, tee_name, normalized_tee_name, created_by_user_id) VALUES ('00000000-0000-0000-0000-000122304065', '00000000-0000-0000-0000-000122304051', 'Red', 'red', '00000000-0000-0000-0000-000122304004')$q$), 1,
  'a player can add a tee with their round');
SELECT is(pg_temp.rows_changed($q$INSERT INTO public.golf_course_tee_holes (tee_id, hole_number, par) SELECT '00000000-0000-0000-0000-000122304065', n, 4 FROM generate_series(1, 9) n$q$), 9,
  'a player can add the holes of the tee they just added');
SELECT is((SELECT count(*)::int FROM public.golf_course_tee_holes WHERE tee_id = '00000000-0000-0000-0000-000122304063'), 9,
  'everyone still reads every course''s holes');

-- The library's own rows ------------------------------------------------------

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304001');
SELECT is(pg_temp.try_it('par', '3'), 0, 'a coach cannot change a library course''s par');
SELECT is(pg_temp.try_it('course', '3'), 0, 'a coach cannot change a library course');
SELECT pg_temp.act_as('00000000-0000-0000-0000-000122304007');
SELECT is(pg_temp.try_it('par', '3'), 1, 'the admin can fix a library course''s par');

RESET role;
SELECT * FROM finish();
ROLLBACK;
