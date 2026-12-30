-- pgTAP contract for 20261223170000_golf_round_corrections.sql
-- (Rounds: correcting one hole of a posted round).
--
-- A practice correction changes the score and marks the round. An event
-- correction leaves the score alone until a coach says yes. Each refusal is
-- paired with the permission it must not take away.

BEGIN;
\ir _helpers.sql

SELECT plan(87);

-- Test helpers (rolled back with the transaction).
-- One round: a par 4 on hole 7 made in 4, and a par 3 on hole 12 made in 3.
CREATE FUNCTION public.grc_seed_round(p_round uuid, p_player uuid, p_team uuid, p_type text, p_qualifier uuid)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  v_seven uuid := gen_random_uuid();
  v_twelve uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.golf_rounds (id, player_id, team_id, round_date, status, round_type, qualifier_id, course_name, holes_played)
  VALUES (p_round, p_player, p_team, CURRENT_DATE, 'in_progress', p_type, p_qualifier, 'Pine Hollow', 2);
  INSERT INTO public.golf_holes (id, round_id, hole_number, par, yardage, score, putts, penalty_strokes, fairway_hit)
  VALUES (v_seven, p_round, 7, 4, 400, 4, 2, 0, true), (v_twelve, p_round, 12, 3, 160, 3, 2, 0, null);
  INSERT INTO public.golf_shots (
    round_id, hole_id, hole_number, shot_number, shot_type, club_type, lie_before, lie_after,
    distance_to_hole_before, distance_unit_before, result, distance_to_hole_after, distance_unit_after,
    putt_distance_feet, putt_made, is_penalty
  ) VALUES
    (p_round, v_seven, 7, 1, 'tee', 'driver', 'tee', 'fairway', 400, 'yards', 'fairway', 150, 'yards', null, null, false),
    (p_round, v_seven, 7, 2, 'approach', 'non_driver', 'fairway', 'green', 150, 'yards', 'green', 20, 'feet', null, null, false),
    (p_round, v_seven, 7, 3, 'putting', 'putter', 'green', 'green', 20, 'feet', 'green', 2, 'feet', 20, false, false),
    (p_round, v_seven, 7, 4, 'putting', 'putter', 'green', 'green', 2, 'feet', 'hole', 0, 'feet', 2, true, false),
    (p_round, v_twelve, 12, 1, 'approach', 'non_driver', 'tee', 'green', 160, 'yards', 'green', 15, 'feet', null, null, false),
    (p_round, v_twelve, 12, 2, 'putting', 'putter', 'green', 'green', 15, 'feet', 'green', 1, 'feet', 15, false, false),
    (p_round, v_twelve, 12, 3, 'putting', 'putter', 'green', 'green', 1, 'feet', 'hole', 0, 'feet', 1, true, false);
  INSERT INTO public.putt_details (shot_id, miss_tags, break_direction, distance_feet, made)
  SELECT s.id, ARRAY['low'], 'left_to_right', 20, false FROM public.golf_shots AS s
  WHERE s.round_id = p_round AND s.hole_number = 7 AND s.shot_number = 3;
  UPDATE public.golf_shots AS s SET notes = n.words
  FROM (VALUES (1, 'Aimed left'), (2, 'Held it up'), (4, 'Read it firm')) AS n (shot, words)
  WHERE s.round_id = p_round AND s.hole_number = 7 AND s.shot_number = n.shot;
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  UPDATE public.golf_rounds SET status = 'completed' WHERE id = p_round;
  PERFORM public.recompute_golf_round_totals(p_round);
  PERFORM set_config('helm.golf_lifecycle_write', '', true);
END $f$;

