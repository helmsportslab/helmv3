-- pgTAP contract for held 20261231200000_golf_same_correction_once.sql: a score correction equal to the latest one for
-- that player and round is not stored again, and everything else still is. Two sends at the same moment need two
-- connections, which pgTAP has not got: that run is recorded in the pull request.
BEGIN;
\ir _helpers.sql
SELECT plan(16);

-- Fixture: team X with coaches H and A and player P; team Y with coach R. Qualifier QX on team X, entrant P.
DO $$
DECLARE
  u_h uuid := '00000000-0000-0000-0000-0000000fa101'; u_a uuid := '00000000-0000-0000-0000-0000000fa102';
  u_r uuid := '00000000-0000-0000-0000-0000000fa103'; u_p uuid := '00000000-0000-0000-0000-0000000fa104';
  c_h uuid := '00000000-0000-0000-0000-0000000fa201'; c_a uuid := '00000000-0000-0000-0000-0000000fa202';
  c_r uuid := '00000000-0000-0000-0000-0000000fa203'; p_p uuid := '00000000-0000-0000-0000-0000000fa301';
  o_1 uuid := '00000000-0000-0000-0000-0000000fa401';
  t_x uuid := '00000000-0000-0000-0000-0000000fa411'; t_y uuid := '00000000-0000-0000-0000-0000000fa412';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (u_h, 'once-h@helm.test', 'authenticated'), (u_a, 'once-a@helm.test', 'authenticated'),
    (u_r, 'once-r@helm.test', 'authenticated'), (u_p, 'once-p@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (u_h, 'once-h@helm.test', 'coach'), (u_a, 'once-a@helm.test', 'coach'),
    (u_r, 'once-r@helm.test', 'coach'), (u_p, 'once-p@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-once-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1), (c_a, u_a, o_1), (c_r, u_r, o_1)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES (p_p, u_p, 'Pat', 'Once') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t_x, 'pgtap-once-X', 'PGONX1', o_1, 'mens'), (t_y, 'pgtap-once-Y', 'PGONY1', o_1, 'womens')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES
    (t_x, c_h, 'head_coach', true), (t_x, c_a, 'assistant_coach', false), (t_y, c_r, 'head_coach', true)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES (t_x, p_p, 'active') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_qualifiers (id, team_id, name, start_date, num_rounds, selection_state) VALUES
    ('00000000-0000-0000-0000-0000000fa501', t_x, 'pgtap once qualifier', CURRENT_DATE, 3, 'scoring');
  INSERT INTO public.golf_qualifier_entries (qualifier_id, player_id) VALUES ('00000000-0000-0000-0000-0000000fa501', p_p);
END;
$$;

CREATE FUNCTION pg_temp.as_user(p_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
END $$;

-- Sends one correction as the app does and answers how many rows it stored. Every row of one transaction has the same
-- corrected_at, so the rows already there are moved a minute back first, as the owner.
CREATE FUNCTION pg_temp.age() RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE public.golf_qualifier_score_corrections SET corrected_at = corrected_at - interval '1 minute'
  WHERE qualifier_id = '00000000-0000-0000-0000-0000000fa501';
$$;
CREATE FUNCTION pg_temp.send(p_round int, p_total int, p_to_par int, p_note text) RETURNS int LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM pg_temp.age();
  INSERT INTO public.golf_qualifier_score_corrections (qualifier_id, team_id, player_id, round_number, previous_total, total_score, score_to_par, note)
  VALUES ('00000000-0000-0000-0000-0000000fa501', '00000000-0000-0000-0000-0000000fa411', '00000000-0000-0000-0000-0000000fa301', p_round, 80, p_total, p_to_par, p_note);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

SELECT is(
  (SELECT count(*)::int FROM pg_trigger WHERE tgrelid = 'public.golf_qualifier_score_corrections'::regclass AND tgname = 'golf_same_correction_once'),
  1, 'the trigger is on the table');
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_skip_repeated_correction()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.golf_skip_repeated_correction()', 'EXECUTE'),
  'nobody signed in or out can call its function');

SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa101');
SELECT is(pg_temp.send(1, 75, 3, 'Card misread'), 1, 'a first correction is stored');
SELECT is(pg_temp.send(1, 75, 3, 'Card misread'), 0, 'the same one again is not, and is no error');
SELECT is(pg_temp.send(1, 76, 4, 'Card misread'), 1, 'other strokes are stored');
SELECT is(pg_temp.send(1, 75, 3, 'Card misread'), 1, 'going back to the earlier score is stored');
SELECT is(pg_temp.send(1, 75, 4, 'Card misread'), 1, 'another to par is stored');
SELECT is(pg_temp.send(1, 75, 4, 'Signed for a 5'), 1, 'another note is stored');
SELECT is(pg_temp.send(2, 75, 4, 'Signed for a 5'), 1, 'another round is stored');
RESET ROLE;

SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa102');
SELECT is(pg_temp.send(1, 75, 4, 'Signed for a 5'), 1, 'another coach''s own correction is stored as theirs');
RESET ROLE;

-- A repeat that lands after the squad was confirmed is still only a repeat; a new one is refused as before.
UPDATE public.golf_qualifiers SET selection_state = 'selected' WHERE id = '00000000-0000-0000-0000-0000000fa501';
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa102');
SELECT is(pg_temp.send(1, 75, 4, 'Signed for a 5'), 0, 'a repeat after the squad is confirmed stores nothing');
SELECT throws_ok($$ SELECT pg_temp.send(1, 70, -2, 'late') $$, '42501', NULL, 'a new correction is still refused then');
RESET ROLE;
UPDATE public.golf_qualifiers SET selection_state = 'scoring' WHERE id = '00000000-0000-0000-0000-0000000fa501';

-- The access rules still decide who may correct.
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa104');
SELECT throws_ok($$ SELECT pg_temp.send(1, 70, -2, 'mine') $$, '42501', NULL, 'a player still cannot correct a score');
RESET ROLE;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa103');
SELECT throws_ok($$ SELECT pg_temp.send(1, 75, 4, 'Signed for a 5') $$, '42501', NULL, 'nor can another team''s coach, whatever they send');
RESET ROLE;

SELECT is(
  (SELECT string_agg(total_score || '/' || score_to_par, ' ' ORDER BY corrected_at) FROM public.golf_qualifier_score_corrections
   WHERE qualifier_id = '00000000-0000-0000-0000-0000000fa501' AND round_number = 1),
  '75/3 76/4 75/3 75/4 75/4 75/4', 'round 1 holds each correction once, in order');
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fa104');
SELECT is(
  (SELECT total_score FROM public.golf_qualifier_corrected_scores(ARRAY['00000000-0000-0000-0000-0000000fa501'::uuid]) WHERE round_number = 1),
  75, 'the board reads the latest, as before');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
