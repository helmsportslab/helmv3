-- ROLLBACK for 20261223050000_golf_message_seats.sql.
-- Restores the read, file and remove rules and the 20261223035000 body of get_golf_conversations_with_details, and drops
-- sees_from. After it, a person added to a conversation since reads everything in it again. No message or file is touched.

SET LOCAL lock_timeout = '3s';

ALTER POLICY golf_messages_select_v2 ON public.golf_messages
USING (
    conversation_id IN (
        SELECT public.user_conversation_ids((SELECT auth.uid()))
    )
);

ALTER POLICY golf_attachments_participant_select ON storage.objects
USING (
    bucket_id = 'golf-attachments'
    AND (storage.foldername(name))[2] IN (
        SELECT public.user_conversation_ids(auth.uid())::text
    )
);

ALTER POLICY golf_participants_delete ON public.golf_conversation_participants
USING (
    user_id = (SELECT auth.uid())
    OR (
        public.golf_conversation_created_by_me(conversation_id)
        AND user_id <> (SELECT auth.uid())
        AND EXISTS (
            SELECT 1 FROM public.golf_conversations AS c
            WHERE
                c.id = golf_conversation_participants.conversation_id
                AND c.is_team_chat = TRUE
                AND c.team_id IS NOT NULL
        )
        AND conversation_id IN (
            SELECT public.user_conversation_ids((SELECT auth.uid()))
        )
    )
);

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

CREATE OR REPLACE FUNCTION public.get_golf_message_attachments(
    p_message_id uuid
)
RETURNS TABLE (
    id uuid,
    file_name text,
    file_type text,
    mime_type text,
    file_size integer,
    storage_path text,
    thumbnail_url text,
    width integer,
    height integer,
    duration_seconds integer,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
  BEGIN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.golf_messages m
      JOIN public.golf_conversation_participants cp
        ON cp.conversation_id = m.conversation_id
      WHERE m.id = p_message_id
        AND cp.user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'not a participant in this conversation'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
      a.id,
      a.file_name,
      a.file_type,
      a.mime_type,
      a.file_size,
      a.storage_path,
      a.thumbnail_url,
      a.width,
      a.height,
      a.duration_seconds,
      a.created_at
    FROM public.golf_message_attachments a
    WHERE a.message_id = p_message_id
    ORDER BY a.created_at ASC;
  END;
  $$;

DROP TRIGGER IF EXISTS golf_participants_seat_start ON public.golf_conversation_participants;
DROP FUNCTION IF EXISTS public.golf_participants_seat_start();
DROP FUNCTION IF EXISTS public.golf_message_file_readable(text, uuid);
DROP FUNCTION IF EXISTS public.golf_my_seat_starts();
DROP INDEX IF EXISTS public.idx_golf_message_attachments_storage_path;
ALTER TABLE public.golf_conversation_participants DROP COLUMN IF EXISTS sees_from;