-- Hole 7 with a water penalty after the tee shot: five strokes, two putts.
CREATE FUNCTION public.grc_after() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $f$
  SELECT jsonb_build_object(
    'hole', '{"hole_number":7,"par":4,"yardage":400,"score":5,"putts":2,"fairway_hit":false,"gir":false,"penalty_strokes":1,"up_and_down":null,"sand_save":null}'::jsonb,
    'shots', '[
      {"shot_number":1,"shot_type":"tee","club_type":"driver","lie_before":"tee","lie_after":"penalty","distance_to_hole_before":400,"distance_unit_before":"yards","result":"penalty","distance_to_hole_after":150,"distance_unit_after":"yards","is_penalty":false},
      {"shot_number":2,"shot_type":"penalty","club_type":null,"lie_before":"penalty","lie_after":"rough","distance_to_hole_before":150,"distance_unit_before":"yards","result":"penalty","distance_to_hole_after":150,"distance_unit_after":"yards","is_penalty":true,"penalty_type":"water"},
      {"shot_number":3,"shot_type":"approach","club_type":"non_driver","lie_before":"rough","lie_after":"green","distance_to_hole_before":150,"distance_unit_before":"yards","result":"green","distance_to_hole_after":20,"distance_unit_after":"feet","is_penalty":false},
      {"shot_number":4,"shot_type":"putting","club_type":"putter","lie_before":"green","lie_after":"green","distance_to_hole_before":20,"distance_unit_before":"feet","result":"green","distance_to_hole_after":2,"distance_unit_after":"feet","putt_distance_feet":20,"putt_made":false,"is_penalty":false},
      {"shot_number":5,"shot_type":"putting","club_type":"putter","lie_before":"green","lie_after":"green","distance_to_hole_before":2,"distance_unit_before":"feet","result":"hole","distance_to_hole_after":0,"distance_unit_after":"feet","putt_distance_feet":2,"putt_made":true,"is_penalty":false}
    ]'::jsonb,
    'putt_details', '[{"hole_number":7,"shot_number":4,"miss_tags":["low"],"break_direction":"left_to_right","estimated_break_inches":14,"distance_feet":20,"made":false}]'::jsonb,
    'approach_details', '[]'::jsonb
  )
$f$;

-- The same hole with the tee shot lost: the stroke that was lost and its penalty go in ahead of it.
CREATE FUNCTION public.grc_lost_ball() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $f$
  SELECT jsonb_set(jsonb_set(jsonb_set(public.grc_after(), '{hole,score}', '6'), '{putt_details,0,shot_number}', '5'), '{shots}', '[
    {"shot_number":1,"shot_type":"tee","club_type":"driver","lie_before":"tee","distance_to_hole_before":400,"distance_unit_before":"yards","result":"other","distance_to_hole_after":400,"distance_unit_after":"yards","is_penalty":false},
    {"shot_number":2,"shot_type":"penalty","lie_before":"tee","distance_to_hole_before":400,"distance_unit_before":"yards","result":"penalty","distance_to_hole_after":400,"distance_unit_after":"yards","is_penalty":true,"penalty_type":"lost"},
    {"shot_number":3,"shot_type":"tee","club_type":"driver","lie_before":"tee","lie_after":"fairway","distance_to_hole_before":400,"distance_unit_before":"yards","result":"fairway","distance_to_hole_after":150,"distance_unit_after":"yards","is_penalty":false},
    {"shot_number":4,"shot_type":"approach","club_type":"non_driver","lie_before":"fairway","lie_after":"green","distance_to_hole_before":150,"distance_unit_before":"yards","result":"green","distance_to_hole_after":20,"distance_unit_after":"feet","is_penalty":false},
    {"shot_number":5,"shot_type":"putting","club_type":"putter","lie_before":"green","lie_after":"green","distance_to_hole_before":20,"distance_unit_before":"feet","result":"green","distance_to_hole_after":2,"distance_unit_after":"feet","putt_distance_feet":20,"putt_made":false,"is_penalty":false},
    {"shot_number":6,"shot_type":"putting","club_type":"putter","lie_before":"green","lie_after":"green","distance_to_hole_before":2,"distance_unit_before":"feet","result":"hole","distance_to_hole_after":0,"distance_unit_after":"feet","putt_distance_feet":2,"putt_made":true,"is_penalty":false}
  ]')
$f$;

-- The same hole holed from the fairway: two shots, so the putts are gone.
CREATE FUNCTION public.grc_holed_out() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $f$
  SELECT jsonb_set(jsonb_set(jsonb_set(public.grc_after(), '{hole,score}', '2'), '{putt_details}', '[]'), '{shots}', '[
    {"shot_number":1,"shot_type":"tee","club_type":"driver","lie_before":"tee","lie_after":"fairway","distance_to_hole_before":400,"distance_unit_before":"yards","result":"fairway","distance_to_hole_after":150,"distance_unit_after":"yards","is_penalty":false},
    {"shot_number":2,"shot_type":"approach","club_type":"non_driver","lie_before":"fairway","lie_after":"green","distance_to_hole_before":150,"distance_unit_before":"yards","result":"hole","distance_to_hole_after":0,"distance_unit_after":"feet","is_penalty":false}
  ]')
$f$;

