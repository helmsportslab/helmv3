-- Undoes 20261223090300_golf_group_rename_and_hand_over.sql.
-- The app needs no change first: its controls say renaming is not set up.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. Nothing is lost: names and makers stay as they are now.
--
-- VERIFY: select 1 where to_regprocedure('public.golf_rename_group(uuid, text)') is null
-- VERIFY:   and to_regprocedure('public.golf_hand_over_group(uuid, uuid)') is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.golf_group_admin_ready();
DROP FUNCTION IF EXISTS public.golf_rename_group(uuid, text);
DROP FUNCTION IF EXISTS public.golf_hand_over_group(uuid, uuid);
