-- A player who deletes their account leaves only their rounds, without a name.
-- Run: npm run test:rls (settings-03).
BEGIN;
\ir _helpers.sql

SELECT plan(16);

-- A new table that points at golf_players must say what deletion does to it.
SELECT is(
  (
    SELECT coalesce(array_agg(format('%s.%s', c.conrelid::regclass, a.attname) ORDER BY 1), '{}'::text[])
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.confrelid = 'public.golf_players'::regclass
      AND NOT EXISTS (
        SELECT 1 FROM helm_private.golf_player_unlink_rules() r
        WHERE format('public.%I', r.table_name)::regclass = c.conrelid AND r.column_name = a.attname
      )
  ),
  '{}'::text[],
  'every table that references golf_players is in golf_player_unlink_rules(): add new ones there'
);

SELECT is(
  (
    SELECT coalesce(array_agg(c.table_name || '.' || c.column_name ORDER BY 1), '{}'::text[])
    FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND c.table_name LIKE 'golf%' AND c.column_name LIKE '%player_id%'
      AND (c.table_name, c.column_name) NOT IN (
        SELECT r.table_name, r.column_name FROM helm_private.golf_player_unlink_rules() r)
      AND (c.table_name, c.column_name) NOT IN (
        ('golf_practice_groups', 'player_ids'), ('golf_round_discards', 'player_id'))
  ),
  '{}'::text[],
  'a golf table that holds a player id with no foreign key is handled too'
);

SELECT is(
  (SELECT count(*)::int FROM helm_private.golf_player_unlink_rules() WHERE action NOT IN ('keep', 'detach', 'delete')),
  0, 'every rule is keep, detach or delete');

SELECT is(
  (SELECT array_agg(DISTINCT table_name ORDER BY table_name) FROM helm_private.golf_player_unlink_rules() WHERE action = 'keep'),
  ARRAY[
    'golf_qualifier_entries', 'golf_qualifier_score_corrections', 'golf_qualifier_selections',
    'golf_round_stats_cache', 'golf_rounds', 'golf_tournament_entries', 'golf_tournament_player_rounds',
    'golf_tournament_round_lineups'
  ]::text[],
  'only rounds and lines in shared results stay');

-- One made-up row in every table that points at a player ---------------------
CREATE TEMP TABLE leaver (id uuid, user_id uuid);
INSERT INTO leaver VALUES ('00000000-0000-0000-0000-0000000de020', '00000000-0000-0000-0000-0000000de021');

INSERT INTO auth.users (id, email, role) VALUES
  ('00000000-0000-0000-0000-0000000de021', 'leaver@helm.test', 'authenticated');
INSERT INTO public.users (id, email, role) VALUES
  ('00000000-0000-0000-0000-0000000de021', 'leaver@helm.test', 'player') ON CONFLICT DO NOTHING;
INSERT INTO public.golf_players (id, user_id, first_name, last_name, email, handicap, handicap_index) VALUES
  ('00000000-0000-0000-0000-0000000de020', '00000000-0000-0000-0000-0000000de021', 'Made', 'Up', 'leaver@helm.test', 4, 4.1);

-- The rows only have to exist, so checks and links to anything but the player
-- are dropped in this transaction, and triggers are off while the rows go in.
-- So this file can't catch a delete that breaks a check rule: the two updates
-- that could (the correction note, the practice group size) were read by hand.
-- Triggers are on again before anything is deleted.
CREATE FUNCTION pg_temp.dummy(p_type text, p_elem oid) RETURNS text LANGUAGE sql AS $$
  SELECT CASE
    WHEN p_elem <> 0 THEN '''{}'''
    WHEN p_type = 'uuid' THEN 'gen_random_uuid()'
    WHEN p_type IN ('jsonb', 'json') THEN '''{}'''
    WHEN p_type = 'boolean' THEN 'false'
    WHEN p_type = 'date' THEN 'current_date'
    WHEN p_type LIKE 'timestamp%' THEN 'now()'
    WHEN p_type LIKE 'time%' THEN '''10:00'''
    WHEN p_type LIKE '%int%' OR p_type LIKE 'numeric%' OR p_type IN ('real', 'double precision') THEN '1'
    WHEN p_type IN ('text', 'bytea') OR p_type LIKE 'character%' THEN '''x'''
    ELSE format('(enum_range(NULL::%s))[1]', p_type)
  END
