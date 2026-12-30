-- Contract for 20261223200000_golf_confirmed_squad_lock.sql (QUAL-C39).
-- Once a coach confirms a squad, the database refuses a signed-in change to who
-- is entered, the courses, the coach's picks, the rounds or the squad size until
-- the squad is reopened. Scores, confirming, reopening, an unchanged save and
-- deleting the qualifier, an account or a course go on as before.

BEGIN;

SELECT plan(37);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c3901', 'pgtap-c39-coach@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c3902', 'pgtap-c39-p1@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c3901', 'pgtap-c39-coach@helm.test', 'coach'),
    ('00000000-0000-0000-0000-0000000c3902', 'pgtap-c39-p1@helm.test', 'player')
  ON CONFLICT (id) DO UPDATE SET role = excluded.role;

  INSERT INTO public.golf_coaches (id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c39c1', '00000000-0000-0000-0000-0000000c3901');
  INSERT INTO public.golf_teams (id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000c39e1', 'pgTAP C39 Golf', 'PGC39TM');
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    ('00000000-0000-0000-0000-0000000c39e1', '00000000-0000-0000-0000-0000000c39c1', 'head_coach', true);

  -- p1 a place on score, p2 the coach's pick, p3 entered, p4 on the team only.
  INSERT INTO public.golf_players (id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c39a1', 'One', 'Pgtap'),
    ('00000000-0000-0000-0000-0000000c39a2', 'Two', 'Pgtap'),
    ('00000000-0000-0000-0000-0000000c39a3', 'Three', 'Pgtap'),
    ('00000000-0000-0000-0000-0000000c39a4', 'Four', 'Pgtap');
  INSERT INTO public.golf_team_members (team_id, player_id, status)
  SELECT '00000000-0000-0000-0000-0000000c39e1', p.id, 'active'
  FROM public.golf_players AS p WHERE p.last_name = 'Pgtap' AND p.id::text LIKE '%c39a_';

  INSERT INTO public.golf_courses (id, name) VALUES
    ('00000000-0000-0000-0000-0000000c39f1', 'pgTAP C39 one'),
    ('00000000-0000-0000-0000-0000000c39f2', 'pgTAP C39 two');
  INSERT INTO public.golf_qualifiers
    (id, team_id, name, start_date, num_rounds, selection_slots_total, selection_slots_coach_pick, selection_state, course_id, course_name)
  VALUES
    ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39e1', 'pgTAP confirmed', current_date, 2, 2, 1, 'selected', '00000000-0000-0000-0000-0000000c39f1', 'Home course'),
    ('00000000-0000-0000-0000-0000000c39d2', '00000000-0000-0000-0000-0000000c39e1', 'pgTAP open', current_date, 2, 2, 1, 'open', '00000000-0000-0000-0000-0000000c39f2', 'Home course');
  -- No signed-in user here: a server job or the demo may still write a
  -- confirmed qualifier whole.
  INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id, status)
  SELECT q.id, p.id, 'entered'
  FROM public.golf_qualifiers AS q CROSS JOIN public.golf_players AS p
  WHERE q.id::text LIKE '%c39d_' AND p.id::text SIMILAR TO '%c39a(1|2|3)';
  INSERT INTO public.golf_qualifier_round_courses (qualifier_id, round_number, course_name) VALUES
    ('00000000-0000-0000-0000-0000000c39d1', 1, 'First course'),
    ('00000000-0000-0000-0000-0000000c39d2', 1, 'First course');
  INSERT INTO public.golf_qualifier_selections (qualifier_id, player_id, selection_type, coach_reasoning) VALUES
    ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a1', 'top_score', NULL),
    ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a2', 'coach_pick', 'Form');
END $$;

SELECT is(
  (SELECT count(*)::int FROM pg_trigger WHERE tgfoid = 'helm_private.golf_confirmed_squad_lock()'::regprocedure),
  4, 'the lock sits on the four tables'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'helm_private.golf_confirmed_squad_lock()', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'helm_private.golf_confirmed_squad_lock()', 'EXECUTE'),
  'the lock can''t be called directly'
);
SELECT ok(
  (SELECT prosecdef AND proconfig::text LIKE '%search_path=%' FROM pg_proc
   WHERE oid = 'helm_private.golf_confirmed_squad_lock()'::regprocedure),
  'the lock runs as its owner with a fixed search_path'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000c3901', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000c3901","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

-- Confirmed: refused --------------------------------------------------------

SELECT throws_ok(
  $$INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id, status) VALUES ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a4', 'entered')$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: nobody new is entered'
);
SELECT throws_ok(
  $$DELETE FROM public.golf_qualifier_entries WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a3'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: nobody is taken out'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifier_entries SET status = 'withdrawn' WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a3'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: an entry''s status stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifier_entries SET qualifier_id = '00000000-0000-0000-0000-0000000c39d1', player_id = '00000000-0000-0000-0000-0000000c39a4' WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d2' AND player_id = '00000000-0000-0000-0000-0000000c39a3'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: an entry can''t be moved in from another qualifier'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_qualifier_round_courses (qualifier_id, round_number, course_name) VALUES ('00000000-0000-0000-0000-0000000c39d1', 2, 'Second course')$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: no course is added'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_qualifier_round_courses (qualifier_id, round_number, course_name) VALUES ('00000000-0000-0000-0000-0000000c39d1', 1, 'Other course') ON CONFLICT (qualifier_id, round_number) DO UPDATE SET course_name = excluded.course_name$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: a round''s course stays'
);
SELECT throws_ok(
  $$DELETE FROM public.golf_qualifier_round_courses WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: no course is taken away'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_qualifier_selections (qualifier_id, player_id, selection_type, coach_reasoning) VALUES ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a3', 'coach_pick', 'Late')$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: no pick is added'
);
SELECT throws_ok(
  $$DELETE FROM public.golf_qualifier_selections WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a2'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: no pick is taken away'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifier_selections SET selection_type = 'top_score' WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a2'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: a pick can''t become a place on score'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET selection_slots_total = 3 WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: the squad size stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET selection_slots_coach_pick = 0 WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: the number of picks stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET num_rounds = 3 WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: the number of rounds stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET course_name = 'Other course' WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: the qualifier''s own course stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET course_id = '00000000-0000-0000-0000-0000000c39f2' WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: the course it points at stays'
);
SELECT throws_ok(
  $$UPDATE public.golf_qualifiers SET course_id = NULL WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  '55000', 'The squad is confirmed. Reopen the squad first.', 'confirmed: its course can''t be cleared by hand'
);

