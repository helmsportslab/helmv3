-- Undoes 20261223080000_golf_announcement_marks.sql. The app needs no change
-- first: it reads both columns on their own and shows nothing without them.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Which posts were edited or lost a file is forgotten.
--
-- VERIFY: select 1 where not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_announcements' and column_name in ('removed_attachments',
-- VERIFY:   'edited_at'))
-- VERIFY:   and to_regprocedure('helm_private.golf_documents_mark_posts()')
-- VERIFY:   is null
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS golf_documents_mark_posts ON public.golf_documents;
DROP TRIGGER IF EXISTS golf_announcements_mark_edited
ON public.golf_announcements;
DROP FUNCTION IF EXISTS helm_private.golf_documents_mark_posts();
DROP FUNCTION IF EXISTS helm_private.golf_announcements_mark_edited();
ALTER TABLE public.golf_announcements
DROP COLUMN IF EXISTS removed_attachments,
DROP COLUMN IF EXISTS edited_at;
