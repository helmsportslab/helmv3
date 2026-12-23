-- PRAC-C16, PRAC-C17: a practice score is entered once practice starts, and in
--   the format the plan was published with.
-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Do not apply without the
-- owner's yes.
--
-- WHY: (C17) golf_practice_drill_result_record never looked at the start, so
--   a player could save a result for a practice that hadn't happened. A
--   player's page also listed old results by when they were last edited,
--   because a player can't read golf_practice_plans to learn the date.
--   (C16) golf_practice_plan_scored_drills read the score format from the
--   team's drill library, so a coach who changed "makes out of 10" to 20
--   changed a plan already published, and a saved 8 of 10 read as 8 of 20.
-- WHAT:
--   (1) golf_practice_plan_versions_score_format, BEFORE INSERT on
--       golf_practice_plan_versions: adds scoreFormat to each team drill card
--       in body.drills (null when unscored). Same shape of trigger as
--       golf_practice_plan_versions_own_time.
--   (2) golf_practice_plan_scored_drills: format, name and points come from
--       that card. A version whose card has no scoreFormat (published before
--       this file) reads the library, as today.
--   (3) golf_practice_drill_result_record: a player's save before the plan's
--       own start (else its event's) raises practice_score_early. Coaches and
--       make-ups are not limited.
--   (4) golf_practice_drill_result_dates(uuid[]), new and read only: when the
--       practice behind a plan starts, for the team's coach or a player with
--       a result in that plan.
--   No stored version, plan or result is changed.
-- WHO: (2) and (3) keep their grants, (4) is for authenticated and
--   service_role, (1) can't be called.
-- APP: the app half goes live FIRST; this file only after it, never before.
--   The app half is the code in this stack: a publish freezes each card's
--   scoreFormat and the plan's drift check reads it back
--   (src/app/golf/actions/practice-publish.ts,
--   src/lib/coachhelm/v3/practice-plan/lifecycle.ts), a refused early score
--   reads "Scores open when practice starts." (scoreErrorOf in
--   src/lib/golf/practice-scores.ts), and results are listed by their
--   practice's date from golf_practice_drill_result_dates
--   (src/clubhouse/data/practice-scores.ts).
--   App first, file later is safe: the date read is optional, and before this
--   file the app reads the library's format and orders by entry time, as
--   today; the page itself keeps the keys closed until the start.
--   File first, app later is NOT safe: main has no text for
--   practice_score_early (git grep finds none under src/), so a player's early
--   save would be refused with a message the app can't word, and a publish
--   from an app without the freeze would still get scoreFormat from the
--   trigger on cards its drift check does not know.
-- ORDER: after 20261217200000 (golf_practice_plans.starts_at) and
--   20261203090100.
-- LOCKS: CREATE TRIGGER takes SHARE ROW EXCLUSIVE on
--   golf_practice_plan_versions for an instant. lock_timeout 3s.
-- RISK: low to medium. A coach who scores a drill that was unscored when the
--   plan went out must publish again for players to score it; the plan says
--   the drill was updated since publish.
-- ROLLBACK: supabase/rollbacks/
--   20261223070200_golf_practice_scores_published_format.rollback.sql
-- TEST: supabase/tests/rls/golf_practice_drill_results.sql, sections 8 to 10
-- VERIFY: SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid =
-- VERIFY: 'public.golf_practice_plan_versions'::regclass AND tgname =
-- VERIFY: 'golf_practice_plan_versions_score_format' AND tgenabled = 'O';
-- VERIFY: SELECT 1 FROM pg_catalog.pg_proc WHERE oid =
-- VERIFY: 'public.golf_practice_drill_result_record(uuid, text, uuid, uuid,
-- VERIFY: integer)'::regprocedure AND prosecdef AND 'search_path=""' = ANY
-- VERIFY: (proconfig) AND prosrc LIKE '%practice_score_early%' AND prosrc
-- VERIFY: LIKE '%WHERE v_coach OR r.entered_by = v_uid%';
-- VERIFY: SELECT 1 FROM pg_catalog.pg_proc WHERE oid =
-- VERIFY: 'public.golf_practice_plan_scored_drills(uuid)'::regprocedure AND
-- VERIFY: prosecdef AND prosrc LIKE '%scoreFormat%';
-- VERIFY: SELECT 1 WHERE has_function_privilege('authenticated',
-- VERIFY: 'public.golf_practice_drill_result_dates(uuid[])', 'EXECUTE') AND
-- VERIFY: NOT has_function_privilege('anon',
-- VERIFY: 'public.golf_practice_drill_result_dates(uuid[])', 'EXECUTE');

