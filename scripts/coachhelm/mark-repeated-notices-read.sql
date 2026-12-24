-- Repeated CoachHelm notices in the bell (SET-C7 / settings-18). NOT APPLIED.
--
-- One-off production data repair. Nick runs it, or says yes to it by name,
-- after the app fix is live. No schema change, and nothing is deleted: the
-- older copies of an unread notice are marked read, the newest stays unread.
-- It sends nothing. As written it ends in ROLLBACK, so a run only prints the
-- two counts; change that line to COMMIT to keep the change.
--
-- "The same notice" is the rule dispatch.ts now uses (sameNoticeKeys): same
-- person, same kind, and the same round or goal where the notice names one.

BEGIN;

CREATE TEMP TABLE repeated_notices ON COMMIT DROP AS
SELECT id, user_id
FROM (
  SELECT
    id,
    user_id,
    row_number() OVER (
      PARTITION BY
        user_id,
        data->>'coachhelm_category',
        data->>'roundId',
        data->>'goalId',
        data->>'kind'
      ORDER BY created_at DESC, id DESC
    ) AS copy
  FROM public.notifications
  WHERE read_at IS NULL
    AND data->>'coachhelm_category' IS NOT NULL
) ranked
WHERE copy > 1;

-- What it would mark read: rows, and how many people they belong to.
SELECT count(*) AS repeated_rows, count(DISTINCT user_id) AS people
FROM repeated_notices;

UPDATE public.notifications n
SET read = true, read_at = now()
FROM repeated_notices r
WHERE n.id = r.id AND n.read_at IS NULL;

-- Must be 0: no person has two unread copies left.
SELECT count(*) AS still_repeated
FROM (
  SELECT 1
  FROM public.notifications
  WHERE read_at IS NULL AND data->>'coachhelm_category' IS NOT NULL
  GROUP BY user_id, data->>'coachhelm_category', data->>'roundId',
           data->>'goalId', data->>'kind'
  HAVING count(*) > 1
) left_over;

ROLLBACK;
