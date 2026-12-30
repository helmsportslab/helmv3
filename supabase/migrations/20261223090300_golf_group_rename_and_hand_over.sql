-- A group can be renamed, and its maker can hand it to another coach.
--
-- Why. A group kept the name it was made with, and only its maker can add
-- people to it, so a coach who stepped back could neither pass it on nor leave.
--
-- What. Two functions; the conversations table stays closed to direct writes of
-- title and created_by.
-- 1. golf_rename_group(chat, name): any coach of the chat's team who is in the
--    group. 1 to 80 characters, trimmed. Not the Team Channel, not a chat of
--    two.
-- 2. golf_hand_over_group(chat, user): the group's maker only, to a coach of
--    the team who is in the group. The new maker may add people; the old one
--    may then leave.
-- 3. golf_group_admin_ready(): true. The app asks it before it offers either
--    control, so nothing is offered until this is applied.
--
-- The app from before this has no control that calls them.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where has_function_privilege('authenticated',
-- VERIFY:   'public.golf_rename_group(uuid, text)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_hand_over_group(uuid, uuid)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_group_admin_ready()', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_rename_group(uuid, text)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_hand_over_group(uuid, uuid)', 'execute')
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.golf_rename_group(
    p_conversation_id uuid, p_title text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r\f\v');
  v_team uuid;
BEGIN
  SELECT c.team_id INTO v_team
  FROM public.golf_conversations AS c
  JOIN public.golf_conversation_participants AS p
    ON p.conversation_id = c.id AND p.user_id = v_uid
  WHERE c.id = p_conversation_id
    AND c.is_team_chat IS TRUE
    AND c.is_team_channel IS NOT TRUE;
  IF v_uid IS NULL OR v_team IS NULL OR NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'Only a coach in this group can rename it'
      USING ERRCODE = '42501', HINT = 'golf_group_denied';
  END IF;
  IF char_length(v_title) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'A group name is 1 to 80 characters'
      USING ERRCODE = '22023', HINT = 'golf_group_title';
  END IF;
  UPDATE public.golf_conversations SET title = v_title WHERE id = p_conversation_id;
END $function$;

CREATE OR REPLACE FUNCTION public.golf_hand_over_group(
    p_conversation_id uuid, p_new_owner uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_team uuid;
BEGIN
  SELECT c.team_id INTO v_team
  FROM public.golf_conversations AS c
  WHERE c.id = p_conversation_id
    AND c.created_by = v_uid
    AND c.is_team_chat IS TRUE
    AND c.is_team_channel IS NOT TRUE;
  IF v_uid IS NULL OR v_team IS NULL THEN
    RAISE EXCEPTION 'Only the coach who made this group can hand it over'
      USING ERRCODE = '42501', HINT = 'golf_group_denied';
  END IF;
  IF p_new_owner = v_uid OR NOT EXISTS (
    SELECT 1
    FROM public.golf_conversation_participants AS p
    JOIN public.golf_coaches AS gc ON gc.user_id = p.user_id
    JOIN public.golf_team_coach_staff AS s ON s.coach_id = gc.id AND s.team_id = v_team
    WHERE p.conversation_id = p_conversation_id AND p.user_id = p_new_owner
  ) THEN
    RAISE EXCEPTION 'Choose another coach who is in the group'
      USING ERRCODE = '42501', HINT = 'golf_group_new_owner';
  END IF;
  UPDATE public.golf_conversations SET created_by = p_new_owner WHERE id = p_conversation_id;
END $function$;

CREATE OR REPLACE FUNCTION public.golf_group_admin_ready()
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$ SELECT true $$;

REVOKE EXECUTE ON FUNCTION public.golf_group_admin_ready() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_group_admin_ready() TO authenticated,
service_role;
REVOKE EXECUTE ON FUNCTION public.golf_rename_group(uuid, text) FROM public,
anon;
REVOKE EXECUTE ON FUNCTION public.golf_hand_over_group(uuid, uuid) FROM public,
anon;
GRANT EXECUTE ON FUNCTION public.golf_rename_group(uuid, text) TO authenticated,
service_role;
GRANT EXECUTE ON FUNCTION public.golf_hand_over_group(
    uuid, uuid
) TO authenticated,
service_role;