-- Confirmed: goes on as before ----------------------------------------------

SELECT lives_ok(
  $$UPDATE public.golf_qualifiers SET name = 'pgTAP renamed', num_rounds = 2, course_name = 'Home course' WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  'confirmed: the name and dates can still be edited'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_qualifier_round_courses (qualifier_id, round_number, course_name) VALUES ('00000000-0000-0000-0000-0000000c39d1', 1, 'First course') ON CONFLICT (qualifier_id, round_number) DO UPDATE SET course_name = excluded.course_name, course_id = excluded.course_id, tee_id = excluded.tee_id$$,
  'confirmed: saving the same course again goes through'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id) VALUES ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a3') ON CONFLICT (qualifier_id, player_id) DO NOTHING$$,
  'confirmed: entering a player who is already in changes nothing and goes through'
);
SELECT lives_ok(
  $$UPDATE public.golf_qualifier_entries SET total_score = 144, total_to_par = 0, rounds_completed = 2, position = 1 WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a1'$$,
  'confirmed: scores and standings still update'
);
-- What the confirm itself does just after it sets the state.
SELECT lives_ok(
  $$INSERT INTO public.golf_qualifier_selections (qualifier_id, player_id, selection_type) VALUES ('00000000-0000-0000-0000-0000000c39d1', '00000000-0000-0000-0000-0000000c39a3', 'top_score')$$,
  'the confirm can still write a place on score'
);
SELECT lives_ok(
  $$DELETE FROM public.golf_qualifier_selections WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND selection_type = 'top_score' AND player_id = '00000000-0000-0000-0000-0000000c39a3'$$,
  'the confirm can still clear an old place on score'
);

-- Not confirmed, then confirmed, then reopened ------------------------------

SELECT lives_ok(
  $$INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id, status) VALUES ('00000000-0000-0000-0000-0000000c39d2', '00000000-0000-0000-0000-0000000c39a4', 'entered')$$,
  'open: a player can be entered'
);
SELECT lives_ok(
  $$UPDATE public.golf_qualifiers SET num_rounds = 3, selection_slots_total = 3 WHERE id = '00000000-0000-0000-0000-0000000c39d2'$$,
  'open: the size and rounds can change'
);
SELECT lives_ok(
  $$UPDATE public.golf_qualifiers SET selection_state = 'selected' WHERE id = '00000000-0000-0000-0000-0000000c39d2'$$,
  'a squad can be confirmed'
);
SELECT lives_ok(
  $$UPDATE public.golf_qualifiers SET selection_state = 'closed' WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  'a confirmed squad can be reopened'
);
SELECT lives_ok(
  $$UPDATE public.golf_qualifiers SET course_name = 'Other course' WHERE id = '00000000-0000-0000-0000-0000000c39d1'$$,
  'reopened: the qualifier''s own course can change'
);
SELECT lives_ok(
  $$DELETE FROM public.golf_qualifier_entries WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND player_id = '00000000-0000-0000-0000-0000000c39a3'$$,
  'reopened: a player can be taken out'
);
SELECT lives_ok(
  $$DELETE FROM public.golf_qualifier_selections WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d1' AND selection_type = 'coach_pick'$$,
  'reopened: a pick can be taken away'
);

-- Deleting takes the rows with it -------------------------------------------

RESET ROLE;
SELECT lives_ok(
  $$DELETE FROM public.golf_players WHERE id = '00000000-0000-0000-0000-0000000c39a4'$$,
  'a player''s own row can go while their squad is confirmed'
);
SELECT lives_ok(
  $$DELETE FROM public.golf_courses WHERE id = '00000000-0000-0000-0000-0000000c39f2'$$,
  'a course can go while a confirmed qualifier points at it'
);
SELECT is(
  (SELECT course_name || coalesce(course_id::text, '') FROM public.golf_qualifiers WHERE id = '00000000-0000-0000-0000-0000000c39d2'),
  'Home course', 'and the qualifier keeps its course by name'
);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$DELETE FROM public.golf_qualifiers WHERE id = '00000000-0000-0000-0000-0000000c39d2'$$,
  'a coach can delete a confirmed qualifier'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_qualifier_entries WHERE qualifier_id = '00000000-0000-0000-0000-0000000c39d2'),
  0, 'its entries went with it'
);

SELECT * FROM finish();
ROLLBACK;