$$;

DO $$
DECLARE
  r record;
  v_cols text;
  v_vals text;
  v_check record;
BEGIN
  FOR r IN SELECT * FROM helm_private.golf_player_unlink_rules() LOOP
    FOR v_check IN SELECT conname FROM pg_constraint
      WHERE conrelid = format('public.%I', r.table_name)::regclass
        AND (contype = 'c' OR (contype = 'f' AND confrelid <> 'public.golf_players'::regclass))
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.table_name, v_check.conname);
    END LOOP;
  END LOOP;
  ALTER TABLE public.golf_practice_groups DROP CONSTRAINT IF EXISTS golf_practice_groups_team_id_fkey;
  ALTER TABLE public.golf_practice_groups DROP CONSTRAINT IF EXISTS golf_practice_groups_created_by_fkey;
  SET LOCAL session_replication_role = replica;
  FOR r IN SELECT * FROM helm_private.golf_player_unlink_rules() LOOP
    SELECT string_agg(quote_ident(a.attname), ', '),
           string_agg(CASE WHEN a.attname = r.column_name THEN quote_literal('00000000-0000-0000-0000-0000000de020')
                           ELSE pg_temp.dummy(format_type(a.atttypid, a.atttypmod), CASE WHEN ty.typcategory = 'A' THEN ty.typelem ELSE 0 END) END, ', ')
      INTO v_cols, v_vals
      FROM pg_attribute a JOIN pg_type ty ON ty.oid = a.atttypid
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     WHERE a.attrelid = format('public.%I', r.table_name)::regclass AND a.attnum > 0 AND NOT a.attisdropped
       AND a.attgenerated = '' AND a.attidentity = ''
       AND (a.attname = r.column_name OR (a.attnotnull AND (d.oid IS NULL OR pg_get_expr(d.adbin, d.adrelid) LIKE '%uid()%')));
    EXECUTE format('INSERT INTO public.%I (%s) VALUES (%s)', r.table_name, v_cols, v_vals);
  END LOOP;

  -- Two real rounds with words on them, one finished and one not, and a place on the team.
  INSERT INTO public.golf_teams (id, organization_id, name, join_code) VALUES
    ('00000000-0000-0000-0000-0000000de002', gen_random_uuid(), 'Leaver Team', 'LEAVER01');
  INSERT INTO public.golf_team_members (team_id, player_id, status) VALUES
    ('00000000-0000-0000-0000-0000000de002', '00000000-0000-0000-0000-0000000de020', 'active');
  INSERT INTO public.golf_rounds (id, player_id, team_id, course_name, round_date, status, total_score, notes, ai_recap) VALUES
    ('00000000-0000-0000-0000-0000000de031', '00000000-0000-0000-0000-0000000de020', '00000000-0000-0000-0000-0000000de002',
     'Made Up Links', current_date, 'completed', 74, 'my words', 'Made played well'),
    ('00000000-0000-0000-0000-0000000de032', '00000000-0000-0000-0000-0000000de020', '00000000-0000-0000-0000-0000000de002',
     'Made Up Links', current_date, 'in_progress', NULL, 'my words', NULL);
  INSERT INTO public.golf_holes (id, round_id, hole_number, par, score, notes) VALUES
    ('00000000-0000-0000-0000-0000000de041', '00000000-0000-0000-0000-0000000de031', 1, 4, 5, 'my words');
  INSERT INTO public.golf_practice_groups (id, team_id, created_by, name, player_ids) VALUES
    ('00000000-0000-0000-0000-0000000de051', '00000000-0000-0000-0000-0000000de002', gen_random_uuid(), 'Putters',
     ARRAY['00000000-0000-0000-0000-0000000de020', '00000000-0000-0000-0000-0000000de099']::uuid[]);
  -- A round the player threw away: the copy kept of it has their words in three places.
  INSERT INTO public.golf_round_discards (round_id, player_id, round_before, holes_before, shots_before) VALUES
    ('00000000-0000-0000-0000-0000000de033', '00000000-0000-0000-0000-0000000de020',
     '{"total_score": 40, "notes": "my words"}',
     '[{"hole_number": 1, "score": 5, "notes": "my words"}, {"hole_number": 2, "score": 4, "notes": null}]',
     '[{"shot_number": 1, "distance": 240, "notes": "my words"}]');
  UPDATE public.golf_tournament_player_rounds SET note = 'coach words' WHERE player_id = '00000000-0000-0000-0000-0000000de020';
  UPDATE public.golf_qualifier_entries SET notes = 'coach words' WHERE player_id = '00000000-0000-0000-0000-0000000de020';
  SET LOCAL session_replication_role = origin;
