-- The same qualifier score correction is stored once, even when two copies of
-- it arrive at the same moment.
--
-- Why. A coach's correction can be sent twice (a lost answer, a double press).
-- The app looks first and skips a repeat, but two sends that arrive together
-- both look before either has stored, so both are stored. The board stays
-- right (the latest correction ranks and the two are equal); the list of
-- corrections shows it twice.
--
-- What. One BEFORE INSERT trigger on golf_qualifier_score_corrections. It makes
-- corrections of one player's round in one qualifier wait for each other, then
-- compares the new one with that round's latest. Same strokes, to par, note and
-- coach: it is a repeat and nothing is stored. The insert still succeeds, with
-- 0 rows, which is how the app already treats a repeat ("saved").
--
-- Why not a unique key on those columns. A coach may go back to an earlier
-- score (75, then 76, then 75 again), and a key would refuse the third. "Same
-- as the latest" is the app's own rule (placeCorrection in
-- src/lib/golf/qualifier-adjustments.ts).
--
-- Doubles already stored. The file STOPS, changes nothing and deletes nothing.
-- Run this first (read only); no row means no stored double stops it:
--
--   select * from (
--     select id, qualifier_id, player_id, round_number, total_score,
--       score_to_par, corrected_by, corrected_at,
--       (total_score, score_to_par, note, corrected_by) = lag(
--         (total_score, score_to_par, note, corrected_by)
--       ) over (
--         partition by qualifier_id, player_id, round_number
--         order by corrected_at, id
--       ) as repeats_the_one_before, note
--     from public.golf_qualifier_score_corrections
--   ) c where repeats_the_one_before and note <> 'Removed with the account';
--
-- If it lists a row, leave the row and this file alone: removing a stored
-- correction needs Nick's yes. A deleted player's notes all read "Removed with
-- the account", so two different corrections can look alike there; those are
-- not counted as doubles.
--
-- Who. The trigger function runs as the caller, so it reads only corrections
-- the caller may read. Policies, grants, columns and rows do not change.
--
-- Order against the app: any. The app needs no change.
-- Risk: LOW. Creating the trigger holds off writes to this one small table for
-- milliseconds; the file gives up after 3 seconds rather than wait.
--
-- pgTAP: supabase/tests/rls/golf_same_correction_once.sql
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_catalog.pg_trigger
-- VERIFY:   where tgrelid = 'public.golf_qualifier_score_corrections'::regclass
-- VERIFY:   and tgname = 'golf_same_correction_once' and tgenabled = 'O';
-- VERIFY: select 1 where not has_function_privilege('anon',
-- VERIFY:   'public.golf_skip_repeated_correction()', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.golf_skip_repeated_correction()', 'execute');
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
  v_doubles bigint;
BEGIN
  -- No correction may arrive between the check and the trigger.
  LOCK TABLE public.golf_qualifier_score_corrections
  IN SHARE ROW EXCLUSIVE MODE;
  SELECT count(*) INTO v_doubles
  FROM (
    SELECT (c.total_score, c.score_to_par, c.note, c.corrected_by) = lag(
      (c.total_score, c.score_to_par, c.note, c.corrected_by)
    ) OVER (
      PARTITION BY c.qualifier_id, c.player_id, c.round_number
      ORDER BY c.corrected_at, c.id
    ) AS repeated,
    c.note
    FROM public.golf_qualifier_score_corrections AS c
  ) AS d
  WHERE d.repeated AND d.note <> 'Removed with the account';
  IF v_doubles > 0 THEN
    RAISE EXCEPTION
      '% score correction(s) are already stored twice. Nothing was changed.',
      v_doubles
      USING ERRCODE = '55000',
        HINT = 'The query in this file''s header lists them.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.golf_skip_repeated_correction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- One at a time for this player's round, until the transaction ends. The
  -- read below is its own statement, so it sees what the wait let through.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'golf_qualifier_score_corrections:' || NEW.qualifier_id::text || ':'
      || NEW.player_id::text || ':' || NEW.round_number::text,
    0
  ));
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT c.total_score, c.score_to_par, c.note, c.corrected_by
      FROM public.golf_qualifier_score_corrections AS c
      WHERE c.qualifier_id = NEW.qualifier_id
        AND c.player_id = NEW.player_id
        AND c.round_number = NEW.round_number
      ORDER BY c.corrected_at DESC, c.id DESC
      LIMIT 1
    ) AS latest
    WHERE latest.total_score = NEW.total_score
      AND latest.score_to_par = NEW.score_to_par
      AND latest.note = NEW.note
      AND latest.corrected_by = NEW.corrected_by
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.golf_skip_repeated_correction() IS
'Before a qualifier score correction is stored: one that equals the latest for '
'that player and round (strokes, to par, note, coach) is skipped, not stored '
'twice. Going back to an earlier score is stored.';

REVOKE ALL ON FUNCTION public.golf_skip_repeated_correction()
FROM public, anon, authenticated;

CREATE OR REPLACE TRIGGER golf_same_correction_once
BEFORE INSERT ON public.golf_qualifier_score_corrections
FOR EACH ROW EXECUTE FUNCTION public.golf_skip_repeated_correction();
