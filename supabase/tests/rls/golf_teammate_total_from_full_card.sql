-- pgTAP contract for held 20261231200500_golf_teammate_total_from_full_card.sql: once a tournament round is final, a
-- teammate reads the total of a card kept hole by hole and never submitted, and nothing else of it.
--
-- Fixture: team X (coach H) with P (owner of the cards), M (active teammate) and I (inactive); Q plays on team Y.
-- Tournament TX (18 holes) has round events 1 to 5, TN (9 holes) one. P's cards, none submitted:
--   full 18 holes of 4 (72) in event 1; 17 holes in event 2; 18 holes in event 3; 18 holes, not linked to anything;
--   9 holes in the 9-hole event (36); 9 of 9 holes in event 4, whose rounds are 18 long. M's submitted 75 is in event 5.
--   Card 8 (72) is a round of team X linked to event 8, a tournament of team Y (P plays for both teams).
BEGIN;
\ir _helpers.sql
SELECT plan(21);

DO $$
DECLARE
  pre text := '00000000-0000-0000-0000-0000000fb';
  o_1 uuid := (pre || '001')::uuid;
  u_h uuid := (pre || '101')::uuid; u_p uuid := (pre || '102')::uuid; u_m uuid := (pre || '103')::uuid;
  u_i uuid := (pre || '104')::uuid; u_q uuid := (pre || '105')::uuid;
  c_h uuid := (pre || '201')::uuid;
  p_p uuid := (pre || '302')::uuid; p_m uuid := (pre || '303')::uuid; p_i uuid := (pre || '304')::uuid; p_q uuid := (pre || '305')::uuid;
  t_x uuid := (pre || '401')::uuid; t_y uuid := (pre || '402')::uuid;
  tour_x uuid := (pre || '501')::uuid; tour_n uuid := (pre || '502')::uuid; tour_y uuid := (pre || '503')::uuid;
  holes int;
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (u_h, 'card-h@helm.test', 'authenticated'), (u_p, 'card-p@helm.test', 'authenticated'), (u_m, 'card-m@helm.test', 'authenticated'),
    (u_i, 'card-i@helm.test', 'authenticated'), (u_q, 'card-q@helm.test', 'authenticated') ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    (u_h, 'card-h@helm.test', 'coach'), (u_p, 'card-p@helm.test', 'player'), (u_m, 'card-m@helm.test', 'player'),
    (u_i, 'card-i@helm.test', 'player'), (u_q, 'card-q@helm.test', 'player') ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES (o_1, 'pgtap-card-org', 'college') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES (c_h, u_h, o_1) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name, last_name) VALUES
    (p_p, u_p, 'Pia', 'Card'), (p_m, u_m, 'Max', 'Mate'), (p_i, u_i, 'Ivy', 'Inactive'), (p_q, u_q, 'Quinn', 'Other') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id, gender) VALUES
    (t_x, 'pgtap-card-X', 'PGCDX1', o_1, 'mens'), (t_y, 'pgtap-card-Y', 'PGCDY1', o_1, 'womens') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id, role, is_primary) VALUES (t_x, c_h, 'head_coach', true) ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    (t_x, p_p, 'active'), (t_x, p_m, 'active'), (t_x, p_i, 'inactive'), (t_y, p_q, 'active'), (t_y, p_p, 'active') ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_tournaments (id, team_id, name, start_date, end_date, holes_per_round) VALUES
    (tour_x, t_x, 'pgtap card 18', CURRENT_DATE, CURRENT_DATE, 18), (tour_n, t_x, 'pgtap card 9', CURRENT_DATE, CURRENT_DATE, 9),
    (tour_y, t_y, 'pgtap card Y', CURRENT_DATE, CURRENT_DATE, 18);
  INSERT INTO public.golf_events (id, team_id, title, event_type, start_time) VALUES ((pre || '608')::uuid, t_y, 'pgtap card 8', 'tournament', now());
  INSERT INTO public.golf_tournament_rounds (round_event_id, tournament_id, team_id, round_number, status) VALUES ((pre || '608')::uuid, tour_y, t_y, 1, 'live');
  FOR n IN 1..6 LOOP
    INSERT INTO public.golf_events (id, team_id, title, event_type, start_time) VALUES ((pre || '60' || n)::uuid, t_x, 'pgtap card ' || n, 'tournament', now());
    INSERT INTO public.golf_tournament_rounds (round_event_id, tournament_id, team_id, round_number, status) VALUES
      ((pre || '60' || n)::uuid, CASE WHEN n = 6 THEN tour_n ELSE tour_x END, t_x, CASE WHEN n = 6 THEN 1 ELSE n END, 'live');
  END LOOP;

  -- Cards 1 to 8: P's, but 5 is M's.
  FOR n IN 1..8 LOOP
    holes := CASE WHEN n = 2 THEN 17 WHEN n IN (4, 6) THEN 9 ELSE 18 END;
    INSERT INTO public.golf_rounds (id, player_id, team_id, round_date, status, round_type, holes_played, course_name, notes, is_test) VALUES
      ((pre || '70' || n)::uuid, CASE WHEN n = 5 THEN p_m ELSE p_p END, t_x, CURRENT_DATE, 'in_progress', 'tournament',
       CASE WHEN n IN (4, 6) THEN 9 ELSE 18 END, 'pgtap card', 'private note', false);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', CASE WHEN n = 5 THEN u_m ELSE u_p END, 'role', 'authenticated')::text, true);
    INSERT INTO public.golf_holes (round_id, hole_number, par, score) SELECT (pre || '70' || n)::uuid, g, 4, 4 FROM generate_series(1, holes) AS g;
    PERFORM set_config('request.jwt.claims', '', true);
    IF n <> 7 THEN
      INSERT INTO public.golf_tournament_player_rounds (round_event_id, team_id, player_id, round_id, link_source) VALUES
        ((pre || '60' || n)::uuid, CASE WHEN n = 8 THEN t_y ELSE t_x END, CASE WHEN n = 5 THEN p_m ELSE p_p END, (pre || '70' || n)::uuid, 'coach');
    END IF;
  END LOOP;
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  UPDATE public.golf_rounds SET status = 'completed', total_score = 75, score_to_par = 3 WHERE id = (pre || '705')::uuid;
  PERFORM set_config('helm.golf_lifecycle_write', '', true);
  -- Every round but the third is made final (a final round takes no new cards, so this comes last).
  UPDATE public.golf_tournament_rounds SET status = 'final' WHERE tournament_id IN (tour_x, tour_n, tour_y) AND round_event_id <> (pre || '603')::uuid;
