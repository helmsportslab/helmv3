-- Undoes 20261223090000_golf_account_suspensions.sql.
-- The app needs no change first: without the table it offers no suspend and says it
-- is not set up. Lift every suspension first (Admin, Reported messages), or those
-- accounts stay banned at sign in with nothing in the app left to lift them.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. The list of suspended accounts is lost; audit_log keeps the history.
--
-- VERIFY: select 1 where to_regclass('public.golf_account_suspensions') is null
-- VERIFY:   and not exists (select 1 from pg_policies where policyname like '%\_not\_suspended')
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS golf_messages_insert_not_suspended ON public.golf_messages;
DROP POLICY IF EXISTS golf_messages_update_not_suspended ON public.golf_messages;
DROP POLICY IF EXISTS golf_message_reactions_insert_not_suspended ON public.golf_message_reactions;
DROP POLICY IF EXISTS golf_message_responses_insert_not_suspended ON public.golf_message_responses;
DROP POLICY IF EXISTS golf_conversations_insert_not_suspended ON public.golf_conversations;
DROP FUNCTION IF EXISTS public.golf_is_suspended();
DROP TABLE IF EXISTS public.golf_account_suspensions;