-- The words on hole 7's shots, by shot.
CREATE FUNCTION public.grc_words(p_round uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT jsonb_object_agg(s.shot_number, s.notes) FROM public.golf_shots AS s
  WHERE s.round_id = p_round AND s.hole_number = 7 AND s.notes IS NOT NULL
$f$;

-- What a player who opens a hole now is shown: its shot rows and how many corrections it has.
CREATE FUNCTION public.grc_shown(p_round uuid, p_hole integer, OUT shots uuid[], OUT corrections integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT
    (SELECT array_agg(s.id ORDER BY s.shot_number) FROM public.golf_shots AS s WHERE s.round_id = p_round AND s.hole_number = p_hole),
    (SELECT count(*)::integer FROM public.golf_round_corrections AS c WHERE c.round_id = p_round AND c.hole_number = p_hole)
$f$;

-- A request from a screen opened on the hole as it stands.
CREATE FUNCTION public.grc_send(p_round uuid, p_hole integer, p_after jsonb) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT public.request_golf_round_correction(p_round, p_hole, p_after, g.shots, g.corrections)
  FROM public.grc_shown(p_round, p_hole) AS g
$f$;

CREATE FUNCTION public.grc_ask(p_round uuid) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT public.grc_send(p_round, 7, public.grc_after())
$f$;

-- Count a round in a tournament round, as the player does from the round they are on, or as the coach does.
CREATE FUNCTION public.grc_link(p_event uuid, p_round uuid, p_source text) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.golf_tournament_player_rounds (round_event_id, team_id, player_id, round_id, link_source)
  VALUES (p_event, '00000000-0000-0000-0000-0000000c1821', '00000000-0000-0000-0000-0000000c1831', p_round, p_source)
$f$;

CREATE FUNCTION public.grc_waiting(p_round uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT c.id FROM public.golf_round_corrections AS c WHERE c.round_id = p_round AND c.status = 'waiting'
$f$;

-- True when a statement raises or touches no row.
CREATE FUNCTION public.grc_blocked(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $f$
DECLARE n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 0;
EXCEPTION WHEN OTHERS THEN
  RETURN true;
END $f$;

-- Seed. Ids use the 0000...0c18xx range.
--   coach A 01 and player 03 on team A (21); coach B 02 on team B (22);
--   player 04 on team A
--   rounds: 41 practice, 44 practice with holes missing, 42 and 46 tournament, 43 tournament outside a team
--   and with no team on the round itself: 47 in team A's qualifier (61), 48 practice linked by the coach to team A's
--   tournament round (81), 49, 4c and 4d practice. 4a and 4b are practice rounds of team A.
--   4e and 4f are practice rounds from before every shot was kept: hole 7 of 4e was posted as a 6 and has four shots, and
--   hole 7 of 4f as a 5, with a penalty that has no shot of its own. 62 is team B's qualifier.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-0000000c1801', 'coacha@grc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1802', 'coachb@grc.test', 'authenticated'),
    ('00000000-0000-0000-0000-0000000c1803', 'p1@grc.test',     'authenticated'),
    ('00000000-0000-0000-0000-0000000c1804', 'p2@grc.test',     'authenticated')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_teams (id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000c1821', 'Corrections Team A', 'GRCTMA01'),
    ('00000000-0000-0000-0000-0000000c1822', 'Corrections Team B', 'GRCTMB01')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_coaches (id, user_id) VALUES
    ('00000000-0000-0000-0000-0000000c1811', '00000000-0000-0000-0000-0000000c1801'),
    ('00000000-0000-0000-0000-0000000c1812', '00000000-0000-0000-0000-0000000c1802')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-0000000c1821', '00000000-0000-0000-0000-0000000c1811'),
    ('00000000-0000-0000-0000-0000000c1822', '00000000-0000-0000-0000-0000000c1812')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    ('00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1803', 'Pat', 'One'),
    ('00000000-0000-0000-0000-0000000c1832', '00000000-0000-0000-0000-0000000c1804', 'Pat', 'Two')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000c1821', '00000000-0000-0000-0000-0000000c1831', 'active'),
    ('00000000-0000-0000-0000-0000000c1821', '00000000-0000-0000-0000-0000000c1832', 'active')
  ON CONFLICT DO NOTHING;

  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1841', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1842', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'tournament', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1843', '00000000-0000-0000-0000-0000000c1831', NULL, 'tournament', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1844', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'practice', NULL);
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  UPDATE public.golf_rounds SET holes_played = 18 WHERE id = '00000000-0000-0000-0000-0000000c1844';
  PERFORM set_config('helm.golf_lifecycle_write', '', true);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1846', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'tournament', NULL);

  INSERT INTO public.golf_qualifiers (id, team_id, name, start_date, num_rounds) VALUES
    ('00000000-0000-0000-0000-0000000c1861', '00000000-0000-0000-0000-0000000c1821', 'Fall qualifier', CURRENT_DATE, 4),
    ('00000000-0000-0000-0000-0000000c1862', '00000000-0000-0000-0000-0000000c1822', 'Other qualifier', CURRENT_DATE, 4);
  INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id) VALUES
    ('00000000-0000-0000-0000-0000000c1861', '00000000-0000-0000-0000-0000000c1831');
  INSERT INTO public.golf_tournaments (id, team_id, name, start_date, end_date) VALUES
    ('00000000-0000-0000-0000-0000000c1871', '00000000-0000-0000-0000-0000000c1821', 'Fall Classic', CURRENT_DATE, CURRENT_DATE);
  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time) VALUES
    ('00000000-0000-0000-0000-0000000c1881', '00000000-0000-0000-0000-0000000c1821', 'Round 1', 'tournament', now()),
    ('00000000-0000-0000-0000-0000000c1882', '00000000-0000-0000-0000-0000000c1821', 'Round 2', 'tournament', now()),
    ('00000000-0000-0000-0000-0000000c1883', '00000000-0000-0000-0000-0000000c1821', 'Round 3', 'tournament', now());
  INSERT INTO public.golf_tournament_rounds (round_event_id, tournament_id, team_id, round_number) VALUES
    ('00000000-0000-0000-0000-0000000c1881', '00000000-0000-0000-0000-0000000c1871', '00000000-0000-0000-0000-0000000c1821', 1),
    ('00000000-0000-0000-0000-0000000c1882', '00000000-0000-0000-0000-0000000c1871', '00000000-0000-0000-0000-0000000c1821', 2),
    ('00000000-0000-0000-0000-0000000c1883', '00000000-0000-0000-0000-0000000c1871', '00000000-0000-0000-0000-0000000c1821', 3);
  INSERT INTO public.golf_tournament_round_lineups (round_event_id, team_id, player_id, role)
  SELECT r.round_event_id, r.team_id, '00000000-0000-0000-0000-0000000c1831', 'individual'
  FROM public.golf_tournament_rounds AS r WHERE r.tournament_id = '00000000-0000-0000-0000-0000000c1871';
  UPDATE public.golf_tournaments SET lineup_published_at = now() - interval '1 hour'
  WHERE id = '00000000-0000-0000-0000-0000000c1871';

  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1847', '00000000-0000-0000-0000-0000000c1831', NULL, 'qualifier', '00000000-0000-0000-0000-0000000c1861');
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1848', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c1849', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184a', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184b', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1821', 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184c', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184d', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184e', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM public.grc_seed_round('00000000-0000-0000-0000-0000000c184f', '00000000-0000-0000-0000-0000000c1831', NULL, 'practice', NULL);
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  UPDATE public.golf_holes SET score = 6 WHERE round_id = '00000000-0000-0000-0000-0000000c184e' AND hole_number = 7;
  UPDATE public.golf_holes SET score = 5 WHERE round_id = '00000000-0000-0000-0000-0000000c184f' AND hole_number = 7;
  UPDATE public.golf_shots SET result = 'penalty'
  WHERE round_id = '00000000-0000-0000-0000-0000000c184f' AND hole_number = 7 AND shot_number = 1;
  PERFORM public.recompute_golf_round_totals('00000000-0000-0000-0000-0000000c184e');
  PERFORM public.recompute_golf_round_totals('00000000-0000-0000-0000-0000000c184f');
  PERFORM set_config('helm.golf_lifecycle_write', '', true);
  INSERT INTO public.golf_tournament_player_rounds (round_event_id, team_id, player_id, round_id, link_source) VALUES
    ('00000000-0000-0000-0000-0000000c1881', '00000000-0000-0000-0000-0000000c1821', '00000000-0000-0000-0000-0000000c1831', '00000000-0000-0000-0000-0000000c1848', 'coach');
END $$;

-- Structural
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_round_corrections'::regclass),
  'corrections have row level security on'
);
SELECT ok(NOT has_table_privilege('anon', 'public.golf_round_corrections', 'select'), 'anon cannot read corrections');
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.golf_round_corrections', 'insert')
  AND NOT has_table_privilege('authenticated', 'public.golf_round_corrections', 'update')
  AND NOT has_table_privilege('authenticated', 'public.golf_round_corrections', 'delete'),
  'a signed-in user writes corrections only through the functions'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.request_golf_round_correction(uuid, integer, jsonb, uuid[], integer)', 'execute')
  AND NOT has_function_privilege('anon', 'public.decide_golf_round_correction(uuid, boolean)', 'execute'),
  'anon can call neither function'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'helm_private.apply_golf_round_correction(uuid, integer, jsonb)', 'execute'),
  'a signed-in user cannot call the part that writes'
);
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1841'), 7,
  'the practice round starts at 7'
);

