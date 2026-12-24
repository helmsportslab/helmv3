-- Undoes 20261223090400_golf_message_edit_window.sql.
-- The app still refuses edits after 15 minutes until it is changed back too.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. The earlier words of every edited message are deleted. Copy
-- golf_message_edits first if they are wanted.
--
-- VERIFY: select 1 where to_regclass('public.golf_message_edits') is null
-- VERIFY:   and not exists (select 1 from pg_trigger where tgname in
-- VERIFY:   ('golf_messages_edit_window', 'golf_messages_keep_history'))
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS golf_messages_keep_history ON public.golf_messages;
DROP TRIGGER IF EXISTS golf_messages_edit_window ON public.golf_messages;
DROP FUNCTION IF EXISTS public.golf_messages_keep_history();
DROP FUNCTION IF EXISTS public.golf_messages_edit_window();
DROP TABLE IF EXISTS public.golf_message_edits;