END $$;

CREATE FUNCTION pg_temp.as_user(p_uid text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
END $$;
-- "status total" of one card, or null when the caller gets no row.
CREATE FUNCTION pg_temp.card(n int) RETURNS text LANGUAGE sql AS $$
  SELECT status || ' ' || coalesce(total_score::text, 'none')
  FROM public.golf_teammate_round_totals(ARRAY[('00000000-0000-0000-0000-0000000fb70' || n)::uuid]);
$$;

SELECT is(
  (SELECT array_agg(a ORDER BY o) FROM pg_proc p, unnest(p.proargnames, p.proargmodes::text[]) WITH ORDINALITY AS x(a, m, o)
   WHERE p.oid = 'public.golf_teammate_round_totals(uuid[])'::regprocedure AND m = 't'),
  ARRAY['id', 'player_id', 'status', 'total_score']::text[], 'still id, player, status and total only');
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_teammate_round_totals(uuid[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.golf_teammate_round_totals(uuid[])', 'EXECUTE'), 'still signed-in people only');

-- The teammate ---------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb103');
SELECT is(pg_temp.card(1), 'completed 72', 'a full card in a final round has its total');
SELECT is(pg_temp.card(2), 'in_progress none', 'a card one hole short has none');
SELECT is(pg_temp.card(3), 'in_progress none', 'a full card in a round not final yet has none');
SELECT is(pg_temp.card(4), 'in_progress none', 'a nine-hole card in an 18-hole tournament has none');
SELECT is(pg_temp.card(6), 'completed 36', 'a nine-hole card in a nine-hole tournament has its total');
SELECT is(pg_temp.card(7), 'in_progress none', 'a full card linked to no tournament has none');
SELECT is(pg_temp.card(8), 'in_progress none', 'nor has one in a tournament of a team the caller is not on');
SELECT is(pg_temp.card(5), 'completed 75', 'a submitted round answers as before');
SELECT is((SELECT count(*)::int FROM public.golf_holes WHERE round_id = '00000000-0000-0000-0000-0000000fb701'), 0, 'the teammate still reads none of the holes');
SELECT is((SELECT count(*)::int FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000fb701'), 0, 'nor the round, so not its note');
SELECT is((SELECT count(*)::int FROM public.golf_teammate_round_totals(NULL)), 0, 'no ids, no rows');
SELECT throws_ok($$ SELECT * FROM public.golf_teammate_round_totals((SELECT array_agg(gen_random_uuid()) FROM generate_series(1, 201))) $$, '22023', NULL, 'more than 200 ids are refused');
RESET ROLE;

-- Everyone else ----------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb102');
SELECT is(pg_temp.card(1), 'completed 72', 'the player themselves reads the same total');
RESET ROLE;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb105');
SELECT is(pg_temp.card(1), NULL, 'a player on another team gets no row');
RESET ROLE;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb104');
SELECT is(pg_temp.card(1), NULL, 'an inactive member gets no row');
RESET ROLE;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb101');
SELECT is(pg_temp.card(1), NULL, 'a coach gets no row here, as before (they read the round itself)');
RESET ROLE;

-- M leaves the team.
UPDATE public.golf_team_members SET status = 'removed' WHERE team_id = '00000000-0000-0000-0000-0000000fb401' AND player_id = '00000000-0000-0000-0000-0000000fb303';
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000fb103');
SELECT is(pg_temp.card(1), NULL, 'a teammate who left gets no row');
SELECT is(pg_temp.card(5), 'completed 75', 'and keeps their own submitted round');
RESET ROLE;

-- Reading changed nothing.
SELECT is((SELECT status || coalesce(total_score::text, '') FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-0000000fb701'), 'in_progress', 'the round itself is still not submitted');

SELECT * FROM finish();
ROLLBACK;