SET LOCAL role authenticated;

-- A teammate, and the round's own coach, cannot ask for the player
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1804", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1841') ->> 'reason', 'not_yours', 'a teammate cannot correct the round');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1841') ->> 'reason', 'not_yours', 'nor can a coach ask in the player''s name');

-- The player, on a practice round
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c1841', 7, jsonb_set(public.grc_after(), '{hole,score}', '4')) ->> 'reason',
  'not_whole', 'a score that is not the number of shots is refused'
);
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c1841', 7, jsonb_set(public.grc_after(), '{shots,4,result}', '"green"')) ->> 'reason',
  'not_whole', 'a hole that never goes in is refused'
);
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c1841', 12, public.grc_after()) ->> 'reason',
  'not_whole', 'one hole''s shots cannot be sent for another'
);
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c1841', 9, public.grc_after()) ->> 'reason',
  'no_shots', 'a hole with no shots has nothing to correct'
);
SELECT is(
  public.grc_ask('00000000-0000-0000-0000-0000000c1844') ->> 'reason',
  'card_not_whole', 'a card missing holes is left alone, because its total could not follow'
);
-- What a second device shows that opens the hole now and keeps it open.
SELECT set_config('grc.old_shots', (public.grc_shown('00000000-0000-0000-0000-0000000c1841', 7)).shots::text, true);
SELECT is(
  public.request_golf_round_correction('00000000-0000-0000-0000-0000000c1841', 7, public.grc_after(), NULL, NULL) ->> 'reason',
  'hole_changed', 'a request that does not say what it was opened on is refused'
);
SELECT is(
  public.grc_ask('00000000-0000-0000-0000-0000000c1841') - 'correction_id',
  '{"result":"applied","score_before":4,"score_after":5}'::jsonb,
  'a practice correction is made at once'
);
SELECT is(
  (SELECT (score, putts, penalty_strokes, fairway_hit, gir)::text FROM public.golf_holes WHERE round_id = '00000000-0000-0000-0000-0000000c1841' AND hole_number = 7),
  '(5,2,1,f,f)', 'the hole reads 5, with two putts, one penalty and no green in regulation'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_shots WHERE round_id = '00000000-0000-0000-0000-0000000c1841' AND hole_number = 7), 5,
  'the hole has five shots'
);
SELECT is(
  (SELECT d.miss_tags FROM public.putt_details AS d INNER JOIN public.golf_shots AS s ON s.id = d.shot_id
   WHERE s.round_id = '00000000-0000-0000-0000-0000000c1841' AND s.hole_number = 7), ARRAY['low'],
  'a putt keeps how it missed'
);
SELECT is(
  (SELECT d.estimated_break_inches FROM public.putt_details AS d INNER JOIN public.golf_shots AS s ON s.id = d.shot_id
   WHERE s.round_id = '00000000-0000-0000-0000-0000000c1841' AND s.hole_number = 7), 14,
  'and how far it was judged to break'
);
SELECT is(
  public.request_golf_round_correction(
    '00000000-0000-0000-0000-0000000c1841', 7, public.grc_lost_ball(), current_setting('grc.old_shots')::uuid[],
    (public.grc_shown('00000000-0000-0000-0000-0000000c1841', 7)).corrections
  ) ->> 'reason',
  'hole_changed', 'a screen that still shows the old shots cannot undo the correction'
);
SELECT is(
  public.grc_words('00000000-0000-0000-0000-0000000c1841'),
  '{"1":"Aimed left","3":"Held it up","5":"Read it firm"}'::jsonb,
  'and every shot keeps the words written on it, past the penalty that moved it'
);
SELECT is(
  (SELECT (total_score, front_nine, back_nine, total_putts, total_penalties, status)::text FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1841'),
  '(8,5,3,4,1,completed)', 'the round''s totals follow and it stays finished'
);
SELECT is(
  (SELECT (status, score_before, score_after, hole_number)::text FROM public.golf_round_corrections WHERE round_id = '00000000-0000-0000-0000-0000000c1841'),
  '(applied,4,5,7)', 'the round is marked with what changed'
);
SELECT is(
  (SELECT jsonb_array_length(before -> 'shots') FROM public.golf_round_corrections WHERE round_id = '00000000-0000-0000-0000-0000000c1841'), 4,
  'and keeps the hole as it was'
);

-- Words stay with their own shot when a stroke goes in ahead of it, and outlast a shot that is taken off
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c184c', 7, public.grc_lost_ball()) ->> 'result',
  'applied', 'a lost ball is put on the hole'
);
SELECT is(
  public.grc_words('00000000-0000-0000-0000-0000000c184c'),
  '{"3":"Aimed left","4":"Held it up","6":"Read it firm"}'::jsonb,
  'a lost ball moves the words with the shots they were written on'
);
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c184d', 7, public.grc_holed_out()) ->> 'result',
  'applied', 'two putts that were never hit come off the hole'
);
SELECT is(
  public.grc_words('00000000-0000-0000-0000-0000000c184d'),
  jsonb_build_object('1', 'Aimed left', '2', E'Held it up\nRead it firm'),
  'the words of a shot that is no longer there go to the last shot of the hole'
);

