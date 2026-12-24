-- A group's row is read by the people in it; only the Team Channel is the whole
-- team's.
--
-- Why. The read rule for golf_conversations gave every coach and player on a
-- team the row of every group of that team, with its name and who made it,
-- though only its members can read what is said in it.
--
-- What. golf_conversations_select_v2: the caller's own chats, chats they made
-- (the app reads a new chat back before anyone has a seat), and the team's
-- Team Channel for its coaches and players.
--
-- The app before and after this lists chats by seat, so neither changes what it
-- shows. Home's team chat card now reads the Team Channel by name of its flag.
--
-- Rows: none changed.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_policies where schemaname = 'public' and tablename =
-- VERIFY:   'golf_conversations' and policyname =
-- VERIFY:     'golf_conversations_select_v2'
-- VERIFY:   and position('is_team_chat' in qual) = 0
-- VERIFY:   and position('created_by' in qual) > 0
SET LOCAL lock_timeout = '5s';

ALTER POLICY golf_conversations_select_v2 ON public.golf_conversations
USING (
    id IN (SELECT public.user_conversation_ids((SELECT auth.uid())))
    OR created_by = (SELECT auth.uid())
    OR (
        is_team_channel IS TRUE
        AND (
            public.is_golf_team_coach(team_id)
            OR public.is_golf_team_player(team_id)
        )
    )
);