END $$;

CREATE FUNCTION pg_temp.linked(p_action text) RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE r record; v_found boolean; v_out text[] := '{}';
BEGIN
  FOR r IN SELECT * FROM helm_private.golf_player_unlink_rules() WHERE action = p_action ORDER BY 1, 2 LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE %I = (SELECT id FROM leaver))', r.table_name, r.column_name)
      INTO v_found;
    IF v_found THEN v_out := v_out || (r.table_name || '.' || r.column_name); END IF;
  END LOOP;
  RETURN v_out;
END $$;

SELECT is(
  cardinality(pg_temp.linked('delete')) + cardinality(pg_temp.linked('detach')) + cardinality(pg_temp.linked('keep')),
  (SELECT count(*)::int FROM helm_private.golf_player_unlink_rules()),
  'before: the player has a row in every table');

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000de021'$$,
  'the sign-in can be deleted, with a finished and an unfinished round on record');

SELECT is(pg_temp.linked('delete'), '{}'::text[], 'nothing about the player is left in any other table');
SELECT is(pg_temp.linked('detach'), '{}'::text[], 'cost and presence rows no longer point at the player');
SELECT is(
  cardinality(pg_temp.linked('keep')),
  (SELECT count(*)::int FROM helm_private.golf_player_unlink_rules() WHERE action = 'keep'),
  'rounds and lines in shared results are still there');

SELECT results_eq(
  $$SELECT id::text, total_score, notes, ai_recap FROM public.golf_rounds
     WHERE id IN ('00000000-0000-0000-0000-0000000de031', '00000000-0000-0000-0000-0000000de032') ORDER BY 1$$,
  $$VALUES ('00000000-0000-0000-0000-0000000de031', 74, NULL::text, NULL::text),
           ('00000000-0000-0000-0000-0000000de032', NULL::int, NULL, NULL)$$,
  'both rounds stay with their score and without their words');

SELECT results_eq(
  $$SELECT score, notes FROM public.golf_holes WHERE id = '00000000-0000-0000-0000-0000000de041'$$,
  $$VALUES (5, NULL::text)$$,
  'the hole keeps its score and loses its note');

SELECT is(
  (SELECT count(*)::int FROM public.golf_qualifier_entries
    WHERE player_id = '00000000-0000-0000-0000-0000000de020' AND notes IS NOT NULL),
  0, 'the note on the qualifier line is gone');

SELECT is(
  (SELECT count(*)::int FROM public.golf_tournament_player_rounds
    WHERE player_id = '00000000-0000-0000-0000-0000000de020' AND note IS NOT NULL),
  0, 'the note on the tournament line is gone');

SELECT results_eq(
  $$SELECT round_before, holes_before, shots_before FROM public.golf_round_discards
     WHERE round_id = '00000000-0000-0000-0000-0000000de033'$$,
  $$VALUES ('{"total_score": 40}'::jsonb, '[{"hole_number": 1, "score": 5}, {"hole_number": 2, "score": 4}]'::jsonb,
            '[{"shot_number": 1, "distance": 240}]'::jsonb)$$,
  'the copy of a discarded round keeps its scores and shots, in order, and loses every word');

SELECT is(
  (SELECT player_ids FROM public.golf_practice_groups WHERE id = '00000000-0000-0000-0000-0000000de051'),
  ARRAY['00000000-0000-0000-0000-0000000de099']::uuid[],
  'the player leaves the practice group, the others stay');

SELECT results_eq(
  $$SELECT first_name, last_name, email, handicap::numeric, handicap_index::numeric, anonymized_at IS NOT NULL
      FROM public.golf_players WHERE id = '00000000-0000-0000-0000-0000000de020'$$,
  $$VALUES (NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric, true)$$,
  'the player row stays without a name, e-mail or handicap');

SELECT * FROM finish();
ROLLBACK;