-- That round cannot then be counted in an event by the player
SELECT throws_ok(
  $$SELECT public.reclassify_golf_round('00000000-0000-0000-0000-0000000c1841', 'tournament', NULL, NULL)$$,
  'P0001', 'corrected_round', 'the player cannot turn a round they corrected into an event round'
);

-- The old way in stays shut
SELECT ok(
  public.grc_blocked($$UPDATE public.golf_shots SET result = 'sand' WHERE round_id = '00000000-0000-0000-0000-0000000c1841' AND shot_number = 1$$),
  'a posted round''s shots still cannot be changed directly'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_round_corrections (round_id, player_id, hole_number, status, before, after, score_before, score_after)
    VALUES ('00000000-0000-0000-0000-0000000c1841', '00000000-0000-0000-0000-0000000c1831', 7, 'applied', '{}', '{}', 4, 3)$$,
  '42501', NULL, 'nor can a mark be written by hand'
);

-- An event round of the team waits
SELECT is(
  public.grc_ask('00000000-0000-0000-0000-0000000c1842') - 'correction_id',
  '{"result":"waiting","score_before":4,"score_after":5}'::jsonb,
  'an event correction waits for a coach'
);
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1842'), 7,
  'and the score has not moved'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_shots WHERE round_id = '00000000-0000-0000-0000-0000000c1842' AND hole_number = 7), 4,
  'nor have the shots'
);
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1842'), true) ->> 'reason',
  'not_yours', 'the player cannot say yes to their own request'
);
-- A second device that opened the hole before the request: its older hole must not replace the one that waits.
SELECT is(
  public.request_golf_round_correction(
    '00000000-0000-0000-0000-0000000c1842', 7, public.grc_lost_ball(),
    (public.grc_shown('00000000-0000-0000-0000-0000000c1842', 7)).shots, 0
  ) ->> 'reason',
  'hole_changed', 'a screen opened before the request cannot replace it'
);
SELECT is(
  (SELECT array_agg(status) FROM public.golf_round_corrections WHERE round_id = '00000000-0000-0000-0000-0000000c1842'),
  ARRAY['waiting'], 'and the request still waits'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1842') ->> 'result', 'waiting', 'the player can ask again');
SELECT is(
  (SELECT array_agg(status ORDER BY status) FROM public.golf_round_corrections WHERE round_id = '00000000-0000-0000-0000-0000000c1842'),
  ARRAY['waiting', 'withdrawn'], 'which replaces the first request'
);

-- Everyone else
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1804", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_corrections), 0, 'a teammate does not see corrections');
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1842'), false) ->> 'reason',
  'not_yours', 'and cannot answer one'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1802", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_corrections), 0, 'another team''s coach does not see corrections');
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1842'), true) ->> 'reason',
  'not_yours', 'and cannot answer one'
);

