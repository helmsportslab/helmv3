-- A round save can no longer drop a scored hole by accident, or lose the tee.
-- STATUS: WRITTEN — HOLD — NOT APPLIED. Awaits the owner's approval to apply
-- (supabase/migrations/HELD.md). Apply it only AFTER the app code that sends
-- `reopened_holes` is live: until then a player who reopens a hole to fix it
-- would have that save refused.
--
-- WHY. save_partial_round_atomic replaces the whole snapshot: it deletes every
-- hole and shot of the round, then inserts what the client sent. The only
-- check that the client is up to date is p_expected_updated_at, and two
-- callers send none: the save a phone makes as it locks (nothing can read its
-- answer) and a restore from the recovery screen. So an older copy with 3
-- scored holes replaces a newer round with 9, and the save reports success.
-- The same callers can leave the tee out, and the UPDATE then writes
-- tee_id = NULL, which unlinks the round from the tee it was played from.
--
-- WHAT. Two changes to save_partial_round_atomic, nothing else:
-- 1. Before anything is written: if a hole that is scored on the server would
--    not be scored after this save, and p_round_data->'reopened_holes' does
--    not name it, return error_code 'would_drop_scored_holes' with the hole
--    numbers and change nothing. The client names a hole when the player
--    reopened it, or chose the smaller version on the recovery screen.
-- 2. tee_id is kept when the client sends none, as course_id already is.
--
-- Old rounds are not touched: no row is read or written by this file. Rounds
-- that already lost holes or their tee stay as they are.
--
-- COUNT (production, read only, 2026-12-22): 62 rounds in progress, 33 of them
-- with at least one scored hole, are what the first rule protects. 209 of 1,302
-- rounds have a course and no tee; this file does not say how many of those
-- lost it here. Both anchors below match the live function exactly once.
--
-- A guarded text patch of the LIVE definition (the pattern of
-- 20261023152000), so this file does not freeze an older copy of the function.
-- Each anchor must match exactly once, or the migration aborts. Signature,
-- owner and grants are unchanged. Re-running is a no-op.
--
-- ROLLBACK: re-run pg_get_functiondef of public.save_partial_round_atomic with
-- ROLLBACK: the block between "Keep scored holes" and its END IF removed, and
-- ROLLBACK: the tee_id line of the golf_rounds UPDATE set back to
-- ROLLBACK: tee_id = CASE WHEN p_round_data->>'tee_id' IS NULL THEN NULL
-- ROLLBACK: ELSE (p_round_data->>'tee_id')::uuid END. No data to undo.

DO $$
DECLARE
  fn record;
  fn_definition text;
  patched text;
  marker constant text := 'would_drop_scored_holes';
  write_anchor constant text := '(\n)([ \t]*)(v_new_updated_at := NOW\(\);)';
  tee_anchor constant text :=
    'tee_id = CASE WHEN p_round_data->>''tee_id'' IS NULL THEN NULL ELSE (p_round_data->>''tee_id'')::uuid END';
  found_count int := 0;
BEGIN
  FOR fn IN
    SELECT p.oid, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'save_partial_round_atomic'
  LOOP
    found_count := found_count + 1;
    fn_definition := pg_get_functiondef(fn.oid);
    IF position(marker IN fn_definition) > 0 THEN
      CONTINUE;
    END IF;

    IF (SELECT count(*) FROM regexp_matches(fn_definition, write_anchor, 'g')) <> 1 THEN
      RAISE EXCEPTION 'save_partial_round_atomic(%) first-write anchor not found exactly once; refusing the scored-hole patch', fn.args;
    END IF;
    IF (length(fn_definition) - length(replace(fn_definition, tee_anchor, ''))) / length(tee_anchor) <> 1 THEN
      RAISE EXCEPTION 'save_partial_round_atomic(%) tee_id anchor not found exactly once; refusing the scored-hole patch', fn.args;
    END IF;

    patched := regexp_replace(
      fn_definition,
      write_anchor,
      E'\\1' || $guard$  -- Keep scored holes: this save replaces the whole snapshot, so one built
  -- from an older copy would erase every newer hole. A hole scored here must
  -- be scored in the snapshot, or be named by the client as reopened
  -- (20261223100000_partial_save_keeps_scored_holes_and_tee.sql).
  DECLARE
    v_dropped jsonb;
  BEGIN
    SELECT jsonb_agg(h.hole_number ORDER BY h.hole_number) INTO v_dropped
    FROM golf_holes h
    WHERE h.round_id = p_round_id
      AND h.score IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(p_holes) = 'array' THEN p_holes ELSE '[]'::jsonb END
        ) AS sent
        WHERE sent->>'hole_number' = h.hole_number::text
          AND sent->>'score' IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(
          CASE
            WHEN jsonb_typeof(p_round_data->'reopened_holes') = 'array'
            THEN p_round_data->'reopened_holes'
            ELSE '[]'::jsonb
          END
        ) AS reopened(hole_number)
        WHERE reopened.hole_number = h.hole_number::text
      );
    IF v_dropped IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error_code', 'would_drop_scored_holes',
        'holes', v_dropped,
        'error', 'This round already has more holes saved than this copy. Nothing was changed.'
      );
    END IF;
  END;

$guard$ || E'\\2\\3'
    );
    patched := replace(
      patched,
      tee_anchor,
      'tee_id = COALESCE((p_round_data->>''tee_id'')::uuid, tee_id)'
    );

    IF position(marker IN patched) = 0 OR position(tee_anchor IN patched) > 0 THEN
      RAISE EXCEPTION 'save_partial_round_atomic(%) scored-hole patch did not apply cleanly', fn.args;
    END IF;

    EXECUTE patched;
  END LOOP;

  IF found_count <> 1 THEN
    RAISE EXCEPTION 'expected one save_partial_round_atomic, found %', found_count;
  END IF;
END;
$$;

-- VERIFY: select 1 where position('would_drop_scored_holes' in
-- VERIFY: pg_get_functiondef('public.save_partial_round_atomic(uuid, jsonb,
-- VERIFY: jsonb, jsonb, jsonb, jsonb, timestamptz)'::regprocedure)) > 0;
