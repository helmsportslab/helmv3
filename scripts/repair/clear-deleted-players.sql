-- Players who deleted their account before 20261223040000 was applied.
--
-- That migration clears a player's classes, goals, chats and notes when their
-- sign-in is deleted. It does nothing for accounts deleted earlier. This does
-- the same for those: rows with anonymized_at set and no sign-in.
--
-- Count on production, read only, 2026-12-22: 1 player.
--
-- NOT RUN. It deletes data and can't be undone, so it waits for Nick's yes.
--
-- 1. Look first. This changes nothing.
SELECT
    count(*) AS players,
    (
        SELECT count(*) FROM public.golf_rounds AS r
        INNER JOIN public.golf_players AS q ON r.player_id = q.id
        WHERE q.user_id IS NULL AND q.anonymized_at IS NOT NULL
    ) AS rounds_that_stay
FROM public.golf_players
WHERE user_id IS NULL AND anonymized_at IS NOT NULL;

-- 2. Then, on a yes, swap ROLLBACK for COMMIT.
BEGIN;

SELECT helm_private.golf_player_forget(id)
FROM public.golf_players
WHERE user_id IS NULL AND anonymized_at IS NOT NULL;

UPDATE public.golf_players
SET handicap = NULL, handicap_index = NULL
WHERE user_id IS NULL AND anonymized_at IS NOT NULL;

ROLLBACK;
