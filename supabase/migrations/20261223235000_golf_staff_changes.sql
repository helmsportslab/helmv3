-- A head coach can change another coach's role and take a coach off the staff.
--
-- Why. Settings only lists the staff. A coach who left the school keeps seeing
-- the players, because nothing in the app can take them off.
--
-- What. Five new functions, and nothing else. This file changes no row.
-- 1. helm_private.golf_staff_change_gate(team, coach): who may change whom.
--    Only a head coach of that team, never themselves, so a team always keeps
--    a head coach. One change at a time for a team.
-- 2. helm_private.golf_staff_invite_nonce(token): the one-time mark in an
--    invite, the same one the app reads when the invite is used.
-- 3. helm_private.golf_staff_invites_stop(team, coach, program): marks the
--    unused invites that coach made as spent, so they stop working.
-- 4. golf_team_set_coach_role(team, coach, role).
-- 5. golf_team_remove_coach(team, coach): takes the coach off this team's
--    staff. When it was their last team in the program they leave the program
--    too; their account stays, and an invite can bring them back.
--
-- Nothing the coach added is deleted. The triggers on golf_team_coach_staff
-- take them out of the team's chats, as they do today.
--
-- The app from before this never calls it. The app after it says the change
-- isn't ready if the functions aren't there, so either order with the release
-- is safe; this first is better.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where has_function_privilege('authenticated',
-- VERIFY:   'public.golf_team_remove_coach(uuid,uuid)', 'execute')
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_team_set_coach_role(uuid,uuid,text)', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_team_remove_coach(uuid,uuid)', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'helm_private.golf_staff_invites_stop(uuid,uuid,boolean)',
-- VERIFY:   'execute')
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION helm_private.golf_staff_change_gate(
    p_team_id uuid, p_coach_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_me uuid;
BEGIN
  -- One change at a time for a team, and the check comes after the wait: of two head coaches who remove each other at
  -- the same moment, the second is no longer on the staff.
  PERFORM 1 FROM public.golf_teams AS t WHERE t.id = p_team_id FOR NO KEY UPDATE;
  SELECT s.coach_id INTO v_me
    FROM public.golf_team_coach_staff AS s
    JOIN public.golf_coaches AS c ON c.id = s.coach_id
   WHERE s.team_id = p_team_id AND s.role = 'head_coach' AND c.user_id = auth.uid();
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'staff_change_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_coach_id = v_me THEN
    RAISE EXCEPTION 'staff_change_self' USING ERRCODE = '22023';
  END IF;
  -- Held so a team or invite they take up meanwhile waits for this.
  PERFORM 1 FROM public.golf_coaches AS c WHERE c.id = p_coach_id FOR UPDATE;
  PERFORM 1 FROM public.golf_team_coach_staff AS s WHERE s.team_id = p_team_id AND s.coach_id = p_coach_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'staff_change_not_on_staff' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_me;
END;
$$;

CREATE FUNCTION helm_private.golf_staff_invite_nonce(p_token text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
DECLARE
  v_body text := translate(split_part(p_token, '.', 1), '-_', '+/');
BEGIN
  v_body := v_body || repeat('=', (4 - length(v_body) % 4) % 4);
  RETURN convert_from(decode(v_body, 'base64'), 'UTF8')::jsonb ->> 'n';
EXCEPTION WHEN OTHERS THEN
  -- Not one of ours: it can't be used either.
  RETURN NULL;
END;
$$;

CREATE FUNCTION helm_private.golf_staff_invites_stop(
    p_team_id uuid, p_coach_id uuid, p_program boolean
)
RETURNS void
LANGUAGE sql
SET search_path TO ''
AS $$
  INSERT INTO public.golf_staff_invite_redemptions (nonce, team_id, organization_id, role)
  SELECT m.nonce, i.team_id, i.organization_id, i.role
    FROM public.golf_staff_invite_codes AS i
   CROSS JOIN LATERAL (SELECT helm_private.golf_staff_invite_nonce(i.token) AS nonce) AS m
   WHERE i.created_by_coach_id = p_coach_id
     AND i.expires_at > now()
     AND (i.team_id = p_team_id OR p_program)
     AND m.nonce IS NOT NULL
  ON CONFLICT (nonce) DO NOTHING;
$$;

CREATE FUNCTION public.golf_team_set_coach_role(
    p_team_id uuid, p_coach_id uuid, p_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_me uuid;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('head_coach', 'assistant_coach') THEN
    RAISE EXCEPTION 'staff_change_role_unknown' USING ERRCODE = '22023';
  END IF;
  v_me := helm_private.golf_staff_change_gate(p_team_id, p_coach_id);

  UPDATE public.golf_team_coach_staff AS s
     SET role = p_role,
         is_primary = CASE WHEN p_role = 'head_coach' THEN s.is_primary ELSE false END
   WHERE s.team_id = p_team_id AND s.coach_id = p_coach_id AND s.role IS DISTINCT FROM p_role;

  IF p_role = 'assistant_coach' THEN
    PERFORM helm_private.golf_staff_invites_stop(p_team_id, p_coach_id, false);
    -- The team's weekly email goes to its primary coach, so there is always one.
    UPDATE public.golf_team_coach_staff AS s
       SET is_primary = true
     WHERE s.team_id = p_team_id AND s.coach_id = v_me
       AND NOT EXISTS (SELECT 1 FROM public.golf_team_coach_staff AS x WHERE x.team_id = p_team_id AND x.is_primary);
  END IF;
END;
$$;

CREATE FUNCTION public.golf_team_remove_coach(
    p_team_id uuid, p_coach_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_me      uuid := helm_private.golf_staff_change_gate(p_team_id, p_coach_id);
  v_program uuid := (SELECT t.organization_id FROM public.golf_teams AS t WHERE t.id = p_team_id);
  v_left    boolean;
BEGIN
  DELETE FROM public.golf_team_coach_staff AS s WHERE s.team_id = p_team_id AND s.coach_id = p_coach_id;

  -- The team's weekly email goes to its primary coach, so there is always one.
  UPDATE public.golf_team_coach_staff AS s
     SET is_primary = true
   WHERE s.team_id = p_team_id AND s.coach_id = v_me
     AND NOT EXISTS (SELECT 1 FROM public.golf_team_coach_staff AS x WHERE x.team_id = p_team_id AND x.is_primary);

  -- Off their last team here, they are out of the program as well: part of what a coach may read is by program.
  v_left := NOT EXISTS (
    SELECT 1 FROM public.golf_team_coach_staff AS s JOIN public.golf_teams AS t ON t.id = s.team_id
     WHERE s.coach_id = p_coach_id AND t.organization_id = v_program
  );
  IF v_left THEN
    UPDATE public.golf_coaches AS c SET organization_id = NULL
     WHERE c.id = p_coach_id AND c.organization_id = v_program;
  END IF;

  PERFORM helm_private.golf_staff_invites_stop(p_team_id, p_coach_id, v_left);
  RETURN v_left;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.golf_staff_change_gate(uuid, uuid)
FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION helm_private.golf_staff_invite_nonce(text)
FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION
helm_private.golf_staff_invites_stop(uuid, uuid, boolean)
FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.golf_team_set_coach_role(uuid, uuid, text)
FROM public, anon;
REVOKE ALL ON FUNCTION public.golf_team_remove_coach(uuid, uuid)
FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_team_set_coach_role(uuid, uuid, text)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.golf_team_remove_coach(uuid, uuid)
TO authenticated;

COMMENT ON FUNCTION public.golf_team_set_coach_role(uuid, uuid, text) IS
'A head coach makes another coach of the team a head coach or an assistant. Never themselves, so a team always has a head coach.';
COMMENT ON FUNCTION public.golf_team_remove_coach(uuid, uuid) IS
'A head coach takes another coach off the team''s staff. True when it was their last team in the program, which they leave too.';
