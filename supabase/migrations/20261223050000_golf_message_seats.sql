-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- supabase/migrations/20261223050000_golf_message_seats.sql
--
-- Why: a person added to a conversation could read everything said before they
-- joined, a private talk between the others included (cause messages-11). The
-- files of a deleted message, and files from before a person joined, stayed
-- readable to every member (cause messages-10). And the coach who started the
-- Team Channel could take a member out of it although it follows the roster
-- (cause messages-16).
--
-- What:
--   golf_conversation_participants.sees_from: when set, that person reads the
--     conversation from there on. NULL reads all of it. Every seat that exists
--     today stays NULL, so nobody loses anything they can read now.
--   golf_participants_seat_start (before insert): a seat in a conversation that
--     already has messages starts now. An explicit earlier start is kept (the
--     app's "Share the last 25 messages"), but never earlier than what the
--     person adding can read, and nobody can set their own. It covers every way
--     in, the roster's Team Channel included: a player who joins the team in
--     March reads the channel from March.
--   golf_my_seat_starts(): the signed-in person's own starts, read once per
--     query by the rule below.
--   golf_messages_select_v2: a message before the person's start is not
--     readable. Files, reactions, poll answers, mentions, search and read marks
--     all read golf_messages as the caller, so they follow.
--   get_golf_conversations_with_details and get_golf_message_attachments: they
--     read past the rule above, so they carry the same check. Signatures and
--     columns do not change.
--   golf_message_file_readable + golf_attachments_participant_select: a stored
--     file opens for the person who uploaded it, and for a member who can read
--     a message, not deleted, that carries it and was sent by its uploader.
--   golf_participants_delete: the creator can no longer remove somebody from
--     the Team Channel. Leaving, and the roster's own changes, work as before.
--
-- Nobody can move a start afterwards: members hold UPDATE on four columns only
-- (last_read_at, notification_level, muted_until, hidden_at).
--
-- No row changes. The new column is added empty.
--
-- Risk: MEDIUM. It changes who can read messages, only ever to fewer. The check
-- is one lookup per query, not per message. The column and the index take a
-- short lock on two small tables.
--
-- Code: src/app/golf/actions/messages.ts (adding a member). The app works
-- without this file: with no column, it adds the person as today and doesn't
-- offer to share the last messages.
--
-- ORDER: after 20261223035000 (this replaces the same conversation list again).
-- Safe before or after the app that uses it.
--
-- VERIFY: select 1 from information_schema.columns where table_schema = 'public' and table_name = 'golf_conversation_participants' and column_name = 'sees_from' and is_nullable = 'YES'; -- noqa: LT05
-- VERIFY: select 1 where not exists (select 1 from public.golf_conversation_participants p where p.sees_from is not null and p.joined_at < now() - interval '1 day'); -- noqa: LT05
-- VERIFY: select 1 where not has_column_privilege('authenticated', 'public.golf_conversation_participants', 'sees_from', 'update'); -- noqa: LT05
-- VERIFY: select 1 from pg_policies where schemaname = 'public' and tablename = 'golf_messages' and policyname = 'golf_messages_select_v2' and qual like '%golf_my_seat_starts%'; -- noqa: LT05
-- VERIFY: select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'golf_attachments_participant_select' and qual like '%golf_message_file_readable%'; -- noqa: LT05
-- VERIFY: select 1 from pg_policies where schemaname = 'public' and tablename = 'golf_conversation_participants' and policyname = 'golf_participants_delete' and qual like '%is_team_channel%'; -- noqa: LT05
-- VERIFY: select 1 where pg_get_functiondef('public.get_golf_conversations_with_details(uuid)'::regprocedure) like '%hm.created_at >= cp.sees_from%' and pg_get_functiondef('public.get_golf_message_attachments(uuid)'::regprocedure) like '%cp.sees_from%'; -- noqa: LT05
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.golf_my_seat_starts()', 'execute') and not has_function_privilege('anon', 'public.golf_message_file_readable(text, uuid)', 'execute'); -- noqa: LT05
--
-- ROLLBACK: run the file on the next line (it restores the old rules and
-- bodies and drops the column, so people added since read everything again):
-- supabase/rollbacks/20261223050000_golf_message_seats.rollback.sql  -- noqa: LT05
-- pgTAP: supabase/tests/rls/golf_message_seats.sql

SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
  IF to_regprocedure('public.hidden_from_me(public.golf_messages)') IS NULL THEN
    RAISE EXCEPTION 'public.hidden_from_me is missing (apply 20261223035000 first)';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'golf_attachments_participant_select'
  ) THEN
    RAISE EXCEPTION 'the golf-attachments read rule is missing (apply 20260801080000 first)';
  END IF;
END $$;

ALTER TABLE public.golf_conversation_participants
ADD COLUMN IF NOT EXISTS sees_from timestamptz;

COMMENT ON COLUMN public.golf_conversation_participants.sees_from IS
'This person reads the conversation from here on. NULL reads all of it. Set '
'when the seat is made (golf_participants_seat_start), never by a member '
'afterwards.';

