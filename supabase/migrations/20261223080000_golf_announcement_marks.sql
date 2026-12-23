-- A post can say that it was edited, and that a file it carried was removed.
--
-- Why. A coach's delete in Documents takes the file off every post that
-- carried it, and the post says nothing. An edited post looks the same as one
-- nobody touched, so players can't tell what they signed off on changed.
--
-- What.
-- 1. golf_announcements.removed_attachments: how many files were deleted from
--    under the post. A trigger on golf_documents counts them, whichever way
--    the file is deleted.
-- 2. golf_announcements.edited_at: when the words of a post that is out last
--    changed. A trigger sets it, so no writer can forget to. updated_at can't
--    serve: it also moves when delivery flags are written.
--
-- Old posts stay at 0 and null: nobody recorded either before today, and a
-- guess would be wrong. The app from before this never reads the columns, and
-- the app after it reads them on their own and shows nothing if they are not
-- here yet, so either order of deploy and migration is safe.
--
-- Rows (counted live 2026-12-22): see the pull request. No row is rewritten:
-- both columns are added with a constant default or none.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select count(*) from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_announcements' and column_name in ('removed_attachments',
-- VERIFY:   'edited_at')) = 2
-- VERIFY:   and exists (select 1 from pg_trigger where tgrelid =
-- VERIFY:   'public.golf_documents'::regclass and tgname =
-- VERIFY:   'golf_documents_mark_posts')
-- VERIFY:   and exists (select 1 from pg_trigger where tgrelid =
-- VERIFY:   'public.golf_announcements'::regclass and tgname =
-- VERIFY:   'golf_announcements_mark_edited')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'helm_private.golf_documents_mark_posts()', 'execute')
SET LOCAL lock_timeout = '5s';

-- A count of one post's files, a handful at most: far below int4's limit.
ALTER TABLE public.golf_announcements
-- squawk-ignore prefer-bigint-over-int
ADD COLUMN IF NOT EXISTS removed_attachments integer NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS edited_at timestamptz;

COMMENT ON COLUMN public.golf_announcements.removed_attachments IS
'Files deleted from Documents while this post carried them.';
COMMENT ON COLUMN public.golf_announcements.edited_at IS
'When the title or body last changed after the post was published.';

-- Definer: the count has to be right whoever deletes the file. It only adds to
-- posts that carry the file being deleted. BEFORE, because the links go with
-- the row (ON DELETE CASCADE).
CREATE OR REPLACE FUNCTION helm_private.golf_documents_mark_posts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.golf_announcements AS a
     SET removed_attachments = a.removed_attachments + 1
   WHERE a.id IN (
     SELECT l.announcement_id
       FROM public.golf_announcement_documents AS l
      WHERE l.document_id = OLD.id
   );
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.golf_documents_mark_posts()
FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS golf_documents_mark_posts ON public.golf_documents;
CREATE TRIGGER golf_documents_mark_posts
BEFORE DELETE ON public.golf_documents
FOR EACH ROW
EXECUTE FUNCTION helm_private.golf_documents_mark_posts();

CREATE OR REPLACE FUNCTION helm_private.golf_announcements_mark_edited()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.edited_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.golf_announcements_mark_edited()
FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS golf_announcements_mark_edited
ON public.golf_announcements;
CREATE TRIGGER golf_announcements_mark_edited
BEFORE UPDATE ON public.golf_announcements
FOR EACH ROW
WHEN (
    old.published_at IS NOT NULL
    AND (
        old.title IS DISTINCT FROM new.title
        OR old.body IS DISTINCT FROM new.body
    )
)
EXECUTE FUNCTION helm_private.golf_announcements_mark_edited();
