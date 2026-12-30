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
-- Left alone: a read somebody acknowledged, addressed or acted on (a goal, a
-- focus area, a correction, a saved action or an added drill), a resolved read
-- and a dismissed one. The first list counts them. A player's rating (thumbs
-- up or down), or a note left with one, does not count as acting on a read, so
-- it does not keep one.
--
-- RUN ORDER, for these four scripts:
--   1 to 3  the retire scripts: retire-overstated-reads.sql,
--           retire-old-approach-and-driver-reads.sql,
--           retire-reads-with-no-cost.sql
--   4       attach-drills-to-open-reads.sql, last
-- An added drill counts as acting on a read, so running attach-drills first
-- would keep every read here.

BEGIN;

-- A read somebody acted on. Any drill counts, because the only drills on these
-- old reads are ones a player added.
CREATE TEMP VIEW acted_on AS
SELECT origin_insight_id AS insight_id FROM public.golf_goals
WHERE origin_insight_id IS NOT NULL
UNION
SELECT from_insight_id FROM public.golf_player_focus_areas
WHERE from_insight_id IS NOT NULL
UNION
SELECT insight_id FROM public.golf_coachhelm_corrections
WHERE insight_id IS NOT NULL
UNION
SELECT insight_id FROM public.golf_insight_action
UNION
SELECT insight_id FROM public.golf_insight_drill_attachments;

-- A view, not a copy, so each step below reads the table as it is then.
CREATE TEMP VIEW overstated AS
WITH old_words AS (
  SELECT
    i.id,
    i.player_id,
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
    -- The engine's own test for an open read, and nobody has acted on it. A row
    -- with no status is an open read to the app, so it counts as one here.
    coalesce(i.status, 'active') = 'active'
      AND i.lifecycle_state
        IN ('tentative', 'detected', 'matured')
      AND i.acknowledged_at IS NULL
      AND i.addressed_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM acted_on a WHERE a.insight_id = i.id
      ) AS open_read
  FROM public.golf_coach_insights i
  WHERE i.engine_version = 'v3'
    AND i.lifecycle_state <> 'archived'
)
SELECT id, player_id, why, open_read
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

-- Everything is asked again as it writes, so a read somebody picks up while
-- this runs is left alone too.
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
  AND coalesce(i.status, 'active') = 'active'
  AND i.lifecycle_state IN ('tentative', 'detected', 'matured')
  AND i.acknowledged_at IS NULL
  AND i.addressed_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM acted_on a WHERE a.insight_id = i.id
  );

-- The view reads the whole table each time, so this asks about every read
-- again, not only the ones picked above. Must be 0.
SELECT count(*) AS still_open FROM overstated WHERE open_read;

DROP VIEW overstated;
DROP VIEW acted_on;

ROLLBACK;
