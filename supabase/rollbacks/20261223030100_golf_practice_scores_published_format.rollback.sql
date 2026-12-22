-- Rolls back 20261223030100: puts back the bodies 20261201140000 and
--   20261203090100 left, and drops the freeze and the dates read. Versions
--   published in between keep scoreFormat in their cards; the old read
--   ignores it. No score is changed.
SET LOCAL lock_timeout = '3s';

DROP TRIGGER IF EXISTS golf_practice_plan_versions_score_format
ON public.golf_practice_plan_versions;
DROP FUNCTION IF EXISTS public.golf_practice_plan_versions_score_format();
DROP FUNCTION IF EXISTS public.golf_practice_drill_result_dates(uuid[]);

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
         v.team_id, b.value ->> 'id', d.id, d.name, d.score_format, d.scoring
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
   WHERE v.plan_id = p_plan
     AND v.is_live
     AND d.score_format IS NOT NULL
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

-- The grants of 20261201140000. CREATE OR REPLACE keeps them; they are
--   restated so a re-run states them.
REVOKE ALL ON FUNCTION public.golf_practice_drill_result_record(
    uuid, text, uuid, uuid, integer
) FROM public,
anon;
GRANT EXECUTE ON FUNCTION public.golf_practice_drill_result_record(
    uuid, text, uuid, uuid, integer
) TO authenticated,
service_role;