CREATE OR REPLACE FUNCTION public.golf_participants_seat_start()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_adder_from timestamptz;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.golf_messages m
    WHERE m.conversation_id = NEW.conversation_id
  ) THEN
    NEW.sees_from := NULL;
    RETURN NEW;
  END IF;

  IF NEW.sees_from IS NULL OR NEW.user_id = v_uid THEN
    NEW.sees_from := now();
    RETURN NEW;
  END IF;

  NEW.sees_from := LEAST(NEW.sees_from, now());
  IF v_uid IS NOT NULL THEN
    -- Nobody shares more than they can read themselves.
    SELECT COALESCE(p.sees_from, '-infinity'::timestamptz) INTO v_adder_from
    FROM public.golf_conversation_participants p
    WHERE p.conversation_id = NEW.conversation_id AND p.user_id = v_uid;
    NEW.sees_from := GREATEST(NEW.sees_from, COALESCE(v_adder_from, now()));
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.golf_participants_seat_start() IS
'Before insert on golf_conversation_participants: a seat in a conversation '
'that already has messages starts now, or at the start the person adding '
'chose, never earlier than their own.';

REVOKE ALL ON FUNCTION public.golf_participants_seat_start()
FROM public, anon, authenticated;

-- Fires after golf_participants_insert_guard (by name), which leaves sees_from.
CREATE OR REPLACE TRIGGER golf_participants_seat_start
BEFORE INSERT ON public.golf_conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.golf_participants_seat_start();

CREATE OR REPLACE FUNCTION public.golf_my_seat_starts()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(p.conversation_id, p.sees_from), '{}'::jsonb)
  FROM public.golf_conversation_participants p
  WHERE p.user_id = auth.uid() AND p.sees_from IS NOT NULL;
$$;

COMMENT ON FUNCTION public.golf_my_seat_starts() IS
'The signed-in person''s own seat starts by conversation, for the '
'golf_messages read rule. Conversations they read in full are left out.';

REVOKE ALL ON FUNCTION public.golf_my_seat_starts() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_my_seat_starts()
TO authenticated, service_role;

ALTER POLICY golf_messages_select_v2 ON public.golf_messages
USING (
    conversation_id IN (
        SELECT public.user_conversation_ids((SELECT auth.uid()))
    )
    AND COALESCE(created_at, 'infinity'::timestamptz) >= COALESCE(
        ((SELECT public.golf_my_seat_starts()) ->> conversation_id::text)::timestamptz,
        '-infinity'::timestamptz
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
        AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.created_at FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
        AND NOT public.hidden_from_me(m)
        AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.sender_id FROM public.golf_messages m
      WHERE m.conversation_id = c.id AND m.is_deleted = FALSE
        AND NOT public.hidden_from_me(m)
        AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
      ORDER BY m.created_at DESC LIMIT 1),
    (SELECT COUNT(*) FROM public.golf_messages m
      WHERE m.conversation_id = c.id
        AND m.sender_id <> v_uid
        AND NOT COALESCE(m.is_deleted, FALSE)
        AND NOT public.hidden_from_me(m)
        AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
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
          AND (cp.sees_from IS NULL OR hm.created_at >= cp.sees_from)
      )
    )
  ORDER BY c.is_team_channel DESC NULLS LAST, c.updated_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_golf_conversations_with_details(uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_golf_conversations_with_details(uuid)
TO authenticated, service_role;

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
        AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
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

-- Plain, not CONCURRENTLY: the apply path runs this file in one transaction,
-- where CONCURRENTLY is refused. Reads go on while it builds; saving a new
-- attachment waits until this file commits.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_golf_message_attachments_storage_path
ON public.golf_message_attachments (storage_path);

CREATE OR REPLACE FUNCTION public.golf_message_file_readable(
    p_name text, p_owner uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(p_owner = auth.uid(), FALSE) OR EXISTS (
    SELECT 1
    FROM public.golf_message_attachments a
    JOIN public.golf_messages m ON m.id = a.message_id
    JOIN public.golf_conversation_participants cp
      ON cp.conversation_id = m.conversation_id AND cp.user_id = auth.uid()
    WHERE a.storage_path = p_name
      AND m.conversation_id::text = split_part(p_name, '/', 2)
      AND (p_owner IS NULL OR m.sender_id = p_owner)
      AND m.is_deleted IS NOT TRUE
      AND (cp.sees_from IS NULL OR m.created_at >= cp.sees_from)
  );
$$;

COMMENT ON FUNCTION public.golf_message_file_readable(text, uuid) IS
'Whether the signed-in person may open a file in golf-attachments: they '
'uploaded it, or they can read a message, not deleted, that carries it and '
'was sent by its uploader.';

REVOKE ALL ON FUNCTION public.golf_message_file_readable(text, uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_message_file_readable(text, uuid)
TO authenticated, service_role;

ALTER POLICY golf_attachments_participant_select ON storage.objects
USING (
    bucket_id = 'golf-attachments'
    AND (storage.foldername(name))[2] IN (
        SELECT public.user_conversation_ids(auth.uid())::text
    )
    AND public.golf_message_file_readable(name, owner)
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
                AND c.is_team_channel IS NOT TRUE
                AND c.team_id IS NOT NULL
        )
        AND conversation_id IN (
            SELECT public.user_conversation_ids((SELECT auth.uid()))
        )
    )
);