-- The team's coach
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_corrections), 3, 'the team''s coach sees them');
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1842'), NULL) ->> 'reason',
  'not_yours', 'an answer that is neither yes nor no is refused'
);
SELECT set_config('grc.asked', public.grc_waiting('00000000-0000-0000-0000-0000000c1842')::text, true);
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.asked')::uuid, true) ->> 'result',
  'applied', 'the coach says yes'
);
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1842'), 8,
  'and only then does the score move'
);
SELECT is(
  (SELECT decided_by FROM public.golf_round_corrections WHERE id = current_setting('grc.asked')::uuid),
  '00000000-0000-0000-0000-0000000c1801'::uuid, 'the mark says which coach'
);
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.asked')::uuid, false) ->> 'reason',
  'already_decided', 'an answered request cannot be answered again'
);

-- A coach's no, and a player taking a request back
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1846') ->> 'result', 'waiting', 'the player asks about another event round');
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1846'), false) ->> 'result',
  'withdrawn', 'and takes it back'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1846') ->> 'result', 'waiting', 'then asks once more');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1846'), false) ->> 'result',
  'declined', 'the coach says no'
);
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1846'), 7,
  'and the score stays'
);

-- A yes to a hole that has changed since
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1846') ->> 'result', 'waiting', 'the player asks again');
RESET ROLE;
SELECT set_config('helm.golf_lifecycle_write', 'atomic', true);
UPDATE public.golf_shots SET distance_to_hole_after = 30
WHERE round_id = '00000000-0000-0000-0000-0000000c1846' AND hole_number = 7 AND shot_number = 2;
SELECT set_config('helm.golf_lifecycle_write', '', true);
SET LOCAL role authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT is(
  public.decide_golf_round_correction(public.grc_waiting('00000000-0000-0000-0000-0000000c1846'), true) ->> 'reason',
  'hole_changed', 'a yes is refused when the hole is no longer the one shown'
);

