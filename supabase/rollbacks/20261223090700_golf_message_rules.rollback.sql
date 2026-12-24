-- Undoes 20261223090700_golf_message_rules.sql.
-- The app applies the same rules itself and works without them.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. The rules are the app's only again.
--
-- VERIFY: select 1 where not exists (select 1 from pg_trigger where tgname = 'golf_messages_rules')
-- VERIFY:   and not exists (select 1 from pg_policies where policyname = 'golf_participants_delete_leavable')
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS golf_participants_delete_leavable ON public.golf_conversation_participants;
DROP FUNCTION IF EXISTS public.golf_conversation_can_leave(uuid);
DROP TRIGGER IF EXISTS golf_messages_rules ON public.golf_messages;
DROP FUNCTION IF EXISTS public.golf_messages_rules();
