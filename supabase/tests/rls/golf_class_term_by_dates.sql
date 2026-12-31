-- pgTAP contract for 20261230230500_golf_class_term_by_dates.sql: which of a
-- team's saved terms a class is in, when the coach named the term freely.
-- The rule is teamTermFor in src/lib/golf/class-calendar.ts.
--
-- One team's terms cannot overlap (a trigger refuses it), so two can only share
-- a season one after the other.
--
-- Plan arithmetic: 1 grant + 4 name + 7 dates + 2 blank + 2 coach read = 16.

BEGIN;
\ir _helpers.sql

SELECT plan(18);

CREATE FUNCTION public.tbd_id(k text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT md5('term-by-dates:' || k)::uuid $$;

-- Is a class of this semester in the named term?
CREATE FUNCTION public.tbd_in(p_sem text, k text, p_created timestamptz DEFAULT '2026-01-01')
RETURNS boolean LANGUAGE sql AS $$
  SELECT public.golf_class_in_term(p_sem, p_created, t)
  FROM public.golf_team_terms t WHERE t.id = public.tbd_id(k)
$$;

INSERT INTO public.golf_teams (id, name, join_code) VALUES
  (public.tbd_id('renamed'), 'Renamed Team', 'TBDATE01'),
  (public.tbd_id('named'),   'Named Team',   'TBDATE02'),
  (public.tbd_id('split'),   'Split Team',   'TBDATE03');

INSERT INTO public.golf_team_terms
  (id, team_id, label, classes_start, classes_end, exams_end, time_zone) VALUES
  (public.tbd_id('autumn'), public.tbd_id('renamed'), 'Autumn semester', '2026-08-24', '2026-12-11', '2026-12-18', 'America/New_York'),
  (public.tbd_id('new year'), public.tbd_id('renamed'), 'Second semester', '2027-01-11', '2027-04-30', '2027-05-07', 'America/New_York'),
  (public.tbd_id('fall'), public.tbd_id('named'), 'Fall  2026', '2026-08-24', '2026-09-30', '2026-09-30', 'America/New_York'),
  (public.tbd_id('rest'), public.tbd_id('named'), 'Rest of fall', '2026-10-05', '2026-12-11', '2026-12-18', 'America/New_York'),
  (public.tbd_id('first half'), public.tbd_id('split'), 'Block one', '2026-08-24', '2026-10-09', '2026-10-09', 'America/New_York'),
  (public.tbd_id('second half'), public.tbd_id('split'), 'Block two', '2026-10-19', '2026-12-11', '2026-12-18', 'America/New_York');

SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_class_in_term(text, timestamptz, public.golf_team_terms)', 'execute'),
  'someone signed out cannot call it'
);

-- The name decides first ------------------------------------------------------
SELECT ok(public.tbd_in('Fall 2026', 'fall'), 'the term with the class''s name, whatever its spacing');
SELECT ok(public.tbd_in(' fall 2026 ', 'fall'), 'and whatever its case');
SELECT ok(NOT public.tbd_in('Fall 2026', 'rest'),
  'the term covering more of the season is not it while another has the name');
SELECT ok(public.tbd_in('Autumn semester', 'autumn'), 'a class that carries the coach''s own name');

-- Then the dates --------------------------------------------------------------
SELECT ok(public.tbd_in('Fall 2026', 'autumn'), 'a renamed term holds the season it covers');
SELECT ok(public.tbd_in('Spring 2027', 'new year'), 'a term that starts before the usual window still counts');
SELECT ok(NOT public.tbd_in('Fall 2026', 'new year'), 'and holds no other season');
SELECT ok(NOT public.tbd_in('Fall 2025', 'autumn'), 'nor the same season of another year');
SELECT ok(NOT public.tbd_in('Trimester A', 'autumn'), 'a name with no season in it is in no term');
SELECT ok(public.tbd_in('Fall 2026', 'second half'), 'of two terms in one season, the one sharing the most days');
SELECT ok(NOT public.tbd_in('Fall 2026', 'first half'), 'and only that one');

-- A player writes their own term, so no text in it may fail the team's read.
SELECT ok(NOT public.tbd_in('Fall ٢٠٢٦', 'autumn'), 'a year in other digits is in no term, and is no error');
SELECT ok(NOT public.tbd_in('Fall 0000', 'autumn'), 'nor is a year no calendar has');

-- A class with no term keeps its own rule -------------------------------------
SELECT ok(public.tbd_in(NULL, 'autumn', '2026-08-14'), 'no term, added near the start: in it');
SELECT ok(NOT public.tbd_in('  ', 'autumn', '2026-06-01'), 'no term, added long before: not in it');

-- What the coach sees ---------------------------------------------------------
INSERT INTO auth.users (id, email, role)
VALUES (public.tbd_id('user'), 'p1@termdates.test', 'authenticated');
INSERT INTO public.golf_players (id, user_id, first_name, last_name)
VALUES (public.tbd_id('player'), public.tbd_id('user'), 'Pat', 'Test');
INSERT INTO public.golf_team_members (team_id, player_id, status)
VALUES (public.tbd_id('renamed'), public.tbd_id('player'), 'active');
INSERT INTO public.golf_player_classes
  (player_id, class_name, days, start_time, end_time, semester)
VALUES (public.tbd_id('player'), 'STAT 201 - Probability', '{M,W,F}', '09:30', '10:45', 'Fall 2026');

SELECT is(
  (SELECT count(*)::int FROM public.golf_class_blocks_internal(
    public.tbd_id('renamed'), '2026-09-14', public.tbd_id('player'))),
  1,
  'a Monday in the renamed term has the player''s class'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_class_blocks_internal(
    public.tbd_id('renamed'), '2027-01-18', public.tbd_id('player'))),
  0,
  'and a Monday in the next term does not'
);

SELECT * FROM finish();
ROLLBACK;