SET LOCAL lock_timeout = '3s';

-- (1) A publish freezes each team drill's score format ----------------------
CREATE OR REPLACE FUNCTION public.golf_practice_plan_versions_score_format()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_drill record;
BEGIN
  IF pg_catalog.jsonb_typeof(NEW.body) = 'object'
     AND pg_catalog.jsonb_typeof(NEW.body -> 'drills') = 'object' THEN
    FOR v_drill IN
      SELECT c.key, d.score_format
        FROM pg_catalog.jsonb_each(NEW.body -> 'drills') AS c(key, value)
        JOIN public.golf_team_drills d
          ON d.team_id = NEW.team_id
         AND c.key = 'team:' || d.id::text
       WHERE pg_catalog.jsonb_typeof(c.value) = 'object'
    LOOP
      NEW.body := pg_catalog.jsonb_set(
          NEW.body, ARRAY['drills', v_drill.key, 'scoreFormat'],
          COALESCE(v_drill.score_format, 'null'::jsonb), true);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.golf_practice_plan_versions_score_format()
FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS golf_practice_plan_versions_score_format
ON public.golf_practice_plan_versions;
CREATE TRIGGER golf_practice_plan_versions_score_format
BEFORE INSERT
ON public.golf_practice_plan_versions
FOR EACH ROW
EXECUTE FUNCTION public.golf_practice_plan_versions_score_format();

