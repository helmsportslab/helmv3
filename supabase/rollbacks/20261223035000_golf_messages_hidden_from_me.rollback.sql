-- ROLLBACK for 20261223035000_golf_messages_hidden_from_me.sql.
-- Restores the 20261107090200 body of get_golf_conversations_with_details and drops hidden_from_me. No row is touched.
-- After it, a blocked person's messages count and show as an inbox row's last line again; the app reads as before.

SET LOCAL lock_timeout = '3s';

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
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.created_at FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.sender_id FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT COUNT(*) FROM public.golf_messages m
      WHERE m.conversation_id = c.id
        AND m.sender_id <> v_uid
        AND NOT COALESCE(m.is_deleted, FALSE)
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

DROP FUNCTION IF EXISTS public.hidden_from_me(public.golf_messages);
