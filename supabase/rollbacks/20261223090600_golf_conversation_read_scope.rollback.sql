-- Undoes 20261223090600_golf_conversation_read_scope.sql.
-- The app works before and after it.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. Every coach and player reads every group's row on their team again.
--
-- VERIFY: select 1 from pg_policies where schemaname = 'public' and tablename = 'golf_conversations'
-- VERIFY:   and policyname = 'golf_conversations_select_v2' and position('is_team_chat' in qual) > 0
SET LOCAL lock_timeout = '5s';

ALTER POLICY golf_conversations_select_v2 ON public.golf_conversations
USING (
  id IN (SELECT public.user_conversation_ids((SELECT auth.uid())))
  OR (((is_team_chat = true) OR (is_team_channel = true)) AND public.is_golf_team_coach(team_id))
  OR (((is_team_chat = true) OR (is_team_channel = true)) AND public.is_golf_team_player(team_id))
);
