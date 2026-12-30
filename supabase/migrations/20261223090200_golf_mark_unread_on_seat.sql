-- "Mark as unread" is saved on the person's seat in the chat.
--
-- Why. The mark lived only in the browser it was made in: the phone, the badge
-- and the other devices never saw it, and clearing the browser lost it.
--
-- What.
-- 1. golf_conversation_participants.marked_unread_at: set by the person on
--    their own seat (the existing update policy is own rows only); cleared when
--    the chat is read. A marked chat with nothing unread counts as 1.
-- 2. A new seat starts unmarked, whoever adds it (the insert guard).
-- 3. mark_golf_messages_read also clears the caller's mark.
--
-- The app from before this never reads the column. The app after it keeps the
-- mark in the browser, as before, until the column exists.
--
-- Rows: the column is added with no default; no row is rewritten.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_conversation_participants' and column_name =
-- VERIFY:   'marked_unread_at')
-- VERIFY:   and has_column_privilege('authenticated',
-- VERIFY:   'public.golf_conversation_participants', 'marked_unread_at',
-- VERIFY:     'update')
-- VERIFY:   and position('marked_unread_at' in
-- VERIFY:   pg_get_functiondef('public.mark_golf_messages_read(uuid)'::regprocedure))
-- VERIFY:     > 0
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.golf_conversation_participants
ADD COLUMN IF NOT EXISTS marked_unread_at timestamptz;

GRANT UPDATE (
    marked_unread_at
) ON public.golf_conversation_participants TO authenticated;

CREATE OR REPLACE FUNCTION public.golf_participants_insert_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  -- Only client sessions are held to this. service_role, the table owner and
  -- SECURITY DEFINER functions run as other roles and insert the row as
  -- written.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  -- A new member starts from the defaults, whoever inserts the row. The state
  -- columns belong to the member, who sets them afterwards by UPDATE.
  NEW.joined_at := now();
  NEW.last_read_at := NULL;
  NEW.hidden_at := NULL;
  NEW.muted_until := NULL;
  NEW.notification_level := 'all';
  NEW.marked_unread_at := NULL;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.mark_golf_messages_read(
    p_conversation_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN; -- unauthenticated -> no-op
  END IF;

  -- Participant check: never trust the caller-supplied conversation id on
  -- its own — only flip rows in a conversation the caller actually belongs
  -- to (same helper golf_conversations_select_v2/_update_v2 RLS policies
  -- are built on).
  IF NOT EXISTS (
    SELECT 1 FROM public.user_conversation_ids(v_uid) AS conv_id
    WHERE conv_id = p_conversation_id
  ) THEN
    RETURN;
  END IF;

  UPDATE golf_messages
  SET read = true
  WHERE conversation_id = p_conversation_id
    AND sender_id != v_uid
    AND read = false;

  -- Reading the chat takes off the caller's own "unread" mark.
  UPDATE golf_conversation_participants
  SET marked_unread_at = NULL
  WHERE conversation_id = p_conversation_id
    AND user_id = v_uid
    AND marked_unread_at IS NOT NULL;
END;
$function$;
