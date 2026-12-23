-- Open approach and driver reads scored the old way (CH-C51, CH-C52).
-- NOT APPLIED.
--
-- One-off production data repair. Nick runs it, or says yes to it by name,
-- after the app fix is live. No schema change, and nothing is deleted: each
-- read is archived the way the engine archives one it no longer stands by.
-- The next run of the engine writes a read again, scored the new way, for
-- every player whose shots still support it. It sends nothing. As written it
-- ends in ROLLBACK, so a run only prints the counts; change that line to
-- COMMIT to keep the change.
--
-- Which reads: the current engine's own (v3), picked by the old unit, so a
-- read already rewritten is left alone.
--   approach      a greens-hit percent, where the read now measures feet left
--   driver        a fairway percent, where the read now measures strokes on
--                 holes of the same par and length
--
-- Left alone, like the engine's own sweep: a read a coach acknowledged or
-- addressed, a resolved read, a dismissed one. The first list counts them.

BEGIN;

CREATE TEMP TABLE old_scoring ON COMMIT DROP AS
SELECT
  i.id,
  i.player_id,
  i.lifecycle_state,
  CASE i.insight_type
    WHEN 'approach_miss' THEN 'approach'
    ELSE 'driver'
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
  AND i.insight_type IN ('approach_miss', 'tee_strategy')
  AND i.evidence->>'unit' = 'percent';

-- By reason: how many it archives, for how many players, how many it leaves.
SELECT
  why,
  count(*) FILTER (WHERE open_read) AS archives,
  count(DISTINCT player_id) FILTER (WHERE open_read) AS players,
  count(*) FILTER (WHERE NOT open_read) AS left_alone
FROM old_scoring
GROUP BY why
ORDER BY why;

UPDATE public.golf_coach_insights i
SET lifecycle_state = 'archived',
    archived_at = now(),
    updated_at = now(),
    metadata = coalesce(i.metadata, '{}'::jsonb) || jsonb_build_object(
      'archived_by', 'retire-old-approach-and-driver-reads',
      'archive_reason', o.why || ' scored the old way',
      'retracted_at', now()
    )
FROM old_scoring o
WHERE i.id = o.id
  AND o.open_read
  AND i.lifecycle_state = o.lifecycle_state;

-- Asked of the whole table again, not of the rows picked above. Must be 0.
SELECT count(*) AS still_open
FROM public.golf_coach_insights i
WHERE i.engine_version = 'v3'
  AND i.insight_type IN ('approach_miss', 'tee_strategy')
  AND i.evidence->>'unit' = 'percent'
  AND coalesce(i.status, 'active') = 'active'
  AND i.lifecycle_state
    IN ('tentative', 'detected', 'matured')
  AND i.acknowledged_at IS NULL
  AND i.addressed_at IS NULL;

ROLLBACK;
