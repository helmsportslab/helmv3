-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md). Applying it lets the app
-- remove a deleted message's files for good, so it waits for Nick's yes.
-- Apply: npm run db:apply -- supabase/migrations/20261223223000_golf_deleted_message_files.sql -- noqa: LT05
--
-- Why: when a GolfHelm message is deleted, the app takes its files out of
-- storage. The database writes down who uploaded each file, and the app cannot
-- read that, so it could not be sure a file belongs to the message's sender.
--
-- What:
--   public.golf_deleted_message_files(message): the files a deleted message
--     names, each with a verdict. Only "remove" may be taken away.
--
-- It only adds one function that reads. It deletes, drops and overwrites
-- nothing. The app removes the files it answers "remove" for.
--
-- Before: until it is applied the app removes no files, and logs that it could
-- not. After: a deleted message's own files leave storage.
--
-- Risk: LOW. Read only, for the server role only, one message at a time.
--
-- Code: src/lib/golf/deleted-message-files.ts
--
-- ORDER: any time. It is quicker after 20261223050000, which adds the index on
-- storage_path.
--
-- VERIFY: select 1 where to_regprocedure('public.golf_deleted_message_files(uuid)') is not null; -- noqa: LT05
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'public.golf_deleted_message_files(uuid)', 'execute') and not has_function_privilege('anon', 'public.golf_deleted_message_files(uuid)', 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (the app then removes no files):
-- supabase/rollbacks/20261223223000_golf_deleted_message_files.rollback.sql
-- pgTAP: supabase/tests/rls/golf_deleted_message_files.sql

SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.golf_deleted_message_files(
    p_message_id uuid
)
RETURNS TABLE (storage_path text, verdict text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT
    a.storage_path,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM public.golf_content_reports r
        WHERE r.message_id = m.id
      ) THEN 'reported'
      WHEN a.storage_path !~ (
        '^conversations/' || m.conversation_id::text || '/' || m.id::text
        || '/[0-9]{10,16}_[A-Za-z0-9._-]+$'
      ) THEN 'other_place'
      WHEN EXISTS (
        SELECT 1 FROM public.golf_message_attachments x
        WHERE x.storage_path = a.storage_path AND x.message_id <> m.id
      ) THEN 'shared'
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = 'golf-attachments' AND o.name = a.storage_path
      ) THEN 'gone'
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = 'golf-attachments'
          AND o.name = a.storage_path
          AND o.owner = m.sender_id
      ) THEN 'other_owner'
      ELSE 'remove'
    END
  FROM public.golf_messages m
  JOIN public.golf_message_attachments a ON a.message_id = m.id
  WHERE m.id = p_message_id AND m.is_deleted IS TRUE
  ORDER BY 1;
$$;

COMMENT ON FUNCTION public.golf_deleted_message_files(uuid) IS
'For the server only: the files a deleted golf message names, each with '
'whether it may be removed. Only a file its sender uploaded, in that '
'message''s own folder, that no other message names and nobody reported, '
'says remove.';

REVOKE ALL ON FUNCTION public.golf_deleted_message_files(uuid)
FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.golf_deleted_message_files(uuid)
TO service_role;
