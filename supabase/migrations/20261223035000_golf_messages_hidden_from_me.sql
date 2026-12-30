-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- supabase/migrations/20261223035000_golf_messages_hidden_from_me.sql
--
-- Why: a person who blocks someone, or reports a message, stops seeing it in
-- the thread, but the database still counted and listed it. The hidden message
-- stayed on the Messages badge and on its inbox row, was the row's last line,
-- brought a deleted conversation back, and its files stayed in the
-- conversation's Files. Each place had its own rule, and only the thread's
-- knew about blocks (cause messages-02).
--
-- What:
--   hidden_from_me(golf_messages): true when the signed-in caller reported the
--     message, or blocked its sender. One exception: a coach's post in the
--     Team Channel of a team they coach stays counted and listed, because it
--     can hold a tee time or a van call; the app covers it with a line and a
--     tap to read (cause messages-04). The caller's own messages are never
--     hidden. It answers for auth.uid() only, never for a named person, so it
--     tells nobody who blocked them. PostgREST reads it as a column of
--     golf_messages, so any read can filter hidden_from_me=is.false.
--     SECURITY DEFINER, so the coach lookup does not depend on what the
--     caller's own policies let them read of the coach tables.
--   get_golf_conversations_with_details: same signature and columns; its last
--     message, its unread count and "back after a delete" leave out messages
--     hidden from the caller. Nothing else in the body changes.
--
-- No table, policy, trigger or row changes. The message rows themselves stay
-- readable to their participants: the app needs them to draw the covered line,
-- and hiding is a reader's choice, not a permission.
--
-- Risk: LOW. One new function, and one replaced with the same signature. The
-- lookups per message are two primary-key or unique-index reads
-- (golf_content_reports unique on reporter and message, golf_user_blocks on
-- blocker and blocked).
--
-- Code: src/lib/golf/hidden-messages.ts. The app works without this file: a
-- missing column (42703) reads as today.
--
-- ORDER: after 20261216120000 (the tables) and 20261107090200 (the body this
-- replaces). Safe before or after the app that uses it.
--
-- VERIFY: select 1 from pg_proc p where p.oid = 'public.hidden_from_me(public.golf_messages)'::regprocedure and p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']; -- noqa: LT05
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.hidden_from_me(public.golf_messages)', 'execute') and not has_function_privilege('anon', 'public.hidden_from_me(public.golf_messages)', 'execute'); -- noqa: LT05
-- VERIFY: select 1 where pg_get_functiondef('public.get_golf_conversations_with_details(uuid)'::regprocedure) like '%hidden_from_me(hm)%'; -- noqa: LT05
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.get_golf_conversations_with_details(uuid)', 'execute') and not has_function_privilege('anon', 'public.get_golf_conversations_with_details(uuid)', 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (it restores the 20261107090200 body
-- and drops the function; the app then reads as before):
-- supabase/rollbacks/20261223035000_golf_messages_hidden_from_me.rollback.sql  -- noqa: LT05
-- pgTAP: supabase/tests/rls/golf_messages_hidden_from_me.sql

SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF to_regclass('public.golf_user_blocks') IS NULL
     OR to_regclass('public.golf_content_reports') IS NULL THEN
    RAISE EXCEPTION 'golf_user_blocks / golf_content_reports are missing (apply 20261216120000 first)';
  END IF;
  IF to_regprocedure('public.get_golf_conversations_with_details(uuid)') IS NULL THEN
    RAISE EXCEPTION 'public.get_golf_conversations_with_details(uuid) is missing';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.hidden_from_me(p_message public.golf_messages)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    auth.uid() IS NOT NULL
    AND p_message.sender_id IS DISTINCT FROM auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.golf_content_reports r
        WHERE r.reporter_id = auth.uid() AND r.message_id = p_message.id
      )
      OR (
        EXISTS (
          SELECT 1 FROM public.golf_user_blocks b
          WHERE b.blocker_id = auth.uid() AND b.blocked_id = p_message.sender_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.golf_conversations c
          JOIN public.golf_team_coach_staff s ON s.team_id = c.team_id
          JOIN public.golf_coaches gc ON gc.id = s.coach_id
          WHERE c.id = p_message.conversation_id
            AND c.is_team_channel
            AND gc.user_id = p_message.sender_id
        )
      )
    ),
    FALSE
  );
