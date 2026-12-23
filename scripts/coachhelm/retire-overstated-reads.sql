-- Open CoachHelm reads that say more than their shots show (CH-C53 to C56).
-- NOT APPLIED.
--
-- One-off production data repair. Nick runs it, or says yes to it by name,
-- after the app fix is live. No schema change, and nothing is deleted: each
-- read is archived the way the engine archives one it no longer stands by.
-- The next run of the engine writes a read again, in the new words, for every
-- player whose shots still support it. It sends nothing. As written it ends
-- in ROLLBACK, so a run only prints the counts; change that line to COMMIT to
-- keep the change.
--
-- Which reads: the current engine's own (v3), picked by the old sentence, so
-- a read already rewritten in the new words is left alone.
--   own notes     words that name our own research notes
--   recovery      leaves after rough and sand that averaged missed greens in
--   sand          bunker reads that blame the bunker shot or the putt after it
--                 (one that names no cause stays)
--   downhill      downhill putts said to show no gap past 6 feet
--
-- Left alone, like the engine's own sweep: a read a coach acknowledged or
-- addressed, a resolved read, a dismissed one. The first list counts those that
-- still hold an old sentence, so they are not skipped in silence.

BEGIN;

CREATE TEMP TABLE overstated ON COMMIT DROP AS
WITH old_words AS (
  SELECT
    i.id,
    i.player_id,
    i.lifecycle_state,
    CASE
      WHEN i.title ILIKE '%research doc%' OR i.content ILIKE '%research doc%'
        THEN 'own notes'
      WHEN i.evidence->>'metric' = 'recovery_proximity_rough_sand'
        AND i.content ILIKE '%the average leave was%'
        THEN 'recovery'
      WHEN i.signature LIKE 'v3:scrambling:%'
        AND (
          i.content ILIKE '%the bunker fine%'
          OR i.content ILIKE '%leaving balls in the bunker%'
        )
        THEN 'sand'
      WHEN i.evidence->>'metric' = 'putt_slope_downhill_penalty_pct'
        AND i.content ILIKE '%inside 6 ft and not beyond it%'
        THEN 'downhill'
    END AS why,
    -- The same test as the engine's sweep. A row with no status is an open
    -- read to the app, so it counts as one here.
    coalesce(i.status, 'active') = 'active'
      AND i.lifecycle_state
        IN ('tentative', 'detected', 'matured')
      AND i.acknowledged_at IS NULL
      AND i.addressed_at IS NULL AS open_read
  FROM public.golf_coach_insights i
  WHERE i.engine_version = 'v3'
    AND i.lifecycle_state <> 'archived'
)
SELECT id, player_id, lifecycle_state, why, open_read
FROM old_words
WHERE why IS NOT NULL;

-- By reason: how many it archives, for how many players, how many it leaves.
SELECT
  why,
  count(*) FILTER (WHERE open_read) AS archives,
  count(DISTINCT player_id) FILTER (WHERE open_read) AS players,
  count(*) FILTER (WHERE NOT open_read) AS left_alone
FROM overstated
GROUP BY why
ORDER BY why;

UPDATE public.golf_coach_insights i
SET lifecycle_state = 'archived',
    archived_at = now(),
    updated_at = now(),
    metadata = coalesce(i.metadata, '{}'::jsonb) || jsonb_build_object(
      'archived_by', 'retire-overstated-reads',
      'archive_reason', o.why,
      'retracted_at', now()
    )
FROM overstated o
WHERE i.id = o.id
  AND o.open_read
  AND i.lifecycle_state = o.lifecycle_state;

-- Asked of the whole table again, not of the rows picked above. Must be 0.
SELECT count(*) AS still_open
FROM public.golf_coach_insights i
WHERE i.engine_version = 'v3'
  AND coalesce(i.status, 'active') = 'active'
  AND i.lifecycle_state
    IN ('tentative', 'detected', 'matured')
  AND i.acknowledged_at IS NULL
  AND i.addressed_at IS NULL
  AND (
    i.title ILIKE '%research doc%'
    OR i.content ILIKE '%research doc%'
    OR (i.evidence->>'metric' = 'recovery_proximity_rough_sand'
      AND i.content ILIKE '%the average leave was%')
    OR (i.signature LIKE 'v3:scrambling:%'
      AND (i.content ILIKE '%the bunker fine%'
        OR i.content ILIKE '%leaving balls in the bunker%'))
    OR (i.evidence->>'metric' = 'putt_slope_downhill_penalty_pct'
      AND i.content ILIKE '%inside 6 ft and not beyond it%')
  );

ROLLBACK;