-- A round with no team on it, but counting in a team's event: that team's coach is asked
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1847') ->> 'result', 'waiting', 'a round with no team waits when it counts in a qualifier');
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1847'), 7,
  'and the qualifier''s score has not moved'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1848') ->> 'result', 'waiting', 'so does one the coach counted in a tournament round');
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c1848'), 7,
  'and the tournament''s score has not moved'
);
SELECT set_config('grc.qualifier', public.grc_waiting('00000000-0000-0000-0000-0000000c1847')::text, true);
SELECT set_config('grc.tournament', public.grc_waiting('00000000-0000-0000-0000-0000000c1848')::text, true);
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.qualifier')::uuid, true) ->> 'reason',
  'not_yours', 'the player cannot say yes to those either'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1802", "role": "authenticated"}';
SELECT is((SELECT count(*)::int FROM public.golf_round_corrections), 0, 'another team''s coach does not see them');
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.qualifier')::uuid, true) ->> 'reason',
  'not_yours', 'and cannot answer them'
);
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_round_corrections
   WHERE status = 'waiting' AND team_id = '00000000-0000-0000-0000-0000000c1821'
     AND round_id IN ('00000000-0000-0000-0000-0000000c1847', '00000000-0000-0000-0000-0000000c1848')),
  2, 'the event''s coach sees both on their team''s list'
);

-- Counted for another team since it was asked: the first team's yes no longer settles it
RESET ROLE;
SELECT set_config('helm.golf_lifecycle_write', 'atomic', true);
UPDATE public.golf_rounds SET qualifier_id = '00000000-0000-0000-0000-0000000c1862' WHERE id = '00000000-0000-0000-0000-0000000c1847';
SET LOCAL role authenticated;
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.qualifier')::uuid, true) ->> 'reason',
  'not_yours', 'a coach cannot say yes for the team the round counts for now'
);
RESET ROLE;
UPDATE public.golf_rounds SET qualifier_id = '00000000-0000-0000-0000-0000000c1861' WHERE id = '00000000-0000-0000-0000-0000000c1847';
SELECT set_config('helm.golf_lifecycle_write', '', true);
SET LOCAL role authenticated;
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.qualifier')::uuid, true) - 'correction_id' - 'player_id',
  '{"result":"applied","round_id":"00000000-0000-0000-0000-0000000c1847","qualifier_id":"00000000-0000-0000-0000-0000000c1861","score_before":4,"score_after":5}'::jsonb,
  'the qualifier''s coach says yes'
);
SELECT is(
  public.decide_golf_round_correction(current_setting('grc.tournament')::uuid, true) ->> 'result',
  'applied', 'and the tournament''s coach says yes'
);
SELECT is(
  (SELECT array_agg(total_score ORDER BY id) FROM public.golf_rounds
   WHERE id IN ('00000000-0000-0000-0000-0000000c1847', '00000000-0000-0000-0000-0000000c1848')),
  ARRAY[8, 8], 'and only then do both scores move'
);
SELECT is(
  public.grc_words('00000000-0000-0000-0000-0000000c1847'),
  '{"1":"Aimed left","3":"Held it up","5":"Read it firm"}'::jsonb,
  'a coach''s yes keeps the words on the shots too'
);

