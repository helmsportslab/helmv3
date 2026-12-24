-- Undoes 20261223090500_golf_group_departures.sql.
-- The app needs no change first: without the table it offers nobody to add back.
--
-- Prior definitions are as the repository's migrations build them (replayed on a local
-- stack), not captured from the live catalog; compare before running.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it can't be
-- applied again.
--
-- What it costs. Who left which group is forgotten.
--
-- VERIFY: select 1 where to_regclass('public.golf_conversation_departures') is null
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION helm_private.golf_team_remove_departed(p_team_id uuid, p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_removed integer := 0;
BEGIN
  IF p_team_id IS NULL OR p_user_id IS NULL THEN
    RETURN 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.golf_teams AS t WHERE t.id = p_team_id) THEN
    RETURN 0;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.golf_team_members AS m
    INNER JOIN public.golf_players AS gp ON m.player_id = gp.id
    WHERE m.team_id = p_team_id
      AND m.status = 'active'::public.team_member_status
      AND gp.user_id = p_user_id
  ) OR EXISTS (
    SELECT 1
    FROM public.golf_team_coach_staff AS s
    INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
    WHERE s.team_id = p_team_id
      AND gc.user_id = p_user_id
  ) THEN
    RETURN 0;
  END IF;
  DELETE FROM public.golf_conversation_participants AS cp
  USING public.golf_conversations AS c
  WHERE cp.conversation_id = c.id
    AND cp.user_id = p_user_id
    AND c.team_id = p_team_id
    AND (c.is_team_channel OR c.is_team_chat);
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  RETURN v_removed;
END $function$;

DROP TRIGGER IF EXISTS golf_participants_clear_departure ON public.golf_conversation_participants;
DROP FUNCTION IF EXISTS public.golf_participants_clear_departure();
DROP TABLE IF EXISTS public.golf_conversation_departures;
