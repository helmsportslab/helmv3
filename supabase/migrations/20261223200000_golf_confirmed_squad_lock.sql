-- A confirmed squad can't be changed until the coach reopens it.
--
-- Why. Once a coach confirms a squad, the app says "Reopen the squad first" on
-- most changes, but the database itself refuses only one of them (a player
-- marked withdrawn or disqualified). A second tab, an old copy of the app or a
-- screen that forgets to ask could still change who is entered, the courses,
-- the squad size or a coach's pick under a squad the players were told about.
--
-- What. One trigger function and one trigger on each of four tables. While a
-- qualifier's selection_state is 'selected', a signed-in person can't:
-- 1. enter a player, take one out, or change an entry's status;
-- 2. add, change or take away a round's course;
-- 3. add, change or take away a coach's pick;
-- 4. change the squad size, the number of picks, the number of rounds or the
--    qualifier's own course, where a round with no course of its own is played.
-- Everything else goes on as before: scores and standings still update,
-- confirming and reopening still work, an unchanged save is let through, and
-- deleting a qualifier, an account or a course still clears what points at it.
--
-- Not covered: places on score (selection_type 'top_score'). Confirming writes
-- them just after it sets the state, so only the app checks those.
--
-- Only adds: no row is read into, changed or deleted by this file, and no
-- existing function, trigger or policy is replaced. The server's own jobs
-- (no signed-in user) are not held back.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_proc p
-- VERIFY:   where p.oid =
-- VERIFY:   'helm_private.golf_confirmed_squad_lock()'::regprocedure
-- VERIFY:   and p.prosecdef
-- VERIFY:   and not has_function_privilege('anon', p.oid, 'execute')
-- VERIFY:   and not has_function_privilege('authenticated', p.oid, 'execute')
-- VERIFY:   and (select count(*) from pg_trigger t
-- VERIFY:   where t.tgfoid = p.oid and t.tgenabled = 'O') = 4

SET LOCAL lock_timeout = '5s';

CREATE FUNCTION helm_private.golf_confirmed_squad_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows jsonb[];
  v_row jsonb;
  v_state text;
  v_changed boolean := false;
BEGIN
  -- Service role, migrations and the SQL editor carry no user.
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  -- The qualifier's own row: the trigger's WHEN already says it was and stays
  -- confirmed, and that its size, rounds or course changed.
  IF TG_TABLE_NAME = 'golf_qualifiers' THEN
    v_rows := ARRAY[pg_catalog.to_jsonb(OLD), pg_catalog.to_jsonb(NEW)];
    -- Its course is being deleted, which clears course_id and nothing else.
    IF v_rows[2]->>'course_id' IS NULL
      AND (v_rows[1] - 'course_id' - 'updated_at') = (v_rows[2] - 'course_id' - 'updated_at')
      AND NOT EXISTS (
        SELECT 1 FROM public.golf_courses AS c WHERE c.id = (v_rows[1]->>'course_id')::uuid
      ) THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'The squad is confirmed. Reopen the squad first.' USING ERRCODE = '55000';
  END IF;

  v_rows := CASE TG_OP
    WHEN 'INSERT' THEN ARRAY[pg_catalog.to_jsonb(NEW)]
    WHEN 'DELETE' THEN ARRAY[pg_catalog.to_jsonb(OLD)]
    ELSE ARRAY[pg_catalog.to_jsonb(OLD), pg_catalog.to_jsonb(NEW)]
  END;

  -- An update counts only when a column named by the trigger really changes, so
  -- saving a form with nothing new in it goes through.
  IF TG_OP = 'UPDATE' THEN
    FOR i IN 0 .. TG_NARGS - 1 LOOP
      v_changed := v_changed
        OR (v_rows[1]->TG_ARGV[i]) IS DISTINCT FROM (v_rows[2]->TG_ARGV[i]);
    END LOOP;
    IF NOT v_changed THEN
      RETURN NULL;
    END IF;
  END IF;

  -- A place on score is written by the confirm itself, just after the state.
  IF TG_TABLE_NAME = 'golf_qualifier_selections'
    AND v_rows[1]->>'selection_type' <> 'coach_pick'
    AND v_rows[pg_catalog.cardinality(v_rows)]->>'selection_type' <> 'coach_pick' THEN
    RETURN NULL;
  END IF;

  FOREACH v_row IN ARRAY v_rows LOOP
    -- FOR SHARE waits for a confirm or a reopen that is under way, then reads
    -- the state it left. No row: the qualifier is being deleted.
    SELECT q.selection_state INTO v_state
      FROM public.golf_qualifiers AS q
     WHERE q.id = (v_row->>'qualifier_id')::uuid
       FOR SHARE;
    CONTINUE WHEN v_state IS DISTINCT FROM 'selected';

    -- The player's own row is gone: their account is being deleted.
    CONTINUE WHEN TG_OP = 'DELETE' AND v_row ? 'player_id' AND NOT EXISTS (
      SELECT 1 FROM public.golf_players AS p WHERE p.id = (v_row->>'player_id')::uuid
    );

    RAISE EXCEPTION 'The squad is confirmed. Reopen the squad first.' USING ERRCODE = '55000';
  END LOOP;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION helm_private.golf_confirmed_squad_lock() IS
'Refuses a change to who is entered, the courses, the coach''s picks, the '
'rounds or the squad size while a qualifier''s squad is confirmed. '
'Reopening is the way to change them.';

REVOKE ALL ON FUNCTION helm_private.golf_confirmed_squad_lock() FROM public;
REVOKE ALL ON FUNCTION helm_private.golf_confirmed_squad_lock()
FROM anon, authenticated;

-- AFTER, not BEFORE: an insert that turns out to be there already (ON CONFLICT
-- DO NOTHING) changes nothing, so it is not refused. The scores and places on
-- an entry are left out of its columns: a round coming in still updates them.
CREATE TRIGGER golf_confirmed_squad_lock
AFTER INSERT OR DELETE OR UPDATE OF qualifier_id, player_id, status
ON public.golf_qualifier_entries
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_confirmed_squad_lock(
    'qualifier_id', 'player_id', 'status'
);

CREATE TRIGGER golf_confirmed_squad_lock
AFTER INSERT OR DELETE OR UPDATE ON public.golf_qualifier_round_courses
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_confirmed_squad_lock(
    'qualifier_id', 'round_number', 'course_id', 'course_name', 'tee_id'
);

CREATE TRIGGER golf_confirmed_squad_lock
AFTER INSERT OR DELETE OR UPDATE ON public.golf_qualifier_selections
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_confirmed_squad_lock(
    'qualifier_id', 'player_id', 'selection_type', 'coach_reasoning'
);

CREATE TRIGGER golf_confirmed_squad_lock
AFTER UPDATE OF selection_slots_total, selection_slots_coach_pick, num_rounds,
course_id, course_name
ON public.golf_qualifiers
FOR EACH ROW WHEN (
    old.selection_state = 'selected' AND new.selection_state = 'selected'
    AND (
        old.selection_slots_total IS DISTINCT FROM new.selection_slots_total
        OR old.selection_slots_coach_pick
        IS DISTINCT FROM new.selection_slots_coach_pick
        OR old.num_rounds IS DISTINCT FROM new.num_rounds
        OR old.course_id IS DISTINCT FROM new.course_id
        OR old.course_name IS DISTINCT FROM new.course_name
    )
)
EXECUTE FUNCTION helm_private.golf_confirmed_squad_lock();
