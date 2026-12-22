-- A round save made from an older copy must never erase newer scored holes.
--
-- save_partial_round_atomic replaces the whole snapshot. Before the guard in
-- 20261223030000, a save with no expected time (the save a phone makes as it
-- locks, or a restore) that held 3 of 9 scored holes left 3 and said it
-- worked, and a save that left the tee out unlinked the round from its tee.
-- These are real RPC calls as the player who owns the round.

BEGIN;
\ir _helpers.sql

SELECT plan(9);

CREATE FUNCTION pg_temp.holes_1_to(n int, through int DEFAULT 9) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object(
    'hole_number', i, 'par', 4,
    'score', CASE WHEN i <= n THEN 4 END,
    'putts', CASE WHEN i <= n THEN 2 END
  ) ORDER BY i) FROM generate_series(1, through) AS i
$$;

DO $$
DECLARE
  v_user_id uuid := '00000000-0000-0000-0000-00000000c201';
  v_player_id uuid := '00000000-0000-0000-0000-00000000c202';
BEGIN
  INSERT INTO auth.users (id, email, role)
  VALUES (v_user_id, 'keeps-holes-player@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role)
  VALUES (v_user_id, 'keeps-holes-player@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name)
  VALUES (v_player_id, v_user_id, 'Keeps')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_courses (id, name, normalized_name)
  VALUES ('00000000-0000-0000-0000-00000000c203', 'Keeps Holes GC', 'keeps holes gc')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_course_tees (id, course_id, tee_name, normalized_tee_name)
  VALUES ('00000000-0000-0000-0000-00000000c204', '00000000-0000-0000-0000-00000000c203', 'Blue', 'blue')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_rounds (id, player_id, course_id, tee_id, round_date, status, round_type)
  VALUES ('00000000-0000-0000-0000-00000000c205', v_player_id, '00000000-0000-0000-0000-00000000c203',
          '00000000-0000-0000-0000-00000000c204', CURRENT_DATE, 'in_progress', 'practice')
  ON CONFLICT DO NOTHING;
END $$;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-00000000c201", "role": "authenticated"}';

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":9}'::jsonb,
    pg_temp.holes_1_to(9), '[]'::jsonb
  )->>'success',
  'true',
  'the newer phone saves nine scored holes'
);

SELECT is(
  (SELECT tee_id FROM public.golf_rounds WHERE id = '00000000-0000-0000-0000-00000000c205'),
  '00000000-0000-0000-0000-00000000c204'::uuid,
  'a save that names no tee keeps the tee the round was started from'
);

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":4}'::jsonb,
    pg_temp.holes_1_to(3), '[]'::jsonb
  )->>'error_code',
  'would_drop_scored_holes',
  'an older copy with three scored holes and no expected time is refused'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_holes
   WHERE round_id = '00000000-0000-0000-0000-00000000c205' AND score IS NOT NULL),
  9,
  'the refused save leaves all nine scored holes'
);

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":4}'::jsonb,
    pg_temp.holes_1_to(3, 3), '[]'::jsonb
  )->'holes',
  '[4,5,6,7,8,9]'::jsonb,
  'holes missing from the snapshot altogether are refused too, and named'
);

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":9,"reopened_holes":[9]}'::jsonb,
    pg_temp.holes_1_to(8), '[]'::jsonb
  )->>'success',
  'true',
  'a hole the player reopened may lose its score'
);

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":4,"reopened_holes":[8]}'::jsonb,
    pg_temp.holes_1_to(6), '[]'::jsonb
  )->'holes',
  '[7]'::jsonb,
  'naming one hole does not let another one go'
);

SELECT is(
  (SELECT count(*)::int FROM public.golf_holes
   WHERE round_id = '00000000-0000-0000-0000-00000000c205' AND score IS NOT NULL),
  8,
  'eight scored holes remain after the reopened one'
);

SELECT is(
  public.save_partial_round_atomic(
    '00000000-0000-0000-0000-00000000c205',
    '{"course_name":"Keeps Holes GC","holes_played":9,"current_hole":9}'::jsonb,
    pg_temp.holes_1_to(9), '[]'::jsonb
  )->>'success',
  'true',
  'a save that holds every scored hole goes through as before'
);

SELECT * FROM finish();
ROLLBACK;
