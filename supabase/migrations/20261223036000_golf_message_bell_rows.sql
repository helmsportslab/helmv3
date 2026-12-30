-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- supabase/migrations/20261223036000_golf_message_bell_rows.sql
--
-- Why: a message's bell row was a loose copy of its first 80 characters. With
-- nothing linking the two, a resend of a message that had already landed rang
-- everybody twice (cause messages-07), and an edited or deleted message stayed
-- in the bell as it was first written (cause messages-09).
--
-- What:
--   golf_calendar_notifications.message_id: the message a bell row is about.
--     Null for every other kind of row and for message rows written before
--     this file, which cannot be matched to their message.
--   One bell row per person per message (unique on user_id, message_id). The
--     app writes the bell first and alerts only the people it wrote a row for,
--     so a second send of the same message alerts nobody twice.
--   A trigger on golf_messages keeps the bell true in the same step as the
--     write: a delete, by the sender or a coach, removes the message's bell
--     rows, and an edit rewrites their text. An edit reaches only people who
--     are still in the conversation. A poll's words are its own (question and
--     closing time) and are left alone.
--
-- No policy changes, and no existing row changes.
--
-- Risk: LOW. A nullable column with no default (no table rewrite), one unique
-- index and one foreign key over a column that is null everywhere, and one
-- AFTER UPDATE trigger that does an index lookup when the text or the deleted
-- mark of a message changes.
--
-- Code: src/lib/notifications/golf-message-fanout.ts. The app works without
-- this file: with the column missing it writes the bell as it does today, and a
-- resend it recognises as a duplicate alerts nobody.
--
-- ORDER: none. Safe before or after the app that uses it.
--
-- VERIFY: select 1 from information_schema.columns where table_schema = 'public' and table_name = 'golf_calendar_notifications' and column_name = 'message_id'; -- noqa: LT05
-- VERIFY: select 1 from pg_index i where i.indexrelid = 'public.golf_calendar_notifications_user_message_key'::regclass and i.indisunique and i.indpred is null; -- noqa: LT05
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_messages'::regclass and tgname = 'golf_messages_sync_bell' and tgenabled = 'O'; -- noqa: LT05
-- VERIFY: select 1 from pg_proc p where p.oid = 'helm_private.golf_messages_sync_bell()'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (it drops the trigger, its function,
-- the index and the column; the bell rows stay):
-- supabase/rollbacks/20261223036000_golf_message_bell_rows.rollback.sql
-- pgTAP: supabase/tests/rls/golf_message_bell_rows.sql

SET LOCAL lock_timeout = '3s';

-- The key is on a brand-new column, so every row is null and the check has
-- nothing to read. The file runs in one transaction, so NOT VALID and VALIDATE
-- cannot be split across two. lock_timeout above caps the wait for the lock.
ALTER TABLE public.golf_calendar_notifications
ADD COLUMN IF NOT EXISTS message_id uuid
-- squawk-ignore adding-foreign-key-constraint
CONSTRAINT golf_calendar_notifications_message_id_fkey
REFERENCES public.golf_messages (id) ON DELETE CASCADE;

COMMENT ON COLUMN public.golf_calendar_notifications.message_id IS
'The golf message a bell row is about. Null for other kinds of row and for '
'message rows written before 20261223036000.';

-- Not partial: PostgREST names the columns of an upsert's conflict target and
-- cannot name a predicate. Null message ids never collide.
-- Plain, not CONCURRENTLY: the apply path runs this file in one transaction,
-- where CONCURRENTLY is refused, and ADD COLUMN above already holds this
-- table's strongest lock until commit. The build reads the whole table once.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX IF NOT EXISTS golf_calendar_notifications_user_message_key
ON public.golf_calendar_notifications USING btree (user_id, message_id);

-- The unique index leads with the person. The trigger and the foreign key look
-- up by message alone. Plain for the same reason as above; every message_id is
-- still null here, so there is nothing to put in it.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_golf_calendar_notifications_message
ON public.golf_calendar_notifications USING btree (message_id)
WHERE message_id IS NOT NULL;

CREATE OR REPLACE FUNCTION helm_private.golf_messages_sync_bell()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
declare
  v_text text := pg_catalog.btrim(coalesce(new.content, ''));
begin
  if coalesce(new.is_deleted, false) then
    delete from public.golf_calendar_notifications n
     where n.message_id = new.id;
  elsif new.content is distinct from old.content
        and v_text <> ''
        and new.kind = 'text' then
    update public.golf_calendar_notifications n
       set message = case
             when pg_catalog.length(v_text) > 80
               then pg_catalog.left(v_text, 80) || '…'
             else v_text
           end
     where n.message_id = new.id
       and exists (
         select 1
           from public.golf_conversation_participants p
          where p.conversation_id = new.conversation_id
            and p.user_id = n.user_id
       );
  end if;
  return null;
end;
$$;

ALTER FUNCTION helm_private.golf_messages_sync_bell() OWNER TO postgres;
REVOKE ALL ON FUNCTION helm_private.golf_messages_sync_bell() FROM public;
REVOKE ALL ON FUNCTION helm_private.golf_messages_sync_bell()
FROM anon, authenticated;

COMMENT ON FUNCTION helm_private.golf_messages_sync_bell() IS
'Keeps the bell true to its message: a delete removes the message''s bell '
'rows, an edit rewrites their text for people still in the conversation.';

DROP TRIGGER IF EXISTS golf_messages_sync_bell ON public.golf_messages;
CREATE TRIGGER golf_messages_sync_bell
AFTER UPDATE OF content, is_deleted ON public.golf_messages
FOR EACH ROW
WHEN (
    old.content IS DISTINCT FROM new.content
    OR old.is_deleted IS DISTINCT FROM new.is_deleted
)
EXECUTE FUNCTION helm_private.golf_messages_sync_bell();