-- (2) The scored drills in a plan's live version ----------------------------
-- 20261201140000's body: the same rows, order and access. The format, name
--   and points now come from the card the version froze.
CREATE OR REPLACE FUNCTION public.golf_practice_plan_scored_drills(
    p_plan uuid
)
RETURNS TABLE (
    team_id uuid,
    block_id text,
    drill_id uuid,
    name text,
    score_format jsonb,
    scoring jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT ON (b.ord, d.id)
         v.team_id, b.value ->> 'id', d.id,
         CASE WHEN f.frozen THEN COALESCE(f.card ->> 'name', d.name)
              ELSE d.name END,
         f.score_format,
         CASE WHEN f.frozen THEN NULLIF(f.card -> 'scoring', 'null'::jsonb)
              ELSE d.scoring END
    FROM public.golf_practice_plan_versions v
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(v.body -> 'blocks') = 'array'
             THEN v.body -> 'blocks' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS b(value, ord)
    CROSS JOIN LATERAL (
      SELECT b.value -> 'drill' AS ref
       WHERE b.value ->> 'kind' = 'team'
      UNION ALL
      SELECT s.value -> 'drill'
        FROM pg_catalog.jsonb_array_elements(
            CASE WHEN b.value ->> 'kind' = 'stations'
                     AND pg_catalog.jsonb_typeof(b.value -> 'stations') = 'array'
                 THEN b.value -> 'stations' ELSE '[]'::jsonb END
        ) AS s(value)
    ) r
    JOIN public.golf_team_drills d
      ON d.team_id = v.team_id
     AND r.ref ->> 'src' = 'team'
     AND d.id::text = r.ref ->> 'id'
    CROSS JOIN LATERAL (
      SELECT c.card,
             COALESCE(c.card ? 'scoreFormat', false) AS frozen,
             CASE WHEN COALESCE(c.card ? 'scoreFormat', false)
                  THEN NULLIF(c.card -> 'scoreFormat', 'null'::jsonb)
                  ELSE d.score_format END AS score_format
        FROM (SELECT v.body -> 'drills' -> ('team:' || d.id::text) AS card) c
    ) f
   WHERE v.plan_id = p_plan
     AND v.is_live
     AND f.score_format IS NOT NULL
     AND (SELECT auth.uid()) IS NOT NULL
     AND (
       public.is_golf_team_coach(v.team_id)
       OR (
         public.is_golf_team_player(v.team_id)
         AND (
           (v.kind = 'event' AND EXISTS (
              SELECT 1 FROM public.golf_events e
               WHERE e.id = v.event_id
                 AND COALESCE(e.status, '') <> 'cancelled'
                 AND e.cancelled_at IS NULL))
           OR (v.kind = 'makeup' AND EXISTS (
              SELECT 1 FROM public.golf_players gp
               WHERE gp.id = v.for_player_id
                 AND gp.user_id = (SELECT auth.uid())))
         )
       )
     )
   ORDER BY b.ord, d.id;
$$;
REVOKE ALL ON FUNCTION public.golf_practice_plan_scored_drills(uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_plan_scored_drills(uuid)
TO authenticated, service_role;

-- (3) One score, entered or replaced ----------------------------------------
-- 20261203090100's body with one check added: practice_score_early.
CREATE OR REPLACE FUNCTION public.golf_practice_drill_result_record(
    p_plan uuid,
    p_block text,
    p_drill uuid,
    p_player uuid,
    p_value integer
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_team uuid;
  v_format jsonb;
  v_coach boolean;
  v_version integer;
  v_attempts integer;
  v_opens timestamptz;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'practice_score_forbidden' USING ERRCODE = '42501';
  END IF;
  -- The access rules live in one place: the read players and coaches share.
  SELECT s.team_id, s.score_format INTO v_team, v_format
    FROM public.golf_practice_plan_scored_drills(p_plan) s
   WHERE s.block_id = p_block AND s.drill_id = p_drill
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'practice_score_unavailable';
  END IF;
  v_coach := public.is_golf_team_coach(v_team);
  IF NOT v_coach AND NOT EXISTS (
    SELECT 1 FROM public.golf_players gp
     WHERE gp.id = p_player AND gp.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'practice_score_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.golf_team_members m
     WHERE m.team_id = v_team AND m.player_id = p_player
       AND m.status = 'active'::public.team_member_status
  ) THEN
    RAISE EXCEPTION 'practice_score_player_not_on_team';
  END IF;
  -- A player's score waits for the practice to start: the plan's own start,
  --   or its calendar event's. A coach may enter one early; a make-up has no
  --   start, and a player does it when they can.
  IF NOT v_coach THEN
    SELECT COALESCE(p.starts_at, e.start_time) INTO v_opens
      FROM public.golf_practice_plans p
      JOIN public.golf_events e ON e.id = p.event_id
     WHERE p.id = p_plan AND p.kind = 'event';
    IF v_opens > pg_catalog.now() THEN
      RAISE EXCEPTION 'practice_score_early';
    END IF;
  END IF;
  SELECT v.version INTO v_version
    FROM public.golf_practice_plan_versions v
   WHERE v.plan_id = p_plan AND v.is_live;
  IF v_format ->> 'type' = 'makes' THEN
    v_attempts := (v_format ->> 'attempts')::integer;
    IF p_value IS NULL OR p_value < 0 OR p_value > v_attempts THEN
      RAISE EXCEPTION 'practice_score_value';
    END IF;
  ELSE
    v_attempts := NULL;
    IF p_value IS NULL OR p_value < -1000 OR p_value > 1000 THEN
      RAISE EXCEPTION 'practice_score_value';
    END IF;
  END IF;
  -- A player never replaces a score their coach entered. The check is the
  --   conflict update's own WHERE, read against the row it locked, so it
  --   holds when a coach's first score lands while the player's is on its
  --   way (a read before the insert finds no row then, and locks nothing).
  --   A refused update returns no row.
  INSERT INTO public.golf_practice_drill_results AS r
      (team_id, plan_id, version, block_id, drill_id, player_id, format,
       value, attempts, entered_by)
  VALUES
      (v_team, p_plan, v_version, p_block, p_drill, p_player,
       v_format ->> 'type', p_value, v_attempts, v_uid)
  ON CONFLICT (plan_id, block_id, drill_id, player_id) DO UPDATE
     SET version = excluded.version,
         format = excluded.format,
         value = excluded.value,
         attempts = excluded.attempts,
         entered_by = excluded.entered_by,
         entered_at = pg_catalog.now()
   WHERE v_coach OR r.entered_by = v_uid
  RETURNING r.id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'practice_score_coach_entered';
  END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.golf_practice_drill_result_record(
    uuid, text, uuid, uuid, integer
) FROM public,
anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_drill_result_record(
    uuid, text, uuid, uuid, integer
) TO authenticated,
service_role;

-- (4) When the practice behind a result was ---------------------------------
CREATE OR REPLACE FUNCTION public.golf_practice_drill_result_dates(
    p_plans uuid[]
)
RETURNS TABLE (plan_id uuid, practice_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, COALESCE(p.starts_at, e.start_time)
    FROM public.golf_practice_plans p
    JOIN public.golf_events e ON e.id = p.event_id
   WHERE p.id = ANY (p_plans)
     AND p.kind = 'event'
     AND (SELECT auth.uid()) IS NOT NULL
     AND (
       public.is_golf_team_coach(p.team_id)
       OR EXISTS (
         SELECT 1
           FROM public.golf_practice_drill_results r
           JOIN public.golf_players gp ON gp.id = r.player_id
          WHERE r.plan_id = p.id
            AND gp.user_id = (SELECT auth.uid()))
     );
$$;
REVOKE ALL ON FUNCTION public.golf_practice_drill_result_dates(uuid[])
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_drill_result_dates(uuid[])
TO authenticated, service_role;
