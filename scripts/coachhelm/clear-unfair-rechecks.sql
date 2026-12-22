-- Clear the recheck results that graded a read on its own rounds. NOT APPLIED.
--
-- One-off data repair for golf_coach_insights. Nick decides whether and when it runs. No schema change.
-- Everything is in one transaction that ends in ROLLBACK, so running the file as it is changes nothing;
-- replace the final ROLLBACK with COMMIT to keep it. Run it on staging first.
--
-- Why: until the "check a read only on rounds after it" change, the nightly step compared a read with the
-- newest 15 rounds or the last 90 days, which are mostly the rounds the read was made from. Those results
-- have no "since" date. Every result saved after the change has one.
--
-- What it clears, only on live reads whose saved recheck has no "since":
--   metadata.coachhelm_lifecycle: recheck, checkpoints_held, cleared_at_checkpoint, cleared_at, reopened_at
--   evidence.recheck
-- What it leaves: first_claim, checkpoints_seen, pairs of opposite reads, reads under review, the coach's
-- status, and every archived read (a read an old recheck archived stays archived; count 3 below shows how many).
--
-- Way back: the backup table below holds each row's metadata and evidence as they were. To undo:
--   UPDATE golf_coach_insights i SET metadata = b.metadata, evidence = b.evidence
--   FROM coachhelm_recheck_backup b WHERE b.id = i.id;
-- It has row security on and no policies, so only the owner can read it. Drop it once the result is accepted.

BEGIN;

-- 1. Fresh count before. Read it before going on.
SELECT count(*) AS reads_to_clear,
       count(*) FILTER (WHERE metadata #>> '{coachhelm_lifecycle,recheck,outcome}' = 'holds')   AS saved_as_held,
       count(*) FILTER (WHERE metadata #>> '{coachhelm_lifecycle,recheck,outcome}' = 'cleared') AS saved_as_cleared
FROM golf_coach_insights
WHERE engine_version = 'v3'
  AND lifecycle_state IN ('tentative', 'detected', 'matured', 'addressed')
  AND metadata #> '{coachhelm_lifecycle,recheck}' IS NOT NULL
  AND metadata #>> '{coachhelm_lifecycle,recheck,since}' IS NULL;

-- 2. Keep what is there now.
CREATE TABLE coachhelm_recheck_backup AS
SELECT id, metadata, evidence, now() AS saved_at
FROM golf_coach_insights
WHERE engine_version = 'v3'
  AND lifecycle_state IN ('tentative', 'detected', 'matured', 'addressed')
  AND metadata #> '{coachhelm_lifecycle,recheck}' IS NOT NULL
  AND metadata #>> '{coachhelm_lifecycle,recheck,since}' IS NULL;
ALTER TABLE coachhelm_recheck_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON coachhelm_recheck_backup FROM anon, authenticated;

UPDATE golf_coach_insights i
SET metadata = jsonb_set(
      i.metadata,
      '{coachhelm_lifecycle}',
      (i.metadata -> 'coachhelm_lifecycle') - ARRAY['recheck', 'checkpoints_held', 'cleared_at_checkpoint', 'cleared_at', 'reopened_at']
    ),
    evidence = i.evidence - 'recheck'
FROM coachhelm_recheck_backup b
WHERE b.id = i.id;

-- 3. After. The first number is 0; the second is reads an old recheck archived, left as they are.
SELECT count(*) FILTER (WHERE lifecycle_state IN ('tentative', 'detected', 'matured', 'addressed')) AS still_to_clear,
       count(*) FILTER (WHERE lifecycle_state = 'archived' AND metadata ->> 'resolved_by' = 'engine-recheck') AS archived_by_an_old_recheck
FROM golf_coach_insights
WHERE engine_version = 'v3'
  AND metadata #> '{coachhelm_lifecycle,recheck}' IS NOT NULL
  AND metadata #>> '{coachhelm_lifecycle,recheck,since}' IS NULL;

ROLLBACK;
