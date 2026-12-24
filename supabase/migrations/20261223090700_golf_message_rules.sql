-- The database holds a message to the rules the app states: not blank, at most
-- 5,000 characters, sent when the server says, and a chat of two can't be left.
--
-- Why. These were the app's rules only. A message of spaces passed, the
-- sender's clock could date a message in the past or future, and anyone could
-- delete their own seat in a chat of two or in the Team Channel.
--
-- What.
-- 1. A trigger on client writes of golf_messages: the sent time is the
--    server's; words are trimmed; a message with no words and no file is
--    refused; over 5,000 characters is refused. Each refusal names itself in
--    HINT for the app to say in plain words. A trigger, not a CHECK: a CHECK
--    would also refuse every later change to an old row that breaks it, marking
--    it read included. Deleting empties the words and passes.
-- 2. A RESTRICTIVE delete rule on seats: your own seat only in a group.
--    Removing someone else keeps its existing rule; the Team Channel follows
--    the roster.
--
-- The service role (the demo data, account deletion) is not held to these.
--
-- Rows: none changed.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where exists (select 1 from pg_trigger where tgname =
-- VERIFY:   'golf_messages_rules')
-- VERIFY:   and exists (select 1 from pg_policies where schemaname = 'public'
-- VERIFY:   and policyname = 'golf_participants_delete_leavable')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_conversation_can_leave(uuid)', 'execute')
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.golf_messages_rules()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSIF NEW.content IS NOT DISTINCT FROM OLD.content THEN
    RETURN NEW;
  END IF;
  IF NEW.is_deleted IS TRUE THEN
    RETURN NEW;
  END IF;
  NEW.content := btrim(coalesce(NEW.content, ''), E' \t\n\r\f\v');
  IF NEW.content = '' AND NEW.has_attachments IS NOT TRUE THEN
    RAISE EXCEPTION 'A message needs words or a file'
      USING ERRCODE = '23514', HINT = 'golf_message_blank';
  END IF;
  IF char_length(NEW.content) > 5000 THEN
    RAISE EXCEPTION 'A message is at most 5,000 characters'
      USING ERRCODE = '23514', HINT = 'golf_message_too_long';
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS golf_messages_rules ON public.golf_messages;
CREATE TRIGGER golf_messages_rules
BEFORE INSERT OR UPDATE OF content ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_rules();

CREATE OR REPLACE FUNCTION public.golf_conversation_can_leave(
    p_conversation_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_conversations AS c
    WHERE c.id = p_conversation_id
      AND c.is_team_chat IS TRUE
      AND c.is_team_channel IS NOT TRUE
  );
$$;
REVOKE EXECUTE ON FUNCTION public.golf_conversation_can_leave(uuid) FROM public,
anon;
GRANT EXECUTE ON FUNCTION public.golf_conversation_can_leave(
    uuid
) TO authenticated,
service_role;

DROP POLICY IF EXISTS golf_participants_delete_leavable
ON public.golf_conversation_participants;
CREATE POLICY golf_participants_delete_leavable
ON public.golf_conversation_participants
AS RESTRICTIVE FOR DELETE TO public
USING (
    user_id <> (SELECT auth.uid())
    OR public.golf_conversation_can_leave(conversation_id)
);
