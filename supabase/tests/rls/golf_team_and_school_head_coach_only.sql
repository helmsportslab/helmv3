-- pgTAP contracts for
-- 20261223050100_team_and_school_head_coach_only.sql.
--
-- 1. A team's name and join code, and the school's details, are the head
--    coach's (baseball: the head coach and staff who hold the settings
--    permission). Any coach of the team or school could change them.
-- 2. Nobody signed in deletes a team.
-- 3. A team's records stay with that team's own staff. Seventeen rules on
--    these tables compare the coach's school with the team's school. What keeps
--    the other team's coach out is that those rules look the team up in
--    golf_teams, where a coach only sees teams they are on. Nothing pinned
--    that, so this suite does: widening the golf_teams read rule fails here.
--
-- The suite acts as real users through request.jwt.claims. One school, two
-- teams: "other" is the women's head coach, who must get nothing of the men's
-- team. "head" and "assistant" are the men's staff, whose work must not change.
--
-- Changes are counted from the statement's own row count, since a refused
-- change and an invisible row both read as "nothing changed".
--
-- Plan: 7 reads + 6 changes + 6 adds refused, the same 19 kept, and 11 on the
-- team and the school = 49.

BEGIN;
\ir _helpers.sql

SELECT plan(49);

CREATE FUNCTION pg_temp.rows_changed(p_sql text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE FUNCTION pg_temp.rows_seen(p_sql text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  EXECUTE p_sql INTO n;
  RETURN n;
END $$;

CREATE FUNCTION pg_temp.act_as(p_user text) RETURNS void
LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000122302001', 'head@teamrecords.test',      'authenticated'),
    ('00000000-0000-0000-0000-000122302002', 'assistant@teamrecords.test', 'authenticated'),
    ('00000000-0000-0000-0000-000122302003', 'other@teamrecords.test',     'authenticated'),
    ('00000000-0000-0000-0000-000122302004', 'player@teamrecords.test',    'authenticated'),
    ('00000000-0000-0000-0000-000122302005', 'bbhead@teamrecords.test',    'authenticated'),
    ('00000000-0000-0000-0000-000122302006', 'bbhelper@teamrecords.test',  'authenticated'),
    ('00000000-0000-0000-0000-000122302007', 'bbnostaff@teamrecords.test', 'authenticated');

  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000122302101', 'Team Records School', 'college'),
    ('00000000-0000-0000-0000-000122302102', 'Second School', 'college');

  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000122302301', '00000000-0000-0000-0000-000122302001', '00000000-0000-0000-0000-000122302101'),
    ('00000000-0000-0000-0000-000122302302', '00000000-0000-0000-0000-000122302002', '00000000-0000-0000-0000-000122302101'),
    ('00000000-0000-0000-0000-000122302303', '00000000-0000-0000-0000-000122302003', '00000000-0000-0000-0000-000122302101');

  INSERT INTO public.golf_teams (id, name, join_code, organization_id, created_by, gender) VALUES
    ('00000000-0000-0000-0000-000122302201', 'Records Men',   'RECM0001', '00000000-0000-0000-0000-000122302101', '00000000-0000-0000-0000-000122302301', 'mens'),
    ('00000000-0000-0000-0000-000122302202', 'Records Women', 'RECW0001', '00000000-0000-0000-0000-000122302101', '00000000-0000-0000-0000-000122302303', 'womens'),
    ('00000000-0000-0000-0000-000122302203', 'Records Spare', 'RECO0001', '00000000-0000-0000-0000-000122302102', '00000000-0000-0000-0000-000122302301', 'mens');

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    ('00000000-0000-0000-0000-000122302201', '00000000-0000-0000-0000-000122302301', 'head_coach', true),
    ('00000000-0000-0000-0000-000122302201', '00000000-0000-0000-0000-000122302302', 'assistant_coach', false),
    ('00000000-0000-0000-0000-000122302203', '00000000-0000-0000-0000-000122302302', 'assistant_coach', false),
    ('00000000-0000-0000-0000-000122302202', '00000000-0000-0000-0000-000122302303', 'head_coach', true);

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-000122302401', '00000000-0000-0000-0000-000122302004', 'Pat', 'One');
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000122302201', '00000000-0000-0000-0000-000122302401', 'active');

  INSERT INTO public.golf_rounds (id, player_id, team_id, round_date) VALUES
    ('00000000-0000-0000-0000-000122302501', '00000000-0000-0000-0000-000122302401', '00000000-0000-0000-0000-000122302201', current_date);
  INSERT INTO public.golf_holes (id, round_id, hole_number, par) VALUES
    ('00000000-0000-0000-0000-000122302502', '00000000-0000-0000-0000-000122302501', 1, 4);
  INSERT INTO public.golf_shots (id, round_id, hole_id, hole_number, shot_number) VALUES
    ('00000000-0000-0000-0000-000122302503', '00000000-0000-0000-0000-000122302501', '00000000-0000-0000-0000-000122302502', 1, 1);

  INSERT INTO public.golf_tasks (id, team_id, title) VALUES
    ('00000000-0000-0000-0000-000122302601', '00000000-0000-0000-0000-000122302201', 'Pack the van');
  INSERT INTO public.golf_task_reminders (id, task_id, scheduled_for) VALUES
    ('00000000-0000-0000-0000-000122302602', '00000000-0000-0000-0000-000122302601', now());
  INSERT INTO public.golf_task_templates (id, team_id, title) VALUES
    ('00000000-0000-0000-0000-000122302603', '00000000-0000-0000-0000-000122302201', 'Travel day list');
  INSERT INTO public.golf_team_join_requests (id, team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-000122302604', '00000000-0000-0000-0000-000122302201', '00000000-0000-0000-0000-000122302401', 'pending');
  INSERT INTO public.golf_travel_itineraries (id, team_id, event_name) VALUES
    ('00000000-0000-0000-0000-000122302605', '00000000-0000-0000-0000-000122302201', 'Spring trip');
  INSERT INTO public.golf_travel_budgets (id, itinerary_id, category, budgeted_amount) VALUES
    ('00000000-0000-0000-0000-000122302606', '00000000-0000-0000-0000-000122302605', 'lodging', 100);
  INSERT INTO public.golf_travel_expenses (id, team_id, category, description, amount) VALUES
    ('00000000-0000-0000-0000-000122302607', '00000000-0000-0000-0000-000122302201', 'lodging', 'Rooms', 100);
  INSERT INTO public.golf_causal_relationships (id, player_id, cause, effect, relationship_type, mechanism) VALUES
    ('00000000-0000-0000-0000-000122302608', '00000000-0000-0000-0000-000122302401', 'a', 'b', 'direct', 'c');

  INSERT INTO public.golf_round_reviews (id, round_id, player_id) VALUES
    ('00000000-0000-0000-0000-000122302609', '00000000-0000-0000-0000-000122302501', '00000000-0000-0000-0000-000122302401');
  INSERT INTO public.golf_review_events (id, review_id, player_id, event_type) VALUES
    ('00000000-0000-0000-0000-000122302610', '00000000-0000-0000-0000-000122302609', '00000000-0000-0000-0000-000122302401', 'coach_viewed');

  -- Baseball keeps its own staff table and permissions; the school row is shared.
  INSERT INTO public.baseball_coaches (id, coach_type, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000122302701', 'college', '00000000-0000-0000-0000-000122302005', '00000000-0000-0000-0000-000122302101'),
    ('00000000-0000-0000-0000-000122302702', 'college', '00000000-0000-0000-0000-000122302006', '00000000-0000-0000-0000-000122302101'),
    ('00000000-0000-0000-0000-000122302703', 'college', '00000000-0000-0000-0000-000122302007', '00000000-0000-0000-0000-000122302101');
  INSERT INTO public.baseball_teams (id, name, team_type, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000122302801', 'Records Baseball', 'college', 'RECB0001', '00000000-0000-0000-0000-000122302101');
  INSERT INTO public.baseball_team_coach_staff (team_id, coach_id, is_head_coach, can_manage_settings, status) VALUES
    ('00000000-0000-0000-0000-000122302801', '00000000-0000-0000-0000-000122302701', true, true, 'active'),
    ('00000000-0000-0000-0000-000122302801', '00000000-0000-0000-0000-000122302702', false, false, 'active');
END $$;

-- The same reads, changes and adds are tried as "other" and as "assistant".
CREATE TEMP TABLE reads (ord int, label text, q text);
INSERT INTO reads VALUES
  (1, 'task reminders',        $$SELECT count(*)::int FROM public.golf_task_reminders WHERE id = '00000000-0000-0000-0000-000122302602'$$),
  (2, 'task templates',        $$SELECT count(*)::int FROM public.golf_task_templates WHERE id = '00000000-0000-0000-0000-000122302603'$$),
  (3, 'join requests',         $$SELECT count(*)::int FROM public.golf_team_join_requests WHERE id = '00000000-0000-0000-0000-000122302604'$$),
  (4, 'trip budgets',          $$SELECT count(*)::int FROM public.golf_travel_budgets WHERE id = '00000000-0000-0000-0000-000122302606'$$),
  (5, 'trip costs',            $$SELECT count(*)::int FROM public.golf_travel_expenses WHERE id = '00000000-0000-0000-0000-000122302607'$$),
  (6, 'player cause notes',    $$SELECT count(*)::int FROM public.golf_causal_relationships WHERE id = '00000000-0000-0000-0000-000122302608'$$),
  (7, 'round review activity', $$SELECT count(*)::int FROM public.golf_review_events WHERE id = '00000000-0000-0000-0000-000122302610'$$);

CREATE TEMP TABLE changes (ord int, label text, q text);
INSERT INTO changes VALUES
  (1, 'a task template',  $$UPDATE public.golf_task_templates SET title = 'x' WHERE id = '00000000-0000-0000-0000-000122302603'$$),
  (2, 'a join request',   $$UPDATE public.golf_team_join_requests SET updated_at = now() WHERE id = '00000000-0000-0000-0000-000122302604'$$),
  (3, 'a trip budget',    $$UPDATE public.golf_travel_budgets SET budgeted_amount = 1 WHERE id = '00000000-0000-0000-0000-000122302606'$$),
  (4, 'a trip cost',      $$UPDATE public.golf_travel_expenses SET amount = 1 WHERE id = '00000000-0000-0000-0000-000122302607'$$),
  (5, 'a hole score',     $$UPDATE public.golf_holes SET par = 5 WHERE id = '00000000-0000-0000-0000-000122302502'$$),
  (6, 'a shot',           $$UPDATE public.golf_shots SET shot_number = 2 WHERE id = '00000000-0000-0000-0000-000122302503'$$);

CREATE TEMP TABLE adds (ord int, label text, q text);
INSERT INTO adds VALUES
  (1, 'a task reminder',  $$INSERT INTO public.golf_task_reminders (task_id, scheduled_for) VALUES ('00000000-0000-0000-0000-000122302601', now() + interval '1 day')$$),
  (2, 'a task template',  $$INSERT INTO public.golf_task_templates (team_id, title) VALUES ('00000000-0000-0000-0000-000122302201', 'Another list')$$),
  (3, 'a trip budget',    $$INSERT INTO public.golf_travel_budgets (itinerary_id, category, budgeted_amount) VALUES ('00000000-0000-0000-0000-000122302605', 'meals', 5)$$),
  (4, 'a trip cost',      $$INSERT INTO public.golf_travel_expenses (team_id, category, description, amount) VALUES ('00000000-0000-0000-0000-000122302201', 'meals', 'Lunch', 5)$$),
  (5, 'a player pattern', $$INSERT INTO public.golf_patterns_v2 (player_id, pattern_type) VALUES ('00000000-0000-0000-0000-000122302401', 'conditional')$$),
  (6, 'a notice to a player', $$INSERT INTO public.golf_calendar_notifications (user_id, notification_type) VALUES ('00000000-0000-0000-0000-000122302004', 'event_updated')$$);

GRANT SELECT ON reads, changes, adds TO authenticated;

SET LOCAL role TO authenticated;

-- ---------------------------------------------------------------------------
-- The women's head coach gets nothing of the men's team.
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302003') \g /dev/null

SELECT is(pg_temp.rows_seen(q), 0, 'another team''s coach cannot read ' || label) FROM reads ORDER BY ord;
SELECT is(pg_temp.rows_changed(q), 0, 'another team''s coach cannot change ' || label) FROM changes ORDER BY ord;
SELECT throws_ok(q, '42501', NULL, 'another team''s coach cannot add ' || label) FROM adds ORDER BY ord;

-- ---------------------------------------------------------------------------
-- The men's assistant coach keeps every one of them.
-- ---------------------------------------------------------------------------
SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302002') \g /dev/null

SELECT is(pg_temp.rows_seen(q), 1, 'the team''s own assistant still reads ' || label) FROM reads ORDER BY ord;
SELECT is(pg_temp.rows_changed(q), 1, 'the team''s own assistant still changes ' || label) FROM changes ORDER BY ord;
SELECT lives_ok(q, 'the team''s own assistant still adds ' || label) FROM adds ORDER BY ord;

-- ---------------------------------------------------------------------------
-- Team name, join code, school name and deleting a team.
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.rows_changed($$UPDATE public.organizations SET name = 'x' WHERE id = '00000000-0000-0000-0000-000122302101'$$), 0,
  'an assistant cannot rename the school');
SELECT is(pg_temp.rows_changed($$UPDATE public.golf_teams SET name = 'x' WHERE id = '00000000-0000-0000-0000-000122302201'$$), 0,
  'an assistant cannot rename the team');
SELECT is(pg_temp.rows_changed($$UPDATE public.golf_teams SET join_code = 'RECX0001' WHERE id = '00000000-0000-0000-0000-000122302201'$$), 0,
  'an assistant cannot change the join code');
SELECT is(pg_temp.rows_changed($$DELETE FROM public.golf_teams WHERE id = '00000000-0000-0000-0000-000122302203'$$), 0,
  'an assistant cannot delete a team they are on');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302001') \g /dev/null
SELECT is(pg_temp.rows_changed($$UPDATE public.organizations SET name = 'Renamed by head' WHERE id = '00000000-0000-0000-0000-000122302101'$$), 1,
  'the head coach still renames the school');
SELECT is(pg_temp.rows_changed($$UPDATE public.golf_teams SET name = 'Men', join_code = 'RECM0002' WHERE id = '00000000-0000-0000-0000-000122302201'$$), 1,
  'the head coach still changes the team name and join code');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302003') \g /dev/null
SELECT is(pg_temp.rows_changed($$DELETE FROM public.golf_teams WHERE id = '00000000-0000-0000-0000-000122302202'$$), 0,
  'the head coach who made a team cannot delete it');
SELECT is((SELECT count(*)::int FROM public.golf_teams WHERE id = '00000000-0000-0000-0000-000122302202'), 1,
  'and still has it');

SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302005') \g /dev/null
SELECT is(pg_temp.rows_changed($$UPDATE public.organizations SET name = 'Renamed by baseball' WHERE id = '00000000-0000-0000-0000-000122302101'$$), 1,
  'the baseball head coach still changes the school');
SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302006') \g /dev/null
SELECT is(pg_temp.rows_changed($$UPDATE public.organizations SET name = 'x' WHERE id = '00000000-0000-0000-0000-000122302101'$$), 0,
  'baseball staff without the settings permission cannot change the school');
SELECT pg_temp.act_as('00000000-0000-0000-0000-000122302007') \g /dev/null
SELECT is(pg_temp.rows_changed($$UPDATE public.organizations SET name = 'x' WHERE id = '00000000-0000-0000-0000-000122302101'$$), 0,
  'a baseball coach on no team cannot change the school');

RESET role;
SELECT * FROM finish();
ROLLBACK;