$$;

COMMENT ON FUNCTION public.hidden_from_me(public.golf_messages) IS
'Whether the signed-in caller hid this message: they reported it, or blocked '
'its sender. A coach''s post in their own Team Channel stays (the app covers '
'it). Read as a column of golf_messages.';

REVOKE ALL ON FUNCTION public.hidden_from_me(public.golf_messages)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.hidden_from_me(public.golf_messages)
TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_golf_conversations_with_details(
    p_user_id uuid
)
RETURNS TABLE (
    id uuid,
    created_at timestamptz,
    updated_at timestamptz,
    creator_id uuid,
    last_message_content text,
    last_message_at timestamptz,
    last_message_sender_id uuid,
    unread_count bigint,
    participant_ids uuid[],
    participant_names text[],
    is_group boolean,
    title text,
    participant_count bigint,
    is_team_channel boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT
    c.id,
    c.created_at,
    c.updated_at,
    c.created_by,
    (SELECT m.content FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
        AND NOT public.hidden_from_me(m)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.created_at FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
        AND NOT public.hidden_from_me(m)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.sender_id FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
        AND NOT public.hidden_from_me(m)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT COUNT(*) FROM public.golf_messages m
      WHERE m.conversation_id = c.id
        AND m.sender_id <> v_uid
        AND NOT COALESCE(m.is_deleted, FALSE)
        AND NOT public.hidden_from_me(m)
        AND CASE
              WHEN cp.last_read_at IS NOT NULL THEN m.created_at > cp.last_read_at
              WHEN COALESCE(c.is_team_chat, FALSE) THEN TRUE
              ELSE NOT COALESCE(m.read, FALSE)
            END),
    ARRAY(SELECT cp2.user_id
          FROM public.golf_conversation_participants cp2
          WHERE cp2.conversation_id = c.id
          ORDER BY cp2.joined_at, cp2.id),
    ARRAY(SELECT COALESCE(
              (SELECT NULLIF(btrim(concat_ws(' ', gp.first_name, gp.last_name)), '')
                 FROM public.golf_players gp
                WHERE gp.user_id = cp2.user_id
                ORDER BY gp.id LIMIT 1),
              (SELECT NULLIF(btrim(gc.full_name), '')
                 FROM public.golf_coaches gc
                WHERE gc.user_id = cp2.user_id
                ORDER BY gc.id LIMIT 1),
              'Unknown')
          FROM public.golf_conversation_participants cp2
          WHERE cp2.conversation_id = c.id
          ORDER BY cp2.joined_at, cp2.id),
    COALESCE(c.is_team_chat, FALSE),
    c.title,
    (SELECT COUNT(*) FROM public.golf_conversation_participants cp2
      WHERE cp2.conversation_id = c.id),
    COALESCE(c.is_team_channel, FALSE)
  FROM public.golf_conversations c
  JOIN public.golf_conversation_participants cp ON cp.conversation_id = c.id
  WHERE cp.user_id = v_uid
    AND (
      cp.hidden_at IS NULL
      OR EXISTS (
        SELECT 1 FROM public.golf_messages hm
        WHERE hm.conversation_id = c.id
          AND hm.is_deleted = FALSE
          AND hm.created_at > cp.hidden_at
          AND NOT public.hidden_from_me(hm)
      )
    )
  ORDER BY c.is_team_channel DESC NULLS LAST, c.updated_at DESC;
END;
$$;

-- CREATE OR REPLACE keeps the existing ACL; state it anyway so a re-run is
-- explicit.
REVOKE ALL ON FUNCTION public.get_golf_conversations_with_details(uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_golf_conversations_with_details(uuid)
TO authenticated, service_role;
