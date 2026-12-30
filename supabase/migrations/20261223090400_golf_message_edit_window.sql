-- A message can be edited for 15 minutes, and what it said before is kept.
--
-- Why. An edit could rewrite a message at any time and the old words were gone,
-- so a coach's instruction could be changed after the fact with nothing to show
-- it. "Edited" said only that something had changed.
--
-- What.
-- 1. A client edit of a message's words is refused 15 minutes after it was
--    sent. Deleting is not an edit and has no limit. edited_at is set by the
--    server.
-- 2. golf_message_edits keeps the words each edit replaced, written by a
--    trigger. Whoever can read the message can read them. No client writes
--    them.
-- 3. Deleting a message deletes its earlier words with it.
--
-- The app from before this still edits within the window; past it the database
-- refuses. The app after it works without this: it applies the window itself
-- and shows no earlier words until the table exists.
--
-- Rows: a new, empty table. Messages edited before this have no earlier words
-- to show.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_message_edits'::regclass)
-- VERIFY:   and (select count(*) from pg_trigger where tgrelid =
-- VERIFY:   'public.golf_messages'::regclass and tgname in
-- VERIFY:   ('golf_messages_edit_window', 'golf_messages_keep_history')) = 2
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.golf_message_edits', 'insert')
-- VERIFY:   and not has_table_privilege('anon',
-- VERIFY:   'public.golf_message_edits', 'select')
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.golf_message_edits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id uuid NOT NULL REFERENCES public.golf_messages (
        id
    ) ON DELETE CASCADE,
    content text NOT NULL,
    replaced_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS golf_message_edits_message_idx
ON public.golf_message_edits (message_id, replaced_at);

ALTER TABLE public.golf_message_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.golf_message_edits FROM public, anon, authenticated;
GRANT SELECT ON public.golf_message_edits TO authenticated;
GRANT ALL ON public.golf_message_edits TO service_role;

-- The message's own read rules decide: the subquery runs under them.
DROP POLICY IF EXISTS golf_message_edits_select ON public.golf_message_edits;
CREATE POLICY golf_message_edits_select ON public.golf_message_edits
FOR SELECT TO authenticated
USING (
    EXISTS (SELECT 1 FROM public.golf_messages AS m WHERE m.id = message_id)
);

-- Runs as the caller, so current_user says whether a client is editing.
CREATE OR REPLACE FUNCTION public.golf_messages_edit_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.content IS NOT DISTINCT FROM OLD.content OR NEW.is_deleted IS TRUE THEN
    RETURN NEW;
  END IF;
  IF current_user IN ('authenticated', 'anon') THEN
    IF OLD.created_at < now() - interval '15 minutes' THEN
      RAISE EXCEPTION 'A message can be edited for 15 minutes'
        USING ERRCODE = '42501', HINT = 'golf_edit_window';
    END IF;
    NEW.edited_at := now();
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.golf_messages_keep_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.is_deleted IS TRUE THEN
    DELETE FROM public.golf_message_edits WHERE message_id = NEW.id;
  ELSIF NEW.content IS DISTINCT FROM OLD.content THEN
    INSERT INTO public.golf_message_edits (message_id, content) VALUES (NEW.id, OLD.content);
  END IF;
  RETURN NULL;
END $function$;
REVOKE EXECUTE ON FUNCTION public.golf_messages_keep_history() FROM public,
anon,
authenticated;

DROP TRIGGER IF EXISTS golf_messages_edit_window ON public.golf_messages;
CREATE TRIGGER golf_messages_edit_window
BEFORE UPDATE OF content ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_edit_window();

DROP TRIGGER IF EXISTS golf_messages_keep_history ON public.golf_messages;
CREATE TRIGGER golf_messages_keep_history
AFTER UPDATE OF content, is_deleted ON public.golf_messages
FOR EACH ROW EXECUTE FUNCTION public.golf_messages_keep_history();
