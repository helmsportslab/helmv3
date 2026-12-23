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
-- Which reads:
--   own notes     any read whose words name our own research notes
--   recovery      leaves after rough and sand that averaged missed greens in
--   sand          the split between the bunker shot and the putt
--   downhill      downhill putts, all of them: the new rule needs 30 putts and
--                 8 misses, and a read that meets it comes back by itself

BEGIN;

CREATE TEMP TABLE overstated ON COMMIT DROP AS
SELECT
  id,
  player_id,
  lifecycle_state,
  CASE
    WHEN title ILIKE '%research doc%' OR content ILIKE '%research doc%'
      THEN 'own notes'
    WHEN evidence->>'metric' IN
      ('recovery_proximity_rough_sand', 'short_side_proximity')
      THEN 'recovery'
    WHEN evidence->>'metric' = 'scrambling_pct_sand' THEN 'sand'
    ELSE 'downhill'
  END AS why
FROM public.golf_coach_insights
WHERE engine_version IS NOT NULL
  AND lifecycle_state <> 'archived'
  AND status <> 'dismissed'
  AND (
    title ILIKE '%research doc%'
    OR content ILIKE '%research doc%'
    OR evidence->>'metric' IN (
      'recovery_proximity_rough_sand',
      'short_side_proximity',
      'scrambling_pct_sand',
      'putt_slope_downhill_penalty_pct'
    )
  );

-- What it would archive, by reason, and how many players it touches.
SELECT why, count(*) AS reads, count(DISTINCT player_id) AS players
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
  AND i.lifecycle_state = o.lifecycle_state;

-- Must be 0: no open read still names our own notes.
SELECT count(*) AS still_open
FROM public.golf_coach_insights i
JOIN overstated o ON o.id = i.id
WHERE i.lifecycle_state <> 'archived';

ROLLBACK;
