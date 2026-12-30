-- Undoes 20261223090200_golf_mark_unread_on_seat.sql.
-- The app needs no change first: without the column it keeps the mark in the browser.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. Every saved "unread" mark is forgotten.
--
-- VERIFY: select 1 where not exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'golf_conversation_participants'
-- VERIFY:   and column_name = 'marked_unread_at')
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.mark_golf_messages_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;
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
END;
$function$;

CREATE OR REPLACE FUNCTION public.golf_participants_insert_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  NEW.joined_at := now();
  NEW.last_read_at := NULL;
  NEW.hidden_at := NULL;
  NEW.muted_until := NULL;
  NEW.notification_level := 'all';
  RETURN NEW;
END $function$;

ALTER TABLE public.golf_conversation_participants DROP COLUMN IF EXISTS marked_unread_at;
