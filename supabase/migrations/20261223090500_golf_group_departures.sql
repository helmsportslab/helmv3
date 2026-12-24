-- Leaving the roster marks a person's groups as left, so a coach can add them
-- back when they return.
--
-- Why. Taking someone off a team deleted their seats in its groups. When they
-- came back nothing remembered which groups they were in.
--
-- What.
-- 1. golf_conversation_departures: who left which group by leaving the team.
--    The seat is still deleted (every read rule goes by seats, so access ends
--    as before); this only remembers it.
-- 2. golf_team_remove_departed records the group seats as it removes them. A
--    failure to record never stops the removal.
-- 3. Adding the person again (a new seat) takes the record off.
-- Only the group's maker reads it: they are the one who can add people.
--
-- Seats already deleted are not recoverable; nothing is backfilled.
--
-- The app from before this never reads it. The app after it offers nothing
-- until it exists.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_conversation_departures'::regclass)
-- VERIFY:   and position('golf_conversation_departures' in pg_get_functiondef(
-- VERIFY:   'helm_private.golf_team_remove_departed(uuid, uuid)'
-- VERIFY:     ::regprocedure))
-- VERIFY:     > 0
-- VERIFY:   and exists (select 1 from pg_trigger where tgname =
-- VERIFY:   'golf_participants_clear_departure')
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.golf_conversation_departures', 'insert')
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.golf_conversation_departures (
    conversation_id uuid NOT NULL REFERENCES public.golf_conversations (
        id
    ) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    left_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conversation_id, user_id)
);

ALTER TABLE public.golf_conversation_departures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.golf_conversation_departures FROM public,
anon,
authenticated;
GRANT SELECT ON public.golf_conversation_departures TO authenticated;
GRANT ALL ON public.golf_conversation_departures TO service_role;

DROP POLICY IF EXISTS golf_conversation_departures_select
ON public.golf_conversation_departures;
CREATE POLICY golf_conversation_departures_select
ON public.golf_conversation_departures
FOR SELECT TO authenticated
USING (public.golf_conversation_created_by_me(conversation_id));

CREATE OR REPLACE FUNCTION helm_private.golf_team_remove_departed(
    p_team_id uuid, p_user_id uuid
)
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
  -- A deleted team: its rows are cascading. Leave its conversations alone.
  IF NOT EXISTS (
    SELECT 1 FROM public.golf_teams AS t
    WHERE t.id = p_team_id
  ) THEN
    RETURN 0;
  END IF;
  -- Still on the team in either role: stays.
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

  -- Remember the groups (not the Team Channel, which follows the roster by
  -- itself). Its own block: a failure here must never keep someone's seat.
  BEGIN
    INSERT INTO public.golf_conversation_departures (conversation_id, user_id, left_at)
    SELECT cp.conversation_id, cp.user_id, now()
    FROM public.golf_conversation_participants AS cp
    INNER JOIN public.golf_conversations AS c ON c.id = cp.conversation_id
    WHERE cp.user_id = p_user_id
      AND c.team_id = p_team_id
      AND c.is_team_chat IS TRUE
      AND c.is_team_channel IS NOT TRUE
    ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = excluded.left_at;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'golf group departure not recorded for team % user %: % (%)',
      p_team_id, p_user_id, SQLERRM, SQLSTATE;
  END;

  DELETE FROM public.golf_conversation_participants AS cp
  USING public.golf_conversations AS c
  WHERE cp.conversation_id = c.id
    AND cp.user_id = p_user_id
    AND c.team_id = p_team_id
    AND (c.is_team_channel OR c.is_team_chat);
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  RETURN v_removed;
END $function$;

CREATE OR REPLACE FUNCTION public.golf_participants_clear_departure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  DELETE FROM public.golf_conversation_departures
  WHERE conversation_id = NEW.conversation_id AND user_id = NEW.user_id;
  RETURN NULL;
END $function$;
REVOKE EXECUTE ON FUNCTION public.golf_participants_clear_departure() FROM public,
anon,
authenticated;

DROP TRIGGER IF EXISTS golf_participants_clear_departure
ON public.golf_conversation_participants;
CREATE TRIGGER golf_participants_clear_departure
AFTER INSERT ON public.golf_conversation_participants
FOR EACH ROW EXECUTE FUNCTION public.golf_participants_clear_departure();