-- A round no team counts has no coach to ask: it changes at once, and the player cannot count it afterwards
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1843') ->> 'result', 'applied', 'a round outside a team changes at once');
SELECT throws_ok(
  $$SELECT public.grc_link('00000000-0000-0000-0000-0000000c1883', '00000000-0000-0000-0000-0000000c1843', 'player')$$,
  'P0001', 'corrected_round', 'but the player cannot then count it in the team''s tournament'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c1849') ->> 'result', 'applied', 'a practice round outside a team changes at once too');
SELECT throws_ok(
  $$SELECT public.reclassify_golf_round('00000000-0000-0000-0000-0000000c1849', 'qualifier', '00000000-0000-0000-0000-0000000c1861', 2)$$,
  'P0001', 'corrected_round', 'and the player cannot then count it in the team''s qualifier'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c184a') ->> 'result', 'applied', 'a practice round of the team changes at once');
SELECT throws_ok(
  $$SELECT public.grc_link('00000000-0000-0000-0000-0000000c1882', '00000000-0000-0000-0000-0000000c184a', 'player')$$,
  'P0001', 'corrected_round', 'and the player cannot then count it in a tournament round'
);
SELECT lives_ok(
  $$SELECT public.grc_link('00000000-0000-0000-0000-0000000c1882', '00000000-0000-0000-0000-0000000c184b', 'player')$$,
  'a round the player did not correct still counts on their word'
);
SELECT is(public.grc_ask('00000000-0000-0000-0000-0000000c184b') ->> 'result', 'waiting', 'and from then on a correction waits');
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.grc_link('00000000-0000-0000-0000-0000000c1883', '00000000-0000-0000-0000-0000000c1843', 'coach')$$,
  'the coach can count a corrected round in a tournament round'
);

-- The coach may still count a corrected practice round
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1801", "role": "authenticated"}';
SELECT lives_ok(
  $$SELECT public.reclassify_golf_round('00000000-0000-0000-0000-0000000c1841', 'tournament', NULL, NULL)$$,
  'a coach can count a corrected round in an event'
);

-- A hole posted with fewer shots than strokes: its score cannot drop for a stroke nobody saved
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-0000000c1803", "role": "authenticated"}';
SELECT is(
  public.grc_ask('00000000-0000-0000-0000-0000000c184e') ->> 'reason',
  'shots_missing', 'a hole posted as a 6 does not become a 5 because a shot was never saved'
);
SELECT is(
  public.grc_send('00000000-0000-0000-0000-0000000c184e', 7, public.grc_lost_ball()) - 'correction_id',
  '{"result":"applied","score_before":6,"score_after":6}'::jsonb,
  'with the missing strokes on it the hole is corrected'
);
SELECT is(
  (SELECT total_score FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000c184e'), 9,
  'and the round''s score has not moved'
);
SELECT is(
  public.grc_send(
    '00000000-0000-0000-0000-0000000c184f', 7, jsonb_set(public.grc_holed_out(), '{shots,1,distance_to_hole_before}', 'null')
  ) - 'correction_id',
  '{"result":"applied","score_before":5,"score_after":2}'::jsonb,
  'a penalty without a shot of its own is not a missing shot, so that hole can go down'
);
SELECT is(
  (SELECT distance_to_hole_before FROM public.golf_shots
   WHERE round_id = '00000000-0000-0000-0000-0000000c184f' AND hole_number = 7 AND shot_number = 2),
  NULL, 'and a distance nobody recorded stays unknown'
);

-- The coach who said yes deletes their account: the round is still one a coach answered for
RESET ROLE;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000c1801';
SELECT is(
  (SELECT (status, decided_by)::text FROM public.golf_round_corrections WHERE id = current_setting('grc.asked')::uuid),
  '(applied,)', 'the mark stays without the name of a coach who left'
);
SELECT ok(
  NOT helm_private.golf_round_self_corrected('00000000-0000-0000-0000-0000000c1842'),
  'and the correction does not turn into the player''s own'
);
SELECT ok(
  helm_private.golf_round_self_corrected('00000000-0000-0000-0000-0000000c1849'),
  'while one the player made on their own still is'
);

SELECT * FROM finish();
ROLLBACK;
