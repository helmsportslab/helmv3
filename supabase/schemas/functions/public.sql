SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION "public"."__admin_rollup_b_gate"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN;
  END IF;
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;

ALTER FUNCTION "public"."__admin_rollup_b_gate"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."admin_auto_resolve_error_fingerprint"("p_fingerprint" "text", "p_last_seen_at" timestamp with time zone, "p_fixed_in_sha" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
declare
  v_source text;
begin
  if p_fingerprint is null or length(trim(p_fingerprint)) = 0 then
    return false;
  end if;

  select resolution_source into v_source
  from public.admin_error_resolutions
  where fingerprint = trim(p_fingerprint);

  if found and v_source = 'manual' then
    return false;
  end if;

  insert into public.admin_error_resolutions as r (
    fingerprint, resolved_at, resolved_by, resolution_source,
    fixed_in_sha, note, last_seen_at_resolution
  ) values (
    trim(p_fingerprint), now(), null, 'auto',
    nullif(trim(coalesce(p_fixed_in_sha, '')), ''), p_note, p_last_seen_at
  )
  on conflict (fingerprint) do update set
    resolved_at = now(),
    resolution_source = 'auto',
    fixed_in_sha = coalesce(excluded.fixed_in_sha, r.fixed_in_sha),
    note = coalesce(excluded.note, r.note),
    last_seen_at_resolution = excluded.last_seen_at_resolution,
    reopened_at = null,
    updated_at = now();

  return true;
end;
$$;

ALTER FUNCTION "public"."admin_auto_resolve_error_fingerprint"("p_fingerprint" "text", "p_last_seen_at" timestamp with time zone, "p_fixed_in_sha" "text", "p_note" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."admin_mark_error_regressed"("p_fingerprint" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
begin
  update public.admin_error_resolutions
  set reopened_at = coalesce(reopened_at, now()),
      reopened_count = reopened_count + case when reopened_at is null then 1 else 0 end,
      updated_at = now()
  where fingerprint = trim(p_fingerprint);
end;
$$;

ALTER FUNCTION "public"."admin_mark_error_regressed"("p_fingerprint" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."admin_resolve_error_fingerprint"("p_fingerprint" "text", "p_pr_number" integer DEFAULT NULL::integer, "p_pr_url" "text" DEFAULT NULL::"text", "p_fixed_in_sha" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text", "p_last_seen_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
begin
  if not public.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if p_fingerprint is null or length(trim(p_fingerprint)) = 0 then
    raise exception 'fingerprint is required' using errcode = '22023';
  end if;

  insert into public.admin_error_resolutions as r (
    fingerprint, resolved_at, resolved_by, resolution_source,
    pr_number, pr_url, fixed_in_sha, note, last_seen_at_resolution
  ) values (
    trim(p_fingerprint), now(), auth.uid(), 'manual',
    p_pr_number, p_pr_url,
    nullif(trim(coalesce(p_fixed_in_sha, '')), ''), p_note, p_last_seen_at
  )
  on conflict (fingerprint) do update set
    resolved_at = now(),
    resolved_by = auth.uid(),
    resolution_source = 'manual',
    pr_number = coalesce(excluded.pr_number, r.pr_number),
    pr_url = coalesce(excluded.pr_url, r.pr_url),
    fixed_in_sha = coalesce(excluded.fixed_in_sha, r.fixed_in_sha),
    note = coalesce(excluded.note, r.note),
    last_seen_at_resolution = coalesce(excluded.last_seen_at_resolution, r.last_seen_at_resolution),
    reopened_at = null,
    updated_at = now();
end;
$$;

ALTER FUNCTION "public"."admin_resolve_error_fingerprint"("p_fingerprint" "text", "p_pr_number" integer, "p_pr_url" "text", "p_fixed_in_sha" "text", "p_note" "text", "p_last_seen_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."admin_unresolve_error_fingerprint"("p_fingerprint" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
begin
  if not public.is_super_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  delete from public.admin_error_resolutions where fingerprint = trim(p_fingerprint);
end;
$$;

ALTER FUNCTION "public"."admin_unresolve_error_fingerprint"("p_fingerprint" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_accept_staff_invite"("p_token" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_invitation  public.baseball_staff_invitations%ROWTYPE;
  v_user_id     uuid;
  v_coach_id    uuid;
  v_result      jsonb;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthenticated');
  END IF;

  SELECT * INTO v_invitation
  FROM public.baseball_staff_invitations
  WHERE token = p_token
    AND status = 'pending'
    AND (expires_at IS NULL OR expires_at > now())
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_or_expired_token');
  END IF;

  INSERT INTO public.baseball_coaches (user_id, email, full_name)
  VALUES (
    v_user_id,
    v_invitation.email,
    COALESCE(v_invitation.invitee_name, split_part(v_invitation.email, '@', 1))
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email
  RETURNING id INTO v_coach_id;

  IF v_coach_id IS NULL THEN
    SELECT id INTO v_coach_id FROM public.baseball_coaches WHERE user_id = v_user_id;
  END IF;

  INSERT INTO public.baseball_team_coach_staff (team_id, coach_id, role, capabilities, is_primary)
  VALUES (
    v_invitation.team_id,
    v_coach_id,
    COALESCE(v_invitation.role, 'assistant'),
    COALESCE(v_invitation.capabilities, '{}'::jsonb),
    false
  )
  ON CONFLICT (team_id, coach_id) DO NOTHING;

  UPDATE public.baseball_staff_invitations
  SET status = 'accepted',
      accepted_by_user_id = v_user_id,
      accepted_at = now()
  WHERE id = v_invitation.id;

  v_result := jsonb_build_object(
    'ok', true,
    'team_id', v_invitation.team_id,
    'coach_id', v_coach_id,
    'role', COALESCE(v_invitation.role, 'assistant')
  );

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."baseball_accept_staff_invite"("p_token" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_announcement_has_recipients"("p_announcement_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.baseball_announcement_recipients
    WHERE announcement_id = p_announcement_id
  );
$$;

ALTER FUNCTION "public"."baseball_announcement_has_recipients"("p_announcement_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_announcement_is_recipient"("p_announcement_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.baseball_announcement_recipients
    WHERE announcement_id = p_announcement_id
      AND player_id = public.get_my_player_id()
  );
$$;

ALTER FUNCTION "public"."baseball_announcement_is_recipient"("p_announcement_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_can_invite_staff"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    public.is_baseball_primary_coach(p_team_id)
    OR EXISTS (
      SELECT 1
      FROM public.baseball_team_coach_staff tcs
      JOIN public.baseball_coaches c ON c.id = tcs.coach_id
      WHERE c.user_id = auth.uid()
        AND tcs.team_id = p_team_id
        AND (tcs.is_head_coach = true OR tcs.can_invite_staff = true)
    );
$$;

ALTER FUNCTION "public"."baseball_can_invite_staff"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
      from public.baseball_conversation_participants p
     where p.conversation_id = p_conversation_id
       and p.user_id <> (select auth.uid())
  );
$$;

ALTER FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."baseball_conversation_has_other_participant"("p_conversation_id" "uuid") IS 'Baseball counterpart of golf_conversation_has_other_participant.';

CREATE OR REPLACE FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.baseball_conversations c
    WHERE c.id = p_conversation_id
      AND c.team_id IS NOT NULL
      AND public.is_baseball_team_member(c.team_id)
  );
$$;

ALTER FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."baseball_conversation_on_my_team"("p_conversation_id" "uuid") IS 'Does the CALLER belong to the team that owns this baseball conversation? Runs with definer rights so it is not subject to baseball_conversations SELECT — that is what keeps the DM-creation bootstrap working. Mirrors golf_conversation_on_my_team.';

CREATE OR REPLACE FUNCTION "public"."baseball_is_announcement_coach"("p_announcement_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT public.is_baseball_team_coach(a.team_id)
  FROM public.baseball_announcements a
  WHERE a.id = p_announcement_id;
$$;

ALTER FUNCTION "public"."baseball_is_announcement_coach"("p_announcement_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_players_guard_recruiting_activated"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.player_type IS DISTINCT FROM OLD.player_type
     AND current_setting('request.jwt.claims', true) IS NOT NULL
     AND coalesce(auth.role(), '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'player_type can only be changed via the service-role server path.'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.recruiting_activated IS NOT DISTINCT FROM OLD.recruiting_activated THEN
    RETURN NEW;
  END IF;
  IF NEW.recruiting_activated IS TRUE
     AND NEW.player_type = 'college'::baseball_player_type
  THEN
    RAISE EXCEPTION 'College players cannot activate recruiting exposure.'
      USING ERRCODE = '23514';
  END IF;
  IF current_setting('request.jwt.claims', true) IS NOT NULL
     AND coalesce(auth.role(), '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'recruiting_activated can only be changed via the gated service-role server action path.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."baseball_players_guard_recruiting_activated"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."baseball_players_guard_recruiting_activated"() IS 'BEFORE UPDATE OF recruiting_activated guard on public.baseball_players. Blocks any non-service-role change to recruiting_activated (closes the raw-browser-write bypass of the recruiting_exposure_enabled toggle — CONFIRMED P1, gap-fill 2026-07-09) and restates the college-player-never-activates rule already enforced by CHECK constraints. Requires two companion changes, both already landed alongside this migration: (1) W0a — activateRecruitingExposure/deactivateRecruitingExposure in src/app/baseball/actions/player-access.ts write this column via createAdminClient() (src/lib/supabase/admin.ts); (2) joinTeamImpl (JUCO auto-enable) in src/app/baseball/actions/teams.ts does the same. Without both, the affected writes 42501.';

CREATE OR REPLACE FUNCTION "public"."baseball_register_for_camp"("p_camp_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_player_id uuid;
  v_capacity int;
  v_active int;
  v_existing_id uuid;
  v_existing_status text;
BEGIN
  -- Resolve the caller's player row from their authenticated user id (no IDOR).
  SELECT id INTO v_player_id
  FROM public.baseball_players
  WHERE user_id = auth.uid();

  IF v_player_id IS NULL THEN
    RETURN 'unauthorized';
  END IF;

  -- Lock the camp row so concurrent registrations serialize on its capacity.
  SELECT capacity INTO v_capacity
  FROM public.baseball_camps
  WHERE id = p_camp_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;

  -- Existing (possibly cancelled) registration for this player + camp?
  SELECT id, status INTO v_existing_id, v_existing_status
  FROM public.baseball_camp_registrations
  WHERE camp_id = p_camp_id AND player_id = v_player_id;

  IF v_existing_id IS NOT NULL AND v_existing_status IS DISTINCT FROM 'cancelled' THEN
    RETURN 'already_registered';
  END IF;

  -- Count active (non-cancelled) registrations while holding the camp lock.
  SELECT count(*) INTO v_active
  FROM public.baseball_camp_registrations
  WHERE camp_id = p_camp_id
    AND status IS DISTINCT FROM 'cancelled';

  IF v_capacity IS NOT NULL AND v_active >= v_capacity THEN
    RETURN 'full';
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.baseball_camp_registrations
    SET status = 'registered'
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.baseball_camp_registrations (camp_id, player_id, status, created_at)
    VALUES (p_camp_id, v_player_id, 'registered', now());
  END IF;

  RETURN 'registered';
END;
$$;

ALTER FUNCTION "public"."baseball_register_for_camp"("p_camp_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_coach_id   uuid;
  v_team_id    uuid;
  v_is_staff   boolean;
  v_count      integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT c.id INTO v_coach_id
  FROM public.baseball_coaches c
  WHERE c.user_id = v_uid;

  IF v_coach_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_coach');
  END IF;

  SELECT l.team_id INTO v_team_id
  FROM public.baseball_team_lineups l
  WHERE l.id = p_lineup_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.baseball_team_coach_staff tcs
    WHERE tcs.team_id = v_team_id
      AND tcs.coach_id = v_coach_id
      AND COALESCE(tcs.status, 'active') = 'active'
      AND (
        tcs.is_primary IS TRUE
        OR tcs.is_head_coach IS TRUE
        OR tcs.can_manage_lineups IS TRUE
      )
  ) INTO v_is_staff;

  IF NOT v_is_staff THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;

  IF p_positions IS NULL OR jsonb_typeof(p_positions) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_positions');
  END IF;

  v_count := jsonb_array_length(p_positions);
  IF v_count < 1 OR v_count > 9 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_count');
  END IF;

  UPDATE public.baseball_team_lineups
  SET name = p_name
  WHERE id = p_lineup_id;

  DELETE FROM public.baseball_lineup_positions
  WHERE lineup_id = p_lineup_id;

  INSERT INTO public.baseball_lineup_positions (lineup_id, batting_order, player_id)
  SELECT
    p_lineup_id,
    (elem ->> 'batting_order')::integer,
    (elem ->> 'player_id')::uuid
  FROM jsonb_array_elements(p_positions) AS elem;

  RETURN jsonb_build_object('ok', true);
END;
$$;

ALTER FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."baseball_replace_lineup_positions"("p_lineup_id" "uuid", "p_name" "text", "p_positions" "jsonb") IS 'Atomically replaces a baseball lineup name + batting-order positions in one transaction. Re-validates can_manage_lineups inside the definer body. Fixes the non-transactional delete-then-insert data-loss bug in updateLineup().';

CREATE OR REPLACE FUNCTION "public"."baseball_staff_has_note_capability"("p_team_id" "uuid", "p_capability" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.baseball_team_coach_staff tcs
    JOIN public.baseball_coaches c ON c.id = tcs.coach_id
    WHERE tcs.team_id = p_team_id
      AND c.user_id = auth.uid()
      AND (
        tcs.is_primary = true
        OR (tcs.capabilities IS NOT NULL AND tcs.capabilities ? p_capability)
      )
  );
$$;

ALTER FUNCTION "public"."baseball_staff_has_note_capability"("p_team_id" "uuid", "p_capability" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bridge_baseball_coach_lifting_access"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.organization_id IS NOT NULL
     AND OLD.user_id IS NOT NULL
     AND (OLD.organization_id IS DISTINCT FROM NEW.organization_id
          OR OLD.user_id IS DISTINCT FROM NEW.user_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.baseball_coaches bc2
      WHERE bc2.id <> OLD.id
        AND bc2.user_id = OLD.user_id
        AND bc2.organization_id = OLD.organization_id
    ) THEN
      UPDATE public.helm_lifting_org_viewers
      SET can_edit = false
      WHERE organization_id = OLD.organization_id
        AND user_id = OLD.user_id
        AND sport = 'baseball';
    END IF;
  END IF;

  IF NEW.organization_id IS NOT NULL AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.helm_lifting_org_viewers (organization_id, user_id, sport, can_edit, granted_by)
    VALUES (NEW.organization_id, NEW.user_id, 'baseball', true, 'trigger:baseball-coach-lifting-bridge')
    ON CONFLICT (organization_id, user_id, sport)
    DO UPDATE SET can_edit = true;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."bridge_baseball_coach_lifting_access"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."bridge_baseball_coach_lifting_revoke_on_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF OLD.organization_id IS NOT NULL AND OLD.user_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.baseball_coaches bc2
      WHERE bc2.id <> OLD.id
        AND bc2.user_id = OLD.user_id
        AND bc2.organization_id = OLD.organization_id
    ) THEN
      UPDATE public.helm_lifting_org_viewers
      SET can_edit = false
      WHERE organization_id = OLD.organization_id
        AND user_id = OLD.user_id
        AND sport = 'baseball';
    END IF;
  END IF;

  RETURN OLD;
END;
$$;

ALTER FUNCTION "public"."bridge_baseball_coach_lifting_revoke_on_delete"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."calculate_round_strokes_gained"("p_round_id" "uuid") RETURNS TABLE("sg_total" numeric, "sg_tee" numeric, "sg_approach" numeric, "sg_around_green" numeric, "sg_putting" numeric)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_off_tee NUMERIC := 0; v_approach NUMERIC := 0; v_around NUMERIC := 0; v_putting NUMERIC := 0;
  v_player_id UUID; v_scale NUMERIC := 1.0;
BEGIN
  SELECT player_id INTO v_player_id FROM golf_rounds WHERE id = p_round_id;
  v_scale := sg_scale_for_player(v_player_id);

  WITH normalized AS (
    SELECT gs.shot_type, gs.shot_number, gh.par,
      -- the shot after one the player marked blocked (recovery tap) starts on
      -- Broadie's recovery curve (20261023170000)
      CASE WHEN gs.shot_type='putting' THEN 'green'
        WHEN COALESCE(rc.from_blocked, FALSE) AND sg_normalize_lie(gs.lie_before) IN ('rough','other') THEN 'recovery'
        ELSE sg_normalize_lie(gs.lie_before) END AS lie_before_norm,
      CASE WHEN gs.distance_unit_before='feet' THEN gs.distance_to_hole_before/3.0 ELSE gs.distance_to_hole_before END AS dist_before_yards,
      (gs.putt_made=TRUE OR gs.result IN ('holed','hole')) AS is_holed,
      CASE WHEN gs.putt_made=TRUE OR gs.result IN ('holed','hole') THEN 0
        WHEN nx.distance_to_hole_before IS NOT NULL THEN
          CASE WHEN nx.distance_unit_before='feet' THEN nx.distance_to_hole_before/3.0 ELSE nx.distance_to_hole_before END
        WHEN gs.distance_to_hole_after IS NOT NULL THEN
          CASE WHEN gs.distance_unit_after='feet' THEN gs.distance_to_hole_after/3.0 ELSE gs.distance_to_hole_after END
        ELSE 0 END AS dist_after_yards,
      CASE WHEN gs.putt_made=TRUE OR gs.result IN ('holed','hole') THEN 'green'
        WHEN nx.distance_to_hole_before IS NOT NULL THEN
          CASE WHEN nx.shot_type='putting' THEN 'green'
            WHEN gs.lie_after_recovery IS TRUE AND NOT COALESCE(gs.is_penalty, FALSE)
                 AND sg_normalize_lie(nx.lie_before) IN ('rough','other')
                 AND NOT EXISTS (SELECT 1 FROM golf_shots pm WHERE pm.hole_id = gs.hole_id
                   AND pm.shot_number > gs.shot_number AND pm.shot_number < nx.shot_number
                   AND COALESCE(pm.is_penalty, FALSE)) THEN 'recovery'
            ELSE sg_normalize_lie(nx.lie_before) END
        WHEN gs.lie_after IS NOT NULL THEN
          CASE WHEN gs.lie_after_recovery IS TRUE AND NOT COALESCE(gs.is_penalty, FALSE)
               AND sg_normalize_lie(gs.lie_after) IN ('rough','other') THEN 'recovery'
          ELSE sg_normalize_lie(gs.lie_after) END
        ELSE NULL END AS lie_after_norm,
      COALESCE(gs.is_penalty,FALSE) AS is_penalty,
      org.has_origin AS org_found, org.lie_norm AS org_lie_norm, org.dist_yards AS org_dist_yards
    FROM golf_shots gs JOIN golf_holes gh ON gh.id=gs.hole_id
    LEFT JOIN LATERAL (
      SELECT n.shot_number, n.shot_type, n.lie_before, n.distance_to_hole_before, n.distance_unit_before
      FROM golf_shots n
      WHERE n.hole_id = gs.hole_id AND n.shot_number > gs.shot_number
        AND NOT COALESCE(n.is_penalty, FALSE)
        AND n.distance_to_hole_before IS NOT NULL AND n.distance_to_hole_before > 0
        AND (n.lie_before IS NOT NULL OR n.shot_type = 'putting')
      ORDER BY n.shot_number, n.id
      LIMIT 1
    ) nx ON TRUE
    -- recovery tap: this shot is the next shot (same rule as nx) of a
    -- non-penalty shot the player marked blocked (golf_shots.lie_after_recovery)
    LEFT JOIN LATERAL (
      SELECT TRUE AS from_blocked
      FROM golf_shots p
      WHERE NOT COALESCE(gs.is_penalty, FALSE)
        AND gs.distance_to_hole_before > 0 AND (gs.lie_before IS NOT NULL OR gs.shot_type = 'putting')
        AND p.hole_id = gs.hole_id AND p.shot_number < gs.shot_number
        AND p.lie_after_recovery IS TRUE AND NOT COALESCE(p.is_penalty, FALSE)
        AND NOT EXISTS (
          SELECT 1 FROM golf_shots m
          WHERE m.hole_id = gs.hole_id AND m.shot_number > p.shot_number AND m.shot_number < gs.shot_number
            AND (COALESCE(m.is_penalty, FALSE) OR (
              m.distance_to_hole_before IS NOT NULL AND m.distance_to_hole_before > 0
              AND (m.lie_before IS NOT NULL OR m.shot_type = 'putting'))))
      LIMIT 1
    ) rc ON TRUE
    LEFT JOIN LATERAL (
      SELECT TRUE AS has_origin,
        CASE WHEN o.shot_type='putting' THEN 'green' ELSE sg_normalize_lie(o.lie_before) END AS lie_norm,
        CASE WHEN o.distance_to_hole_before IS NULL THEN NULL
             WHEN o.distance_unit_before='feet' THEN o.distance_to_hole_before/3.0
             ELSE o.distance_to_hole_before END AS dist_yards
      FROM golf_shots o
      WHERE COALESCE(gs.is_penalty, FALSE)
        AND o.hole_id = gs.hole_id AND o.shot_number <> gs.shot_number
        AND NOT COALESCE(o.is_penalty, FALSE) AND COALESCE(o.shot_type, '') <> 'penalty'
      ORDER BY (o.shot_number < gs.shot_number) DESC,
               CASE WHEN o.shot_number < gs.shot_number THEN -o.shot_number ELSE o.shot_number END, o.id
      LIMIT 1
    ) org ON TRUE
    WHERE gs.round_id=p_round_id
      AND (COALESCE(gs.is_penalty, FALSE)
           OR (gs.shot_type IS NOT NULL AND gs.distance_to_hole_before IS NOT NULL AND gs.distance_to_hole_before>0))
  ),
  attributed AS (
    SELECT normalized.*,
      CASE WHEN org_found THEN org_lie_norm ELSE lie_before_norm END AS pen_lie,
      CASE WHEN org_found THEN org_dist_yards ELSE dist_before_yards END AS pen_dist_yards
    FROM normalized
  ),
  categorized AS (
    SELECT CASE
             WHEN is_penalty THEN
               CASE WHEN pen_lie='tee' THEN (CASE WHEN par=3 THEN 'approach' ELSE 'off_tee' END)
                    WHEN pen_lie='green' THEN 'around_green'
                    WHEN pen_dist_yards<=50 THEN 'around_green'
                    ELSE 'approach' END
             WHEN shot_type='putting' THEN 'putting'
             WHEN shot_type='tee' THEN (CASE WHEN par=3 THEN 'approach' ELSE 'off_tee' END)
             WHEN shot_type='around_green' THEN 'around_green'
             ELSE 'approach' END AS category,
      CASE WHEN is_penalty THEN 0 ELSE sg_expected_strokes(lie_before_norm,dist_before_yards,v_scale) END AS exp_before,
      CASE WHEN is_penalty THEN 0 WHEN is_holed THEN 0 WHEN dist_after_yards>0 THEN sg_expected_strokes(lie_after_norm,dist_after_yards,v_scale) ELSE 0 END AS exp_after,
      CASE WHEN is_penalty THEN TRUE ELSE (is_holed OR dist_after_yards>0) END AS has_after
    FROM attributed WHERE dist_before_yards>0 OR is_penalty
  )
  SELECT
    ROUND(COALESCE(SUM(CASE WHEN category='off_tee' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
    ROUND(COALESCE(SUM(CASE WHEN category='approach' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
    ROUND(COALESCE(SUM(CASE WHEN category='around_green' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
    ROUND(COALESCE(SUM(CASE WHEN category='putting' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3)
  INTO v_off_tee, v_approach, v_around, v_putting FROM categorized;

  sg_tee := v_off_tee; sg_approach := v_approach; sg_around_green := v_around; sg_putting := v_putting;
  sg_total := ROUND((COALESCE(v_off_tee,0)+COALESCE(v_approach,0)+COALESCE(v_around,0)+COALESCE(v_putting,0))::NUMERIC,3);
  RETURN NEXT;
END;
$$;

ALTER FUNCTION "public"."calculate_round_strokes_gained"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
     AND NOT EXISTS (
           SELECT 1 FROM public.golf_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id <> (SELECT auth.uid())
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.baseball_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id <> (SELECT auth.uid())
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.helm_lifting_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id <> (SELECT auth.uid())
         )
     AND (
           EXISTS (
             SELECT 1 FROM public.golf_coaches me
             WHERE me.organization_id = p_org_id AND me.user_id = (SELECT auth.uid())
           )
        OR EXISTS (
             SELECT 1 FROM public.organizations o
             WHERE o.id = p_org_id
               AND o.created_by = (SELECT auth.uid())
               AND o.created_at > now() - interval '5 minutes'
               AND NOT EXISTS (SELECT 1 FROM public.baseball_coaches c WHERE c.organization_id = p_org_id)
               AND NOT EXISTS (SELECT 1 FROM public.helm_lifting_coaches c WHERE c.organization_id = p_org_id)
           )
         );
$$;

ALTER FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."can_delete_organization"("p_org_id" "uuid") IS 'organizations_delete_own_coach (S1, 2026-10-16): the caller is the organization''s only coach (golf, baseball or Lift Lab), or created it in the last 5 minutes and nobody coaches it (onboarding rollback). Definer, so it sees every coach row, not just the ones the caller may read.';

CREATE OR REPLACE FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_invite_policy          text;
  v_require_coach_approval boolean;
BEGIN
  IF p_team_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT
    COALESCE(bt.invite_policy, 'invite_only'),
    COALESCE(bt.require_coach_approval, true)
  INTO v_invite_policy, v_require_coach_approval
  FROM public.baseball_teams bt
  WHERE bt.id = p_team_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_invite_policy = 'closed' THEN
    RETURN false;
  END IF;

  IF p_status = 'active' AND v_require_coach_approval THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

ALTER FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."can_insert_baseball_team_member"("p_team_id" "uuid", "p_status" "public"."team_member_status") IS 'RLS helper (#502): gates direct baseball_team_members INSERTs against the owning team''s invite_policy/require_coach_approval, mirroring the app-layer check in joinTeam(). Fails closed (false) when the team row cannot be resolved.';

CREATE OR REPLACE FUNCTION "public"."can_manage_baseball_lift_group"("p_team_id" "uuid", "p_group_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Post helm-unification: legacy strength-group creator-override is gone
  -- (baseball_strength_groups graveyarded); capability is the sole check.
  -- Kept (not dropped) because graveyarded lift-table policies reference it
  -- and must stay restorable.
  RETURN public.has_baseball_staff_capability(p_team_id, 'can_manage_lifting');
END;
$$;

ALTER FUNCTION "public"."can_manage_baseball_lift_group"("p_team_id" "uuid", "p_group_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."can_notify_baseball_user"("p_target_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    p_target_user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.baseball_team_members btm
      JOIN public.baseball_players bp ON bp.id = btm.player_id
      WHERE bp.user_id = p_target_user_id
        AND public.is_baseball_team_staff(btm.team_id)
    );
$$;

ALTER FUNCTION "public"."can_notify_baseball_user"("p_target_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER COST 10000
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_shots gs
    JOIN public.golf_holes gh          ON gh.id = gs.hole_id
    JOIN public.golf_rounds gr_hole    ON gr_hole.id = gh.round_id
    JOIN public.golf_players gp_hole   ON gp_hole.id = gr_hole.player_id
    JOIN public.golf_rounds gr_shot    ON gr_shot.id = gs.round_id
    JOIN public.golf_players gp_shot   ON gp_shot.id = gr_shot.player_id
    WHERE gs.id = p_shot_id
      AND (
        gp_shot.user_id = (SELECT auth.uid())
        OR gp_hole.user_id = (SELECT auth.uid())
        OR (gr_shot.team_id IS NOT NULL AND public.is_golf_team_coach(gr_shot.team_id))
        OR (gr_shot.team_id IS NOT NULL AND public.is_golf_team_player(gr_shot.team_id))
        OR (gr_hole.team_id IS NOT NULL AND public.is_golf_team_coach(gr_hole.team_id))
        OR public.is_admin()
      )
      AND (
        gp_hole.user_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.golf_team_members gtm
          JOIN public.golf_teams gt   ON gt.id = gtm.team_id
          JOIN public.golf_coaches gc ON gc.organization_id = gt.organization_id
          WHERE gtm.player_id = gp_hole.id
            AND gc.user_id = (SELECT auth.uid())
        )
      )
  );
$$;

ALTER FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."can_read_golf_shot_detail"("p_shot_id" "uuid") IS 'RLS helper for putt_details / approach_miss_details SELECT. Correlated on the caller''s shot_id so the predicate costs one index lookup per row instead of a full RLS-filtered scan of golf_shots. SECURITY DEFINER only to avoid re-entering the golf_shots policy stack — the shot-readability conjunct is reproduced explicitly inside.';

CREATE OR REPLACE FUNCTION "public"."can_view_baseball_player"("p_player_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.baseball_team_members tm
      WHERE tm.player_id = p_player_id
        AND public.is_baseball_team_staff(tm.team_id)
    )
    OR p_player_id = public.get_my_baseball_player_id();
$$;

ALTER FUNCTION "public"."can_view_baseball_player"("p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."can_view_baseball_player"("p_team_id" "uuid", "p_player_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_coach_id uuid := public.get_my_coach_id();
  v_staff    public.baseball_team_coach_staff%ROWTYPE;
BEGIN
  IF p_player_id = public.get_my_baseball_player_id() THEN
    RETURN true;
  END IF;

  IF v_coach_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.is_baseball_primary_coach(p_team_id) THEN
    RETURN true;
  END IF;

  SELECT tcs.*
    INTO v_staff
    FROM public.baseball_team_coach_staff tcs
   WHERE tcs.team_id = p_team_id
     AND tcs.coach_id = v_coach_id
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_staff.status IN ('suspended', 'removed', 'invited') THEN
    RETURN false;
  END IF;

  IF v_staff.is_head_coach THEN
    RETURN true;
  END IF;

  IF v_staff.scope_player_ids IS NOT NULL AND cardinality(v_staff.scope_player_ids) > 0 THEN
    RETURN p_player_id = ANY (v_staff.scope_player_ids);
  END IF;

  -- No explicit player scope set -> full team visibility for active staff.
  RETURN true;
END;
$$;

ALTER FUNCTION "public"."can_view_baseball_player"("p_team_id" "uuid", "p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."check_rate_limit_atomic"("p_key" "text", "p_window_ms" bigint, "p_max_attempts" integer, "p_block_ms" bigint DEFAULT NULL::bigint) RETURNS TABLE("count" integer, "window_start" timestamp with time zone, "blocked_until" timestamp with time zone)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  INSERT INTO public.auth_rate_limits AS arl (key, count, window_start, blocked_until, updated_at)
  VALUES (p_key, 1, now(), NULL, now())
  ON CONFLICT (key) DO UPDATE SET
    count = CASE
      WHEN arl.blocked_until IS NOT NULL AND arl.blocked_until > now() THEN arl.count
      WHEN arl.window_start + make_interval(secs => p_window_ms / 1000.0) < now() THEN 1
      ELSE arl.count + 1
    END,
    window_start = CASE
      WHEN arl.blocked_until IS NOT NULL AND arl.blocked_until > now() THEN arl.window_start
      WHEN arl.window_start + make_interval(secs => p_window_ms / 1000.0) < now() THEN now()
      ELSE arl.window_start
    END,
    blocked_until = CASE
      WHEN arl.blocked_until IS NOT NULL AND arl.blocked_until > now() THEN arl.blocked_until
      WHEN p_block_ms IS NOT NULL
        AND (
          CASE
            WHEN arl.window_start + make_interval(secs => p_window_ms / 1000.0) < now() THEN 1
            ELSE arl.count + 1
          END
        ) > p_max_attempts
        THEN now() + make_interval(secs => p_block_ms / 1000.0)
      ELSE NULL
    END,
    updated_at = now()
  RETURNING arl.count, arl.window_start, arl.blocked_until;
$$;

ALTER FUNCTION "public"."check_rate_limit_atomic"("p_key" "text", "p_window_ms" bigint, "p_max_attempts" integer, "p_block_ms" bigint) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."check_rate_limit_atomic"("p_key" "text", "p_window_ms" bigint, "p_max_attempts" integer, "p_block_ms" bigint) IS 'Atomic rate-limit increment for auth_rate_limits. Returns the post-increment row. service_role only.';

CREATE OR REPLACE FUNCTION "public"."claim_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_ttl_seconds" integer) RETURNS TABLE("holder_token" "uuid", "expires_at" timestamp with time zone)
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  INSERT INTO public.golf_round_recap_locks AS l (
      round_id, revision, kind, holder_token, locked_at, expires_at
  )
  VALUES (
      p_round_id, p_revision, p_kind, gen_random_uuid(), now(),
      now() + make_interval(secs => p_ttl_seconds)
  )
  ON CONFLICT (round_id, revision, kind) DO UPDATE
    SET holder_token = gen_random_uuid(),
        locked_at = now(),
        expires_at = now() + make_interval(secs => p_ttl_seconds)
    WHERE l.expires_at < now()
  RETURNING l.holder_token, l.expires_at;
$$;

ALTER FUNCTION "public"."claim_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_ttl_seconds" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."claim_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_ttl_seconds" integer) IS 'Atomic conditional claim for golf_round_recap_locks: claims iff no row exists for (round_id, revision, kind) or the existing row is expired. Returns zero rows when a live, unexpired lease is already held by someone else. service_role only — called by round-recap.ts''s and the round-review narrative''s admin clients, each passing their own kind.';

CREATE OR REPLACE FUNCTION "public"."clear_deleted_person_from_logs"("p_request" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    SET "statement_timeout" TO '60s'
    AS $_$
declare
  v_user text;
  v_email text;
  v_asked timestamptz;
  v_pattern text;
  v_rows integer;
  v_cleared integer;
begin
  select r.user_id::text, r.email, r.requested_at
  into v_user, v_email, v_asked
  from public.account_deletion_requests as r
  where r.id = p_request and r.company = 'own_logs' and r.done_at is null
  for update;
  if not found then
    return 0;
  end if;
  v_pattern := helm_private.email_pattern(v_email);

  update public.admin_events as e
  set
    user_id = null,
    user_email = null,
    browser_info = null,
    session_id = null,
    url = regexp_replace(e.url, '[?#].*$', ''),
    title = helm_private.without_email(e.title, v_pattern),
    message = helm_private.without_email(e.message, v_pattern),
    stack_trace = helm_private.without_email(e.stack_trace, v_pattern),
    metadata = helm_private.log_details_without_person(e.metadata, v_pattern)
  where (e.user_id is null or e.created_at <= v_asked)
    and (lower(e.user_email) = v_email
      or helm_private.log_details_hold(e.metadata, 'email', v_email)
      or helm_private.log_details_hold(e.metadata, 'userEmail', v_email)
      or (e.user_id is null
        and helm_private.log_details_hold(e.metadata, 'userId', v_user)));
  get diagnostics v_cleared = row_count;

  update public.error_logs as l
  set
    user_id = null,
    user_agent = null,
    ip = null,
    url = regexp_replace(l.url, '[?#].*$', ''),
    message = helm_private.without_email(l.message, v_pattern),
    stack = helm_private.without_email(l.stack, v_pattern),
    context = helm_private.log_details_without_person(l.context, v_pattern)
  where (l.user_id is null or l.created_at <= v_asked)
    and (helm_private.log_details_hold(l.context, 'email', v_email)
      or helm_private.log_details_hold(l.context, 'userEmail', v_email)
      or (l.user_id is null
        and helm_private.log_details_hold(l.context, 'userId', v_user)));
  get diagnostics v_rows = row_count;
  v_cleared := v_cleared + v_rows;

  perform public.finish_account_deletion_request(
    p_request, format('%s log rows cleared', v_cleared)
  );
  return v_cleared;
end;
$_$;

ALTER FUNCTION "public"."clear_deleted_person_from_logs"("p_request" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."coach_id_for_team"("p_team_id" "uuid", "p_user_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT gc.id
  FROM public.golf_team_coach_staff gtcs
  JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
  WHERE gtcs.team_id = p_team_id
    AND gc.user_id = p_user_id
  LIMIT 1;
$$;

ALTER FUNCTION "public"."coach_id_for_team"("p_team_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
     AND EXISTS (
           SELECT 1 FROM public.organizations o
           WHERE o.id = p_org_id
             AND o.created_by = (SELECT auth.uid())
             AND o.created_at > now() - interval '5 minutes'
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.golf_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id IS DISTINCT FROM (SELECT auth.uid())
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.baseball_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id IS DISTINCT FROM (SELECT auth.uid())
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.helm_lifting_coaches c
           WHERE c.organization_id = p_org_id AND c.user_id IS DISTINCT FROM (SELECT auth.uid())
         );
$$;

ALTER FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."coach_organization_is_claimable"("p_org_id" "uuid") IS 'True when the caller may attach their own coach row to the organization from the client: the caller created it in the last 5 minutes and no golf, baseball or Lift Lab coach but the caller belongs to it (golf onboarding). Definer, because the caller cannot see other programs'' coach rows. Used by guard_coach_organization_id (S1, 2026-10-16).';

CREATE OR REPLACE FUNCTION "public"."current_coach_id"() RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_coach_id uuid;
BEGIN
  SELECT id INTO v_coach_id
  FROM golf_coaches
  WHERE user_id = auth.uid()
  LIMIT 1;
  RETURN v_coach_id;
END;
$$;

ALTER FUNCTION "public"."current_coach_id"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."current_coach_id"() IS 'v3 RLS helper: returns the golf_coaches.id for the currently authenticated user, or NULL if the user is not a coach.';

CREATE OR REPLACE FUNCTION "public"."current_player_id"() RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_player_id uuid;
BEGIN
  SELECT id INTO v_player_id
  FROM golf_players
  WHERE user_id = auth.uid()
  LIMIT 1;
  RETURN v_player_id;
END;
$$;

ALTER FUNCTION "public"."current_player_id"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."current_player_id"() IS 'v3 RLS helper: returns the golf_players.id for the currently authenticated user, or NULL if the user is not a player. Use in player-scoped policies via "player_id = current_player_id()".';

CREATE OR REPLACE FUNCTION "public"."extract_email_click_from_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_clicked_url text;
  v_user_agent  text;
  v_ip_address  text;
  v_recipient   text;
BEGIN
  IF NEW.event_type <> 'email.clicked' THEN
    RETURN NEW;
  END IF;

  v_clicked_url := NEW.raw_payload #>> '{data,click,link}';
  v_user_agent  := NEW.raw_payload #>> '{data,click,userAgent}';
  v_ip_address  := NEW.raw_payload #>> '{data,click,ipAddress}';

  -- Prefer event.recipient_email; fall back to the first entry in data.to
  IF NEW.recipient_email IS NOT NULL THEN
    v_recipient := NEW.recipient_email;
  ELSIF NEW.raw_payload #> '{data,to}' IS NOT NULL THEN
    v_recipient := (NEW.raw_payload #> '{data,to}' ->> 0);
  ELSE
    v_recipient := '';
  END IF;

  INSERT INTO email_clicks (
    email_event_id,
    resend_message_id,
    recipient_email,
    clicked_url,
    user_agent,
    ip_address,
    occurred_at
  ) VALUES (
    NEW.id,
    NEW.resend_message_id,
    v_recipient,
    v_clicked_url,
    v_user_agent,
    v_ip_address,
    NEW.occurred_at
  );

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."extract_email_click_from_event"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."find_baseball_player_by_email_for_roster"("p_team_id" "uuid", "p_email" "text") RETURNS TABLE("id" "uuid", "first_name" "text", "last_name" "text", "primary_position" "text", "grad_year" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF p_team_id IS NULL OR v_email = '' OR position('@' in v_email) = 0 THEN
    RETURN;
  END IF;

  IF NOT public.has_baseball_staff_capability(p_team_id, 'can_manage_roster') THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id, p.first_name, p.last_name, p.primary_position, p.grad_year
  FROM public.baseball_players p
  WHERE lower(btrim(p.email)) = v_email
  LIMIT 1;
END;
$$;

ALTER FUNCTION "public"."find_baseball_player_by_email_for_roster"("p_team_id" "uuid", "p_email" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."finish_account_deletion_request"("p_id" "uuid", "p_answer" "text") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  update public.account_deletion_requests
  set done_at = now(), answer = p_answer, user_id = null, email = null
  where id = p_id and done_at is null;
$$;

ALTER FUNCTION "public"."finish_account_deletion_request"("p_id" "uuid", "p_answer" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_active_sessions"("p_user_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(row_data ORDER BY row_data->>'updated_at' DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'session_id',      s.id,
      'user_id',         s.user_id,
      'email',           u.email,
      'created_at',      s.created_at,
      'updated_at',      s.updated_at,
      'last_sign_in_at', u.last_sign_in_at
    ) AS row_data
    FROM auth.sessions s
    JOIN auth.users u ON u.id = s.user_id
    WHERE p_user_id IS NULL OR s.user_id = p_user_id
    ORDER BY s.updated_at DESC
    LIMIT 500
  ) rows;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_active_sessions"("p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  WITH
    analytics_raw AS (
      SELECT event_type, page_path, feature_name, session_id, user_id, created_at, duration_ms
      FROM admin_analytics_events WHERE created_at >= p_ago7d
    ),
    analytics_events_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'event_type', event_type, 'page_path', page_path, 'feature_name', feature_name,
        'session_id', session_id, 'user_id', user_id, 'created_at', created_at, 'duration_ms', duration_ms
      )), '[]'::jsonb) AS events FROM analytics_raw
    ),
    coach_insight_rollup AS (
      SELECT coach_id, COUNT(*)::int AS total_insights, MAX(created_at) AS last_insight_at
      FROM golf_coach_insights
      WHERE coach_id IS NOT NULL AND created_at >= p_ago12w
      GROUP BY coach_id
    ),
    coach_insight_rollup_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'coach_id', coach_id, 'total_insights', total_insights, 'last_insight_at', last_insight_at
      )), '[]'::jsonb) AS rows FROM coach_insight_rollup
    ),
    round_reviews_joined AS (
      SELECT rr.published_by, rr.round_id, rr.created_at AS review_at,
             gr.player_id, gr.created_at AS round_at
      FROM golf_round_reviews rr
      LEFT JOIN golf_rounds gr ON gr.id = rr.round_id
      WHERE rr.created_at >= p_ago12w
    ),
    coach_review_rollup AS (
      SELECT published_by AS coach_id, COUNT(*)::int AS reviews,
        COALESCE(AVG(EXTRACT(EPOCH FROM (review_at - round_at)) / 3600.0)
          FILTER (WHERE round_at IS NOT NULL AND review_at IS NOT NULL
            AND review_at >= round_at
            AND EXTRACT(EPOCH FROM (review_at - round_at)) / 3600.0 < 720), NULL) AS avg_response_hours
      FROM round_reviews_joined WHERE published_by IS NOT NULL GROUP BY published_by
    ),
    coach_review_rollup_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'coach_id', coach_id, 'reviews', reviews,
        'avg_response_hours', CASE WHEN avg_response_hours IS NULL THEN NULL ELSE ROUND(avg_response_hours::numeric, 2) END
      )), '[]'::jsonb) AS rows FROM coach_review_rollup
    ),
    player_review_rollup AS (
      SELECT player_id, COUNT(*)::int AS reviews
      FROM round_reviews_joined WHERE player_id IS NOT NULL GROUP BY player_id
    ),
    player_review_rollup_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('player_id', player_id, 'reviews', reviews)), '[]'::jsonb) AS rows
      FROM player_review_rollup
    ),
    players_with_reviews_json AS (
      SELECT COALESCE(jsonb_agg(DISTINCT player_id), '[]'::jsonb) AS ids
      FROM round_reviews_joined WHERE player_id IS NOT NULL
    ),
    player_insight_rollup AS (
      SELECT player_id, SUM(COALESCE(insights_generated, 1))::int AS insights
      FROM golf_insight_generation_log
      WHERE player_id IS NOT NULL AND created_at >= p_ago12w
      GROUP BY player_id
    ),
    player_insight_rollup_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('player_id', player_id, 'insights', insights)), '[]'::jsonb) AS rows
      FROM player_insight_rollup
    ),
    teams_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'season', season, 'organization_id', organization_id)), '[]'::jsonb) AS rows
      FROM golf_teams
    ),
    team_members_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('player_id', player_id, 'team_id', team_id)), '[]'::jsonb) AS rows
      FROM golf_team_members WHERE status = 'active'
    ),
    team_coach_staff_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'team_id', team_id, 'coach_id', coach_id, 'role', role, 'is_primary', is_primary
      )), '[]'::jsonb) AS rows
      FROM golf_team_coach_staff
    ),
    players_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'user_id', user_id, 'first_name', first_name, 'last_name', last_name,
        'onboarding_completed', COALESCE(onboarding_completed, false)
      )), '[]'::jsonb) AS rows FROM golf_players
    ),
    coaches_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'user_id', user_id, 'full_name', full_name, 'organization_id', organization_id,
        'onboarding_completed', COALESCE(onboarding_completed, false)
      )), '[]'::jsonb) AS rows FROM golf_coaches
    ),
    users_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'role', u.role::text,
        'created_at', u.created_at,
        'last_seen', GREATEST(u.last_seen, au.last_sign_in_at)
      ) ORDER BY u.created_at DESC NULLS LAST), '[]'::jsonb) AS rows
      FROM users u
      LEFT JOIN auth.users au ON au.id = u.id
    ),
    philosophy_coach_ids AS (
      SELECT COALESCE(jsonb_agg(DISTINCT coach_id), '[]'::jsonb) AS ids
      FROM golf_coach_philosophy WHERE coach_id IS NOT NULL
    ),
    player_stats_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'player_id', player_id, 'first_name', gp.first_name, 'last_name', gp.last_name,
        'scoring_average', scoring_average, 'driving_accuracy', driving_accuracy_percentage,
        'gir_percentage', gir_percentage, 'putts_per_round', putts_per_round, 'rounds_played', rounds_played
      )), '[]'::jsonb) AS rows
      FROM golf_player_stats_cache psc LEFT JOIN golf_players gp ON gp.id = psc.player_id
    ),
    error_count_24h AS (
      SELECT COUNT(*)::int AS errors_24h FROM error_logs
      WHERE created_at IS NOT NULL AND created_at >= (now() - interval '24 hours')
    ),
    error_count_7d AS (
      SELECT COUNT(*)::int AS errors_7d FROM error_logs
      WHERE created_at IS NOT NULL AND created_at >= p_ago7d
    ),
    admin_error_events AS (
      SELECT id, event_type, severity::text AS severity,
             COALESCE(resolved, false) AS resolved, created_at
      FROM admin_events
      WHERE severity::text IN ('error', 'critical') AND created_at >= p_ago30d
    ),
    admin_error_events_json AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'event_type', event_type, 'severity', severity,
        'resolved', resolved, 'created_at', created_at
      )), '[]'::jsonb) AS rows,
      COALESCE(SUM(CASE WHEN NOT resolved THEN 1 ELSE 0 END), 0)::int AS unresolved
      FROM admin_error_events
    )
  SELECT jsonb_build_object(
    'generated_at', now(), 'ago7d', p_ago7d, 'ago30d', p_ago30d, 'ago12w', p_ago12w,
    'analyticsEvents', (SELECT events FROM analytics_events_json),
    'coachInsightRollup', (SELECT rows FROM coach_insight_rollup_json),
    'coachReviewRollup', (SELECT rows FROM coach_review_rollup_json),
    'playerReviewRollup', (SELECT rows FROM player_review_rollup_json),
    'playersWithReviews', (SELECT ids FROM players_with_reviews_json),
    'playerInsightRollup', (SELECT rows FROM player_insight_rollup_json),
    'teams', (SELECT rows FROM teams_json),
    'teamMembers', (SELECT rows FROM team_members_json),
    'teamCoachStaff', (SELECT rows FROM team_coach_staff_json),
    'players', (SELECT rows FROM players_json),
    'coaches', (SELECT rows FROM coaches_json),
    'users', (SELECT rows FROM users_json),
    'philosophyCoachIds', (SELECT ids FROM philosophy_coach_ids),
    'playerStats', (SELECT rows FROM player_stats_json),
    'errors24h', (SELECT errors_24h FROM error_count_24h),
    'errors7d', (SELECT errors_7d FROM error_count_7d),
    'adminErrorEvents', (SELECT rows FROM admin_error_events_json),
    'adminErrorEventsUnresolved', (SELECT unresolved FROM admin_error_events_json)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_analytics_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) IS 'Slice C of admin dashboard refactor: consolidates Batch-5 enhanced analytics (admin_analytics_events, golf_coach_insights, golf_round_reviews, golf_insight_generation_log, golf_teams, admin_events, error_logs) into one JSONB payload. Caller supplies allRoundsMinimal separately to avoid a second golf_rounds scan (Slice A''s C1 RPC already emits it).';

CREATE OR REPLACE FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone DEFAULT ("now"() - '30 days'::interval)) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_total_players          bigint := 0;
  v_total_coaches          bigint := 0;
  v_players_onboarded      bigint := 0;
  v_coaches_onboarded      bigint := 0;
  v_recruiting_activated   bigint := 0;
  v_watchlist_stages       jsonb  := '{}'::jsonb;
  v_videos30d              bigint := 0;
  v_engagement30d          bigint := 0;
  v_messages30d            bigint := 0;
  v_conversations30d       bigint := 0;
  v_total_teams            bigint := 0;
  v_total_events           bigint := 0;
  v_total_camps            bigint := 0;
BEGIN
  PERFORM public.__admin_rollup_b_gate();

  IF to_regclass('public.baseball_players') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_players' INTO v_total_players;
    EXECUTE $q$SELECT COUNT(*)::bigint FROM baseball_players WHERE onboarding_completed = TRUE$q$ INTO v_players_onboarded;
    EXECUTE $q$SELECT COUNT(*)::bigint FROM baseball_players WHERE recruiting_activated = TRUE$q$ INTO v_recruiting_activated;
  END IF;

  IF to_regclass('public.baseball_coaches') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_coaches' INTO v_total_coaches;
    EXECUTE $q$SELECT COUNT(*)::bigint FROM baseball_coaches WHERE onboarding_completed = TRUE$q$ INTO v_coaches_onboarded;
  END IF;

  IF to_regclass('public.baseball_watchlists') IS NOT NULL THEN
    EXECUTE
      $q$SELECT COALESCE(jsonb_object_agg(stage, cnt), '{}'::jsonb)
         FROM (
           SELECT COALESCE(pipeline_stage::text, 'unknown') AS stage,
                  COUNT(*)::int AS cnt
           FROM baseball_watchlists
           GROUP BY 1
         ) s$q$
      INTO v_watchlist_stages;
  END IF;

  IF to_regclass('public.baseball_videos') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_videos WHERE created_at >= $1'
      INTO v_videos30d USING p_ago30d;
  END IF;

  IF to_regclass('public.baseball_player_engagement_events') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_player_engagement_events WHERE created_at >= $1'
      INTO v_engagement30d USING p_ago30d;
  END IF;

  IF to_regclass('public.baseball_messages') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_messages WHERE created_at >= $1'
      INTO v_messages30d USING p_ago30d;
  END IF;

  IF to_regclass('public.baseball_conversations') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_conversations WHERE created_at >= $1'
      INTO v_conversations30d USING p_ago30d;
  END IF;

  IF to_regclass('public.baseball_teams') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_teams' INTO v_total_teams;
  END IF;

  IF to_regclass('public.baseball_events') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_events' INTO v_total_events;
  END IF;

  IF to_regclass('public.baseball_camps') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*)::bigint FROM baseball_camps' INTO v_total_camps;
  END IF;

  RETURN jsonb_build_object(
    'total_players',               v_total_players,
    'total_coaches',               v_total_coaches,
    'watchlist_stages',            v_watchlist_stages,
    'recruiting_activated_players', v_recruiting_activated,
    'videos_30d',                  v_videos30d,
    'engagement_events_30d',       v_engagement30d,
    'messages_30d',                v_messages30d,
    'conversations_30d',           v_conversations30d,
    'players_onboarded',           v_players_onboarded,
    'coaches_onboarded',           v_coaches_onboarded,
    'total_teams',                 v_total_teams,
    'total_events',                v_total_events,
    'total_camps',                 v_total_camps
  );
END;
$_$;

ALTER FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_baseball_rollup"("p_ago30d" timestamp with time zone) IS 'Slice B / C5 — collapses 14 baseball_* admin dashboard count queries into a single JSONB rollup. Resilient: missing baseball_* tables return 0.';

CREATE OR REPLACE FUNCTION "public"."get_admin_coachhelm_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    AS $$
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH
      igl_totals AS (
        SELECT
          MAX(created_at)                                                      AS last_insight_at,
          COUNT(*) FILTER (WHERE created_at >= p_ago7d)::int                   AS insights_this_week,
          COUNT(*) FILTER (WHERE created_at >= p_ago7d
                            AND COALESCE(insights_generated, 0) = 0)::int     AS insights_failed_7d
        FROM golf_insight_generation_log
      ),
      igl_12w AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'created_at',         created_at,
                'insights_generated', COALESCE(insights_generated, 0)
              )
              ORDER BY created_at ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM golf_insight_generation_log
        WHERE created_at >= p_ago12w
      ),
      igl_30d_count AS (
        SELECT COUNT(*)::int AS cnt
        FROM golf_insight_generation_log
        WHERE created_at >= p_ago30d
      ),
      igl_by_week AS (
        -- Bucketed weekly insight series (12 weeks). Payload mirrors L1699.
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'week',  to_char(bucket, 'YYYY-MM-DD'),
                'count', cnt
              )
              ORDER BY bucket ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT date_trunc('week', created_at) AS bucket,
                 COUNT(*)::int                   AS cnt
          FROM golf_insight_generation_log
          WHERE created_at >= p_ago12w
          GROUP BY 1
        ) t
      ),
      latest_insights AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',                  id,
                'insight_type',        insight_type,
                'insights_generated',  insights_generated,
                'created_at',          created_at
              )
              ORDER BY created_at DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT id, insight_type, insights_generated, created_at
          FROM golf_insight_generation_log
          ORDER BY created_at DESC NULLS LAST
          LIMIT 10
        ) t
      ),
      -- Covers L3226 (Slice C): (player_id, insights_generated) rows.
      insight_player_rows AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'player_id',          player_id,
                'insights_generated', insights_generated
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM golf_insight_generation_log
        WHERE player_id IS NOT NULL
      ),
      reviews_totals AS (
        SELECT
          COUNT(*)::int                                        AS total_reviews_all_time,
          COUNT(*) FILTER (WHERE created_at >= p_ago7d)::int   AS reviews_this_week,
          COUNT(*) FILTER (WHERE created_at >= p_ago30d)::int  AS reviews_30d
        FROM golf_round_reviews
      ),
      reviews_by_week AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'week',  to_char(bucket, 'YYYY-MM-DD'),
                'count', cnt
              )
              ORDER BY bucket ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT date_trunc('week', created_at) AS bucket,
                 COUNT(*)::int                   AS cnt
          FROM golf_round_reviews
          WHERE created_at >= p_ago12w
          GROUP BY 1
        ) t
      ),
      -- funnel.roundsReviewed denominator: distinct reviewed round_ids.
      reviewed_round_ids AS (
        SELECT
          COALESCE(
            jsonb_agg(DISTINCT round_id),
            '[]'::jsonb
          ) AS arr
        FROM golf_round_reviews
        WHERE round_id IS NOT NULL
      ),
      patterns_totals AS (
        SELECT
          COUNT(*)::int                                        AS total_patterns,
          COUNT(*) FILTER (WHERE created_at >= p_ago30d)::int  AS patterns_30d
        FROM golf_patterns_v2
      ),
      predictions_totals AS (
        SELECT
          COUNT(*)::int                                        AS total_predictions,
          COUNT(*) FILTER (WHERE created_at >= p_ago30d)::int  AS predictions_30d
        FROM golf_predictions
      ),
      philosophy_count AS (
        SELECT COUNT(*)::int AS cnt FROM golf_coach_philosophy
      ),
      model_performance AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'model_type',         model_type,
                'accuracy_rate',      accuracy_rate,
                'calibration_score',  calibration_score,
                'predictions_made',   predictions_made
              )
              ORDER BY period_end DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT model_type, accuracy_rate, calibration_score, predictions_made, period_end
          FROM golf_prediction_model_performance
          ORDER BY period_end DESC NULLS LAST
          LIMIT 10
        ) t
      ),
      insight_effectiveness AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'insight_type',         insight_type,
                'action_rate',          action_rate,
                'improvement_rate',     improvement_rate,
                'effectiveness_score',  effectiveness_score
              )
              ORDER BY period_end DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT insight_type, action_rate, improvement_rate, effectiveness_score, period_end
          FROM golf_insight_effectiveness
          ORDER BY period_end DESC NULLS LAST
          LIMIT 10
        ) t
      )

    SELECT jsonb_build_object(
      'generatedAt',             now(),
      'lastInsightAt',           (SELECT last_insight_at     FROM igl_totals),
      'insightsThisWeek',        (SELECT insights_this_week  FROM igl_totals),
      'insightsFailed7d',        (SELECT insights_failed_7d  FROM igl_totals),
      'insightGenLog12w',        (SELECT arr FROM igl_12w),
      'insightGenLog30dCount',   (SELECT cnt FROM igl_30d_count),
      'insightsByWeek',          (SELECT arr FROM igl_by_week),
      'latestInsights',          (SELECT arr FROM latest_insights),
      'insightPlayerRows',       (SELECT arr FROM insight_player_rows),
      'totalReviewsAllTime',     (SELECT total_reviews_all_time FROM reviews_totals),
      'reviewsThisWeek',         (SELECT reviews_this_week      FROM reviews_totals),
      'reviews30d',              (SELECT reviews_30d            FROM reviews_totals),
      'reviewsByWeek',           (SELECT arr FROM reviews_by_week),
      'reviewedRoundIds',        (SELECT arr FROM reviewed_round_ids),
      'totalPatterns',           (SELECT total_patterns     FROM patterns_totals),
      'patterns30d',             (SELECT patterns_30d       FROM patterns_totals),
      'totalPredictions',        (SELECT total_predictions  FROM predictions_totals),
      'predictions30d',          (SELECT predictions_30d    FROM predictions_totals),
      'coachPhilosophyCount',    (SELECT cnt FROM philosophy_count),
      'modelPerformance',        (SELECT arr FROM model_performance),
      'insightEffectiveness',    (SELECT arr FROM insight_effectiveness)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_coachhelm_rollup"("p_ago7d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_admin_dashboard_rollup"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH
      user_stats AS (
        SELECT
          COUNT(*)                                                           AS total,
          COUNT(*) FILTER (WHERE role = 'admin')                             AS admins,
          COUNT(*) FILTER (WHERE role = 'coach')                             AS coaches,
          COUNT(*) FILTER (WHERE role = 'player')                            AS players,
          COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')     AS new_last_7d,
          COUNT(*) FILTER (WHERE created_at > now() - interval '30 days')    AS new_last_30d,
          COUNT(*) FILTER (WHERE last_seen > now() - interval '1 hour')      AS active_1h,
          COUNT(*) FILTER (WHERE last_seen > now() - interval '24 hours')    AS active_24h,
          COUNT(*) FILTER (WHERE last_seen > now() - interval '7 days')      AS active_7d,
          COUNT(*) FILTER (WHERE last_seen > now() - interval '30 days')     AS active_30d
        FROM users
      ),
      round_player_rollup AS (
        SELECT
          player_id,
          COUNT(*)                                                           AS rounds_total,
          MAX(created_at)                                                    AS last_round_at,
          COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')     AS rounds_last_7d,
          COUNT(*) FILTER (WHERE created_at > now() - interval '30 days')    AS rounds_last_30d
        FROM golf_rounds
        WHERE player_id IS NOT NULL
        GROUP BY player_id
      ),
      round_stats AS (
        SELECT
          COALESCE(SUM(rounds_total), 0)                                     AS total_rounds,
          COALESCE(SUM(rounds_last_7d), 0)                                   AS rounds_last_7d,
          COALESCE(SUM(rounds_last_30d), 0)                                  AS rounds_last_30d,
          COUNT(*)                                                           AS active_players,
          COUNT(*) FILTER (WHERE last_round_at > now() - interval '30 days') AS players_active_30d,
          COUNT(*) FILTER (WHERE last_round_at < now() - interval '30 days'
                              OR last_round_at IS NULL)                     AS at_risk_players
        FROM round_player_rollup
      ),
      round_today AS (
        SELECT COUNT(*) AS rounds_today
        FROM golf_rounds
        WHERE created_at >= date_trunc('day', now())
      ),
      team_stats AS (
        SELECT
          (SELECT COUNT(*) FROM golf_teams)                                   AS golf_teams,
          (SELECT COUNT(*) FROM golf_teams
             WHERE created_at > now() - interval '30 days')                   AS golf_teams_new_30d,
          (SELECT COUNT(DISTINCT team_id) FROM golf_team_members
             WHERE status = 'active')                                         AS golf_teams_active,
          COALESCE(
            (SELECT COUNT(*)::bigint FROM baseball_teams
               WHERE to_regclass('public.baseball_teams') IS NOT NULL),
            0
          )                                                                   AS baseball_teams
      ),
      signup_trend AS (
        SELECT
          jsonb_agg(
            jsonb_build_object(
              'date',  to_char(bucket, 'YYYY-MM-DD'),
              'count', cnt
            )
            ORDER BY bucket ASC
          ) AS series
        FROM (
          SELECT date_trunc('day', created_at) AS bucket,
                 COUNT(*)                       AS cnt
          FROM users
          WHERE created_at > now() - interval '30 days'
          GROUP BY 1
        ) s
      ),
      onboarding_stats AS (
        SELECT
          (SELECT COUNT(*) FROM golf_coaches WHERE onboarding_completed = TRUE) AS coaches_onboarded,
          (SELECT COUNT(*) FROM golf_players WHERE onboarding_completed = TRUE) AS players_onboarded,
          (SELECT COUNT(*) FROM golf_coaches)                                   AS coaches_total,
          (SELECT COUNT(*) FROM golf_players)                                   AS players_total
      )
    SELECT jsonb_build_object(
      'generated_at',     now(),
      'users',            (SELECT row_to_json(user_stats)       FROM user_stats),
      'rounds',           (SELECT row_to_json(round_stats)      FROM round_stats),
      'rounds_today',     (SELECT rounds_today                  FROM round_today),
      'teams',            (SELECT row_to_json(team_stats)       FROM team_stats),
      'onboarding',       (SELECT row_to_json(onboarding_stats) FROM onboarding_stats),
      'signup_trend_30d', COALESCE((SELECT series FROM signup_trend), '[]'::jsonb)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_dashboard_rollup"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_dashboard_rollup"() IS 'Single-call admin dashboard rollup. Returns JSONB with user/round/team/onboarding counts + 30-day signup trend. Replaces ~95-query client path.';

CREATE OR REPLACE FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone DEFAULT ("now"() - '7 days'::interval), "p_ago24h" timestamp with time zone DEFAULT ("now"() - '24:00:00'::interval)) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_error_logs_recent       jsonb := '[]'::jsonb;
  v_error_logs_total_7d     bigint := 0;
  v_error_logs_critical_7d  bigint := 0;
  v_error_logs_count_24h    bigint := 0;
  v_error_summary           jsonb := NULL;
  v_audit_recent            jsonb := '[]'::jsonb;
  v_audit_total_7d          bigint := 0;
  v_login_recent            jsonb := '[]'::jsonb;
  v_login_locked_count      bigint := 0;
  v_admin_events_recent     jsonb := '[]'::jsonb;
  v_admin_events_unresolved jsonb := '[]'::jsonb;
  v_admin_events_error_only jsonb := '[]'::jsonb;
  v_admin_event_summary     jsonb := NULL;
BEGIN
  PERFORM public.__admin_rollup_b_gate();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'message', e.message,
        'severity', e.severity,
        'stack', e.stack,
        'url', e.url,
        'user_id', e.user_id,
        'context', e.context,
        'created_at', e.created_at
      )
      ORDER BY e.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_error_logs_recent
  FROM (
    SELECT id, message, severity, stack, url, user_id, context, created_at
    FROM error_logs
    ORDER BY created_at DESC
    LIMIT 500
  ) e;

  SELECT COUNT(*)::bigint INTO v_error_logs_total_7d
    FROM error_logs WHERE created_at >= p_ago7d;
  SELECT COUNT(*)::bigint INTO v_error_logs_critical_7d
    FROM error_logs WHERE created_at >= p_ago7d AND severity = 'critical';
  SELECT COUNT(*)::bigint INTO v_error_logs_count_24h
    FROM error_logs WHERE created_at >= p_ago24h;

  BEGIN
    SELECT jsonb_build_object(
      'by_severity', by_severity,
      'top_errors', top_errors,
      'daily_rate', daily_rate,
      'total_count', total_count,
      'critical_count', critical_count
    )
    INTO v_error_summary
    FROM public.get_error_summary(7);
  EXCEPTION WHEN OTHERS THEN
    v_error_summary := NULL;
  END;

  BEGIN
    v_audit_recent := COALESCE(public.get_audit_log_recent(50)::jsonb, '[]'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_audit_recent := '[]'::jsonb;
  END;

  SELECT COUNT(*)::bigint INTO v_audit_total_7d
    FROM audit_log WHERE created_at >= p_ago7d;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'email', l.email,
        'failed_attempts', l.failed_attempts,
        'last_attempt', l.last_attempt,
        'locked_until', l.locked_until
      )
      ORDER BY l.last_attempt DESC NULLS LAST
    ),
    '[]'::jsonb
  )
  INTO v_login_recent
  FROM (
    SELECT email, failed_attempts, last_attempt, locked_until
    FROM login_attempts
    ORDER BY last_attempt DESC NULLS LAST
    LIMIT 20
  ) l;

  SELECT COUNT(*)::bigint INTO v_login_locked_count
    FROM login_attempts WHERE locked_until >= now();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'event_type', e.event_type,
        'severity', e.severity::text,
        'title', e.title,
        'message', e.message,
        'user_id', e.user_id,
        'user_email', e.user_email,
        'url', e.url,
        'resolved', e.resolved,
        'resolved_at', e.resolved_at,
        'resolved_by', e.resolved_by,
        'created_at', e.created_at
      )
      ORDER BY e.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_admin_events_recent
  FROM (
    SELECT id, event_type, severity, title, message, user_id, user_email,
           url, resolved, resolved_at, resolved_by, created_at
    FROM admin_events
    ORDER BY created_at DESC
    LIMIT 500
  ) e;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'event_type', e.event_type,
        'severity', e.severity::text,
        'title', e.title,
        'message', e.message,
        'resolved', e.resolved,
        'created_at', e.created_at
      )
      ORDER BY e.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_admin_events_unresolved
  FROM (
    SELECT id, event_type, severity, title, message, resolved, created_at
    FROM admin_events
    WHERE resolved = FALSE
      AND severity IN ('critical', 'error')
    ORDER BY created_at DESC
    LIMIT 20
  ) e;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'event_type', e.event_type,
        'severity', e.severity::text,
        'title', e.title,
        'message', e.message,
        'metadata', e.metadata,
        'user_id', e.user_id,
        'user_email', e.user_email,
        'url', e.url,
        'resolved', e.resolved,
        'resolved_at', e.resolved_at,
        'resolved_by', e.resolved_by,
        'created_at', e.created_at
      )
      ORDER BY e.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_admin_events_error_only
  FROM (
    SELECT id, event_type, severity, title, message, metadata, user_id,
           user_email, url, resolved, resolved_at, resolved_by, created_at
    FROM admin_events
    WHERE event_type = 'error'
    ORDER BY created_at DESC
    LIMIT 500
  ) e;

  BEGIN
    v_admin_event_summary := COALESCE(public.get_admin_event_summary(7), '{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_admin_event_summary := NULL;
  END;

  RETURN jsonb_build_object(
    'error_logs', jsonb_build_object(
      'recent', v_error_logs_recent,
      'total_7d', v_error_logs_total_7d,
      'critical_7d', v_error_logs_critical_7d,
      'count_24h', v_error_logs_count_24h
    ),
    'error_summary', v_error_summary,
    'audit_log', jsonb_build_object(
      'recent', v_audit_recent,
      'total_7d', v_audit_total_7d
    ),
    'login_security', jsonb_build_object(
      'recent', v_login_recent,
      'locked_count', v_login_locked_count
    ),
    'admin_events', jsonb_build_object(
      'recent', v_admin_events_recent,
      'unresolved_critical', v_admin_events_unresolved,
      'error_only', v_admin_events_error_only,
      'summary', v_admin_event_summary
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone, "p_ago24h" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_errors_rollup"("p_ago7d" timestamp with time zone, "p_ago24h" timestamp with time zone) IS 'Slice B / C6 — rollup of error_logs + audit_log + login_attempts + admin_events. Wraps get_error_summary and get_admin_event_summary with exception handlers so their failure degrades gracefully (TS sets errorSummaryDegraded / adminEventSummaryDegraded flags).';

CREATE OR REPLACE FUNCTION "public"."get_admin_event_summary"("p_days_back" integer DEFAULT 7) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  cutoff timestamptz := now() - (p_days_back || ' days')::interval;
  result jsonb;
BEGIN
  -- Same admin gate as every other admin rollup RPC (get_admin_baseball_rollup,
  -- get_admin_errors_rollup, etc.) — service_role (cron/internal) passes
  -- through; otherwise caller must be is_super_admin() or users.role = 'admin'.
  PERFORM public.__admin_rollup_b_gate();

  WITH
    totals AS (
      SELECT
        count(*)                                                   AS total_events,
        count(*) FILTER (WHERE severity::text = 'error')           AS error_count,
        count(*) FILTER (WHERE severity::text = 'critical')        AS critical_count,
        count(*) FILTER (WHERE NOT resolved)                       AS unresolved_count
      FROM admin_events
      WHERE created_at >= cutoff
    ),
    by_type AS (
      SELECT coalesce(jsonb_object_agg(event_type, cnt), '{}'::jsonb) AS j
      FROM (
        SELECT event_type, count(*) AS cnt
        FROM admin_events
        WHERE created_at >= cutoff
        GROUP BY event_type
      ) t
    ),
    by_severity AS (
      SELECT coalesce(jsonb_object_agg(severity::text, cnt), '{}'::jsonb) AS j
      FROM (
        SELECT severity, count(*) AS cnt
        FROM admin_events
        WHERE created_at >= cutoff
        GROUP BY severity
      ) t
    ),
    by_day AS (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object('date', d::text, 'count', coalesce(dc.cnt, 0))
          ORDER BY d
        ),
        '[]'::jsonb
      ) AS j
      FROM generate_series(cutoff::date, current_date, '1 day') d
      LEFT JOIN (
        SELECT created_at::date AS day, count(*) AS cnt
        FROM admin_events
        WHERE created_at >= cutoff
        GROUP BY 1
      ) dc ON dc.day = d
    )
  SELECT jsonb_build_object(
    'total_events',      totals.total_events,
    'error_count',       totals.error_count,
    'critical_count',    totals.critical_count,
    'unresolved_count',  totals.unresolved_count,
    'events_by_type',    by_type.j,
    'events_by_severity',by_severity.j,
    'events_by_day',     by_day.j
  )
  INTO result
  FROM totals, by_type, by_severity, by_day;

  RETURN result;
END;
$$;

ALTER FUNCTION "public"."get_admin_event_summary"("p_days_back" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_event_summary"("p_days_back" integer) IS 'Admin-only 7-day (default) admin_events rollup (totals/by_type/by_severity/by_day). Gated 2026-07-09 via __admin_rollup_b_gate() (service_role, is_super_admin(), or users.role = ''admin'') to match its 16 sibling admin rollup RPCs — previously had zero self-gating and EXECUTE granted to PUBLIC/anon. Consumed by get_admin_errors_rollup, itself gated.';

CREATE OR REPLACE FUNCTION "public"."get_admin_feature_adoption_rollup"("p_ago30d" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    AS $$
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'generatedAt',   now(),
    'qualifiers', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_qualifiers),
      'last30d',  (SELECT COUNT(*)::int FROM golf_qualifiers  WHERE created_at >= p_ago30d)
    ),
    'events', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_events),
      'last30d',  (SELECT COUNT(*)::int FROM golf_events       WHERE created_at >= p_ago30d)
    ),
    'tasks', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_tasks),
      'last30d',  (SELECT COUNT(*)::int FROM golf_tasks        WHERE created_at >= p_ago30d)
    ),
    'announcements', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_announcements),
      'last30d',  (SELECT COUNT(*)::int FROM golf_announcements WHERE created_at >= p_ago30d)
    ),
    'messages', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_messages),
      'last30d',  (SELECT COUNT(*)::int FROM golf_messages     WHERE created_at >= p_ago30d)
    ),
    'documents', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_documents),
      'last30d',  (SELECT COUNT(*)::int FROM golf_documents    WHERE created_at >= p_ago30d)
    ),
    'travel', jsonb_build_object(
      'total',    (SELECT COUNT(*)::int FROM golf_travel_itineraries),
      'last30d',  (SELECT COUNT(*)::int FROM golf_travel_itineraries WHERE created_at >= p_ago30d)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_feature_adoption_rollup"("p_ago30d" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_admin_platform_stat_averages"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM public.__admin_rollup_b_gate();

  SELECT jsonb_build_object(
    'scoring_average',             AVG(scoring_average),
    'driving_accuracy_percentage', AVG(driving_accuracy_percentage),
    'gir_percentage',              AVG(gir_percentage),
    'putts_per_round',             AVG(putts_per_round),
    'player_count',                COUNT(*) FILTER (WHERE scoring_average IS NOT NULL)
  )
  INTO v
  FROM golf_player_stats_cache;

  RETURN COALESCE(v, '{}'::jsonb);
END;
$$;

ALTER FUNCTION "public"."get_admin_platform_stat_averages"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_admin_rounds_rollup"("p_today" timestamp with time zone, "p_ago24h" timestamp with time zone, "p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago60d" timestamp with time zone, "p_ago12w" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    AS $$
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH
      -- Active-user distinct sets (health.activeUsers{24h,7d,30d}).
      active_24h AS (
        SELECT DISTINCT player_id
        FROM golf_rounds
        WHERE player_id IS NOT NULL AND created_at >= p_ago24h
      ),
      active_7d AS (
        SELECT DISTINCT player_id
        FROM golf_rounds
        WHERE player_id IS NOT NULL AND created_at >= p_ago7d
      ),
      active_30d AS (
        SELECT DISTINCT player_id
        FROM golf_rounds
        WHERE player_id IS NOT NULL AND created_at >= p_ago30d
      ),
      -- Churn window: player sets active in [30d, 60d) vs [0, 30d).
      active_30_60 AS (
        SELECT DISTINCT player_id
        FROM golf_rounds
        WHERE player_id IS NOT NULL
          AND created_at >= p_ago60d
          AND created_at <  p_ago30d
      ),
      -- Window + total counts.
      window_counts AS (
        SELECT
          COUNT(*) FILTER (WHERE created_at >= p_ago7d)                      AS rounds_this_week,
          COUNT(*) FILTER (WHERE created_at >= p_ago14d
                             AND created_at <  p_ago7d)                     AS rounds_last_week,
          COUNT(*) FILTER (WHERE created_at >= p_today)                      AS rounds_today,
          COUNT(*)                                                           AS total_rounds,
          COUNT(*) FILTER (WHERE status = 'completed')                       AS completed_rounds,
          COUNT(*) FILTER (WHERE total_score IS NOT NULL)                    AS verified_rounds,
          MAX(created_at)                                                    AS last_round_at
        FROM golf_rounds
      ),
      -- Weekly/type breakdown over last 12 weeks.
      by_week_type AS (
        SELECT
          date_trunc('week', created_at) AS week_start,
          COALESCE(round_type, 'unknown') AS round_type,
          COUNT(*)                        AS cnt
        FROM golf_rounds
        WHERE created_at >= p_ago12w
        GROUP BY 1, 2
      ),
      rounds_by_type AS (
        SELECT
          COALESCE(
            jsonb_object_agg(round_type, total),
            '{}'::jsonb
          ) AS obj
        FROM (
          SELECT round_type, SUM(cnt)::int AS total
          FROM by_week_type
          GROUP BY round_type
        ) t
      ),
      rounds_by_week AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'week',  to_char(week_start, 'YYYY-MM-DD'),
                'count', weekly_cnt
              )
              ORDER BY week_start ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT week_start, SUM(cnt)::int AS weekly_cnt
          FROM by_week_type
          GROUP BY week_start
        ) t
      ),
      -- Per-team rounds this week (team_id may be NULL — preserved for TS).
      team_rounds_this_week AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'team_id',   team_id,
                'player_id', player_id
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT team_id, player_id
          FROM golf_rounds
          WHERE created_at >= p_ago7d
        ) t
      ),
      -- Completed-round scoring distribution (raw total_score list, TS buckets).
      scoring_dist AS (
        SELECT
          COALESCE(
            jsonb_agg(total_score),
            '[]'::jsonb
          ) AS arr
        FROM golf_rounds
        WHERE status = 'completed' AND total_score IS NOT NULL
      ),
      -- Best recent rounds: top 5 by score_to_par ASC among completed.
      best_rounds AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'total_score',  r.total_score,
                'score_to_par', r.score_to_par,
                'course_name',  r.course_name,
                'round_date',   r.round_date,
                'golf_players', CASE
                  WHEN p.id IS NULL THEN NULL
                  ELSE jsonb_build_object(
                    'first_name', p.first_name,
                    'last_name',  p.last_name
                  )
                END
              )
              ORDER BY r.score_to_par ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT id, player_id, total_score, score_to_par, course_name, round_date
          FROM golf_rounds
          WHERE status = 'completed' AND total_score IS NOT NULL
          ORDER BY score_to_par ASC NULLS LAST
          LIMIT 5
        ) r
        LEFT JOIN golf_players p ON p.id = r.player_id
      ),
      -- Most recent 10 rounds (for activity.recentRounds).
      recent_rounds AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',            r.id,
                'total_score',   r.total_score,
                'score_to_par',  r.score_to_par,
                'round_type',    r.round_type,
                'course_name',   r.course_name,
                'created_at',    r.created_at,
                'golf_players',  CASE
                  WHEN p.id IS NULL THEN NULL
                  ELSE jsonb_build_object(
                    'first_name', p.first_name,
                    'last_name',  p.last_name
                  )
                END
              )
              ORDER BY r.created_at DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT id, player_id, total_score, score_to_par, round_type,
                 course_name, created_at
          FROM golf_rounds
          ORDER BY created_at DESC NULLS LAST
          LIMIT 10
        ) r
        LEFT JOIN golf_players p ON p.id = r.player_id
      ),
      -- Round-count per player (replaces L2142 full scan).
      player_round_counts AS (
        SELECT
          COALESCE(
            jsonb_object_agg(player_id::text, cnt),
            '{}'::jsonb
          ) AS obj
        FROM (
          SELECT player_id, COUNT(*)::int AS cnt
          FROM golf_rounds
          WHERE player_id IS NOT NULL
          GROUP BY player_id
        ) t
      ),
      -- Last round per player (replaces L2144 full scan).
      player_last_round AS (
        SELECT
          COALESCE(
            jsonb_object_agg(player_id::text, last_round_at),
            '{}'::jsonb
          ) AS obj
        FROM (
          SELECT player_id, MAX(created_at) AS last_round_at
          FROM golf_rounds
          WHERE player_id IS NOT NULL
          GROUP BY player_id
        ) t
      ),
      -- Daily rounds over last 30 days (visitsByDay, engagement daily chart).
      rounds_by_day_30d AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'date',        to_char(bucket, 'YYYY-MM-DD'),
                'player_id',   player_id
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT date_trunc('day', created_at) AS bucket, player_id
          FROM golf_rounds
          WHERE created_at >= p_ago30d
        ) t
      ),
      -- Bounded minimal rounds array Slice C consumes (last 12 weeks of
      -- player_id/created_at/team_id triples, ordered DESC).
      all_rounds_minimal AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'player_id',  player_id,
                'created_at', created_at,
                'team_id',    team_id
              )
              ORDER BY created_at DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT player_id, created_at, team_id
          FROM golf_rounds
          WHERE created_at >= p_ago12w
            AND player_id IS NOT NULL
        ) t
      )

    SELECT jsonb_build_object(
      'generatedAt',            now(),
      'activeUsers24h',         (SELECT COUNT(*)::int FROM active_24h),
      'activeUsers7d',          (SELECT COUNT(*)::int FROM active_7d),
      'activeUsers30d',         (SELECT COUNT(*)::int FROM active_30d),
      'playerSetActive30d',     COALESCE(
                                  (SELECT jsonb_agg(player_id) FROM active_30d),
                                  '[]'::jsonb
                                ),
      'playerSetActive30_60d',  COALESCE(
                                  (SELECT jsonb_agg(player_id) FROM active_30_60),
                                  '[]'::jsonb
                                ),
      'playersThisWeek',        COALESCE(
                                  (SELECT jsonb_agg(player_id) FROM active_7d),
                                  '[]'::jsonb
                                ),
      'roundsThisWeek',         (SELECT rounds_this_week  FROM window_counts),
      'roundsLastWeek',         (SELECT rounds_last_week  FROM window_counts),
      'roundsToday',            (SELECT rounds_today      FROM window_counts),
      'totalRounds',            (SELECT total_rounds      FROM window_counts),
      'completedRounds',        (SELECT completed_rounds  FROM window_counts),
      'verifiedRounds',         (SELECT verified_rounds   FROM window_counts),
      'lastRoundAt',            (SELECT last_round_at     FROM window_counts),
      'roundsByType',           (SELECT obj FROM rounds_by_type),
      'roundsByWeek',           (SELECT arr FROM rounds_by_week),
      'teamRoundsThisWeek',     (SELECT arr FROM team_rounds_this_week),
      'scoringDistribution',    (SELECT arr FROM scoring_dist),
      'recentBestRounds',       (SELECT arr FROM best_rounds),
      'recentRounds',           (SELECT arr FROM recent_rounds),
      'playerRoundCounts',      (SELECT obj FROM player_round_counts),
      'playerLastRound',        (SELECT obj FROM player_last_round),
      'roundsByDay30d',         (SELECT arr FROM rounds_by_day_30d),
      'allRoundsMinimal',       (SELECT arr FROM all_rounds_minimal)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_rounds_rollup"("p_today" timestamp with time zone, "p_ago24h" timestamp with time zone, "p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago60d" timestamp with time zone, "p_ago12w" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone DEFAULT ("now"() - '7 days'::interval)) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_teams                    jsonb := '[]'::jsonb;
  v_team_members             jsonb := '[]'::jsonb;
  v_team_rounds_week         jsonb := '[]'::jsonb;
  v_player_stats_top50       jsonb := '[]'::jsonb;
  v_player_team_map          jsonb := '[]'::jsonb;
  v_coach_orgs               jsonb := '[]'::jsonb;
  v_scoring_distribution     jsonb := '[]'::jsonb;
  v_recent_best_rounds       jsonb := '[]'::jsonb;
  v_strokes_gained           jsonb := NULL;
  v_stats_cache_last_updated text  := NULL;
  v_demo_total               bigint := 0;
  v_demo_pending             bigint := 0;
  v_demo_recent              jsonb := '[]'::jsonb;
  v_announcements_total      bigint := 0;
  v_ack_count                bigint := 0;
  v_messages_total           bigint := 0;
  v_conversations_total      bigint := 0;
  v_attendance_pcts          jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.__admin_rollup_b_gate();

  -- Teams + org name
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id',              t.id,
        'name',            t.name,
        'organization_id', t.organization_id,
        'org_name',        o.name
      )
      ORDER BY t.name
    ),
    '[]'::jsonb
  )
  INTO v_teams
  FROM golf_teams t
  LEFT JOIN organizations o ON o.id = t.organization_id;

  -- Active team members joined to player name
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'team_id',    m.team_id,
        'player_id',  m.player_id,
        'first_name', p.first_name,
        'last_name',  p.last_name
      )
    ),
    '[]'::jsonb
  )
  INTO v_team_members
  FROM golf_team_members m
  LEFT JOIN golf_players p ON p.id = m.player_id
  WHERE m.status = 'active';

  -- player_id ↔ team (for team-name resolution on topPerformers / directory)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'player_id', m.player_id,
        'team_id',   t.id,
        'team_name', t.name
      )
    ),
    '[]'::jsonb
  )
  INTO v_player_team_map
  FROM golf_team_members m
  JOIN golf_teams t ON t.id = m.team_id
  WHERE m.status = 'active';

  -- Rounds this week per team (raw rows — TS bucketizes)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'player_id', r.player_id,
        'team_id',   r.team_id
      )
    ),
    '[]'::jsonb
  )
  INTO v_team_rounds_week
  FROM golf_rounds r
  WHERE r.created_at >= p_ago7d;

  -- Top 50 performers by scoring_average (with player name)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'player_id',                    s.player_id,
        'scoring_average',              s.scoring_average,
        'driving_accuracy_percentage',  s.driving_accuracy_percentage,
        'gir_percentage',               s.gir_percentage,
        'putts_per_round',              s.putts_per_round,
        'rounds_played',                s.rounds_played,
        'first_name',                   p.first_name,
        'last_name',                    p.last_name
      )
      ORDER BY s.scoring_average ASC NULLS LAST
    ),
    '[]'::jsonb
  )
  INTO v_player_stats_top50
  FROM (
    SELECT player_id, scoring_average, driving_accuracy_percentage,
           gir_percentage, putts_per_round, rounds_played
    FROM golf_player_stats_cache
    WHERE scoring_average IS NOT NULL
    ORDER BY scoring_average ASC
    LIMIT 50
  ) s
  LEFT JOIN golf_players p ON p.id = s.player_id;

  -- Coach organization ids (for team.coachCount resolution)
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('organization_id', c.organization_id)),
    '[]'::jsonb
  )
  INTO v_coach_orgs
  FROM golf_coaches c
  WHERE c.organization_id IS NOT NULL;

  -- Scoring distribution: raw total_score rows (TS bucketizes)
  SELECT COALESCE(
    jsonb_agg(r.total_score),
    '[]'::jsonb
  )
  INTO v_scoring_distribution
  FROM golf_rounds r
  WHERE r.total_score IS NOT NULL
    AND r.status = 'completed';

  -- Recent 5 best rounds
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'total_score',  r.total_score,
        'score_to_par', r.score_to_par,
        'course_name',  r.course_name,
        'round_date',   r.round_date,
        'first_name',   p.first_name,
        'last_name',    p.last_name
      )
      ORDER BY r.score_to_par ASC
    ),
    '[]'::jsonb
  )
  INTO v_recent_best_rounds
  FROM (
    SELECT player_id, total_score, score_to_par, course_name, round_date
    FROM golf_rounds
    WHERE total_score IS NOT NULL
      AND status = 'completed'
    ORDER BY score_to_par ASC
    LIMIT 5
  ) r
  LEFT JOIN golf_players p ON p.id = r.player_id;

  -- Platform strokes-gained averages (single pass)
  SELECT jsonb_build_object(
    'sg_total',        AVG(strokes_gained_total),
    'sg_tee',          AVG(strokes_gained_tee),
    'sg_approach',     AVG(strokes_gained_approach),
    'sg_around_green', AVG(strokes_gained_around_green),
    'sg_putting',      AVG(strokes_gained_putting)
  )
  INTO v_strokes_gained
  FROM golf_player_stats_cache
  WHERE strokes_gained_total IS NOT NULL;

  -- Stats cache last updated (single row)
  SELECT MAX(updated_at)::text INTO v_stats_cache_last_updated
  FROM golf_player_stats_cache;

  -- Demo requests: total + pending + recent 10
  SELECT COUNT(*)::bigint INTO v_demo_total FROM demo_requests;
  SELECT COUNT(*)::bigint INTO v_demo_pending
    FROM demo_requests WHERE status = 'pending';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'name',          d.name,
        'email',         d.email,
        'organization',  d.organization,
        'interest_type', d.interest_type,
        'status',        d.status,
        'created_at',    d.created_at
      )
      ORDER BY d.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_demo_recent
  FROM (
    SELECT name, email, organization, interest_type, status, created_at
    FROM demo_requests
    ORDER BY created_at DESC
    LIMIT 10
  ) d;

  -- Golf communication counts
  SELECT COUNT(*)::bigint INTO v_announcements_total FROM golf_announcements;
  SELECT COUNT(*)::bigint INTO v_ack_count FROM golf_announcement_acknowledgements;
  SELECT COUNT(*)::bigint INTO v_messages_total FROM golf_messages;
  SELECT COUNT(*)::bigint INTO v_conversations_total FROM golf_conversations;

  -- Attendance percentages (if table present)
  IF to_regclass('public.golf_attendance_summary') IS NOT NULL THEN
    EXECUTE $q$SELECT COALESCE(jsonb_agg(attendance_percentage), '[]'::jsonb)
              FROM golf_attendance_summary
              WHERE attendance_percentage IS NOT NULL$q$
      INTO v_attendance_pcts;
  END IF;

  RETURN jsonb_build_object(
    'teams',                    v_teams,
    'team_members',             v_team_members,
    'team_rounds_week',         v_team_rounds_week,
    'player_stats_top50',       v_player_stats_top50,
    'player_team_map',          v_player_team_map,
    'coach_orgs',               v_coach_orgs,
    'scoring_distribution',     v_scoring_distribution,
    'recent_best_rounds',       v_recent_best_rounds,
    'strokes_gained',           v_strokes_gained,
    'stats_cache_last_updated', v_stats_cache_last_updated,
    'demo_requests', jsonb_build_object(
      'total',   v_demo_total,
      'pending', v_demo_pending,
      'recent',  v_demo_recent
    ),
    'golf_communication', jsonb_build_object(
      'total_announcements', v_announcements_total,
      'ack_count',           v_ack_count,
      'total_messages',      v_messages_total,
      'total_conversations', v_conversations_total
    ),
    'attendance_percentages', v_attendance_pcts
  );
END;
$_$;

ALTER FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_admin_teams_scoring_rollup"("p_ago7d" timestamp with time zone) IS 'Slice B / C7 — single rollup for teams, rosters, scoring, strokes-gained, demo_requests and golf_communication admin-dashboard data.';

CREATE OR REPLACE FUNCTION "public"."get_admin_users_rollup"("p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    AS $$
DECLARE
  -- Cohort boundaries: weeks 1..4 back from now. Week N covers the 7-day
  -- bucket that starts N*7 days ago and ends (N-1)*7 days ago.
  v_w4_start timestamptz := now() - interval '28 days';
  v_w4_end   timestamptz := now() - interval '21 days';
  v_w3_start timestamptz := now() - interval '21 days';
  v_w3_end   timestamptz := now() - interval '14 days';
  v_w2_start timestamptz := now() - interval '14 days';
  v_w2_end   timestamptz := now() - interval '7 days';
  v_w1_start timestamptz := now() - interval '7 days';
BEGIN
  IF NOT (
    public.is_super_admin()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH
      user_counts AS (
        SELECT
          COUNT(*)::int                                                AS total_platform_users,
          COUNT(*) FILTER (WHERE role = 'admin')::int                  AS total_admins,
          COUNT(*) FILTER (WHERE created_at >= p_ago7d)::int           AS new_users_this_week,
          COUNT(*) FILTER (WHERE created_at >= p_ago14d
                            AND created_at <  p_ago7d)::int            AS new_users_last_week
        FROM users
      ),
      signups_by_week AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'week',  to_char(bucket, 'YYYY-MM-DD'),
                'count', cnt
              )
              ORDER BY bucket ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT date_trunc('week', created_at) AS bucket,
                 COUNT(*)::int                   AS cnt
          FROM users
          WHERE created_at >= p_ago12w
          GROUP BY 1
        ) t
      ),
      signups_by_day_30d AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'date',  to_char(bucket, 'YYYY-MM-DD'),
                'count', cnt
              )
              ORDER BY bucket ASC
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT date_trunc('day', created_at) AS bucket,
                 COUNT(*)::int                  AS cnt
          FROM users
          WHERE created_at >= p_ago30d
          GROUP BY 1
        ) t
      ),
      coach_counts AS (
        SELECT
          COUNT(*)::int                                           AS total_coaches,
          COUNT(*) FILTER (WHERE onboarding_completed IS TRUE)::int AS coaches_onboarded
        FROM golf_coaches
      ),
      player_counts AS (
        SELECT
          COUNT(*)::int                                           AS total_players,
          COUNT(*) FILTER (WHERE onboarding_completed IS TRUE)::int AS players_onboarded,
          COUNT(*) FILTER (WHERE onboarding_completed IS NOT TRUE)::int AS players_pending
        FROM golf_players
      ),
      active_teams AS (
        SELECT
          COUNT(DISTINCT team_id)::int AS active_team_count
        FROM golf_team_members
        WHERE status = 'active'
      ),
      players_by_year AS (
        SELECT
          COALESCE(
            jsonb_object_agg(year_key, cnt),
            '{}'::jsonb
          ) AS obj
        FROM (
          SELECT
            COALESCE(graduation_year::text, 'unknown') AS year_key,
            COUNT(*)::int                              AS cnt
          FROM golf_players
          GROUP BY 1
        ) t
      ),
      -- playersByStatus embeds graduation_year per-member so the TS layer can
      -- rebuild the status→graduation breakdown (matches the shape at L1644).
      players_by_status AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'status',          tm.status::text,
                'graduation_year', p.graduation_year
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM golf_team_members tm
        LEFT JOIN golf_players p ON p.id = tm.player_id
        WHERE tm.status IS NOT NULL
      ),
      -- Latest 10 signups for activity.recentSignups.
      latest_signups AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',         id,
                'email',      email,
                'role',       role,
                'created_at', created_at
              )
              ORDER BY created_at DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM (
          SELECT id, email, role, created_at
          FROM users
          ORDER BY created_at DESC NULLS LAST
          LIMIT 10
        ) t
      ),
      -- Cohort retention: users who signed up in each of the last 4 weeks.
      cohort_w1 AS (
        SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) AS ids
        FROM users
        WHERE created_at >= v_w1_start
      ),
      cohort_w2 AS (
        SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) AS ids
        FROM users
        WHERE created_at >= v_w2_start AND created_at <= v_w2_end
      ),
      cohort_w3 AS (
        SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) AS ids
        FROM users
        WHERE created_at >= v_w3_start AND created_at <= v_w3_end
      ),
      cohort_w4 AS (
        SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) AS ids
        FROM users
        WHERE created_at >= v_w4_start AND created_at <= v_w4_end
      ),
      -- Directory: full users list ordered by created_at DESC.
      users_for_directory AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',         id,
                'email',      email,
                'role',       role,
                'created_at', created_at,
                'last_seen',  last_seen
              )
              ORDER BY created_at DESC NULLS LAST
            ),
            '[]'::jsonb
          ) AS arr
        FROM users
      ),
      -- Player detail map (id → id/user_id/name/grad/onboard).
      player_map AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',                   id,
                'user_id',              user_id,
                'first_name',           first_name,
                'last_name',            last_name,
                'graduation_year',      graduation_year,
                'onboarding_completed', onboarding_completed
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM golf_players
      ),
      -- Coach detail map.
      coach_map AS (
        SELECT
          COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id',                   id,
                'user_id',              user_id,
                'full_name',            full_name,
                'email',                email,
                'organization_id',      organization_id,
                'onboarding_completed', onboarding_completed
              )
            ),
            '[]'::jsonb
          ) AS arr
        FROM golf_coaches
      )

    SELECT jsonb_build_object(
      'generatedAt',          now(),
      'totalPlatformUsers',   (SELECT total_platform_users FROM user_counts),
      'totalAdmins',          (SELECT total_admins         FROM user_counts),
      'newUsersThisWeek',     (SELECT new_users_this_week  FROM user_counts),
      'newUsersLastWeek',     (SELECT new_users_last_week  FROM user_counts),
      'totalCoaches',         (SELECT total_coaches        FROM coach_counts),
      'coachesOnboarded',     (SELECT coaches_onboarded    FROM coach_counts),
      'totalPlayers',         (SELECT total_players        FROM player_counts),
      'playersOnboarded',     (SELECT players_onboarded    FROM player_counts),
      'playersPending',       (SELECT players_pending      FROM player_counts),
      'activeTeamCount',      (SELECT active_team_count    FROM active_teams),
      'signupsByWeek',        (SELECT arr FROM signups_by_week),
      'signupsByDay30d',      (SELECT arr FROM signups_by_day_30d),
      'playersByYear',        (SELECT obj FROM players_by_year),
      'playersByStatus',      (SELECT arr FROM players_by_status),
      'latestSignups',        (SELECT arr FROM latest_signups),
      'cohortWeeks', jsonb_build_object(
        'w1', (SELECT ids FROM cohort_w1),
        'w2', (SELECT ids FROM cohort_w2),
        'w3', (SELECT ids FROM cohort_w3),
        'w4', (SELECT ids FROM cohort_w4)
      ),
      'usersForDirectory',    (SELECT arr FROM users_for_directory),
      'playerMap',            (SELECT arr FROM player_map),
      'coachMap',             (SELECT arr FROM coach_map)
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_admin_users_rollup"("p_ago7d" timestamp with time zone, "p_ago14d" timestamp with time zone, "p_ago30d" timestamp with time zone, "p_ago12w" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_api_performance_summary"("days_back" integer DEFAULT 7) RETURNS TABLE("route" "text", "total_requests" integer, "total_errors" integer, "error_rate" numeric, "avg_ms" integer, "p50_ms" integer, "p95_ms" integer, "p99_ms" integer)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.route,
    SUM(a.request_count)::INT,
    SUM(a.error_count)::INT,
    ROUND(SUM(a.error_count)::NUMERIC / NULLIF(SUM(a.request_count), 0) * 100, 2),
    ROUND(AVG(a.avg_duration_ms))::INT,
    ROUND(AVG(a.p50_ms))::INT,
    ROUND(AVG(a.p95_ms))::INT,
    ROUND(AVG(a.p99_ms))::INT
  FROM api_call_logs a
  WHERE a.recorded_at >= now() - (days_back || ' days')::interval
  GROUP BY a.route
  ORDER BY SUM(a.request_count) DESC;
END;
$$;

ALTER FUNCTION "public"."get_api_performance_summary"("days_back" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_audit_log_recent"("limit_count" integer DEFAULT 50) RETURNS json
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  result JSON;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(json_agg(a), '[]'::json) INTO result
  FROM (
    SELECT
      al.id,
      al.user_id,
      al.action,
      al.table_name,
      al.record_id,
      al.old_data,
      al.new_data,
      al.ip_address,
      al.created_at,
      u.email as user_email
    FROM audit_log al
    LEFT JOIN users u ON u.id = al.user_id
    ORDER BY al.created_at DESC
    LIMIT limit_count
  ) a;

  RETURN result;
END;
$$;

ALTER FUNCTION "public"."get_audit_log_recent"("limit_count" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_baseball_conversations_with_details"("p_user_id" "uuid") RETURNS TABLE("id" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "creator_id" "text", "last_message_content" "text", "last_message_at" timestamp with time zone, "last_message_sender_id" "uuid", "unread_count" bigint, "participant_ids" "uuid"[], "participant_names" "text"[])
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  -- p_user_id retained for compatibility and deliberately IGNORED (#1267).
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.created_at,
    c.updated_at,
    c.created_by::text AS creator_id,
    (SELECT m.content    FROM baseball_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.created_at FROM baseball_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1),
    (SELECT m.sender_id  FROM baseball_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1),
    (SELECT COUNT(*)     FROM baseball_messages m WHERE m.conversation_id = c.id AND m.read = FALSE AND m.sender_id <> v_uid),
    ARRAY(SELECT cp2.user_id FROM baseball_conversation_participants cp2 WHERE cp2.conversation_id = c.id),
    ARRAY(SELECT COALESCE(u.email, 'Unknown') FROM baseball_conversation_participants cp2 JOIN users u ON u.id = cp2.user_id WHERE cp2.conversation_id = c.id)
  FROM baseball_conversations c
  JOIN baseball_conversation_participants cp ON cp.conversation_id = c.id
  WHERE cp.user_id = v_uid
  ORDER BY c.updated_at DESC;
END;
$$;

ALTER FUNCTION "public"."get_baseball_conversations_with_details"("p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer DEFAULT (EXTRACT(year FROM "now"()))::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_is_self          boolean := false;
  v_is_staff         boolean := false;
  v_public_ok        boolean := false;
  v_show_academics   boolean := true;
  v_stats            jsonb;
  v_batting_log      jsonb;
  v_pitching_log     jsonb;
BEGIN
  IF p_player_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM baseball_players bp
    WHERE bp.id = p_player_id AND bp.user_id = auth.uid()
  ) INTO v_is_self;

  SELECT EXISTS (
    SELECT 1
    FROM baseball_team_members tm
    WHERE tm.player_id = p_player_id
      AND public.is_baseball_team_staff(tm.team_id)
  ) INTO v_is_staff;

  SELECT
    COALESCE(bp.recruiting_activated, false)
    AND COALESCE(ps.profile_visibility, 'public') = 'public'
    AND EXISTS (
      SELECT 1
      FROM baseball_team_members tm
      JOIN baseball_program_settings pgs ON pgs.team_id = tm.team_id
      WHERE tm.player_id = p_player_id
        AND pgs.public_profiles_enabled = true
    ),
    COALESCE(ps.show_academics, true)
  INTO v_public_ok, v_show_academics
  FROM baseball_players bp
  LEFT JOIN baseball_player_settings ps ON ps.player_id = bp.id
  WHERE bp.id = p_player_id;

  IF NOT (v_is_self OR v_is_staff OR v_public_ok) THEN
    RETURN NULL;
  END IF;

  SELECT to_jsonb(s.*) INTO v_stats
  FROM baseball_player_season_stats s
  WHERE s.player_id = p_player_id
    AND s.season_year = p_season_year
  ORDER BY s.last_updated DESC NULLS LAST
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.game_date DESC NULLS LAST), '[]'::jsonb)
  INTO v_batting_log
  FROM (
    SELECT
      b.id, b.game_id, b.ab, b.r, b.h, b.doubles, b.triples, b.hr, b.rbi,
      b.bb, b.k, b.sb, b.cs, b.hbp, b.sac, b.sf, b.lob,
      b.avg, b.obp, b.slg, b.ops,
      g.game_date, g.opponent_name, g.game_type, g.our_score, g.opponent_score, g.status
    FROM baseball_box_score_batting b
    JOIN baseball_games g ON g.id = b.game_id
    WHERE b.player_id = p_player_id
      AND g.status = 'completed'
      AND EXTRACT(YEAR FROM g.game_date)::integer = p_season_year
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.game_date DESC NULLS LAST), '[]'::jsonb)
  INTO v_pitching_log
  FROM (
    SELECT
      p.id, p.game_id, p.ip, p.h, p.r, p.er, p.bb, p.k, p.hr,
      p.era, p.whip, p.k9, p.bb9, p.result,
      g.game_date, g.opponent_name, g.game_type, g.our_score, g.opponent_score, g.status
    FROM baseball_box_score_pitching p
    JOIN baseball_games g ON g.id = p.game_id
    WHERE p.player_id = p_player_id
      AND g.status = 'completed'
      AND EXTRACT(YEAR FROM g.game_date)::integer = p_season_year
  ) t;

  RETURN jsonb_build_object(
    'season_year',   p_season_year,
    'show_academics', v_show_academics,
    'stats',         v_stats,
    'batting_log',   COALESCE(v_batting_log, '[]'::jsonb),
    'pitching_log',  COALESCE(v_pitching_log, '[]'::jsonb)
  );
END;
$$;

ALTER FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_baseball_public_player_stats"("p_player_id" "uuid", "p_season_year" integer) IS 'Public recruiting-profile season stats + game logs for a player. SECURITY DEFINER; re-enforces the public-profile gate (recruiting_activated + profile_visibility=public + a team with public_profiles_enabled) OR staff/self, returning NULL otherwise. anon EXECUTE is intentional — the function body is the security boundary, not table grants.';

CREATE OR REPLACE FUNCTION "public"."get_baseball_team_join_context"("p_team_id" "uuid") RETURNS TABLE("id" "uuid", "name" "text", "team_type" "public"."baseball_coach_type", "invite_policy" "text", "require_coach_approval" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT bt.id, bt.name, bt.team_type, bt.invite_policy, bt.require_coach_approval
  FROM public.baseball_teams bt
  WHERE bt.id = p_team_id
  LIMIT 1;
$$;

ALTER FUNCTION "public"."get_baseball_team_join_context"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_coach_effectiveness_metrics"() RETURNS TABLE("coach_id" "uuid", "coach_name" "text", "team_count" integer, "player_count" integer, "reviews_published" integer, "avg_review_time_hours" numeric, "has_philosophy" boolean, "effectiveness_score" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    gc.id,
    gc.full_name,
    COUNT(DISTINCT t.id)::INT,
    COUNT(DISTINCT tm.player_id)::INT,
    COUNT(DISTINCT grr.id)::INT,
    ROUND(AVG(EXTRACT(EPOCH FROM (grr.created_at - gr.created_at)) / 3600)::NUMERIC, 1),
    EXISTS(SELECT 1 FROM golf_coach_philosophy gcp WHERE gcp.coach_id = gc.id),
    ROUND(
      (LEAST(COUNT(DISTINCT grr.id)::NUMERIC / NULLIF(COUNT(DISTINCT gr.id), 0), 1) * 40) +
      (CASE WHEN EXISTS(SELECT 1 FROM golf_coach_philosophy gcp WHERE gcp.coach_id = gc.id) THEN 30 ELSE 0 END) +
      (LEAST(COUNT(DISTINCT tm.player_id)::NUMERIC / 10, 1) * 30)
    , 1)
  FROM golf_coaches gc
  LEFT JOIN organizations o ON o.id = gc.organization_id
  LEFT JOIN golf_teams t ON t.organization_id = o.id
  LEFT JOIN golf_team_members tm ON tm.team_id = t.id AND tm.status = 'active'
  LEFT JOIN golf_rounds gr ON gr.player_id = tm.player_id AND gr.created_at >= now() - interval '30 days'
  LEFT JOIN golf_round_reviews grr ON grr.round_id = gr.id AND grr.published_by = gc.id
  GROUP BY gc.id, gc.full_name;
END;
$$;

ALTER FUNCTION "public"."get_coach_effectiveness_metrics"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM golf_coaches gc
    JOIN golf_teams   gt ON gt.organization_id = gc.organization_id
    WHERE gc.user_id = auth.uid()
      AND gt.id = p_team_id
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH today_events AS (
      SELECT id, title, event_type, start_time, end_time, location
      FROM golf_events
      WHERE team_id = p_team_id
        AND start_time >= p_today_start
        AND start_time <  p_today_end
        -- A synced class meeting is one player's personal schedule, not the
        -- team's day. event_type is NOT NULL, so this cannot drop untyped rows.
        AND event_type <> 'class'
      ORDER BY start_time ASC
      LIMIT 10
    ),
    counts AS (
      SELECT a.event_id,
             count(*) FILTER (WHERE a.status IN ('attending','yes')) AS yes_count,
             count(*)::int                                            AS total_count
      FROM golf_event_attendance a
      WHERE a.event_id IN (SELECT id FROM today_events)
      GROUP BY a.event_id
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id',         e.id,
          'title',      e.title,
          'event_type', e.event_type,
          'start_time', e.start_time,
          'end_time',   e.end_time,
          'location',   e.location,
          'rsvp_yes',   COALESCE(c.yes_count, 0),
          'rsvp_total', COALESCE(c.total_count, 0)
        )
        ORDER BY e.start_time ASC
      ),
      '[]'::jsonb
    )
    FROM today_events e
    LEFT JOIN counts c ON c.event_id = e.id
  );
END;
$$;

ALTER FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_coach_today_schedule"("p_team_id" "uuid", "p_today_start" timestamp with time zone, "p_today_end" timestamp with time zone) IS 'Coach dashboard: today''s TEAM events for a team the caller coaches, with RSVP counts. Excludes synced class meetings (event_type = ''class''), which are a player''s personal schedule rather than the team''s day.';

CREATE OR REPLACE FUNCTION "public"."get_crm_click_destinations"("p_window" "text" DEFAULT '30d'::"text", "p_limit" integer DEFAULT 25) RETURNS TABLE("clicked_url" "text", "click_count" integer, "unique_recipients" integer)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  WITH window_days AS (
    SELECT (CASE p_window WHEN '7d' THEN now() - interval '7 days' WHEN '30d' THEN now() - interval '30 days' WHEN '90d' THEN now() - interval '90 days' ELSE now() - interval '30 days' END) AS since
  )
  SELECT clicked_url, COUNT(*)::int, COUNT(DISTINCT recipient_email)::int
  FROM email_clicks WHERE occurred_at >= (SELECT since FROM window_days) AND clicked_url IS NOT NULL AND clicked_url <> ''
  GROUP BY clicked_url ORDER BY 2 DESC LIMIT GREATEST(p_limit, 1);
$$;

ALTER FUNCTION "public"."get_crm_click_destinations"("p_window" "text", "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_coach_email_events"("p_coach_id" "uuid") RETURNS TABLE("id" "uuid", "event_type" "text", "subject" "text", "occurred_at" timestamp with time zone, "recipient_email" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    ee.id,
    ee.event_type::text,
    cl.subject,
    ee.occurred_at,
    ee.recipient_email
  FROM crm_email_events ee
  JOIN crm_contact_log cl ON cl.id = ee.contact_log_id
  WHERE cl.coach_id = p_coach_id
  ORDER BY ee.occurred_at DESC;
$$;

ALTER FUNCTION "public"."get_crm_coach_email_events"("p_coach_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_coach_stage_history"("p_coach_id" "uuid") RETURNS TABLE("from_status" "text", "to_status" "text", "changed_at" timestamp with time zone, "source" "text")
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT t.from_status, t.to_status, t.changed_at, t.source
  FROM crm_stage_transitions t
  WHERE t.coach_id = p_coach_id
    AND EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
  ORDER BY t.changed_at DESC;
$$;

ALTER FUNCTION "public"."get_crm_coach_stage_history"("p_coach_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_email_stats"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  RETURN (
    WITH crm_msg AS (
      SELECT DISTINCT resend_message_id
      FROM crm_contact_log
      WHERE resend_message_id IS NOT NULL
    )
    SELECT jsonb_build_object(
      'total_sent', (SELECT count(*) FROM crm_msg),
      'delivered',  (SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
                       WHERE ee.event_type = 'email.delivered'
                         AND ee.resend_message_id IN (SELECT resend_message_id FROM crm_msg)),
      'opened',     (SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
                       WHERE ee.event_type = 'email.opened'
                         AND ee.resend_message_id IN (SELECT resend_message_id FROM crm_msg)),
      'clicked',    (SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
                       WHERE ee.event_type = 'email.clicked'
                         AND ee.resend_message_id IN (SELECT resend_message_id FROM crm_msg)),
      'bounced',    (SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
                       WHERE ee.event_type = 'email.bounced'
                         AND ee.resend_message_id IN (SELECT resend_message_id FROM crm_msg)),
      'complained', (SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
                       WHERE ee.event_type = 'email.complained'
                         AND ee.resend_message_id IN (SELECT resend_message_id FROM crm_msg))
    )
  );
END;
$$;

ALTER FUNCTION "public"."get_crm_email_stats"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_email_stats_detailed"() RETURNS json
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  result JSON;
BEGIN
  SELECT json_build_object(
    'totals', (
      SELECT json_build_object(
        'sent', COUNT(*) FILTER (WHERE event_type = 'email.sent'),
        'delivered', COUNT(*) FILTER (WHERE event_type = 'email.delivered'),
        'opened', COUNT(*) FILTER (WHERE event_type = 'email.opened'),
        'clicked', COUNT(*) FILTER (WHERE event_type = 'email.clicked'),
        'bounced', COUNT(*) FILTER (WHERE event_type = 'email.bounced'),
        'complained', COUNT(*) FILTER (WHERE event_type = 'email.complained')
      )
      FROM crm_email_events
    ),
    'recent_events', (
      SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json)
      FROM (
        SELECT ee.id, ee.event_type, cl.subject, ee.occurred_at, ee.recipient_email,
               c.name AS coach_name, c.school
        FROM crm_email_events ee
        LEFT JOIN crm_contact_log cl ON cl.id = ee.contact_log_id
        LEFT JOIN crm_coaches c ON c.id = cl.coach_id
        ORDER BY ee.occurred_at DESC
        LIMIT 50
      ) r
    ),
    'bounced_coaches', (
      SELECT COALESCE(json_agg(row_to_json(b)), '[]'::json)
      FROM (
        SELECT c.id, c.name, c.email, c.school, c.email_status
        FROM crm_coaches c
        WHERE c.email_status IN ('bounced', 'complained')
        ORDER BY c.updated_at DESC
      ) b
    )
  ) INTO result;
  RETURN result;
END;
$$;

ALTER FUNCTION "public"."get_crm_email_stats_detailed"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_events_in_range"("p_start" timestamp with time zone, "p_end" timestamp with time zone) RETURNS TABLE("id" "uuid", "title" "text", "description" "text", "event_type" "public"."crm_event_type", "start_time" timestamp with time zone, "end_time" timestamp with time zone, "all_day" boolean, "location" "text", "meeting_url" "text", "coach_id" "uuid", "coach_name" "text", "coach_school" "text", "status" "text", "google_event_id" "text", "source" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT
    e.id, e.title, e.description, e.event_type,
    e.start_time, e.end_time, e.all_day, e.location, e.meeting_url,
    e.coach_id, c.name as coach_name, c.school as coach_school,
    e.status, e.google_event_id, e.source
  FROM crm_events e
  LEFT JOIN crm_coaches c ON c.id = e.coach_id
  WHERE e.start_time >= p_start AND e.start_time < p_end
  ORDER BY e.start_time;
END;
$$;

ALTER FUNCTION "public"."get_crm_events_in_range"("p_start" timestamp with time zone, "p_end" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_coach_signs"() RETURNS TABLE("coach_id" "uuid", "asked_at" timestamp with time zone, "replied_at" timestamp with time zone, "toured_at" timestamp with time zone, "opened_at" timestamp with time zone, "times_at" timestamp with time zone, "booked_at" timestamp with time zone, "meeting_at" timestamp with time zone, "demo_at" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT s.coach_id,
    max(s.at) FILTER (WHERE s.kind = 'request'),
    max(s.at) FILTER (WHERE s.kind = 'reply'),
    max(s.at) FILTER (WHERE s.kind = 'visit'),
    max(s.at) FILTER (WHERE s.kind = 'open'),
    max(s.at) FILTER (WHERE s.kind = 'times'),
    max(s.at) FILTER (WHERE s.kind = 'booked'),
    min(s.at) FILTER (WHERE s.kind = 'meeting'),
    max(s.at) FILTER (WHERE s.kind = 'demo')
  FROM (
    SELECT a.coach_id, a.kind, a.answered_at AS at FROM v_crm_answers a
    UNION ALL
    -- Outreach only: a customer opening the product's own mail is not a sign.
    SELECT cl.coach_id, 'open', p.occurred_at
    FROM v_crm_people_events p
    JOIN crm_contact_log cl ON cl.id = p.contact_log_id
    UNION ALL
    SELECT o.coach_id, 'demo', o.opened_at
    FROM crm_demo_opens o
    WHERE o.traffic_quality <> 'automated'
    UNION ALL
    -- Not finished yet. After two weeks nobody is asked how it went any more.
    SELECT e.coach_id, 'meeting', e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting', 'call')
      AND e.status IN ('scheduled', 'rescheduled')
      AND e.start_time > now() - interval '14 days'
  ) s
  WHERE s.coach_id IS NOT NULL
  GROUP BY s.coach_id;
$$;

ALTER FUNCTION "public"."get_crm_coach_signs"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_crm_coach_signs"() IS 'When each coach last asked for a demo, wrote back, toured it, opened its link, opened the booking page, booked, or opened or clicked an outreach email, and when their first unfinished meeting or call starts. Coaches with none of these have no row.';

CREATE OR REPLACE FUNCTION "public"."get_crm_email_results"("p_since" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS TABLE("template_id" "uuid", "template_name" "text", "subject" "text", "sent" integer, "tracked" integer, "delivered" integer, "bounced" integer, "opens_reported" boolean, "opened" integer, "clicked" integer, "visited" integer, "answered" integer, "last_sent_at" timestamp with time zone, "booked" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  WITH mail AS (
    -- Older emails carry no template id, so those are matched on the subject,
    -- with the coach's school turned back into the detail it was filled from.
    SELECT cl.id, cl.coach_id, cl.contact_date AS sent_at, cl.resend_message_id, s.subject,
      COALESCE(by_id.id, by_subject.id) AS template_id
    FROM crm_contact_log cl
    LEFT JOIN crm_coaches c ON c.id = cl.coach_id
    CROSS JOIN LATERAL (
      SELECT CASE WHEN c.school <> '' THEN replace(cl.subject, c.school, '{school}') ELSE cl.subject END AS subject
    ) s
    LEFT JOIN crm_email_templates by_id ON by_id.id::text = cl.metadata->>'template_id'
    LEFT JOIN LATERAL (
      SELECT t.id FROM crm_email_templates t
      WHERE cl.metadata->>'template_id' IS NULL AND t.subject IN (cl.subject, s.subject)
      ORDER BY t.usage_count DESC NULLS LAST, t.created_at
      LIMIT 1
    ) by_subject ON true
    WHERE cl.contact_type = 'email'
  ),
  report AS (
    SELECT ee.contact_log_id AS mail_id,
      bool_or(ee.event_type = 'email.delivered') AS delivered,
      bool_or(ee.event_type = 'email.bounced') AS bounced,
      bool_or(ee.event_type = 'email.opened') AS any_open
    FROM email_events ee
    WHERE ee.contact_log_id IS NOT NULL
    GROUP BY 1
  ),
  people AS (
    SELECT p.contact_log_id AS mail_id, bool_or(p.event_type = 'email.clicked') AS clicked
    FROM v_crm_people_events p
    WHERE p.contact_log_id IS NOT NULL
    GROUP BY 1
  ),
  -- An answer belongs to the last email before it, within three weeks.
  answers AS (
    SELECT DISTINCT ON (a.kind, a.id) a.kind, m.id AS mail_id
    FROM v_crm_answers a
    JOIN mail m ON m.coach_id = a.coach_id AND m.sent_at <= a.answered_at AND m.sent_at > a.answered_at - interval '21 days'
    ORDER BY a.kind, a.id, m.sent_at DESC
  )
  SELECT
    m.template_id,
    max(t.name),
    COALESCE(max(t.subject), max(m.subject)),
    count(*)::integer,
    count(m.resend_message_id)::integer,
    count(*) FILTER (WHERE r.delivered AND NOT r.bounced)::integer,
    count(*) FILTER (WHERE r.bounced)::integer,
    COALESCE(bool_or(r.any_open), false),
    count(p.mail_id) FILTER (WHERE NOT r.bounced)::integer,
    count(*) FILTER (WHERE p.clicked AND NOT r.bounced)::integer,
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind = 'visit'))::integer,
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind IN ('reply', 'request')))::integer,
    max(m.sent_at),
    count(*) FILTER (WHERE EXISTS (SELECT 1 FROM answers a WHERE a.mail_id = m.id AND a.kind = 'booked'))::integer
  FROM mail m
  LEFT JOIN crm_email_templates t ON t.id = m.template_id
  LEFT JOIN report r ON r.mail_id = m.id
  LEFT JOIN people p ON p.mail_id = m.id
  WHERE p_since IS NULL OR m.sent_at >= p_since
  GROUP BY m.template_id, CASE WHEN m.template_id IS NULL THEN m.subject END
  ORDER BY count(*) DESC;
$$;

ALTER FUNCTION "public"."get_crm_email_results"("p_since" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_crm_email_results"("p_since" timestamp with time zone) IS 'What each CRM email led to, by template or by subject. Opens and clicks are people only; an answer counts for the last email before it, within 21 days.';

CREATE OR REPLACE FUNCTION "public"."get_crm_meeting_path"("p_since" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS TABLE("step" "text", "coach_ids" "uuid"[])
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT d.step, array_agg(DISTINCT d.coach_id)
  FROM (
    SELECT 'contacted' AS step, l.coach_id, l.contact_date AS at
    FROM crm_contact_log l WHERE l.contact_type IN ('email', 'call')
    UNION ALL
    -- Whoever went in had the door open, also from a link without their name.
    SELECT 'looked', o.coach_id, o.opened_at
    FROM crm_demo_opens o WHERE o.traffic_quality <> 'automated'
    UNION ALL
    SELECT 'looked', a.coach_id, a.answered_at
    FROM v_crm_answers a WHERE a.kind = 'visit'
    UNION ALL
    SELECT CASE a.kind
        WHEN 'visit' THEN 'toured'
        WHEN 'times' THEN 'times'
        WHEN 'booked' THEN 'booked'
        ELSE 'answered'
      END, a.coach_id, a.answered_at
    FROM v_crm_answers a
    UNION ALL
    -- Held: finished on the calendar, or logged by hand.
    SELECT 'met', e.coach_id, e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting') AND e.status = 'completed'
    UNION ALL
    SELECT 'met', l.coach_id, l.contact_date
    FROM crm_contact_log l WHERE l.contact_type IN ('demo', 'meeting')
    UNION ALL
    SELECT 'no_show', e.coach_id, e.start_time
    FROM crm_events e
    WHERE e.event_type IN ('demo', 'meeting') AND e.status = 'no_show'
  ) d
  WHERE d.coach_id IS NOT NULL AND (p_since IS NULL OR d.at >= p_since)
  GROUP BY d.step;
$$;

ALTER FUNCTION "public"."get_crm_meeting_path"("p_since" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_crm_meeting_path"("p_since" timestamp with time zone) IS 'Which coaches got to each step on the way to a meeting since then, each counted once per step. A step nobody got to has no row.';

CREATE OR REPLACE FUNCTION "public"."get_crm_funnel"("p_window" "text" DEFAULT '30d'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_since timestamptz;
  v_result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_since := CASE p_window
    WHEN '7d'  THEN now() - interval '7 days'
    WHEN '30d' THEN now() - interval '30 days'
    WHEN '90d' THEN now() - interval '90 days'
    ELSE now() - interval '30 days'
  END;

  SELECT jsonb_build_object(
    'window', p_window,
    'since', v_since,
    'sent', (
      SELECT count(*) FROM crm_contact_log cl
      WHERE cl.contact_type = 'email' AND cl.contact_date >= v_since
    ),
    'delivered', (
      SELECT count(*) FROM email_events ee
      JOIN crm_contact_log cl ON cl.id = ee.contact_log_id
      WHERE ee.event_type = 'email.delivered'
        AND cl.contact_type = 'email' AND cl.contact_date >= v_since
    ),
    'opened', (
      SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
      JOIN crm_contact_log cl ON cl.id = ee.contact_log_id
      WHERE ee.event_type = 'email.opened'
        AND cl.contact_type = 'email' AND cl.contact_date >= v_since
    ),
    'clicked', (
      SELECT count(DISTINCT ee.resend_message_id) FROM email_events ee
      JOIN crm_contact_log cl ON cl.id = ee.contact_log_id
      WHERE ee.event_type = 'email.clicked'
        AND cl.contact_type = 'email' AND cl.contact_date >= v_since
    ),
    'replied', (
      SELECT count(*) FROM crm_replies r WHERE r.received_at >= v_since
    ),
    'coaches_emailed', (
      SELECT count(DISTINCT cl.coach_id) FROM crm_contact_log cl
      WHERE cl.contact_type = 'email' AND cl.contact_date >= v_since
    ),
    'coaches_opened', (
      SELECT count(DISTINCT cl.coach_id) FROM crm_contact_log cl
      JOIN email_events ee ON ee.contact_log_id = cl.id
      WHERE ee.event_type = 'email.opened' AND cl.contact_date >= v_since
    ),
    'coaches_clicked', (
      SELECT count(DISTINCT cl.coach_id) FROM crm_contact_log cl
      JOIN email_events ee ON ee.contact_log_id = cl.id
      WHERE ee.event_type = 'email.clicked' AND cl.contact_date >= v_since
    ),
    'coaches_replied', (
      SELECT count(DISTINCT r.coach_id) FROM crm_replies r
      WHERE r.received_at >= v_since AND r.coach_id IS NOT NULL
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_crm_funnel"("p_window" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_stage_ages"() RETURNS TABLE("coach_id" "uuid", "stage_since" timestamp with time zone, "is_seed" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT DISTINCT ON (t.coach_id)
    t.coach_id, t.changed_at AS stage_since, (t.source = 'seed') AS is_seed
  FROM crm_stage_transitions t
  WHERE EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin')
  ORDER BY t.coach_id, t.changed_at DESC;
$$;

ALTER FUNCTION "public"."get_crm_stage_ages"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_template_performance"("p_window" "text" DEFAULT '30d'::"text") RETURNS TABLE("template_id" "uuid", "template_name" "text", "sent_count" integer, "delivered_count" integer, "opened_count" integer, "clicked_count" integer, "bounced_count" integer, "open_rate" numeric, "click_rate" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  WITH window_days AS (
    SELECT (CASE p_window WHEN '7d' THEN now() - interval '7 days' WHEN '30d' THEN now() - interval '30 days' WHEN '90d' THEN now() - interval '90 days' ELSE now() - interval '30 days' END) AS since
  ),
  template_logs AS (
    SELECT t.id AS template_id, t.name AS template_name, cl.id AS contact_log_id
    FROM crm_email_templates t
    JOIN crm_contact_log cl
      ON (cl.metadata->>'template_id' = t.id::text)
      OR (cl.metadata->>'template_id' IS NULL AND cl.subject = t.subject)
    WHERE cl.contact_date >= (SELECT since FROM window_days) AND cl.contact_type = 'email'
  )
  SELECT tl.template_id, tl.template_name,
    COUNT(*)::int,
    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events ee WHERE ee.contact_log_id = tl.contact_log_id AND ee.event_type = 'email.delivered'))::int,
    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events ee WHERE ee.contact_log_id = tl.contact_log_id AND ee.event_type = 'email.opened'))::int,
    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events ee WHERE ee.contact_log_id = tl.contact_log_id AND ee.event_type = 'email.clicked'))::int,
    COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM email_events ee WHERE ee.contact_log_id = tl.contact_log_id AND ee.event_type = 'email.bounced'))::int,
    NULL::numeric, NULL::numeric
  FROM template_logs tl GROUP BY tl.template_id, tl.template_name ORDER BY 3 DESC;
$$;

ALTER FUNCTION "public"."get_crm_template_performance"("p_window" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_crm_time_to_open"("p_window" "text" DEFAULT '30d'::"text") RETURNS TABLE("bucket_min" integer, "bucket_max" integer, "count" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH window_days AS (
    SELECT (CASE p_window WHEN '7d' THEN now() - interval '7 days' WHEN '30d' THEN now() - interval '30 days' WHEN '90d' THEN now() - interval '90 days' ELSE now() - interval '30 days' END) AS since
  ),
  paired AS (
    SELECT sent.contact_log_id, EXTRACT(EPOCH FROM (MIN(opened.occurred_at) - sent.occurred_at)) AS seconds_to_open
    FROM email_events sent
    JOIN email_events opened ON opened.contact_log_id = sent.contact_log_id AND opened.event_type = 'email.opened' AND opened.occurred_at > sent.occurred_at
    WHERE sent.event_type = 'email.sent' AND sent.occurred_at >= (SELECT since FROM window_days)
    GROUP BY sent.contact_log_id, sent.occurred_at
  ),
  bucketed AS (
    SELECT CASE WHEN seconds_to_open < 60 THEN 0 WHEN seconds_to_open < 600 THEN 60 WHEN seconds_to_open < 3600 THEN 600 WHEN seconds_to_open < 14400 THEN 3600 WHEN seconds_to_open < 86400 THEN 14400 ELSE 86400 END AS starts FROM paired
  )
  SELECT starts, CASE starts WHEN 0 THEN 60 WHEN 60 THEN 600 WHEN 600 THEN 3600 WHEN 3600 THEN 14400 WHEN 14400 THEN 86400 ELSE 999999 END, COUNT(*)::int
  FROM bucketed GROUP BY starts ORDER BY starts;
END;
$$;

ALTER FUNCTION "public"."get_crm_time_to_open"("p_window" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."crm_contact_log_touch_coach"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_at timestamptz := COALESCE(NEW.contact_date, now());
BEGIN
  IF NEW.coach_id IS NULL
     OR NEW.contact_type = 'note'
     OR v_at > now() + interval '5 minutes' THEN
    RETURN NEW;
  END IF;

  UPDATE crm_coaches c
     SET last_contacted_at = GREATEST(c.last_contacted_at, v_at)
   WHERE c.id = NEW.coach_id
     AND (c.last_contacted_at IS NULL OR c.last_contacted_at < v_at);

  UPDATE crm_coaches c
     SET status = 'contacted',
         next_follow_up_at = COALESCE(c.next_follow_up_at, v_at + interval '3 days')
   WHERE c.id = NEW.coach_id
     AND c.status = 'new_lead'
     AND c.is_archived IS NOT TRUE;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."crm_contact_log_touch_coach"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."crm_decide_coach_proposals"("p_ids" "uuid"[], "p_approve" boolean) RETURNS TABLE("proposal_id" "uuid", "outcome" "text")
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  p public.crm_coach_proposals%ROWTYPE;
  -- What the job trims, so both sides see the same value.
  v_space CONSTANT text := E' \t\n\r\u000B\f\u00A0\uFEFF';
  v_done boolean;
BEGIN
  FOR p IN
    SELECT * FROM public.crm_coach_proposals
    WHERE id = ANY (p_ids) AND status = 'open'
    ORDER BY id
    FOR UPDATE
  LOOP
    v_done := TRUE;
    IF p_approve AND p.coach_id IS NOT NULL THEN
      -- Still in the CRM, still at the school whose page this was.
      PERFORM 1 FROM public.crm_coaches
      WHERE
        id = p.coach_id
        AND is_archived IS NOT TRUE
        AND lower(btrim(school, v_space)) = p.school_key
        AND (p.kind <> 'not_listed' OR btrim(name, v_space) = p.old_value)
      FOR UPDATE;
      v_done := FOUND;
    END IF;
    -- Somebody else's, at another school.
    IF p_approve AND p.person ? 'heldBy' THEN
      v_done := FALSE;
    END IF;
    IF p_approve AND v_done THEN
      IF p.kind = 'phone' THEN
        UPDATE public.crm_coaches SET phone = p.new_value
        WHERE id = p.coach_id AND nullif(btrim(phone, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'cell' THEN
        UPDATE public.crm_coaches SET cell_phone = p.new_value
        WHERE id = p.coach_id AND nullif(btrim(cell_phone, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'title' THEN
        UPDATE public.crm_coaches
        SET title = p.new_value, role_level = coalesce(p.person ->> 'role', role_level)
        WHERE id = p.coach_id AND nullif(btrim(title, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'program' THEN
        UPDATE public.crm_coaches SET program = p.new_value::public.program_type
        WHERE id = p.coach_id AND program::text IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'email' THEN
        -- A bounce was the old address's. Asking not to be emailed is theirs, and stays.
        UPDATE public.crm_coaches
        SET
          email = p.new_value,
          email_status = CASE WHEN email_status = 'bounced' THEN 'valid'::public.email_status ELSE email_status END
        WHERE
          id = p.coach_id
          AND nullif(btrim(email, v_space), '') IS NOT DISTINCT FROM p.old_value
          AND NOT EXISTS (
            SELECT 1 FROM public.crm_coaches AS other
            WHERE lower(btrim(other.email, v_space)) = lower(p.new_value) AND other.id <> p.coach_id
          );
      ELSIF p.kind = 'not_listed' THEN
        UPDATE public.crm_coaches
        SET is_archived = TRUE, archived_at = now(), archived_by = (SELECT auth.uid())
        WHERE id = p.coach_id AND is_archived IS NOT TRUE;
      ELSE
        -- At a school the CRM has: spelled and filed as its other coaches are. At
        -- one it doesn't have: as the NCAA lists it.
        INSERT INTO public.crm_coaches
          (name, title, email, phone, cell_phone, school, conference, division, program, role_level, source, athletics_url, created_by)
        SELECT
          p.person ->> 'name', p.person ->> 'title', p.person ->> 'email',
          p.person ->> 'phone', p.person ->> 'cell',
          coalesce(near.school, p.school), coalesce(near.conference, p.person ->> 'conference'),
          coalesce(near.division, (p.person ->> 'division')::public.ncaa_division),
          coalesce(p.person ->> 'program', 'both')::public.program_type, p.person ->> 'role',
          'staff_page', p.page_url, (SELECT auth.uid())
        FROM (SELECT p.school_key AS school_key) AS wanted
        LEFT JOIN LATERAL (
          SELECT c.school, c.conference, c.division
          FROM public.crm_coaches AS c
          WHERE
            lower(btrim(c.school, v_space)) = wanted.school_key
            -- Typed into a form on the website, by anybody.
            AND coalesce(c.source, '') NOT IN ('website', 'demo_gate')
          ORDER BY c.is_archived, (c.conference IS NULL), c.created_at
          LIMIT 1
        ) AS near ON TRUE
        WHERE
          (near.school IS NOT NULL OR p.person ->> 'newSchool' = 'true')
          AND NOT EXISTS (
            SELECT 1 FROM public.crm_coaches AS other
            WHERE
              lower(btrim(other.email, v_space)) = lower(p.person ->> 'email')
              OR (
                lower(btrim(other.school, v_space)) = p.school_key
                AND lower(btrim(other.name, v_space)) = lower(p.person ->> 'name')
                -- Two people can share a name. Two addresses say they do.
                AND (nullif(btrim(other.email, v_space), '') IS NULL OR p.person ->> 'email' IS NULL)
              )
          );
      END IF;
      v_done := FOUND;

      -- Somebody who asked not to be emailed asked it of us, not of one address.
      IF v_done AND p.kind = 'email' THEN
        INSERT INTO public.crm_email_suppressions (email, reason, source, metadata)
        SELECT lower(p.new_value), s.reason, 'system', jsonb_build_object('via', 'address_change', 'from', s.id)
        FROM public.crm_email_suppressions AS s
        WHERE
          lower(btrim(s.email::text, v_space)) = lower(p.old_value)
          AND s.reason IN ('unsubscribed', 'complained', 'manual')
        ON CONFLICT (email, reason) DO NOTHING;
      END IF;
    END IF;

    IF v_done THEN
      UPDATE public.crm_coach_proposals
      SET
        status = CASE WHEN p_approve THEN 'approved' ELSE 'skipped' END,
        decided_at = now(),
        decided_by = (SELECT auth.uid())
      WHERE id = p.id;
    ELSE
      -- The CRM has moved on. The next read compares again.
      DELETE FROM public.crm_coach_proposals WHERE id = p.id;
    END IF;
    proposal_id := p.id;
    outcome := CASE WHEN NOT v_done THEN 'changed' WHEN p_approve THEN 'approved' ELSE 'skipped' END;
    RETURN NEXT;
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."crm_decide_coach_proposals"("p_ids" "uuid"[], "p_approve" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."crm_decide_coach_proposals"("p_ids" "uuid"[], "p_approve" boolean) IS 'Approves or skips suggestions. "changed": the CRM no longer holds the value it was made against, so nothing was written.';

CREATE OR REPLACE FUNCTION "public"."crm_save_school_read"("p_read" "jsonb") RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_key text := p_read ->> 'key';
  -- False when some of the school's pages couldn't be read.
  v_complete boolean := coalesce((p_read ->> 'complete')::boolean, TRUE);
  v_started timestamptz := coalesce((p_read ->> 'started_at')::timestamptz, now());
  v_open integer;
BEGIN
  INSERT INTO public.crm_school_pages AS saved
    (school_key, site, site_from, page_url, result, tried_at, read_at, due_at)
  VALUES (
    v_key, p_read ->> 'site', p_read ->> 'site_from', p_read ->> 'page',
    p_read ->> 'result', now(),
    CASE WHEN p_read ->> 'result' = 'read' THEN now() END,
    (p_read ->> 'due_at')::timestamptz
  )
  ON CONFLICT (school_key) DO UPDATE SET
    -- One typed in stays until it is typed over. One that was found stays while
    -- it works, and through a bad day.
    site = CASE
      WHEN saved.site_from = 'person' THEN saved.site
      WHEN excluded.result IN ('robots', 'refused', 'unreachable', 'no_time')
        THEN coalesce(excluded.site, saved.site)
      ELSE excluded.site END,
    site_from = CASE
      WHEN saved.site_from = 'person' THEN saved.site_from
      WHEN excluded.result IN ('robots', 'refused', 'unreachable', 'no_time')
        THEN coalesce(excluded.site_from, saved.site_from)
      ELSE excluded.site_from END,
    page_url = coalesce(excluded.page_url, saved.page_url),
    result = excluded.result,
    tried_at = excluded.tried_at,
    read_at = coalesce(excluded.read_at, saved.read_at),
    -- A site typed in while the job was reading the old one is still due.
    due_at = CASE
      WHEN saved.site_from = 'person' AND saved.due_at > v_started AND saved.due_at <= now() THEN saved.due_at
      ELSE excluded.due_at END;

  -- A page that could not be read says nothing about anybody.
  IF p_read ->> 'result' IS DISTINCT FROM 'read' THEN
    RETURN 0;
  END IF;

  INSERT INTO public.crm_coach_page_checks AS saved
    (coach_id, listed, page_url, checked_at, last_listed_at)
  SELECT
    c.coach_id, c.listed, c.page, now(), CASE WHEN c.listed THEN now() END
  FROM jsonb_to_recordset(p_read -> 'checks')
    AS c (coach_id uuid, listed boolean, page text)
  INNER JOIN public.crm_coaches ON crm_coaches.id = c.coach_id
  ON CONFLICT (coach_id) DO UPDATE SET
    listed = excluded.listed,
    page_url = excluded.page_url,
    checked_at = excluded.checked_at,
    last_listed_at = coalesce(excluded.last_listed_at, saved.last_listed_at);

  -- What the page no longer says, or the CRM has since put right. The coaches'
  -- own too: their school may have been renamed since.
  DELETE FROM public.crm_coach_proposals
  WHERE
    v_complete
    AND (
      school_key = v_key
      OR coach_id IN (SELECT c.coach_id FROM jsonb_to_recordset(p_read -> 'checks') AS c (coach_id uuid))
    )
    AND status = 'open'
    AND NOT (p_read -> 'changes') @> jsonb_build_array(jsonb_build_object('key', dedupe_key));

  -- Listed again: an old answer about their leaving says nothing about the next time.
  DELETE FROM public.crm_coach_proposals
  WHERE
    kind = 'not_listed'
    AND status <> 'open'
    AND coach_id IN (
      SELECT c.coach_id FROM jsonb_to_recordset(p_read -> 'checks') AS c (coach_id uuid, listed boolean)
      WHERE c.listed
    )
    AND NOT (p_read -> 'changes') @> jsonb_build_array(jsonb_build_object('key', dedupe_key));

  INSERT INTO public.crm_coach_proposals AS saved
    (dedupe_key, school_key, school, kind, coach_id, old_value, new_value, person, page_url)
  SELECT DISTINCT ON (c.key)
    c.key, v_key, p_read ->> 'school', c.kind, c.coach_id, c.old_value, c.new_value, c.person, c.page
  FROM jsonb_to_recordset(p_read -> 'changes')
    AS c (key text, kind text, coach_id uuid, old_value text, new_value text, person jsonb, page text)
  WHERE
    c.coach_id IS NULL
    OR EXISTS (SELECT 1 FROM public.crm_coaches WHERE crm_coaches.id = c.coach_id)
  ORDER BY c.key
  ON CONFLICT (dedupe_key) DO UPDATE SET
    -- Another suggestion now: a yes from a screen that still shows the old one
    -- must not count for it.
    id = CASE
      WHEN
        (saved.old_value, saved.new_value, saved.person)
        IS DISTINCT FROM (excluded.old_value, excluded.new_value, excluded.person)
        THEN gen_random_uuid()
      ELSE saved.id END,
    school_key = excluded.school_key,
    school = excluded.school,
    old_value = excluded.old_value,
    new_value = excluded.new_value,
    person = excluded.person,
    page_url = excluded.page_url,
    seen_at = now()
  WHERE saved.status = 'open';

  SELECT count(*) INTO v_open
  FROM public.crm_coach_proposals
  WHERE school_key = v_key AND status = 'open';
  RETURN v_open;
END;
$$;

ALTER FUNCTION "public"."crm_save_school_read"("p_read" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."crm_save_school_read"("p_read" "jsonb") IS 'Writes one school''s read: its page, who it lists, and what differs. Returns how many suggestions the school has open.';



CREATE OR REPLACE FUNCTION "public"."get_crm_weekly_kpis"("p_weeks" integer DEFAULT 8) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result jsonb;
  v_weeks integer := LEAST(GREATEST(COALESCE(p_weeks, 8), 1), 26);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  WITH weeks AS (
    SELECT date_trunc('week', now())::date - (7 * gs) AS week_start
    FROM generate_series(v_weeks - 1, 0, -1) AS gs
  )
  SELECT jsonb_agg(jsonb_build_object(
    'week_start', w.week_start,
    'sent', (
      SELECT count(*) FROM crm_contact_log cl
      WHERE cl.contact_type = 'email'
        AND cl.contact_date >= w.week_start AND cl.contact_date < w.week_start + 7
    ),
    'calls', (
      SELECT count(*) FROM crm_contact_log cl
      WHERE cl.contact_type = 'call'
        AND cl.contact_date >= w.week_start AND cl.contact_date < w.week_start + 7
    ),
    'opened', (
      -- Once per message, however often it was opened.
      SELECT count(DISTINCT ee.resend_message_id) FROM v_crm_people_events ee
      WHERE ee.event_type = 'email.opened'
        AND ee.contact_log_id IS NOT NULL  -- CRM mail only, not product mail
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'clicked', (
      SELECT count(DISTINCT ee.resend_message_id) FROM v_crm_people_events ee
      WHERE ee.event_type = 'email.clicked'
        AND ee.contact_log_id IS NOT NULL  -- CRM mail only, not product mail
        AND ee.occurred_at >= w.week_start AND ee.occurred_at < w.week_start + 7
    ),
    'replied', (
      SELECT count(*) FROM crm_replies r
      WHERE r.received_at >= w.week_start AND r.received_at < w.week_start + 7
    ),
    'stage_advances', (
      SELECT count(*) FROM crm_stage_transitions t
      WHERE t.source = 'app'
        AND t.to_status IN ('contacted', 'engaged', 'proposal', 'won')
        AND t.changed_at >= w.week_start AND t.changed_at < w.week_start + 7
    )
  ) ORDER BY w.week_start)
  INTO v_result
  FROM weeks w;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

ALTER FUNCTION "public"."get_crm_weekly_kpis"("p_weeks" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_current_golf_player_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT id FROM golf_players WHERE user_id = auth.uid() LIMIT 1
$$;

ALTER FUNCTION "public"."get_current_golf_player_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_current_player_team_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT gtm.team_id 
  FROM golf_team_members gtm
  JOIN golf_players gp ON gp.id = gtm.player_id
  WHERE gp.user_id = auth.uid()
  AND gtm.status = 'active'
$$;

ALTER FUNCTION "public"."get_current_player_team_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_current_coach_team_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT gtcs.team_id
  FROM public.golf_team_coach_staff gtcs
  JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
  WHERE gc.user_id = (SELECT auth.uid());
$$;

ALTER FUNCTION "public"."golf_current_coach_team_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_db_telemetry"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_role text;
  v_caller uuid;
  v_active int;
  v_idle int;
  v_db_size bigint;
  v_top_tables jsonb;
  v_result jsonb;
BEGIN
  IF auth.role() <> 'service_role' THEN
    v_caller := auth.uid();
    IF v_caller IS NULL THEN
      RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    SELECT role::text INTO v_role
    FROM public.users
    WHERE id = v_caller;

    IF v_role IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE state = 'active'),
    COUNT(*) FILTER (WHERE state = 'idle')
  INTO v_active, v_idle
  FROM pg_stat_activity
  WHERE datname = current_database();

  v_db_size := pg_database_size(current_database());

  SELECT COALESCE(
    jsonb_agg(t ORDER BY (t->>'size_bytes')::bigint DESC),
    '[]'::jsonb
  )
  INTO v_top_tables
  FROM (
    SELECT jsonb_build_object(
      'schema',       n.nspname,
      'table',        c.relname,
      'size_bytes',   pg_total_relation_size(c.oid),
      'row_estimate', GREATEST(c.reltuples::bigint, 0)
    ) AS t
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
      AND n.nspname NOT LIKE 'pg_temp_%'
      AND n.nspname NOT LIKE 'pg_toast_temp_%'
    ORDER BY pg_total_relation_size(c.oid) DESC
    LIMIT 10
  ) sub;

  v_result := jsonb_build_object(
    'connection_pool_active', COALESCE(v_active, 0),
    'connection_pool_idle',   COALESCE(v_idle, 0),
    'db_size_bytes',          COALESCE(v_db_size, 0),
    'top_tables',             COALESCE(v_top_tables, '[]'::jsonb)
  );

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_db_telemetry"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_db_telemetry"() IS 'Admin-only DB telemetry: connection pool, db size, and top 10 tables by total relation size.';

CREATE OR REPLACE FUNCTION "public"."get_enhanced_system_health"() RETURNS TABLE("metric_name" "text", "metric_value" "text", "status" "text", "detail" "text")
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  SELECT 'db_size'::TEXT, pg_size_pretty(pg_database_size(current_database())), 'ok'::TEXT, ''::TEXT
  UNION ALL
  SELECT 'active_connections', COUNT(*)::TEXT,
    CASE WHEN COUNT(*) > 80 THEN 'critical' WHEN COUNT(*) > 50 THEN 'warning' ELSE 'ok' END,
    'Max: 100'
  FROM pg_stat_activity WHERE state = 'active'
  UNION ALL
  SELECT 'idle_connections', COUNT(*)::TEXT,
    CASE WHEN COUNT(*) > 30 THEN 'warning' ELSE 'ok' END, ''
  FROM pg_stat_activity WHERE state = 'idle'
  UNION ALL
  SELECT 'errors_last_hour', COUNT(*)::TEXT,
    CASE WHEN COUNT(*) > 50 THEN 'critical' WHEN COUNT(*) > 10 THEN 'warning' ELSE 'ok' END, ''
  FROM error_logs WHERE created_at >= now() - interval '1 hour'
  UNION ALL
  SELECT 'failed_logins_today', COUNT(*)::TEXT,
    CASE WHEN COUNT(*) > 20 THEN 'warning' ELSE 'ok' END, ''
  FROM login_attempts WHERE last_attempt >= CURRENT_DATE AND failed_attempts > 0;
END;
$$;

ALTER FUNCTION "public"."get_enhanced_system_health"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_error_summary"("days_back" integer DEFAULT 7) RETURNS TABLE("by_severity" "jsonb", "top_errors" "jsonb", "daily_rate" "jsonb", "total_count" bigint, "critical_count" bigint)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  cutoff timestamptz := now() - (days_back || ' days')::interval;
BEGIN
  RETURN QUERY
  WITH base AS (
    -- Projection trimmed from SELECT * — stack + context JSONB + url are not
    -- used by any downstream aggregate, and pulling them across 70k rows was
    -- the dominant cost.
    SELECT message, severity, user_id, created_at
    FROM error_logs
    WHERE created_at >= cutoff
  )
  SELECT
    coalesce((
      SELECT jsonb_agg(jsonb_build_object('severity', s.severity, 'count', s.cnt))
      FROM (SELECT b.severity, count(*) AS cnt FROM base b GROUP BY b.severity) s
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(row_to_json(t)::jsonb ORDER BY t.cnt DESC)
      FROM (
        SELECT b.message,
               min(b.severity) AS severity,
               count(*)        AS cnt,
               min(b.created_at)::text AS first_seen,
               max(b.created_at)::text AS last_seen,
               count(DISTINCT b.user_id) AS affected_users
        FROM base b
        GROUP BY b.message
        ORDER BY count(*) DESC
        LIMIT 20
      ) t
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'day', d::text || 'T00:00:00+00:00', 'count', coalesce(dc.cnt, 0)
      ) ORDER BY d)
      FROM generate_series(cutoff::date, current_date, '1 day') d
      LEFT JOIN (
        SELECT b.created_at::date AS day, count(*) AS cnt
        FROM base b
        GROUP BY 1
      ) dc ON dc.day = d
    ), '[]'::jsonb),
    (SELECT count(*) FROM base),
    (SELECT count(*) FROM base WHERE base.severity = 'critical');
END;
$$;

ALTER FUNCTION "public"."get_error_summary"("days_back" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_feature_health"("p_features" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result jsonb := '[]'::jsonb;
  f jsonb;
  v_key text;
  v_table text;
  v_col text;
  v_heartbeat timestamptz;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_features IS NULL OR jsonb_typeof(p_features) <> 'array' THEN
    RAISE EXCEPTION 'p_features must be a jsonb array of feature descriptors';
  END IF;
  IF jsonb_array_length(p_features) > 500 THEN
    RAISE EXCEPTION 'p_features must be a jsonb array of <= 500 feature descriptors (got %)',
      jsonb_array_length(p_features);
  END IF;

  FOR f IN SELECT * FROM jsonb_array_elements(p_features) LOOP
    v_key := f->>'key';
    CONTINUE WHEN v_key IS NULL OR length(v_key) > 64;

    v_table := f->>'heartbeat_table';
    v_col := COALESCE(f->>'heartbeat_column', 'created_at');
    v_heartbeat := NULL;
    IF v_table IS NOT NULL
       AND length(v_col) <= 63
       AND (v_table LIKE 'golf\_%'
            OR v_table LIKE 'baseball\_%'
            OR v_table LIKE 'helm\_lifting\_%'
            OR v_table IN ('admin_events', 'error_logs'))
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = v_table
           AND column_name = v_col)
    THEN
      EXECUTE format('SELECT max(%I) FROM public.%I', v_col, v_table)
        INTO v_heartbeat;
    END IF;

    v_result := v_result || jsonb_build_object(
      'key', v_key,
      'events_24h', COALESCE((
        SELECT jsonb_build_object(
          'total',               count(*),
          'errors',              count(*) FILTER (WHERE severity IN ('error','critical') AND resolved IS NOT TRUE),
          'critical_unresolved', count(*) FILTER (WHERE severity = 'critical' AND NOT resolved),
          'warnings',            count(*) FILTER (WHERE severity = 'warning' AND source <> 'rls_denial'),
          'fingerprints',        count(DISTINCT fingerprint) FILTER (WHERE severity IN ('error','critical') AND resolved IS NOT TRUE),
          'rls_denials',         count(*) FILTER (WHERE source = 'rls_denial' AND resolved IS NOT TRUE),
          'rls_denial_fingerprints', count(DISTINCT fingerprint) FILTER (WHERE source = 'rls_denial' AND resolved IS NOT TRUE),
          'rls_denial_users',    count(DISTINCT user_id) FILTER (WHERE source = 'rls_denial' AND resolved IS NOT TRUE)
        )
        FROM public.admin_events
        WHERE feature = v_key
          AND created_at >= now() - interval '24 hours'), '{}'::jsonb),
      'top_signatures', COALESCE((
        SELECT jsonb_agg(sig ORDER BY (sig->>'count')::int DESC)
        FROM (
          SELECT jsonb_build_object(
            'fingerprint', fingerprint,
            'title',       min(title),
            'count',       count(*),
            'first_seen',  min(created_at),
            'last_seen',   max(created_at),
            'severity',    CASE WHEN bool_or(severity = 'critical') THEN 'critical' ELSE 'error' END,
            'resolved',    bool_and(resolved)
          ) AS sig
          FROM public.admin_events
          WHERE feature = v_key
            AND created_at >= now() - interval '24 hours'
            AND severity IN ('error','critical')
            AND fingerprint IS NOT NULL
          GROUP BY fingerprint
          ORDER BY count(*) DESC
          LIMIT 5
        ) top5), '[]'::jsonb),
      'fingerprints_prev_24h', (
        SELECT count(DISTINCT fingerprint)
        FROM public.admin_events
        WHERE feature = v_key
          AND severity IN ('error','critical')
          AND resolved IS NOT TRUE
          AND created_at >= now() - interval '48 hours'
          AND created_at <  now() - interval '24 hours'),
      'errors_prev_24h', (
        SELECT count(*)
        FROM public.admin_events
        WHERE feature = v_key
          AND severity IN ('error','critical')
          AND resolved IS NOT TRUE
          AND created_at >= now() - interval '48 hours'
          AND created_at <  now() - interval '24 hours'),
      'fingerprints_7d', (
        SELECT count(DISTINCT fingerprint)
        FROM public.admin_events
        WHERE feature = v_key
          AND severity IN ('error','critical')
          AND created_at >= now() - interval '7 days'),
      'integrity_status', (
        SELECT CASE WHEN severity IN ('error','critical') THEN 'fail' ELSE 'pass' END
        FROM public.admin_events
        WHERE feature = v_key AND source = 'integrity'
        ORDER BY created_at DESC
        LIMIT 1),
      'heartbeat_last_activity', v_heartbeat
    );
  END LOOP;

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_feature_health"("p_features" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_feature_health"("p_features" "jsonb") IS 'Helm Bridge feature-health rollup (W15). p_features: jsonb array of {"key","heartbeat_table","heartbeat_column"} descriptors, max 500 — built by rpcInput() in src/lib/admin/feature-registry.ts. heartbeat_table must be golf_*, baseball_*, helm_lifting_*, admin_events or error_logs AND actually carry heartbeat_column (default created_at); anything else resolves NULL, which makes the caller skip the staleness rule entirely rather than assume freshness. events_24h.errors/.fingerprints/.rls_denials*, errors_prev_24h and fingerprints_prev_24h all exclude resolved=true rows (20260821050000) — fingerprints_7d and total deliberately do not, since fingerprints_7d feeds hasNoFeatureData and filtering it would misclassify a freshly-cleared feature as having no data at all.';

CREATE OR REPLACE FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") RETURNS TABLE("id" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "creator_id" "uuid", "last_message_content" "text", "last_message_at" timestamp with time zone, "last_message_sender_id" "uuid", "unread_count" bigint, "participant_ids" "uuid"[], "participant_names" "text"[], "is_group" boolean, "title" "text", "participant_count" bigint, "is_team_channel" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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

ALTER FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_golf_conversations_with_details"("p_user_id" "uuid") IS 'Get golf conversations with details including group and team channel metadata';

CREATE OR REPLACE FUNCTION "public"."get_golf_message_attachments"("p_message_id" "uuid") RETURNS TABLE("id" "uuid", "file_name" "text", "file_type" "text", "mime_type" "text", "file_size" integer, "storage_path" "text", "thumbnail_url" "text", "width" integer, "height" integer, "duration_seconds" integer, "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."get_golf_message_attachments"("p_message_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_my_baseball_conversation_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT conversation_id FROM baseball_conversation_participants WHERE user_id = auth.uid();
$$;

ALTER FUNCTION "public"."get_my_baseball_conversation_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_my_baseball_player_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT id FROM public.baseball_players WHERE user_id = auth.uid() LIMIT 1;
$$;

ALTER FUNCTION "public"."get_my_baseball_player_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_my_coach_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT id FROM baseball_coaches WHERE user_id = auth.uid() LIMIT 1;
$$;

ALTER FUNCTION "public"."get_my_coach_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_my_player_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT id FROM baseball_players WHERE user_id = auth.uid() LIMIT 1;
$$;

ALTER FUNCTION "public"."get_my_player_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_onboarding_funnel_analysis"() RETURNS TABLE("step_name" "text", "step_order" integer, "total_count" integer, "completed_count" integer, "completion_rate" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  WITH totals AS (
    SELECT COUNT(*)::INT AS total_users FROM users
  ),
  steps AS (
    SELECT 'signed_up' AS sname, 1 AS sorder, (SELECT total_users FROM totals) AS cnt
    UNION ALL
    SELECT 'profile_created', 2, (SELECT COUNT(*)::INT FROM users u WHERE EXISTS (SELECT 1 FROM golf_players gp WHERE gp.user_id = u.id) OR EXISTS (SELECT 1 FROM golf_coaches gc WHERE gc.user_id = u.id))
    UNION ALL
    SELECT 'onboarding_completed', 3, (SELECT COUNT(*)::INT FROM users u LEFT JOIN golf_players gp ON gp.user_id = u.id LEFT JOIN golf_coaches gc ON gc.user_id = u.id WHERE COALESCE(gp.onboarding_completed, gc.onboarding_completed, false) = true)
    UNION ALL
    SELECT 'first_round', 4, (SELECT COUNT(DISTINCT player_id)::INT FROM golf_rounds)
    UNION ALL
    SELECT 'active_this_week', 5, (SELECT COUNT(DISTINCT player_id)::INT FROM golf_rounds WHERE created_at >= now() - interval '7 days')
  )
  SELECT
    s.sname,
    s.sorder,
    (SELECT total_users FROM totals),
    s.cnt,
    ROUND(s.cnt::NUMERIC / NULLIF((SELECT total_users FROM totals), 0) * 100, 1)
  FROM steps s
  ORDER BY s.sorder;
END;
$$;

ALTER FUNCTION "public"."get_onboarding_funnel_analysis"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_pending_task_reminders"() RETURNS TABLE("task_id" "uuid", "team_id" "uuid", "title" "text", "due_date" "date", "reminder_at" timestamp with time zone, "assigned_to" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    t.id as task_id,
    t.team_id,
    t.title,
    t.due_date,
    t.reminder_at,
    t.assigned_to
  FROM golf_tasks t
  WHERE t.reminder_at IS NOT NULL
    AND t.reminder_at <= NOW()
    AND t.reminder_sent = false
    AND t.status != 'completed'
  ORDER BY t.reminder_at ASC;
END;
$$;

ALTER FUNCTION "public"."get_pending_task_reminders"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_platform_health_stats"() RETURNS TABLE("active_users_1h" integer, "active_users_24h" integer, "active_users_7d" integer, "active_users_30d" integer, "active_sessions" integer, "total_sessions" integer, "total_auth_users" integer, "users_signed_in_today" integer, "users_never_signed_in" integer, "db_size_bytes" bigint, "largest_tables" "jsonb", "active_connections" integer, "idle_connections" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_1h    TIMESTAMPTZ := NOW() - INTERVAL '1 hour';
  v_24h   TIMESTAMPTZ := NOW() - INTERVAL '24 hours';
  v_7d    TIMESTAMPTZ := NOW() - INTERVAL '7 days';
  v_30d   TIMESTAMPTZ := NOW() - INTERVAL '30 days';
  v_today TIMESTAMPTZ := DATE_TRUNC('day', NOW());
  v_largest jsonb;
BEGIN
  IF NOT (public.is_super_admin() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(t ORDER BY (t->>'size_bytes')::bigint DESC),
    '[]'::jsonb
  )
  INTO v_largest
  FROM (
    SELECT jsonb_build_object(
      'table_name', n.nspname || '.' || c.relname,
      'size_bytes', pg_total_relation_size(c.oid),
      'row_count',  GREATEST(c.reltuples::bigint, 0)
    ) AS t
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
      AND n.nspname NOT LIKE 'pg_temp_%'
      AND n.nspname NOT LIKE 'pg_toast_temp_%'
    ORDER BY pg_total_relation_size(c.oid) DESC
    LIMIT 5
  ) sub;

  RETURN QUERY SELECT
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_1h),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_24h),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_7d),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_30d),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_1h),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen IS NOT NULL),
    (SELECT COUNT(*)::INTEGER FROM users),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen >= v_today),
    (SELECT COUNT(*)::INTEGER FROM users WHERE last_seen IS NULL),
    (SELECT pg_database_size(current_database())::BIGINT),
    COALESCE(v_largest, '[]'::jsonb),
    (SELECT COUNT(*)::INTEGER FROM pg_stat_activity WHERE state = 'active' AND datname = current_database()),
    (SELECT COUNT(*)::INTEGER FROM pg_stat_activity WHERE state = 'idle'   AND datname = current_database());
END;
$$;

ALTER FUNCTION "public"."get_platform_health_stats"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (
    EXISTS (
      SELECT 1
      FROM golf_players       gp
      JOIN golf_team_members  gtm ON gtm.player_id = gp.id
      WHERE gp.id = p_player_id
        AND gp.user_id = auth.uid()
        AND gtm.team_id = p_team_id
        AND gtm.status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM golf_coaches gc
      JOIN golf_teams   gt ON gt.organization_id = gc.organization_id
      WHERE gc.user_id = auth.uid()
        AND gt.id = p_team_id
    )
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH recent AS (
      SELECT *
      FROM golf_announcements
      WHERE team_id = p_team_id
        AND published_at IS NOT NULL
        AND published_at >= (now() - interval '30 days')
      ORDER BY published_at DESC
      LIMIT 10
    ),
    recipients AS (
      SELECT announcement_id,
             count(*)::int                      AS recipient_count,
             bool_or(player_id = p_player_id)   AS player_in_recipients
      FROM golf_announcement_recipients
      WHERE announcement_id IN (SELECT id FROM recent)
      GROUP BY announcement_id
    ),
    acks AS (
      SELECT announcement_id,
             count(*)::int                      AS ack_count,
             bool_or(player_id = p_player_id)   AS player_acknowledged
      FROM golf_announcement_acknowledgements
      WHERE announcement_id IN (SELECT id FROM recent)
      GROUP BY announcement_id
    ),
    docs AS (
      SELECT announcement_id, count(*)::int AS doc_count
      FROM golf_announcement_documents
      WHERE announcement_id IN (SELECT id FROM recent)
      GROUP BY announcement_id
    ),
    task_counts AS (
      SELECT announcement_id, count(*)::int AS task_count
      FROM golf_announcement_tasks
      WHERE announcement_id IN (SELECT id FROM recent)
      GROUP BY announcement_id
    ),
    visible AS (
      SELECT r.*,
             COALESCE(rp.recipient_count, 0)       AS recipient_count,
             COALESCE(rp.player_in_recipients, FALSE) AS player_in_recipients,
             COALESCE(ak.ack_count, 0)             AS ack_count,
             COALESCE(ak.player_acknowledged, FALSE) AS player_acknowledged,
             COALESCE(d.doc_count, 0)              AS doc_count,
             COALESCE(t.task_count, 0)             AS task_count
      FROM recent r
      LEFT JOIN recipients  rp ON rp.announcement_id = r.id
      LEFT JOIN acks        ak ON ak.announcement_id = r.id
      LEFT JOIN docs        d  ON d.announcement_id  = r.id
      LEFT JOIN task_counts t  ON t.announcement_id  = r.id
      WHERE COALESCE(rp.recipient_count, 0) = 0
         OR COALESCE(rp.player_in_recipients, FALSE)
      ORDER BY r.published_at DESC
      LIMIT 5
    )
    SELECT COALESCE(
      jsonb_agg(
        to_jsonb(v.*)
          - 'player_in_recipients'
          - 'player_acknowledged'
          - 'ack_count'
          - 'doc_count'
          - 'task_count'
          - 'recipient_count'
        || jsonb_build_object(
          'recipient_count',          v.recipient_count,
          'acknowledged_count',       v.ack_count,
          'total_recipients',         v.recipient_count,
          'task_count',               v.task_count,
          'completed_task_count',     0,
          'document_count',           v.doc_count,
          'has_player_acknowledged',  v.player_acknowledged
        )
        ORDER BY v.published_at DESC
      ),
      '[]'::jsonb
    )
    FROM visible v
  );
END;
$$;

ALTER FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_player_hub_announcements"("p_team_id" "uuid", "p_player_id" "uuid") IS 'Returns up to 5 player-visible announcements with ack/docs/tasks counts. Replaces 5-query waterfall in getPlayerHubAnnouncements.';

CREATE OR REPLACE FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (
    EXISTS (
      SELECT 1
      FROM golf_players       gp
      JOIN golf_team_members  gtm ON gtm.player_id = gp.id
      WHERE gp.id = p_player_id
        AND gp.user_id = auth.uid()
        AND gtm.team_id = p_team_id
        AND gtm.status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM golf_coaches gc
      JOIN golf_teams   gt ON gt.organization_id = gc.organization_id
      WHERE gc.user_id = auth.uid()
        AND gt.id = p_team_id
    )
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH events AS (
      -- is_mandatory is exposed to the client; not a real column on golf_events.
      SELECT id, title, event_type, start_time, end_time, location
      FROM golf_events
      WHERE team_id = p_team_id
        AND start_time >= p_since
      ORDER BY start_time ASC
      LIMIT 20
    ),
    counts AS (
      SELECT event_id,
             count(*) FILTER (WHERE status IN ('accepted','checked_in')) AS going_count,
             count(*) FILTER (WHERE status = 'tentative')                AS maybe_count
      FROM golf_event_attendance
      WHERE event_id IN (SELECT id FROM events)
      GROUP BY event_id
    ),
    my_rsvp AS (
      SELECT event_id, status
      FROM golf_event_attendance
      WHERE player_id = p_player_id
        AND event_id IN (SELECT id FROM events)
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id',           e.id,
          'event_id',     e.id,
          'title',        e.title,
          'event_type',   e.event_type,
          'start_time',   e.start_time,
          'end_time',     e.end_time,
          'location',     e.location,
          'is_mandatory', FALSE,
          'rsvp_status',  (SELECT status FROM my_rsvp WHERE event_id = e.id),
          'going_count',  COALESCE(c.going_count, 0)::int,
          'maybe_count',  COALESCE(c.maybe_count, 0)::int
        )
        ORDER BY e.start_time ASC
      ),
      '[]'::jsonb
    )
    FROM events e
    LEFT JOIN counts c ON c.event_id = e.id
  );
END;
$$;

ALTER FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_player_hub_events"("p_team_id" "uuid", "p_player_id" "uuid", "p_since" timestamp with time zone) IS 'Returns upcoming events for a team with player RSVP + going/maybe counts joined. Replaces 3-round-trip waterfall in hub/page.tsx.';

CREATE OR REPLACE FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") RETURNS TABLE("scoring_average" numeric, "rounds_played" integer, "best_round" integer, "worst_round" integer, "last_5_average" numeric, "last_10_average" numeric, "improvement_trend" numeric, "trend_direction" "text", "gir_percentage" numeric, "fairway_percentage" numeric, "putts_per_round" numeric, "scrambling_percentage" numeric, "is_stale" boolean, "last_updated" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Parameter is genuine (a coach reads a player's summary), so it is gated
  -- rather than ignored (#1268). Teammates are not admitted (owner decision
  -- Q6, 2026-12-02: a teammate sees score and rank only).
  IF NOT (
       p_player_id IN (SELECT gp.id FROM golf_players gp WHERE gp.user_id = (SELECT auth.uid()))
    OR public.user_is_coach_of_golf_player(p_player_id)
  ) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    psc.scoring_average,
    psc.rounds_played,
    psc.best_round,
    psc.worst_round,
    psc.last_5_average,
    psc.last_10_average,
    psc.improvement_trend,
    psc.trend_direction,
    psc.gir_percentage,
    psc.driving_accuracy_percentage AS fairway_percentage,
    psc.putts_per_round,
    psc.scrambling_percentage,
    psc.is_stale,
    psc.updated_at AS last_updated
  FROM golf_player_stats_cache psc
  WHERE psc.player_id = p_player_id;
END;
$$;

ALTER FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_player_stats_summary"("p_player_id" "uuid") IS 'Returns cached player stats summary for instant dashboard loads';

CREATE OR REPLACE FUNCTION "public"."get_qualifier_leaderboard"("qualifier_uuid" "uuid") RETURNS TABLE("player_id" "uuid", "first_name" "text", "last_name" "text", "rounds_played" bigint, "total_score" bigint, "avg_score" numeric, "best_score" integer)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_team uuid;
BEGIN
  SELECT gq.team_id INTO v_team FROM golf_qualifiers gq WHERE gq.id = qualifier_uuid;

  -- Unknown qualifier: reveal nothing, not even whether it exists.
  IF v_team IS NULL THEN
    RETURN;
  END IF;

  IF NOT (public.is_golf_team_coach(v_team) OR public.is_golf_team_player(v_team)) THEN
    RAISE EXCEPTION 'not authorized for this qualifier' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    gqe.player_id,
    gp.first_name,
    gp.last_name,
    COUNT(gr.id) AS rounds_played,
    COALESCE(SUM(gr.total_score), 0)::BIGINT AS total_score,
    CASE WHEN COUNT(gr.id) > 0 THEN ROUND(AVG(gr.total_score)::NUMERIC, 1) ELSE NULL END AS avg_score,
    MIN(gr.total_score) AS best_score
  FROM golf_qualifier_entries gqe
  JOIN golf_players gp ON gp.id = gqe.player_id
  LEFT JOIN golf_rounds gr ON gr.qualifier_id = qualifier_uuid
    AND gr.player_id = gqe.player_id
    AND gr.status = 'completed'
  WHERE gqe.qualifier_id = qualifier_uuid
  GROUP BY gqe.player_id, gp.first_name, gp.last_name
  ORDER BY
    CASE WHEN COUNT(gr.id) > 0 THEN 0 ELSE 1 END,
    COALESCE(SUM(gr.total_score), 0) ASC;
END;
$$;

ALTER FUNCTION "public"."get_qualifier_leaderboard"("qualifier_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_resend_activity_stats"("p_window" "text" DEFAULT '7d'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_since timestamptz;
  v_result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_since := CASE p_window
    WHEN '24h' THEN now() - interval '24 hours'
    WHEN '7d'  THEN now() - interval '7 days'
    WHEN '30d' THEN now() - interval '30 days'
    WHEN '90d' THEN now() - interval '90 days'
    ELSE 'epoch'::timestamptz
  END;

  SELECT jsonb_build_object(
    'window', p_window,
    'since',  v_since,

    'total',     count(*),
    'sent',      count(*) FILTER (WHERE sent_at IS NOT NULL),
    'delivered', count(*) FILTER (WHERE delivered_at IS NOT NULL),
    'opened',    count(*) FILTER (WHERE opened_at IS NOT NULL),
    'clicked',   count(*) FILTER (WHERE clicked_at IS NOT NULL),
    'bounced',   count(*) FILTER (WHERE bounced_at IS NOT NULL),
    'complained',count(*) FILTER (WHERE complained_at IS NOT NULL),
    'pending',   count(*) FILTER (WHERE sent_at IS NOT NULL AND delivered_at IS NULL AND bounced_at IS NULL AND delivery_delayed_at IS NULL),

    'open_count',  coalesce(sum(open_count), 0),
    'click_count', coalesce(sum(click_count), 0),

    'by_source', (
      SELECT jsonb_object_agg(source, cnt) FROM (
        SELECT source, count(*) AS cnt FROM emails
        WHERE (sent_at >= v_since OR first_seen_at >= v_since)
        GROUP BY source
      ) s
    ),
    'by_day', (
      SELECT jsonb_agg(jsonb_build_object(
        'day',       day,
        'sent',      sent,
        'delivered', delivered,
        'opened',    opened,
        'clicked',   clicked,
        'bounced',   bounced
      ) ORDER BY day)
      FROM (
        SELECT
          date_trunc('day', coalesce(sent_at, first_seen_at))::date AS day,
          count(*) FILTER (WHERE sent_at IS NOT NULL)      AS sent,
          count(*) FILTER (WHERE delivered_at IS NOT NULL) AS delivered,
          count(*) FILTER (WHERE opened_at IS NOT NULL)    AS opened,
          count(*) FILTER (WHERE clicked_at IS NOT NULL)   AS clicked,
          count(*) FILTER (WHERE bounced_at IS NOT NULL)   AS bounced
        FROM emails
        WHERE (sent_at >= v_since OR first_seen_at >= v_since)
        GROUP BY day
      ) d
    )
  )
  INTO v_result
  FROM emails
  WHERE (sent_at >= v_since OR first_seen_at >= v_since);

  RETURN v_result;
END;
$$;

ALTER FUNCTION "public"."get_resend_activity_stats"("p_window" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_resend_domain_breakdown"("p_window" "text" DEFAULT '30d'::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_since timestamptz;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_since := CASE p_window
    WHEN '24h' THEN now() - interval '24 hours'
    WHEN '7d'  THEN now() - interval '7 days'
    WHEN '30d' THEN now() - interval '30 days'
    ELSE 'epoch'::timestamptz
  END;

  RETURN (
    SELECT jsonb_agg(row_to_json(d) ORDER BY d.total DESC)
    FROM (
      SELECT
        split_part(lower(addr), '@', 2) AS domain,
        count(*)                                           AS total,
        count(*) FILTER (WHERE delivered_at IS NOT NULL)   AS delivered,
        count(*) FILTER (WHERE opened_at IS NOT NULL)      AS opened,
        count(*) FILTER (WHERE clicked_at IS NOT NULL)     AS clicked,
        count(*) FILTER (WHERE bounced_at IS NOT NULL)     AS bounced
      FROM emails, unnest(to_addresses) AS addr
      WHERE (sent_at >= v_since OR first_seen_at >= v_since)
        AND addr IS NOT NULL
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 25
    ) d
  );
END;
$$;

ALTER FUNCTION "public"."get_resend_domain_breakdown"("p_window" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_shot_data_quality"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
DECLARE
  v_role text;
  v_caller uuid;
  v_total bigint;
  v_missing_distance bigint;
  v_missing_lie bigint;
  v_missing_club bigint;
BEGIN
  IF auth.role() <> 'service_role' THEN
    v_caller := auth.uid();
    IF v_caller IS NULL THEN
      RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    SELECT role::text INTO v_role
    FROM public.users
    WHERE id = v_caller;

    IF v_role IS DISTINCT FROM 'admin' THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE distance_to_hole_before IS NULL),
    count(*) FILTER (WHERE lie_before IS NULL),
    count(*) FILTER (WHERE club_type IS NULL)
  INTO v_total, v_missing_distance, v_missing_lie, v_missing_club
  FROM golf_shots;

  RETURN jsonb_build_object(
    'total_shots',             COALESCE(v_total, 0),
    'missing_distance_before', COALESCE(v_missing_distance, 0),
    'missing_lie_before',      COALESCE(v_missing_lie, 0),
    'missing_club_type',       COALESCE(v_missing_club, 0)
  );
END;
$$;

ALTER FUNCTION "public"."get_shot_data_quality"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."get_shot_data_quality"() IS 'Admin-only shot telemetry data-quality counts: total shots plus rows missing distance_to_hole_before / lie_before / club_type. One scan of golf_shots via conditional aggregation; replaces four head-count queries that admin-data.ts used to issue per dashboard load. Service role bypasses the user-role gate.';

CREATE OR REPLACE FUNCTION "public"."get_team_health_dashboard"() RETURNS TABLE("team_id" "uuid", "team_name" "text", "org_name" "text", "member_count" integer, "active_7d" integer, "active_30d" integer, "rounds_30d" integer, "avg_rounds_per_player" numeric, "health_score" numeric, "health_tier" "text", "has_ai_philosophy" boolean)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    t.id,
    t.name,
    o.name,
    COUNT(DISTINCT tm.player_id)::INT,
    COUNT(DISTINCT CASE WHEN gr7.player_id IS NOT NULL THEN tm.player_id END)::INT,
    COUNT(DISTINCT CASE WHEN gr30.player_id IS NOT NULL THEN tm.player_id END)::INT,
    COUNT(DISTINCT gr30.id)::INT,
    CASE WHEN COUNT(DISTINCT tm.player_id) > 0
      THEN ROUND(COUNT(DISTINCT gr30.id)::NUMERIC / COUNT(DISTINCT tm.player_id), 1)
      ELSE 0 END,
    CASE WHEN COUNT(DISTINCT tm.player_id) > 0
      THEN ROUND(
        (COUNT(DISTINCT CASE WHEN gr7.player_id IS NOT NULL THEN tm.player_id END)::NUMERIC /
         NULLIF(COUNT(DISTINCT tm.player_id), 0) * 50) +
        (LEAST(COUNT(DISTINCT gr30.id)::NUMERIC / NULLIF(COUNT(DISTINCT tm.player_id), 0) / 4, 1) * 30) +
        (CASE WHEN bool_or(gcp.coach_id IS NOT NULL) THEN 20 ELSE 0 END)
      , 1)
      ELSE 0 END,
    CASE
      WHEN COUNT(DISTINCT CASE WHEN gr7.player_id IS NOT NULL THEN tm.player_id END)::NUMERIC /
           NULLIF(COUNT(DISTINCT tm.player_id), 0) >= 0.6 THEN 'thriving'
      WHEN COUNT(DISTINCT CASE WHEN gr7.player_id IS NOT NULL THEN tm.player_id END)::NUMERIC /
           NULLIF(COUNT(DISTINCT tm.player_id), 0) >= 0.3 THEN 'healthy'
      WHEN COUNT(DISTINCT CASE WHEN gr30.player_id IS NOT NULL THEN tm.player_id END) > 0 THEN 'at_risk'
      ELSE 'inactive'
    END,
    bool_or(gcp.coach_id IS NOT NULL)
  FROM golf_teams t
  LEFT JOIN organizations o ON o.id = t.organization_id
  LEFT JOIN golf_team_members tm ON tm.team_id = t.id AND tm.status = 'active'
  LEFT JOIN golf_rounds gr7 ON gr7.player_id = tm.player_id AND gr7.created_at >= now() - interval '7 days'
  LEFT JOIN golf_rounds gr30 ON gr30.player_id = tm.player_id AND gr30.created_at >= now() - interval '30 days'
  LEFT JOIN golf_coaches gc ON gc.organization_id = t.organization_id
  LEFT JOIN golf_coach_philosophy gcp ON gcp.coach_id = gc.id
  GROUP BY t.id, t.name, o.name;
END;
$$;

ALTER FUNCTION "public"."get_team_health_dashboard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_user_engagement_summary"("time_range_days" integer DEFAULT 30) RETURNS TABLE("user_id" "uuid", "email" "text", "role" "text", "rounds_in_period" integer, "reviews_in_period" integer, "messages_in_period" integer, "insights_acknowledged" integer, "events_attended" integer, "engagement_score" numeric, "lifecycle_stage" "text", "last_active_at" timestamp with time zone, "days_since_signup" integer)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  cutoff TIMESTAMPTZ := now() - (time_range_days || ' days')::interval;
BEGIN
  RETURN QUERY
  WITH user_activity AS (
    SELECT
      u.id AS uid,
      u.email AS uemail,
      u.role::text AS urole,
      u.created_at AS ucreated,
      u.last_seen AS ulast_seen,
      COALESCE(gp.id, gc.id) AS profile_id,
      COALESCE(gp.onboarding_completed, gc.onboarding_completed, false) AS onboarding_done
    FROM users u
    LEFT JOIN golf_players gp ON gp.user_id = u.id
    LEFT JOIN golf_coaches gc ON gc.user_id = u.id
  ),
  round_counts AS (
    SELECT gr.player_id, COUNT(*) AS cnt
    FROM golf_rounds gr
    WHERE gr.created_at >= cutoff
    GROUP BY gr.player_id
  ),
  review_counts AS (
    SELECT grr.player_id, COUNT(*) AS cnt
    FROM golf_round_reviews grr
    WHERE grr.created_at >= cutoff
    GROUP BY grr.player_id
  ),
  message_counts AS (
    SELECT gm.sender_id, COUNT(*) AS cnt
    FROM golf_messages gm
    WHERE gm.created_at >= cutoff
    GROUP BY gm.sender_id
  )
  SELECT
    ua.uid,
    ua.uemail,
    ua.urole,
    COALESCE(rc.cnt, 0)::INT,
    COALESCE(rv.cnt, 0)::INT,
    COALESCE(mc.cnt, 0)::INT,
    0::INT,
    0::INT,
    (COALESCE(rc.cnt, 0) * 3 + COALESCE(rv.cnt, 0) * 2 + COALESCE(mc.cnt, 0))::NUMERIC AS engagement_score,
    CASE
      WHEN ua.ucreated > now() - interval '7 days' AND NOT ua.onboarding_done THEN 'brand_new'
      WHEN NOT ua.onboarding_done THEN 'onboarding'
      WHEN COALESCE(rc.cnt, 0) = 0 AND ua.ulast_seen < now() - interval '30 days' THEN 'churned'
      WHEN COALESCE(rc.cnt, 0) = 0 AND ua.ulast_seen < now() - interval '14 days' THEN 'at_risk'
      WHEN COALESCE(rc.cnt, 0) >= 10 THEN 'power_user'
      WHEN COALESCE(rc.cnt, 0) >= 3 THEN 'engaged'
      WHEN COALESCE(rc.cnt, 0) >= 1 THEN 'active'
      ELSE 'dormant'
    END AS lifecycle_stage,
    ua.ulast_seen,
    EXTRACT(DAY FROM now() - ua.ucreated)::INT
  FROM user_activity ua
  LEFT JOIN golf_players gp2 ON gp2.user_id = ua.uid
  LEFT JOIN round_counts rc ON rc.player_id = gp2.id
  LEFT JOIN review_counts rv ON rv.player_id = gp2.id
  LEFT JOIN message_counts mc ON mc.sender_id = ua.uid;
END;
$$;

ALTER FUNCTION "public"."get_user_engagement_summary"("time_range_days" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_user_golf_organization_id"() RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  org_id uuid;
BEGIN
  SELECT gc.organization_id INTO org_id
  FROM golf_coaches gc
  WHERE gc.user_id = auth.uid()
  LIMIT 1;
  RETURN org_id;
END;
$$;

ALTER FUNCTION "public"."get_user_golf_organization_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_user_golf_team_ids"() RETURNS SETOF "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT gtm.team_id
  FROM golf_team_members gtm
  JOIN golf_players gp ON gp.id = gtm.player_id
  WHERE gp.user_id = auth.uid()
    AND gtm.status = 'active';
END;
$$;

ALTER FUNCTION "public"."get_user_golf_team_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_user_last_active"() RETURNS TABLE("user_id" "uuid", "last_active_at" timestamp with time zone)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT
    u.id AS user_id,
    GREATEST(
      -- Most recent session refresh (best indicator of app usage)
      (SELECT MAX(s.refreshed_at::timestamptz) FROM auth.sessions s WHERE s.user_id = u.id),
      -- Fallback to last sign-in
      u.last_sign_in_at
    ) AS last_active_at
  FROM auth.users u;
$$;

ALTER FUNCTION "public"."get_user_last_active"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."get_users_with_auth"() RETURNS json
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  result JSON;
BEGIN
  IF NOT (public.is_super_admin() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(json_agg(u), '[]'::json) INTO result
  FROM (
    SELECT
      pu.id,
      pu.email,
      pu.role,
      pu.created_at,
      pu.last_seen,
      au.last_sign_in_at,
      au.email_confirmed_at,
      au.created_at as auth_created_at
    FROM users pu
    LEFT JOIN auth.users au ON au.id = pu.id
    ORDER BY pu.created_at DESC
  ) u;

  RETURN result;
END;
$$;

ALTER FUNCTION "public"."get_users_with_auth"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_ai_consent_of"("p_user_ids" "uuid"[]) RETURNS TABLE("user_id" "uuid", "consent" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT u.id, u.raw_user_meta_data -> 'coachhelm_ai_consent'
  FROM auth.users AS u
  WHERE u.id = ANY (p_user_ids) AND u.deleted_at IS NULL
$$;

ALTER FUNCTION "public"."golf_ai_consent_of"("p_user_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    NOT EXISTS (
      SELECT 1 FROM public.golf_announcement_recipients r
      WHERE r.announcement_id = p_announcement_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.golf_announcement_recipients r
      JOIN public.golf_players p ON p.id = r.player_id
      WHERE r.announcement_id = p_announcement_id
        AND p.user_id = (SELECT auth.uid())
    );
$$;

ALTER FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_announcement_addressed_to_me"("p_announcement_id" "uuid") IS 'True when the announcement is all-team (no recipient rows) or addressed to the calling user. SECURITY DEFINER to break the golf_announcements <-> golf_announcement_recipients RLS cycle. Answers only about auth.uid().';

CREATE OR REPLACE FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_conversations c
    WHERE c.id = p_conversation_id AND c.created_by = auth.uid()
  );
$$;

ALTER FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_conversation_created_by_me"("p_conversation_id" "uuid") IS 'Did the CALLER create this conversation? Runs with definer rights because golf_conversations SELECT denies a brand-new row, which is exactly the moment DM creation needs this answer.';

CREATE OR REPLACE FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_conversation_participants p
    WHERE p.conversation_id = p_conversation_id
      AND p.user_id = (SELECT auth.uid())
  );
$$;

ALTER FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_conversation_has_me"("p_conversation_id" "uuid") IS 'Is the CALLER a participant in this conversation? SECURITY DEFINER so it is not subject to golf_conversation_participants SELECT, which would make any policy built on it circular. Reads auth.uid() internally, so it answers for the caller and cannot be aimed at another user.';

CREATE OR REPLACE FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
      from public.golf_conversation_participants p
     where p.conversation_id = p_conversation_id
       and p.user_id <> (select auth.uid())
  );
$$;

ALTER FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_conversation_has_other_participant"("p_conversation_id" "uuid") IS 'True when the conversation already holds a participant other than the current user. SECURITY DEFINER so the participant INSERT policy can ask about its own table without recursing. Reads only; grants no access.';

CREATE OR REPLACE FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_conversations c
    WHERE c.id = p_conversation_id
      AND c.team_id IS NOT NULL
      AND (public.is_golf_team_player(c.team_id) OR public.is_golf_team_coach(c.team_id))
  );
$$;

ALTER FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_conversation_on_my_team"("p_conversation_id" "uuid") IS 'Does the CALLER belong to the team that owns this conversation? SECURITY DEFINER on purpose: it must not be subject to golf_conversations SELECT, or the DM-creation bootstrap in src/app/actions/messages.ts breaks. Reads auth.uid() through is_golf_team_player/is_golf_team_coach, so it answers for the caller, not the owner.';

CREATE OR REPLACE FUNCTION "public"."golf_courses_set_normalized_name"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.normalized_name := golf_normalize_name(NEW.name);
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_courses_set_normalized_name"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_event_documents_assert_same_team"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  event_team uuid;
  doc_team uuid;
BEGIN
  SELECT team_id INTO event_team FROM public.golf_events WHERE id = NEW.event_id;
  SELECT team_id INTO doc_team   FROM public.golf_documents WHERE id = NEW.document_id;
  IF event_team IS NULL THEN
    RAISE EXCEPTION 'event_id % does not exist', NEW.event_id;
  END IF;
  IF doc_team IS NULL THEN
    RAISE EXCEPTION 'document_id % does not exist', NEW.document_id;
  END IF;
  IF event_team <> doc_team THEN
    RAISE EXCEPTION 'document % and event % belong to different teams', NEW.document_id, NEW.event_id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_event_documents_assert_same_team"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION public.golf_hole_gir(p_par integer, p_score integer, p_putts integer, p_shot_to_green integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  -- A green in regulation: on the putting surface in par minus 2 strokes or
  -- fewer (PGA Tour). From the shots when they record the hole, else from the
  -- scorecard's score minus putts; unknown (NULL) when neither can tell.
  SELECT CASE
    WHEN p_par IS NULL OR p_score IS NULL OR p_score <= 0 THEN NULL
    WHEN p_shot_to_green IS NOT NULL THEN p_shot_to_green <= p_par - 2
    WHEN p_putts IS NULL THEN NULL
    ELSE (p_score - p_putts) > 0 AND (p_score - p_putts) <= p_par - 2
  END;
$$;

ALTER FUNCTION "public"."golf_hole_gir"("p_par" integer, "p_score" integer, "p_putts" integer, "p_shot_to_green" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION public.golf_hole_shot_to_green(p_round_id uuid, p_hole_number integer, p_score integer)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  -- The stroke that first reached the green (or holed), counting penalty
  -- rows, but only when the hole's shot rows are the whole hole: numbered 1
  -- to the score with none missing. Otherwise NULL, and the rule falls back
  -- to score minus putts (a penalty stroke never logged as a shot, a hole
  -- logged in part).
  SELECT CASE
    WHEN count(*) = p_score AND min(s.shot_number) = 1 AND max(s.shot_number) = p_score
    THEN min(s.shot_number) FILTER (WHERE s.result IN ('green', 'hole'))
  END
  FROM public.golf_shots AS s
  WHERE s.round_id = p_round_id
    AND s.hole_number = p_hole_number;
$$;

ALTER FUNCTION "public"."golf_hole_shot_to_green"("p_round_id" "uuid", "p_hole_number" integer, "p_score" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_holes_recompute_round_totals_fn"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_round uuid;
BEGIN
  -- A round RPC is rewriting this round's holes and recomputes the totals
  -- once after its last hole write. Note that a hole changed and skip the
  -- per-row write. See 20261023152000_round_save_one_totals_write.sql.
  IF current_setting('helm.defer_round_totals', true) IN ('on', 'dirty') THEN
    PERFORM set_config('helm.defer_round_totals', 'dirty', true);
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_round := OLD.round_id;
  ELSE
    v_round := NEW.round_id;
  END IF;

  PERFORM public.recompute_golf_round_totals(v_round);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END
$$;

ALTER FUNCTION "public"."golf_holes_recompute_round_totals_fn"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION public.golf_holes_set_gir_fn() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  v_shot_to_green integer;
BEGIN
  -- One GIR rule (20261115230000): public.golf_hole_gir, from the hole's
  -- shots when they record the whole hole, else from score minus putts. The
  -- round totals (recompute_golf_round_totals) read the same function.
  IF NEW.par IS NOT NULL AND NEW.score IS NOT NULL THEN
    v_shot_to_green := public.golf_hole_shot_to_green(NEW.round_id, NEW.hole_number, NEW.score);
    NEW.gir := public.golf_hole_gir(NEW.par, NEW.score, NEW.putts, v_shot_to_green);
  END IF;
  -- An up-and-down is a missed green got down in two: never on a GIR hole.
  -- Only the shots clear one. Submit writes the holes before the shots, so
  -- while the card alone decides, a recorded up-and-down is kept: the shots
  -- that follow can still show a missed green (a putter from the fringe the
  -- card counted as a putt), and the shot trigger clears it if they show a GIR.
  IF NEW.gir IS TRUE AND v_shot_to_green IS NOT NULL THEN
    NEW.up_and_down := NULL;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION "public"."golf_holes_set_gir_fn"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_join_team_with_code"("p_code" "text") RETURNS TABLE("team_id" "uuid", "team_name" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid       uuid := (SELECT auth.uid());
  v_player_id uuid;
  v_team      record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT gp.id INTO v_player_id
  FROM public.golf_players gp WHERE gp.user_id = v_uid LIMIT 1;

  IF v_player_id IS NULL THEN
    RAISE EXCEPTION 'no golf player profile for this account' USING ERRCODE = '42501';
  END IF;

  SELECT t.id, t.name INTO v_team
  FROM public.golf_teams t
  WHERE t.join_code IS NOT NULL
    AND upper(t.join_code) = upper(btrim(coalesce(p_code, '')))
    AND btrim(coalesce(p_code, '')) <> ''
  LIMIT 1;

  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'invalid join code' USING ERRCODE = '22023';
  END IF;

  -- No status filter: ANY membership of a DIFFERENT team blocks the join.
  IF EXISTS (
    SELECT 1 FROM public.golf_team_members m
    WHERE m.player_id = v_player_id AND m.team_id <> v_team.id
  ) THEN
    RAISE EXCEPTION 'already on another team' USING ERRCODE = '23505';
  END IF;

  -- Re-joining the team you are already on stays a no-op success, which the
  -- invite flow relies on: it runs the join twice by design.
  INSERT INTO public.golf_team_members (player_id, team_id, status)
  VALUES (v_player_id, v_team.id, 'active')
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT v_team.id, v_team.name;
END;
$$;

ALTER FUNCTION "public"."golf_join_team_with_code"("p_code" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_join_team_with_code"("p_code" "text") IS 'Joins the caller''s golf player to the team matching the supplied code, verified server-side (#1257).';

CREATE OR REPLACE FUNCTION "public"."golf_message_responses_poll_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_row      public.golf_message_responses%ROWTYPE;
  v_kind     text;
  v_conv     uuid;
  v_payload  jsonb;
  v_deleted  boolean;
  v_closes   timestamptz;
  v_ids      text[];
  v_picked   text[];
  v_role     text := (SELECT auth.role());
BEGIN
  -- Support fixes (service_role) and the owner's own sessions (no JWT role) pass.
  IF v_role IS NULL OR v_role = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  -- Cascades from a deleted message or user pass.
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  -- A vote stays on its poll and with its voter. A move onto a conversation the caller is not in is refused as RLS
  -- would refuse it (42501); any other move off or onto a poll is P0001.
  IF TG_OP = 'UPDATE'
     AND (NEW.message_id IS DISTINCT FROM OLD.message_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.golf_messages m
      WHERE m.id IN (OLD.message_id, NEW.message_id) AND m.kind = 'poll'
    ) THEN
      RETURN NEW;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.golf_messages m
      WHERE m.id = NEW.message_id AND public.golf_conversation_has_me(m.conversation_id)
    ) THEN
      RAISE EXCEPTION 'Only people in this conversation can vote on its polls'
        USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'A vote stays on its poll'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_choice';
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_row := OLD;
  ELSE
    v_row := NEW;
  END IF;

  SELECT m.kind, m.conversation_id, m.payload, coalesce(m.is_deleted, false)
    INTO v_kind, v_conv, v_payload, v_deleted
  FROM public.golf_messages m
  WHERE m.id = v_row.message_id;

  -- Not a poll (or no such message: the foreign key refuses the write).
  IF v_kind IS DISTINCT FROM 'poll' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Only someone in the conversation may vote, change or take back a vote.
  IF NOT public.golf_conversation_has_me(v_conv) THEN
    RAISE EXCEPTION 'Only people in this conversation can vote on its polls'
      USING ERRCODE = '42501';
  END IF;

  IF v_deleted THEN
    RAISE EXCEPTION 'This poll was deleted'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_deleted';
  END IF;

  BEGIN
    v_closes := (v_payload->>'closes_at')::timestamptz;
  EXCEPTION WHEN others THEN
    v_closes := NULL;  -- the app reads a bad date as no end, so does this
  END;

  IF (v_payload->>'closed_at') IS NOT NULL
     OR (v_closes IS NOT NULL AND v_closes <= now()) THEN
    RAISE EXCEPTION 'This poll is closed'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_closed';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT coalesce(array_agg(o->>'id'), ARRAY[]::text[])
    INTO v_ids
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_payload->'options') = 'array'
         THEN v_payload->'options' ELSE '[]'::jsonb END
  ) AS o;

  v_picked := string_to_array(NEW.choice, ',');

  IF v_picked IS NULL
     OR cardinality(v_picked) = 0
     OR NOT (v_picked <@ v_ids)
     OR cardinality(v_picked) <> (SELECT count(DISTINCT x) FROM unnest(v_picked) AS x)
     OR (coalesce((v_payload->>'multi')::boolean, false) = false
         AND cardinality(v_picked) > 1) THEN
    RAISE EXCEPTION 'That choice is not on this poll'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_choice';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_message_responses_poll_guard"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_message_responses_poll_guard"() IS 'Clubhouse polls (P-2): a vote is refused when the caller is not in the poll''s conversation (42501), the poll is deleted, closed or ended, or the choice is not one the poll offers (P0001 with HINT golf_poll_deleted, golf_poll_closed, golf_poll_choice). SECURITY DEFINER so it reads the poll by primary key; checks only requests with a JWT role other than service_role. Held 20261025020100.';

CREATE OR REPLACE FUNCTION "public"."golf_messages_poll_freeze"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_opts jsonb;
  v_role text := (SELECT auth.role());
BEGIN
  -- Support fixes (service_role) and the owner's own sessions (no JWT role) pass.
  IF v_role IS NULL OR v_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.kind IS DISTINCT FROM 'poll' THEN
      RETURN NEW;
    END IF;
    v_opts := NEW.payload->'options';
    IF NEW.payload IS NULL
       OR (NEW.payload->>'v') IS DISTINCT FROM '1'
       OR char_length(coalesce(NEW.payload->>'question', '')) NOT BETWEEN 1 AND 140
       OR jsonb_typeof(v_opts) IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_opts) NOT BETWEEN 2 AND 6
       OR jsonb_typeof(NEW.payload->'multi') IS DISTINCT FROM 'boolean'
       OR (NEW.payload->>'closed_at') IS NOT NULL THEN
      RAISE EXCEPTION 'Not a poll this app can draw'
        USING ERRCODE = 'P0001', HINT = 'golf_poll_shape';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_opts) WITH ORDINALITY AS e(o, i)
      WHERE (e.o->>'id') IS DISTINCT FROM ('o' || e.i)
         OR char_length(coalesce(e.o->>'label', '')) NOT BETWEEN 1 AND 60
    ) THEN
      RAISE EXCEPTION 'Not a poll this app can draw'
        USING ERRCODE = 'P0001', HINT = 'golf_poll_shape';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF OLD.kind IS DISTINCT FROM 'poll' AND NEW.kind IS DISTINCT FROM 'poll' THEN
    RETURN NEW;
  END IF;
  IF OLD.kind IS DISTINCT FROM NEW.kind THEN
    RAISE EXCEPTION 'A message cannot become or stop being a poll'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_frozen';
  END IF;

  -- A deleted poll stays deleted, and stays as it was deleted.
  IF coalesce(OLD.is_deleted, false) THEN
    IF NOT coalesce(NEW.is_deleted, false)
       OR NEW.content IS DISTINCT FROM OLD.content
       OR NEW.payload IS DISTINCT FROM OLD.payload THEN
      RAISE EXCEPTION 'A deleted poll cannot be changed'
        USING ERRCODE = 'P0001', HINT = 'golf_poll_frozen';
    END IF;
    RETURN NEW;
  END IF;

  -- The app's soft delete: content kept or cleared, payload kept or cleared, nothing else of the poll.
  IF coalesce(NEW.is_deleted, false) THEN
    IF (NEW.content IS DISTINCT FROM OLD.content AND NEW.content IS DISTINCT FROM '')
       OR (NEW.payload IS DISTINCT FROM OLD.payload AND NEW.payload IS NOT NULL) THEN
      RAISE EXCEPTION 'A poll cannot be changed after it is sent'
        USING ERRCODE = 'P0001', HINT = 'golf_poll_frozen';
    END IF;
    RETURN NEW;
  END IF;

  -- An open poll: only closed_at may change, once, from null to a time.
  IF NEW.content IS DISTINCT FROM OLD.content
     OR (NEW.payload - 'closed_at') IS DISTINCT FROM (OLD.payload - 'closed_at')
     OR ((OLD.payload->>'closed_at') IS NOT NULL
         AND (NEW.payload->>'closed_at') IS DISTINCT FROM (OLD.payload->>'closed_at')) THEN
    RAISE EXCEPTION 'A poll cannot be changed after it is sent'
      USING ERRCODE = 'P0001', HINT = 'golf_poll_frozen';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_messages_poll_freeze"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_messages_poll_freeze"() IS 'Clubhouse polls (P-2): a poll is inserted only in payload v1 shape and never changes after it is sent, except closed_at set once and the app''s soft delete (content and payload kept or cleared). Refusals are P0001 with HINT golf_poll_shape or golf_poll_frozen. Checks only requests with a JWT role other than service_role. Held 20261025020200.';

CREATE OR REPLACE FUNCTION "public"."golf_my_join_requests"() RETURNS TABLE("id" "uuid", "status" "text", "message" "text", "created_at" timestamp with time zone, "team_id" "uuid", "team_name" "text", "organization_name" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT r.id,
         r.status,
         r.message,
         r.created_at,
         r.team_id,
         t.name,
         o.name
  FROM   public.golf_team_join_requests r
  JOIN   public.golf_players p ON p.id = r.player_id
  LEFT   JOIN public.golf_teams t ON t.id = r.team_id
  LEFT   JOIN public.organizations o ON o.id = t.organization_id
  WHERE  p.user_id = auth.uid()
    AND  r.status = 'pending'
  ORDER  BY r.created_at DESC;
$$;

ALTER FUNCTION "public"."golf_my_join_requests"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_my_join_requests"() IS 'The CALLER''s own pending golf join requests, with team and organization names resolved. Runs with definer rights because a pending requester is not yet a member and so cannot read golf_teams under RLS. Scoped internally by golf_players.user_id = auth.uid() — it cannot answer for anyone else.';

CREATE OR REPLACE FUNCTION "public"."golf_live_topic_allowed"("p_topic" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  m text[];
  v_team uuid;
BEGIN
  IF p_topic IS NULL THEN
    RETURN false;
  END IF;
  m := regexp_match(p_topic,
    '^golf-live:(coach|team):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$');
  IF m IS NULL THEN
    RETURN false;
  END IF;
  v_team := m[2]::uuid;
  IF m[1] = 'coach' THEN
    RETURN public.is_golf_team_coach(v_team);
  END IF;
  RETURN public.is_golf_team_player(v_team) AND NOT public.golf_live_viewer_on_course(v_team);
END $$;

ALTER FUNCTION "public"."golf_live_topic_allowed"("p_topic" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_live_viewer_on_course"("p_team" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.golf_round_live l
      JOIN public.golf_players gp ON gp.id = l.player_id
     WHERE gp.user_id = auth.uid()
       AND l.team_id = p_team
       AND l.phase IN ('on_course', 'finished')
       AND l.heard_at > now() - interval '4 hours'
  );
$$;

ALTER FUNCTION "public"."golf_live_viewer_on_course"("p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_normalize_name"("p" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT btrim(regexp_replace(
    regexp_replace(
      lower(btrim(coalesce(p, ''))),
      '(#|\mno\M\.?|\mnumber\M)', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  ))
$$;

ALTER FUNCTION "public"."golf_normalize_name"("p" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_normalize_name"("p" "text") IS 'Normalizes a course/tee name for dedup (lower, trim, drop No./No/#/Number tokens, collapse spaces). Anchored on word boundaries so it cannot strip "No" out of words like "Northwood". IMMUTABLE.';

CREATE OR REPLACE FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT p_org_id IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.golf_coaches c
      WHERE c.user_id = (SELECT auth.uid())
        AND c.organization_id = p_org_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.golf_team_members m
      JOIN public.golf_players p ON p.id = m.player_id
      JOIN public.golf_teams t ON t.id = m.team_id
      WHERE p.user_id = (SELECT auth.uid())
        AND t.organization_id = p_org_id
        AND m.status IS DISTINCT FROM 'removed'::public.team_member_status
    )
  );
$$;

ALTER FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_organization_is_current"("p_org_id" "uuid") IS 'True when the caller coaches in this organization, or has a membership in one of its teams that is not removed.';

CREATE OR REPLACE FUNCTION "public"."golf_player_anonymize_on_unlink"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    if old.user_id is not null and new.user_id is null then
        new.first_name := null;
        new.last_name := null;
        new.email := null;
        new.phone := null;
        new.avatar_url := null;
        new.hometown := null;
        new.state := null;
        new.high_school_name := null;
        new.graduation_year := null;
        new.gpa := null;
        new.handicap := null;
        new.handicap_index := null;
        new.anonymized_at := now();
    end if;
    return new;
end;
$$;

ALTER FUNCTION "public"."golf_player_anonymize_on_unlink"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_round_live_set_next_share"("p_share" "text", "p_remember" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_player uuid;
BEGIN
  IF p_share IS NULL OR p_share NOT IN ('off', 'coaches', 'team') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_share');
  END IF;
  SELECT gp.id INTO v_player FROM public.golf_players gp WHERE gp.user_id = auth.uid();
  IF v_player IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  INSERT INTO public.golf_round_live_prefs AS p (player_id, practice_share, next_share, next_share_at, updated_at)
  VALUES (v_player, CASE WHEN p_remember THEN p_share ELSE 'off' END, p_share, now(), now())
  ON CONFLICT (player_id) DO UPDATE SET
    next_share = excluded.next_share,
    next_share_at = excluded.next_share_at,
    practice_share = CASE WHEN p_remember THEN excluded.practice_share ELSE p.practice_share END,
    updated_at = now();

  RETURN jsonb_build_object('ok', true, 'share', p_share);
END $$;

ALTER FUNCTION "public"."golf_round_live_set_next_share"("p_share" "text", "p_remember" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_round_live_set_share"("p_round_id" "uuid", "p_share" "text", "p_remember" boolean DEFAULT true) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    SET "lock_timeout" TO '2s'
    AS $$
DECLARE
  r      public.golf_rounds%ROWTYPE;
  v_prev public.golf_round_live%ROWTYPE;
  v_new  public.golf_round_live%ROWTYPE;
  v_share text;
BEGIN
  IF p_share IS NULL OR p_share NOT IN ('off', 'coaches', 'team') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_share');
  END IF;

  BEGIN
    SELECT gr.* INTO r
      FROM public.golf_rounds gr
      JOIN public.golf_players gp ON gp.id = gr.player_id AND gp.user_id = auth.uid()
     WHERE gr.id = p_round_id
       FOR KEY SHARE OF gr;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_found');
    END IF;
    IF r.status IS DISTINCT FROM 'in_progress' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_in_progress');
    END IF;
    IF r.team_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'no_team');
    END IF;

    PERFORM helm_private.golf_round_live_refresh(p_round_id, false); -- creates the row if it is missing
    SELECT * INTO v_prev FROM public.golf_round_live WHERE round_id = p_round_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_live');
    END IF;

    v_share := helm_private.golf_round_live_floor(v_prev.round_type, p_share);

    IF v_share IS DISTINCT FROM v_prev.share THEN
      IF v_prev.share_changes >= 30 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'too_many_changes', 'share', v_prev.share);
      END IF;
      UPDATE public.golf_round_live
         SET share = v_share, share_changes = share_changes + 1,
             seq = nextval('public.golf_round_live_seq'), updated_at = now()
       WHERE round_id = p_round_id
       RETURNING * INTO v_new;
      PERFORM helm_private.golf_round_live_emit(v_new, v_prev.team_id, v_prev.share, '[]'::jsonb, false);
    ELSE
      v_new := v_prev;
    END IF;

    IF p_remember AND v_new.round_type = 'practice' THEN
      INSERT INTO public.golf_round_live_prefs AS p (player_id, practice_share, updated_at)
      VALUES (r.player_id, v_share, now())
      ON CONFLICT (player_id) DO UPDATE SET practice_share = excluded.practice_share, updated_at = now();
    END IF;

    RETURN jsonb_build_object('ok', true, 'share', v_new.share, 'seq', v_new.seq, 'clamped', v_share IS DISTINCT FROM p_share);
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('ok', false, 'error', 'busy');
  END;
END $$;

ALTER FUNCTION "public"."golf_round_live_set_share"("p_round_id" "uuid", "p_share" "text", "p_remember" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_round_canonical_total"("p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer) RETURNS integer
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
  -- Mirrors deriveRoundTotal (src/lib/golf/round-total.ts): the hole-summed
  -- front + back nine when both exist, else the stored total.
  SELECT CASE
    WHEN p_front_nine IS NOT NULL AND p_back_nine IS NOT NULL THEN p_front_nine + p_back_nine
    ELSE p_total_score
  END;
$$;

ALTER FUNCTION "public"."golf_round_canonical_total"("p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_round_canonical_total"("p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer) IS 'W13 / OD-01 (2026-09-24). Mirrors deriveRoundTotal in src/lib/golf/round-total.ts: front_nine + back_nine when both are set, else total_score.';

CREATE OR REPLACE FUNCTION "public"."golf_round_is_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
  -- Mirrors isCountableRound / roundExclusionReason in
  -- src/lib/golf/round-countable.ts, rule for rule:
  --   not_completed      status <> 'completed'
  --   unsupported_length holes (default 18) not 9 or 18
  --   holes_missing      9 per non-null nine <> holes
  --   implausible_score  canonical total null, or below
  --                      max(ceil(holes * 50 / 18), holes + max(putts, 0))
  --   implausible_sg     SG: Total above +15 (one-sided; a bad real round
  --                      has a large NEGATIVE SG)
  WITH x AS (
    SELECT
      COALESCE(p_holes_played, 18) AS holes,
      (CASE WHEN p_front_nine IS NOT NULL THEN 9 ELSE 0 END)
        + (CASE WHEN p_back_nine IS NOT NULL THEN 9 ELSE 0 END) AS recorded,
      CASE
        WHEN p_front_nine IS NOT NULL AND p_back_nine IS NOT NULL THEN p_front_nine + p_back_nine
        ELSE p_total_score
      END AS total
  )
  SELECT
    p_status IS NOT DISTINCT FROM 'completed'
    AND x.holes IN (9, 18)
    AND x.recorded = x.holes
    AND x.total IS NOT NULL
    AND x.total >= GREATEST(CEIL(x.holes * 50.0 / 18)::integer, x.holes + GREATEST(COALESCE(p_total_putts, 0), 0))
    -- NaN sorts above every number in Postgres; the TS rule ignores a
    -- non-finite SG, so NaN must not exclude the round here either.
    AND NOT COALESCE(p_strokes_gained_total > 15 AND p_strokes_gained_total <> 'NaN'::numeric, false)
  FROM x;
$$;

ALTER FUNCTION "public"."golf_round_is_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_round_is_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) IS 'W13 / OD-01 (2026-09-24). The DB copy of isCountableRound (src/lib/golf/round-countable.ts). Keep the two in step; supabase/tests/rls/golf_round_is_countable.sql pins the shared cases.';

CREATE OR REPLACE FUNCTION "public"."golf_round_is_score_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
  -- Q-128. Mirrors isScoreCountable / isTotalOnlyCountable in
  -- src/lib/golf/round-score-countable.ts: a round counts in a SCORE when it
  -- is hole-countable (golf_round_is_countable) OR is an 18-hole round
  -- posted as a total only. For the total-only case the holes check is the
  -- only rule waived; the others stay:
  --   not_completed      status <> 'completed'
  --   unsupported_length holes (default 18) not 18: a nine-hole total has no
  --                      holes to tell it from half of one
  --   total-only shape   no nine recorded, total_score set
  --   implausible_score  total below max(50, 18 + max(putts, 0))
  --   implausible_sg     SG: Total above +15 (one-sided; NaN is ignored)
  -- A test round is excluded by the is_test guard 20260928150000 adds, as
  -- for golf_round_is_countable (neither has an is_test input).
  SELECT
    public.golf_round_is_countable(
      p_status, p_holes_played, p_total_score, p_front_nine, p_back_nine,
      p_total_putts, p_strokes_gained_total
    )
    OR (
      p_status IS NOT DISTINCT FROM 'completed'
      AND p_front_nine IS NULL
      AND p_back_nine IS NULL
      AND p_total_score IS NOT NULL
      AND COALESCE(p_holes_played, 18) = 18
      AND p_total_score >= GREATEST(
        50, 18 + GREATEST(COALESCE(p_total_putts, 0), 0)
      )
      AND NOT COALESCE(
        p_strokes_gained_total > 15
        AND p_strokes_gained_total <> 'NaN'::numeric,
        false
      )
    );
$$;

ALTER FUNCTION "public"."golf_round_is_score_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_round_is_score_countable"("p_status" "text", "p_holes_played" integer, "p_total_score" integer, "p_front_nine" integer, "p_back_nine" integer, "p_total_putts" integer, "p_strokes_gained_total" numeric) IS 'Q-128 (2026-10-01). The DB copy of isScoreCountable (src/lib/golf/round-score-countable.ts): golf_round_is_countable, or an 18-hole round posted as a total only (completed, plausible total, SG not above +15). Used by the SCORE figures; hole figures keep golf_round_is_countable. Keep the two in step; supabase/tests/rls/golf_round_is_countable.sql pins the shared cases.';

CREATE OR REPLACE FUNCTION "public"."golf_qualifier_board_rounds"("p_qualifier_ids" "uuid"[])
RETURNS TABLE (
  id uuid,
  qualifier_id uuid,
  player_id uuid,
  qualifier_round_number integer,
  total_score integer,
  score_to_par integer,
  round_date date,
  course_name text,
  holes_played integer,
  status text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF p_qualifier_ids IS NULL OR cardinality(p_qualifier_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(p_qualifier_ids) > 200 THEN
    RAISE EXCEPTION 'golf_qualifier_board_rounds: at most 200 qualifier ids per call'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT gr.id, gr.qualifier_id, gr.player_id, gr.qualifier_round_number,
         gr.total_score, gr.score_to_par, gr.round_date, gr.course_name,
         gr.holes_played, gr.status, gr.created_at
  FROM public.golf_rounds AS gr
  WHERE gr.qualifier_id = ANY (p_qualifier_ids)
    AND gr.status = 'completed'
    AND gr.is_test = false
    AND (
      gr.player_id IN (
        SELECT gp.id
        FROM public.golf_players AS gp
        WHERE gp.user_id = (SELECT auth.uid())
      )
      OR gr.team_id IN (
        SELECT gtm.team_id
        FROM public.golf_team_members AS gtm
        JOIN public.golf_players AS gp ON gp.id = gtm.player_id
        WHERE gp.user_id = (SELECT auth.uid())
          AND gtm.status = 'active'::public.team_member_status
      )
    );
END
$$;

ALTER FUNCTION "public"."golf_qualifier_board_rounds"("p_qualifier_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_qualifier_board_rounds"("p_qualifier_ids" "uuid"[]) IS 'Qualifiers board: completed, non-test rounds of the given qualifiers (at most 200 ids), score and place columns only (no notes, AI recap, strokes gained or holes). Rows: the caller''s own rounds and rounds on a team they are an active member of. Owner decision Q6 (2026-12-02): teammates see score and rank only. Coaches read golf_rounds directly.';

CREATE OR REPLACE FUNCTION "public"."golf_qualifier_selection_reasons"("p_qualifier_id" "uuid") RETURNS TABLE("player_id" "uuid", "coach_reasoning" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT s.player_id, s.coach_reasoning
  FROM public.golf_qualifier_selections s
  JOIN public.golf_qualifiers q ON q.id = s.qualifier_id
  WHERE s.qualifier_id = p_qualifier_id
    AND public.is_team_coach(q.team_id);
$$;

ALTER FUNCTION "public"."golf_qualifier_selection_reasons"("p_qualifier_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_qualifier_selection_reasons"("p_qualifier_id" "uuid") IS 'D-35: a qualifier''s coach''s-pick reasons, for a coach of its team only (is_team_coach). Players get no rows. Signed-in users cannot select golf_qualifier_selections.coach_reasoning directly.';

CREATE OR REPLACE FUNCTION "public"."golf_qualifier_corrected_scores"(
    p_qualifier_ids uuid[]
)
RETURNS TABLE (
    qualifier_id uuid,
    player_id uuid,
    round_number integer,
    total_score integer,
    score_to_par integer,
    corrected_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF p_qualifier_ids IS NULL OR pg_catalog.cardinality(p_qualifier_ids) = 0 THEN
    RETURN;
  END IF;
  IF pg_catalog.cardinality(p_qualifier_ids) > 50 THEN
    RAISE EXCEPTION 'golf_qualifier_corrected_scores: at most 50 qualifier ids per call'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT DISTINCT ON (c.qualifier_id, c.player_id, c.round_number)
    c.qualifier_id, c.player_id, c.round_number, c.total_score, c.score_to_par, c.corrected_at
  FROM public.golf_qualifier_score_corrections c
  JOIN public.golf_qualifiers q ON q.id = c.qualifier_id AND q.team_id = c.team_id
  WHERE c.qualifier_id = ANY (p_qualifier_ids)
    AND (public.is_golf_team_coach(q.team_id) OR public.is_golf_team_player(q.team_id))
  ORDER BY c.qualifier_id, c.player_id, c.round_number, c.corrected_at DESC, c.id DESC;
END;
$$;

ALTER FUNCTION "public"."golf_qualifier_corrected_scores"("p_qualifier_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_set_qualifier_entry_status"(
    p_qualifier_id uuid, p_player_id uuid, p_status text, p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_team uuid;
  v_state text;
  v_reason text := pg_catalog.btrim(coalesce(p_reason, ''));
BEGIN
  SELECT q.team_id, q.selection_state INTO v_team, v_state FROM public.golf_qualifiers q WHERE q.id = p_qualifier_id FOR UPDATE;
  IF v_team IS NULL THEN
    RAISE EXCEPTION 'That qualifier wasn''t found.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'Only a coach of this team can change an entry.' USING ERRCODE = '42501';
  END IF;
  IF v_state = 'selected' THEN
    RAISE EXCEPTION 'The squad is confirmed. Reopen the squad first.' USING ERRCODE = '55000';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('entered', 'withdrawn', 'disqualified') THEN
    RAISE EXCEPTION 'Unknown entry status.' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.golf_qualifier_entries e WHERE e.qualifier_id = p_qualifier_id AND e.player_id = p_player_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That player is not entered in this qualifier.' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'entered' THEN
    UPDATE public.golf_qualifier_entries SET status = 'entered'
      WHERE qualifier_id = p_qualifier_id AND player_id = p_player_id AND status IN ('withdrawn', 'disqualified');
    DELETE FROM public.golf_qualifier_entry_reasons WHERE qualifier_id = p_qualifier_id AND player_id = p_player_id;
    RETURN;
  END IF;

  IF pg_catalog.char_length(v_reason) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Give a reason (up to 300 characters).' USING ERRCODE = '22023';
  END IF;
  -- A coach's pick is the coach's to take back first (Remove). A place on
  -- score (top_score) is the board's: one left from a confirm the coach
  -- reopened (the rows stay) or a tie place goes with the WD/DQ, here in the
  -- same transaction; the next confirm writes the places from the board.
  IF EXISTS (
    SELECT 1 FROM public.golf_qualifier_selections s
    WHERE s.qualifier_id = p_qualifier_id AND s.player_id = p_player_id
      AND s.selection_type = 'coach_pick'
  ) THEN
    RAISE EXCEPTION 'Take their place on the squad away first.' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.golf_qualifier_selections s
    WHERE s.qualifier_id = p_qualifier_id AND s.player_id = p_player_id
      AND s.selection_type = 'top_score';
  UPDATE public.golf_qualifier_entries SET status = p_status WHERE qualifier_id = p_qualifier_id AND player_id = p_player_id;
  INSERT INTO public.golf_qualifier_entry_reasons (qualifier_id, player_id, team_id, status, reason, set_by, set_at)
    VALUES (p_qualifier_id, p_player_id, v_team, p_status, v_reason, auth.uid(), pg_catalog.now())
    ON CONFLICT (qualifier_id, player_id) DO UPDATE
      SET status = excluded.status, reason = excluded.reason, set_by = excluded.set_by, set_at = excluded.set_at;
END;
$$;

ALTER FUNCTION "public"."golf_set_qualifier_entry_status"("p_qualifier_id" "uuid", "p_player_id" "uuid", "p_status" "text", "p_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_qualifier_entrant_names"(
    p_qualifier_ids uuid[]
)
RETURNS TABLE (
    qualifier_id uuid,
    player_id uuid,
    first_name text,
    last_name text,
    on_team boolean,
    member_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF p_qualifier_ids IS NULL OR pg_catalog.cardinality(p_qualifier_ids) = 0 THEN
    RETURN;
  END IF;
  IF pg_catalog.cardinality(p_qualifier_ids) > 50 THEN
    RAISE EXCEPTION 'golf_qualifier_entrant_names: at most 50 qualifier ids per call'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT
    e.qualifier_id,
    e.player_id,
    CASE WHEN public.is_golf_team_coach(q.team_id) THEN p.first_name END,
    CASE WHEN public.is_golf_team_coach(q.team_id) THEN p.last_name END,
    EXISTS (
      SELECT 1 FROM public.golf_team_members m
      WHERE m.team_id = q.team_id AND m.player_id = e.player_id
        AND m.status = 'active'::public.team_member_status
    ),
    (
      SELECT m.status::text FROM public.golf_team_members m
      WHERE m.team_id = q.team_id AND m.player_id = e.player_id
      ORDER BY (m.status = 'active'::public.team_member_status) DESC,
        (m.status = 'removed'::public.team_member_status) ASC
      LIMIT 1
    )
  FROM public.golf_qualifier_entries e
  JOIN public.golf_qualifiers q ON q.id = e.qualifier_id
  JOIN public.golf_players p ON p.id = e.player_id
  WHERE e.qualifier_id = ANY (p_qualifier_ids)
    AND (public.is_golf_team_coach(q.team_id) OR public.is_golf_team_player(q.team_id));
END;
$$;

ALTER FUNCTION "public"."golf_qualifier_entrant_names"("p_qualifier_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_readable_round_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  SELECT gr.id
  FROM public.golf_rounds gr
  WHERE gr.player_id IN (
          SELECT gp.id
          FROM public.golf_players gp
          WHERE gp.user_id = (SELECT auth.uid())
        )
     OR gr.team_id IN (
          SELECT gtcs.team_id
          FROM public.golf_team_coach_staff gtcs
          JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
          WHERE gc.user_id = (SELECT auth.uid())
        )
     OR (gr.team_id IS NULL
         AND gr.player_id IN (
          SELECT gtm.player_id
          FROM public.golf_team_members gtm
          JOIN public.golf_team_coach_staff gtcs ON gtcs.team_id = gtm.team_id
          JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
          WHERE gc.user_id = (SELECT auth.uid())
            AND gtm.status IN ('active'::public.team_member_status,
                               'inactive'::public.team_member_status)
        ));
$$;

ALTER FUNCTION "public"."golf_readable_round_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_shot_detail_round_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT gr.id
    FROM public.golf_rounds gr
    WHERE gr.id IN (SELECT public.golf_readable_round_ids())
      AND (
        gr.player_id IN (
          SELECT gp.id
          FROM public.golf_players gp
          WHERE gp.user_id = (SELECT auth.uid())
        )
        OR gr.player_id IN (
          SELECT gtm.player_id
          FROM public.golf_team_members gtm
          JOIN public.golf_teams gt ON gt.id = gtm.team_id
          JOIN public.golf_coaches gc
            ON gc.organization_id = gt.organization_id
          WHERE gc.user_id = (SELECT auth.uid())
        )
      );
$$;

ALTER FUNCTION "public"."golf_shot_detail_round_ids"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION public.golf_shots_refresh_hole_gir_fn() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
  v_round uuid;
  v_hole integer;
BEGIN
  FOR v_round, v_hole IN
    SELECT DISTINCT t.round_id, t.hole_number
    FROM (VALUES
      (CASE WHEN TG_OP <> 'DELETE' THEN NEW.round_id END, CASE WHEN TG_OP <> 'DELETE' THEN NEW.hole_number END),
      (CASE WHEN TG_OP <> 'INSERT' THEN OLD.round_id END, CASE WHEN TG_OP <> 'INSERT' THEN OLD.hole_number END)
    ) AS t (round_id, hole_number)
    WHERE t.round_id IS NOT NULL AND t.hole_number IS NOT NULL
  LOOP
    -- The hole's own trigger recomputes the flag on this write and clears
    -- an up-and-down the shots show to be on a green in regulation.
    UPDATE public.golf_holes AS gh
    SET gir = g.gir
    FROM (
      SELECT h.id, s.shot_to_green, public.golf_hole_gir(
        h.par, h.score, h.putts, s.shot_to_green
      ) AS gir
      FROM public.golf_holes AS h
      CROSS JOIN LATERAL (
        SELECT public.golf_hole_shot_to_green(h.round_id, h.hole_number, h.score) AS shot_to_green
      ) AS s
      WHERE h.round_id = v_round AND h.hole_number = v_hole AND h.score IS NOT NULL
    ) AS g
    WHERE gh.id = g.id
      AND (
        gh.gir IS DISTINCT FROM g.gir
        OR (g.gir IS TRUE AND g.shot_to_green IS NOT NULL AND gh.up_and_down IS NOT NULL)
      );
  END LOOP;
  RETURN NULL;
END
$$;

ALTER FUNCTION "public"."golf_shots_refresh_hole_gir_fn"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_shot_detail_round_ids"() IS 'Readable rounds whose shot details I may read on the coach/owner side (conjunct B of can_read_golf_shot_detail). Used once per statement by the putt_details and approach_miss_details SELECT policies.';

CREATE OR REPLACE FUNCTION "public"."golf_recruit_documents_assert_same_team"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_recruit_team uuid;
begin
  select team_id into v_recruit_team from public.golf_recruits where id = new.recruit_id;
  if v_recruit_team is null then
    raise exception 'Recruit % not found', new.recruit_id;
  end if;
  if new.team_id is distinct from v_recruit_team then
    raise exception 'Document team_id (%) must match recruit team_id (%)', new.team_id, v_recruit_team;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."golf_recruit_documents_assert_same_team"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_recruit_documents_touch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;

ALTER FUNCTION "public"."golf_recruit_documents_touch_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_skip_repeated_correction"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- One at a time for this player's round, until the transaction ends. The
  -- read below is its own statement, so it sees what the wait let through.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'golf_qualifier_score_corrections:' || NEW.qualifier_id::text || ':'
      || NEW.player_id::text || ':' || NEW.round_number::text,
    0
  ));
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT c.total_score, c.score_to_par, c.note, c.corrected_by
      FROM public.golf_qualifier_score_corrections AS c
      WHERE c.qualifier_id = NEW.qualifier_id
        AND c.player_id = NEW.player_id
        AND c.round_number = NEW.round_number
      ORDER BY c.corrected_at DESC, c.id DESC
      LIMIT 1
    ) AS latest
    WHERE latest.total_score = NEW.total_score
      AND latest.score_to_par = NEW.score_to_par
      AND latest.note = NEW.note
      AND latest.corrected_by = NEW.corrected_by
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_skip_repeated_correction"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_skip_repeated_correction"() IS 'Before a qualifier score correction is stored: one that equals the latest for that player and round (strokes, to par, note, coach) is skipped, not stored twice. Going back to an earlier score is stored.';

CREATE OR REPLACE FUNCTION "public"."golf_teammate_round_totals"("p_round_ids" "uuid"[])
RETURNS TABLE (
    id uuid,
    player_id uuid,
    status text,
    total_score integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_teams uuid[];
BEGIN
  IF p_round_ids IS NULL OR cardinality(p_round_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(p_round_ids) > 200 THEN
    RAISE EXCEPTION 'golf_teammate_round_totals: at most 200 round ids per call'
      USING ERRCODE = '22023';
  END IF;

  -- The teams the caller is an active player of.
  v_teams := ARRAY(
    SELECT gtm.team_id
    FROM public.golf_team_members AS gtm
    JOIN public.golf_players AS gp ON gp.id = gtm.player_id
    WHERE gp.user_id = (SELECT auth.uid())
      AND gtm.status = 'active'::public.team_member_status
  );

  RETURN QUERY
  SELECT
    gr.id,
    gr.player_id,
    CASE WHEN card.total IS NULL THEN gr.status ELSE 'completed' END,
    coalesce(card.total, gr.total_score)
  FROM public.golf_rounds AS gr
  LEFT JOIN LATERAL (
    -- A card not submitted, with every hole scored, in a final round.
    SELECT sum(h.score)::integer AS total
    FROM public.golf_tournament_player_rounds AS pr
    JOIN public.golf_tournament_rounds AS tr
      ON tr.round_event_id = pr.round_event_id
    JOIN public.golf_tournaments AS t ON t.id = tr.tournament_id
    JOIN public.golf_holes AS h ON h.round_id = pr.round_id
    WHERE gr.status IS DISTINCT FROM 'completed'
      AND pr.round_id = gr.id
      AND pr.player_id = gr.player_id
      AND pr.team_id = ANY (v_teams)
      AND tr.status = 'final'
      AND h.score IS NOT NULL
    GROUP BY t.id, t.holes_per_round
    HAVING count(*) = t.holes_per_round
      AND count(*) >= coalesce(gr.holes_played, 18)
  ) AS card ON true
  WHERE gr.id = ANY (p_round_ids)
    AND (
      gr.player_id IN (
        SELECT gp.id
        FROM public.golf_players AS gp
        WHERE gp.user_id = (SELECT auth.uid())
      )
      OR gr.team_id = ANY (v_teams)
    );
END
$$;

ALTER FUNCTION "public"."golf_teammate_round_totals"("p_round_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_teammate_round_totals"("p_round_ids" "uuid"[]) IS 'Id, player, status and total of the given rounds (at most 200 ids): the caller''s own and those on a team they are an active member of. No other column. A tournament card with every hole scored but not submitted reads as completed, with the sum of its holes, once its tournament round is final. Owner decision Q6 (2026-12-02): teammates see score and rank only.';

CREATE OR REPLACE FUNCTION "public"."golf_team_by_join_code"("p_code" "text") RETURNS TABLE("id" "uuid", "name" "text", "season" "text", "organization_id" "uuid", "organization_name" "text", "organization_city" "text", "organization_state" "text", "organization_logo_url" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT t.id, t.name, t.season, t.organization_id,
         o.name, o.location_city, o.location_state, o.logo_url
  FROM public.golf_teams t
  LEFT JOIN public.organizations o ON o.id = t.organization_id
  WHERE t.join_code IS NOT NULL
    AND upper(t.join_code) = upper(btrim(coalesce(p_code, '')))
    AND btrim(coalesce(p_code, '')) <> ''
  LIMIT 1;
$$;

ALTER FUNCTION "public"."golf_team_by_join_code"("p_code" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_team_by_join_code"("p_code" "text") IS 'Resolves exactly the team matching a supplied join code for /golf/join/[code]. Returns no join_code. Replaces the USING (join_code IS NOT NULL) policy (#1257).';

CREATE OR REPLACE FUNCTION "public"."golf_user_on_conversation_team"("p_conversation_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
      from public.golf_conversations c
     where c.id = p_conversation_id
       and c.team_id is not null
       and (
         exists (
           select 1
             from public.golf_team_members gtm
             join public.golf_players gp on gp.id = gtm.player_id
            where gtm.team_id = c.team_id
              and gp.user_id = p_user_id
              and gtm.status = 'active'
         )
         or exists (
           select 1
             from public.golf_team_coach_staff gtcs
             join public.golf_coaches gc on gc.id = gtcs.coach_id
            where gtcs.team_id = c.team_id
              and gc.user_id = p_user_id
         )
       )
  );
$$;

ALTER FUNCTION "public"."golf_user_on_conversation_team"("p_conversation_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_user_on_conversation_team"("p_conversation_id" "uuid", "p_user_id" "uuid") IS 'Is the NAMED user (p_user_id, not the caller) an active player or a coach on the team that owns this conversation? SECURITY DEFINER so the participant INSERT policy can ask about a user whose roster rows the caller may not be able to read. Reads only; grants no access.';


CREATE OR REPLACE FUNCTION "public"."guard_baseball_team_organization_id"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'A team cannot be moved to another program'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."guard_baseball_team_organization_id"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."guard_baseball_team_organization_id"() IS 'S1 (2026-10-16): a baseball team cannot be moved to another organization from the client.';

CREATE OR REPLACE FUNCTION "public"."guard_coach_organization_id"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;
  IF public.coach_organization_is_claimable(NEW.organization_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A coach joins an existing program by invitation'
    USING ERRCODE = '42501';
END;
$$;

ALTER FUNCTION "public"."guard_coach_organization_id"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."guard_coach_organization_id"() IS 'S1 (2026-10-16): a direct client write may set a coach''s organization_id only to null, leave it unchanged, or point it at a program the caller is creating now (coach_organization_is_claimable). Invoker rights, so current_user is the function owner inside SECURITY DEFINER functions and server code with the service role is not checked.';

CREATE OR REPLACE FUNCTION "public"."guard_lifting_coach_self_update"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'A Lift Lab coach joins an organization by invitation'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Only the program can reactivate a coach'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."guard_lifting_coach_self_update"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."guard_lifting_coach_self_update"() IS 'S1 (2026-10-16): from the client a Lift Lab coach cannot move their row to another organization or set it back to active; invite acceptance (definer) and server code are not checked.';

CREATE OR REPLACE FUNCTION "public"."guard_users_role_self_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- A person's own row starts as a player. The server makes a coach.
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() = NEW.id
      AND NEW.role IS DISTINCT FROM 'player'::user_role
    THEN
      RAISE EXCEPTION 'role cannot be self-escalated to %', NEW.role;
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.id
    AND NEW.role IS DISTINCT FROM OLD.role
  THEN
    IF NEW.role IS DISTINCT FROM 'player'::user_role THEN
      RAISE EXCEPTION 'role cannot be self-escalated to %', NEW.role;
    END IF;

    IF OLD.role = 'admin'::user_role AND public.is_super_admin() THEN
      RAISE EXCEPTION 'role cannot be self-demoted away from admin for an allowlisted super admin';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."guard_users_role_self_change"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  wants_coach boolean;
  user_email TEXT;
  user_sport TEXT;
  meta_first_name TEXT;
  meta_last_name TEXT;
BEGIN
  user_email := NEW.email;

  -- The role sent with a sign-up is a wish. Every account starts as a player,
  -- and only the server makes one a coach (src/lib/auth/grant-coach-role.ts).
  -- The wish still decides whether a baseball player card is started.
  wants_coach := COALESCE(NEW.raw_user_meta_data->>'role', '') = 'coach';

  user_sport := NEW.raw_user_meta_data->>'sport';
  meta_first_name := COALESCE(NEW.raw_user_meta_data->>'first_name', '');
  meta_last_name := COALESCE(NEW.raw_user_meta_data->>'last_name', '');

  INSERT INTO public.users (
    id,
    email,
    role,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    user_email,
    'player'::user_role,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  IF user_sport = 'baseball' AND NOT wants_coach THEN
    BEGIN
      INSERT INTO public.baseball_players (
        user_id,
        player_type,
        first_name,
        last_name,
        email,
        recruiting_activated,
        onboarding_completed,
        profile_completion_percent
      ) VALUES (
        NEW.id,
        'high_school'::public.baseball_player_type,
        NULLIF(meta_first_name, ''),
        NULLIF(meta_last_name, ''),
        user_email,
        false,
        false,
        0
      )
      ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'handle_new_user: baseball_players seed failed for %: %', NEW.id, SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."has_any_baseball_team_membership"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.baseball_team_members btm
    JOIN public.baseball_players bp ON bp.id = btm.player_id
    WHERE btm.team_id = p_team_id
      AND bp.user_id = auth.uid()
  );
$$;

ALTER FUNCTION "public"."has_any_baseball_team_membership"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."has_baseball_staff_capability"("p_team_id" "uuid", "p_capability" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.baseball_team_coach_staff%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.baseball_team_coach_staff s
  WHERE s.team_id = p_team_id
    AND s.coach_id = (
      SELECT id FROM public.baseball_coaches WHERE user_id = auth.uid() LIMIT 1
    )
    AND COALESCE(s.status, 'active') = 'active'
  LIMIT 1;

  IF NOT FOUND THEN RETURN false; END IF;
  IF COALESCE(v_row.is_head_coach, false) THEN RETURN true; END IF;

  RETURN CASE p_capability
    WHEN 'can_manage_roster'       THEN COALESCE(v_row.can_manage_roster,       false)
    WHEN 'can_manage_practice'     THEN COALESCE(v_row.can_manage_practice,     false)
    WHEN 'can_manage_lifting'      THEN COALESCE(v_row.can_manage_lifting,      false)
    WHEN 'can_view_academics'      THEN COALESCE(v_row.can_view_academics,      false)
    WHEN 'can_manage_imports'      THEN COALESCE(v_row.can_manage_imports,      false)
    WHEN 'can_manage_stats'        THEN COALESCE(v_row.can_manage_stats,        false)
    WHEN 'can_invite_staff'        THEN COALESCE(v_row.can_invite_staff,        false)
    WHEN 'can_manage_settings'     THEN COALESCE(v_row.can_manage_settings,     false)
    WHEN 'can_view_medical'        THEN COALESCE(v_row.can_view_medical,        false)
    WHEN 'can_message_team'        THEN COALESCE(v_row.can_message_team,        false)
    WHEN 'can_manage_calendar'     THEN COALESCE(v_row.can_manage_calendar,     false)
    WHEN 'can_manage_lineups'      THEN COALESCE(v_row.can_manage_lineups,      false)
    WHEN 'can_view_readiness'      THEN COALESCE(v_row.can_view_readiness,      false)
    WHEN 'can_modify_availability' THEN COALESCE(v_row.can_modify_availability, false)
    WHEN 'can_view_private_notes'  THEN COALESCE(v_row.can_view_private_notes,  false)
    WHEN 'can_message_players'     THEN COALESCE(v_row.can_message_players,     false)
    WHEN 'can_export_reports'      THEN COALESCE(v_row.can_export_reports,      false)
    ELSE false
  END;
END;
$$;

ALTER FUNCTION "public"."has_baseball_staff_capability"("p_team_id" "uuid", "p_capability" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."heartbeat"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE users SET last_seen = NOW() WHERE id = auth.uid();
END;
$$;

ALTER FUNCTION "public"."heartbeat"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_db_health_snapshot"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_current jsonb;
  v_previous jsonb;
begin
  select jsonb_build_object(
    'sampled_at', clock_timestamp(),
    'stats_reset_at', d.stats_reset,
    'connections_total', (
      select count(*) from pg_stat_activity where datname = current_database()
    ),
    'connections_active', (
      select count(*) from pg_stat_activity
      where datname = current_database() and state = 'active' and pid <> pg_backend_pid()
    ),
    'connections_idle_in_tx', (
      select count(*) from pg_stat_activity
      where datname = current_database() and state = 'idle in transaction'
    ),
    'connections_waiting_lock', (
      select count(*) from pg_locks l
      join pg_stat_activity a on a.pid = l.pid
      where not l.granted and a.datname = current_database()
    ),
    'longest_active_ms', (
      select coalesce(max(extract(epoch from (clock_timestamp() - query_start)) * 1000)::integer, 0)
      from pg_stat_activity
      where datname = current_database() and state = 'active' and pid <> pg_backend_pid()
    ),
    'longest_idle_in_tx_ms', (
      select coalesce(max(extract(epoch from (clock_timestamp() - state_change)) * 1000)::integer, 0)
      from pg_stat_activity
      where datname = current_database() and state = 'idle in transaction'
    ),
    'longest_lock_wait_ms', (
      select coalesce(max(extract(epoch from (clock_timestamp() - a.query_start)) * 1000)::integer, 0)
      from pg_locks l
      join pg_stat_activity a on a.pid = l.pid
      where not l.granted and a.datname = current_database()
    ),
    'xact_commit', d.xact_commit,
    'xact_rollback', d.xact_rollback,
    'deadlocks', d.deadlocks,
    'conflicts', d.conflicts,
    'tup_returned', d.tup_returned,
    'tup_fetched', d.tup_fetched,
    'tup_inserted', d.tup_inserted,
    'tup_updated', d.tup_updated,
    'tup_deleted', d.tup_deleted,
    'temp_files', d.temp_files,
    'temp_bytes', d.temp_bytes,
    'blks_read', d.blks_read,
    'blks_hit', d.blks_hit,
    'db_size_bytes', pg_database_size(current_database()),
    'max_connections', (select setting::integer from pg_settings where name = 'max_connections')
  )
  into v_current
  from pg_stat_database d
  where d.datname = current_database();

  select to_jsonb(s) into v_previous
  from (
    select sampled_at, stats_reset_at, xact_commit, xact_rollback, deadlocks,
      conflicts, tup_returned, tup_fetched, tup_inserted, tup_updated,
      tup_deleted, temp_files, temp_bytes, blks_read, blks_hit
    from helm_debug.db_health_samples
    order by sampled_at desc
    limit 1
  ) s;

  return jsonb_build_object('current', v_current, 'previous', v_previous);
end;
$$;

ALTER FUNCTION "public"."helm_debug_db_health_snapshot"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_db_lock_snapshot"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(t), '[]'::jsonb) into v_rows
  from (
    select
      a.pid,
      case
        when a.usename in ('anon', 'authenticated', 'authenticator') then 'app'
        when a.usename = 'service_role' then 'service'
        else 'other'
      end as role_class,
      a.state,
      case
        when a.state = 'idle in transaction' then
          coalesce((extract(epoch from (clock_timestamp() - a.state_change)) * 1000)::integer, 0)
        else
          coalesce((extract(epoch from (clock_timestamp() - a.query_start)) * 1000)::integer, 0)
      end as duration_ms,
      a.wait_event_type,
      coalesce(array_length(pg_blocking_pids(a.pid), 1), 0) as blocked_pid_count,
      (coalesce(array_length(pg_blocking_pids(a.pid), 1), 0) > 0) as is_waiting_on_lock,
      case
        when a.query is null or a.query = '' then 'idle'
        when left(a.query, 200) = '<insufficient privilege>' then 'unknown_privilege'
        else trim(
          coalesce(lower((regexp_match(left(a.query, 200), '^\s*(\w+)'))[1]), 'unknown')
          || ' ' ||
          coalesce(
            lower((regexp_match(
              left(a.query, 200),
              '(?:from|into|update|join|call)\s+"?(?:public|helm_debug)?"?\.?"?([a-zA-Z_][a-zA-Z0-9_]{0,63})"?',
              'i'
            ))[1]),
            ''
          )
        )
      end as safe_query_class,
      (
        select bc.relname
        from pg_locks l
        join pg_class bc on bc.oid = l.relation
        where l.pid = a.pid and not l.granted
        order by l.relation
        limit 1
      ) as relation_name,
      (
        select case
          when ba.query is null or ba.query = '' then null
          when left(ba.query, 200) = '<insufficient privilege>' then 'unknown_privilege'
          else trim(
            coalesce(lower((regexp_match(left(ba.query, 200), '^\s*(\w+)'))[1]), 'unknown')
            || ' ' ||
            coalesce(
              lower((regexp_match(
                left(ba.query, 200),
                '(?:from|into|update|join|call)\s+"?(?:public|helm_debug)?"?\.?"?([a-zA-Z_][a-zA-Z0-9_]{0,63})"?',
                'i'
              ))[1]),
              ''
            )
          )
        end
        from unnest(pg_blocking_pids(a.pid)) as bp(pid)
        join pg_stat_activity ba on ba.pid = bp.pid
        order by bp.pid
        limit 1
      ) as blocking_query_class
    from pg_stat_activity a
    where a.datname = current_database()
      and a.pid <> pg_backend_pid()
      and (
        a.state in ('active', 'idle in transaction')
        or coalesce(array_length(pg_blocking_pids(a.pid), 1), 0) > 0
      )
    order by duration_ms desc
    limit 50
  ) t;

  return v_rows;
end;
$$;

ALTER FUNCTION "public"."helm_debug_db_lock_snapshot"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_db_table_snapshot"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_current jsonb;
  v_prior jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_current
  from (
    select
      s.schemaname || '.' || s.relname as relation_name,
      coalesce(s.n_live_tup, 0) as n_live_tup,
      coalesce(s.n_dead_tup, 0) as n_dead_tup,
      s.last_autovacuum,
      s.last_autoanalyze,
      coalesce(s.seq_scan, 0) as seq_scan,
      coalesce(s.idx_scan, 0) as idx_scan,
      coalesce(s.n_tup_ins, 0) as n_tup_ins,
      coalesce(s.n_tup_upd, 0) as n_tup_upd,
      coalesce(s.n_tup_del, 0) as n_tup_del,
      pg_total_relation_size(s.relid) as total_bytes,
      pg_indexes_size(s.relid) as index_bytes
    from pg_stat_user_tables s
    where s.schemaname in ('public', 'helm_debug')
    order by pg_total_relation_size(s.relid) desc
    limit 40
  ) t;

  -- The newest stored sample for each of those relations: one index probe
  -- per name, not a sort of every sample (20261216090300).
  select coalesce(jsonb_object_agg(p.relation_name, to_jsonb(p) - 'relation_name' - 'sampled_at'), '{}'::jsonb)
  into v_prior
  from (
    select l.relation_name, l.sampled_at, l.n_dead_tup, l.seq_scan, l.idx_scan, l.n_tup_ins, l.n_tup_upd, l.n_tup_del
    from (
      select distinct jsonb_array_elements(v_current) ->> 'relation_name' as relation_name
    ) as c
    cross join lateral (
      select ts.relation_name, ts.sampled_at, ts.n_dead_tup, ts.seq_scan, ts.idx_scan, ts.n_tup_ins, ts.n_tup_upd, ts.n_tup_del
      from helm_debug.db_table_samples as ts
      where ts.relation_name = c.relation_name
      order by ts.sampled_at desc
      limit 1
    ) as l
  ) p;

  return jsonb_build_object('current', v_current, 'prior', v_prior);
end;
$$;

ALTER FUNCTION "public"."helm_debug_db_table_snapshot"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_finalize_trace"("p_trace_id" "uuid", "p_status" "text", "p_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug', 'helm_private'
    AS $$
declare
  v_metadata jsonb := helm_private.trace_safe_metadata(p_metadata);
  v_observed integer;
  v_observed_app integer;
  v_missing  integer;
  v_expected integer;
  v_status   text;
begin
  -- Truth about what was actually recorded, not what the caller believes.
  -- observed_step_count (below) counts every row, both layers -- the Bridge
  -- shows both. The blind check below counts a SEPARATE, narrower total:
  -- application-layer rows only, so a Postgres-layer checkpoint the RPC
  -- writes about its own execution can never mask a JS layer that recorded
  -- nothing.
  select count(*) into v_observed
  from helm_debug.trace_steps
  where trace_id = p_trace_id;

  select count(*) into v_observed_app
  from helm_debug.trace_steps
  where trace_id = p_trace_id
    and layer is distinct from 'postgres';

  select
    coalesce((v_metadata ->> 'missing_required_step_count')::integer, missing_required_step_count, 0),
    coalesce(expected_step_count, 0)
  into v_missing, v_expected
  from helm_debug.trace_runs
  where trace_id = p_trace_id;

  -- A run is blind if it is missing a required step, or the application
  -- layer recorded nothing at all against a workflow that expected
  -- something -- Postgres-layer rows do not count toward "recorded
  -- something" here, because they exist whether or not the JS layer ever
  -- ran.
  v_status := p_status;
  if p_status = 'success'
     and (coalesce(v_missing, 0) > 0 or (coalesce(v_expected, 0) > 0 and v_observed_app = 0)) then
    v_status := 'warning';
  end if;

  update helm_debug.trace_runs
  set status = v_status,
      finished_at = clock_timestamp(),
      duration_ms = greatest(0, floor(extract(epoch from (clock_timestamp() - started_at)) * 1000)::integer),
      observed_step_count = v_observed,
      missing_required_step_count = coalesce((v_metadata ->> 'missing_required_step_count')::integer, missing_required_step_count),
      failure_step = coalesce(nullif(v_metadata ->> 'failure_step', ''), failure_step),
      failure_code = coalesce(nullif(v_metadata ->> 'failure_code', ''), failure_code),
      failure_summary = coalesce(nullif(v_metadata ->> 'failure_summary', ''), failure_summary),
      metadata = metadata
        || v_metadata
        || case
             when v_status is distinct from p_status
               then jsonb_build_object(
                 'status_downgraded_from', p_status,
                 'status_downgraded_reason', 'required steps missing or no application-layer steps recorded')
             else '{}'::jsonb
           end,
      updated_at = clock_timestamp()
  where trace_id = p_trace_id;
end;
$$;

ALTER FUNCTION "public"."helm_debug_finalize_trace"("p_trace_id" "uuid", "p_status" "text", "p_metadata" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_get_trace"("p_trace_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce((
    select jsonb_build_object(
      'run', to_jsonb(r),
      'steps', coalesce((
        select jsonb_agg(to_jsonb(s) order by s.created_at, s.id)
        from helm_debug.trace_steps s
        where s.trace_id = r.trace_id
      ), '[]'::jsonb)
    )
    from helm_debug.trace_runs r
    where r.trace_id = p_trace_id
  ), '{}'::jsonb)
$$;

ALTER FUNCTION "public"."helm_debug_get_trace"("p_trace_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_list_traces"("p_limit" integer DEFAULT 50, "p_workflow" "text" DEFAULT NULL::"text", "p_round_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.started_at desc), '[]'::jsonb)
  from (
    select trace_id, workflow, environment, status, started_at, finished_at,
      duration_ms, round_id, team_id, player_id, sentry_trace_id, root_span_id,
      expected_step_count, observed_step_count, missing_required_step_count,
      failure_step, failure_code, failure_summary
    from helm_debug.trace_runs
    where (p_workflow is null or workflow = p_workflow)
      and (p_round_id is null or round_id = p_round_id)
    order by started_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) r
$$;

ALTER FUNCTION "public"."helm_debug_list_traces"("p_limit" integer, "p_workflow" "text", "p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_prune"("p_retention_days" integer DEFAULT 30) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_retention_days integer := greatest(1, least(coalesce(p_retention_days, 30), 3650));
  v_cutoff timestamptz := clock_timestamp() - make_interval(days => v_retention_days);
  v_deleted_steps bigint := 0;
  v_deleted_runs bigint := 0;
begin
  -- Child rows first (see FK-order note in the header comment above).
  -- DELETE and its WHERE stay on one line by convention in this repo (see
  -- this file's own guard-sql.sh: a DELETE whose WHERE clause is not on the
  -- same line is indistinguishable, to a line-based scanner, from a DELETE
  -- with no WHERE clause at all).
  with doomed_runs as (
    select trace_id from helm_debug.trace_runs where started_at < v_cutoff
  ),
  deleted_steps as (
    delete from helm_debug.trace_steps where trace_id in (select trace_id from doomed_runs)
    returning 1
  )
  select count(*) into v_deleted_steps from deleted_steps;

  with deleted_runs as (
    delete from helm_debug.trace_runs where started_at < v_cutoff
    returning 1
  )
  select count(*) into v_deleted_runs from deleted_runs;

  return jsonb_build_object(
    'cutoff', v_cutoff,
    'retention_days', v_retention_days,
    'deleted_trace_steps', v_deleted_steps,
    'deleted_trace_runs', v_deleted_runs
  );
end;
$$;

ALTER FUNCTION "public"."helm_debug_prune"("p_retention_days" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_prune_observability"("p_error_events_retention_days" integer DEFAULT 30, "p_health_samples_retention_days" integer DEFAULT 30, "p_stat_deltas_retention_days" integer DEFAULT 14, "p_prior_state_retention_days" integer DEFAULT 14) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  -- Read once: clock_timestamp() inside a WHERE clause is volatile and turns
  -- every DELETE below into a full index walk (20261216090200).
  v_now timestamptz := clock_timestamp();
  v_error_events_days integer := greatest(1, least(coalesce(p_error_events_retention_days, 30), 3650));
  v_health_days integer := greatest(1, least(coalesce(p_health_samples_retention_days, 30), 3650));
  v_stat_days integer := greatest(1, least(coalesce(p_stat_deltas_retention_days, 14), 3650));
  v_prior_days integer := greatest(1, least(coalesce(p_prior_state_retention_days, 14), 3650));
  v_lock_incidents_days constant integer := 30;
  v_table_samples_days constant integer := 30;
  -- Fixed internal constants for the two Database Tab (D5) tables — NOT new
  -- parameters, same reasoning as v2's two constants above.
  v_statement_samples_days constant integer := 30;
  v_analysis_samples_days constant integer := 30;
  v_deleted_error_events bigint := 0;
  v_deleted_health_samples bigint := 0;
  v_deleted_stat_deltas bigint := 0;
  v_deleted_prior_state bigint := 0;
  v_deleted_lock_incidents bigint := 0;
  v_deleted_table_samples bigint := 0;
  v_deleted_statement_samples bigint := 0;
  v_deleted_statement_alert_state bigint := 0;
  v_deleted_analysis_samples bigint := 0;
begin
  with deleted as (
    delete from helm_debug.db_error_events
    where occurred_at < v_now - make_interval(days => v_error_events_days)
    returning 1
  )
  select count(*) into v_deleted_error_events from deleted;

  with deleted as (
    delete from helm_debug.db_health_samples
    where sampled_at < v_now - make_interval(days => v_health_days)
    returning 1
  )
  select count(*) into v_deleted_health_samples from deleted;

  with deleted as (
    delete from helm_debug.db_stat_deltas
    where sampled_at < v_now - make_interval(days => v_stat_days)
    returning 1
  )
  select count(*) into v_deleted_stat_deltas from deleted;

  with deleted as (
    delete from helm_debug.db_stat_prior_state
    where last_seen_at < v_now - make_interval(days => v_prior_days)
    returning 1
  )
  select count(*) into v_deleted_prior_state from deleted;

  with deleted as (
    delete from helm_debug.db_lock_incidents
    where detected_at < v_now - make_interval(days => v_lock_incidents_days)
    returning 1
  )
  select count(*) into v_deleted_lock_incidents from deleted;

  with deleted as (
    delete from helm_debug.db_table_samples
    where sampled_at < v_now - make_interval(days => v_table_samples_days)
    returning 1
  )
  select count(*) into v_deleted_table_samples from deleted;

  with deleted as (
    delete from helm_debug.db_statement_samples
    where sampled_at < v_now - make_interval(days => v_statement_samples_days)
    returning 1
  )
  select count(*) into v_deleted_statement_samples from deleted;

  with deleted as (
    delete from helm_debug.db_statement_alert_state
    where last_paged_at < v_now - make_interval(days => v_statement_samples_days)
    returning 1
  )
  select count(*) into v_deleted_statement_alert_state from deleted;

  with deleted as (
    delete from helm_debug.db_analysis_samples
    where sampled_at < v_now - make_interval(days => v_analysis_samples_days)
    returning 1
  )
  select count(*) into v_deleted_analysis_samples from deleted;

  return jsonb_build_object(
    'cutoff_error_events', v_now - make_interval(days => v_error_events_days),
    'cutoff_health_samples', v_now - make_interval(days => v_health_days),
    'cutoff_stat_deltas', v_now - make_interval(days => v_stat_days),
    'cutoff_prior_state', v_now - make_interval(days => v_prior_days),
    'cutoff_lock_incidents', v_now - make_interval(days => v_lock_incidents_days),
    'cutoff_table_samples', v_now - make_interval(days => v_table_samples_days),
    'cutoff_statement_samples', v_now - make_interval(days => v_statement_samples_days),
    'cutoff_analysis_samples', v_now - make_interval(days => v_analysis_samples_days),
    'deleted_db_error_events', v_deleted_error_events,
    'deleted_db_health_samples', v_deleted_health_samples,
    'deleted_db_stat_deltas', v_deleted_stat_deltas,
    'deleted_db_stat_prior_state', v_deleted_prior_state,
    'deleted_db_lock_incidents', v_deleted_lock_incidents,
    'deleted_db_table_samples', v_deleted_table_samples,
    'deleted_db_statement_samples', v_deleted_statement_samples,
    'deleted_db_statement_alert_state', v_deleted_statement_alert_state,
    'deleted_db_analysis_samples', v_deleted_analysis_samples
  );
end;
$$;

ALTER FUNCTION "public"."helm_debug_prune_observability"("p_error_events_retention_days" integer, "p_health_samples_retention_days" integer, "p_stat_deltas_retention_days" integer, "p_prior_state_retention_days" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_error_events"("p_limit" integer DEFAULT 100, "p_since" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_min_severity" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.last_seen_at desc), '[]'::jsonb)
  from (
    select *
    from helm_debug.db_error_events
    where (p_since is null or last_seen_at >= p_since)
      and (
        p_min_severity is null
        or (p_min_severity = 'warning' and severity in ('warning', 'error', 'critical'))
        or (p_min_severity = 'error' and severity in ('error', 'critical'))
        or (p_min_severity = 'critical' and severity = 'critical')
        or p_min_severity = 'info'
      )
    order by last_seen_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_db_error_events"("p_limit" integer, "p_since" timestamp with time zone, "p_min_severity" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_health_history"("p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sampled_at desc), '[]'::jsonb)
  from (
    select *
    from helm_debug.db_health_samples
    order by sampled_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 500))
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_db_health_history"("p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_lock_incidents"("p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.detected_at desc), '[]'::jsonb)
  from (
    select *
    from helm_debug.db_lock_incidents
    order by detected_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 500))
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_db_lock_incidents"("p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_platform_history"("p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sampled_at desc), '[]'::jsonb)
  from (
    select *
    from helm_debug.db_platform_samples
    order by sampled_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 500))
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_db_platform_history"("p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_stat_deltas"("p_regression_lookback_hours" integer DEFAULT 24) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_latest_sampled_at timestamptz;
  v_latest jsonb;
  v_regressions jsonb;
begin
  select max(sampled_at) into v_latest_sampled_at from helm_debug.db_stat_deltas;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.total_exec_ms_delta desc nulls last), '[]'::jsonb)
  into v_latest
  from (
    select * from helm_debug.db_stat_deltas where sampled_at = v_latest_sampled_at
  ) t;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.sampled_at desc), '[]'::jsonb)
  into v_regressions
  from (
    select *
    from helm_debug.db_stat_deltas
    where regression_flags <> '{}'
      and sampled_at >= clock_timestamp() - make_interval(hours => greatest(1, least(coalesce(p_regression_lookback_hours, 24), 168)))
    order by sampled_at desc
    limit 100
  ) t;

  return jsonb_build_object(
    'latest_sampled_at', v_latest_sampled_at,
    'latest', v_latest,
    'recent_regressions', v_regressions
  );
end;
$$;

ALTER FUNCTION "public"."helm_debug_read_db_stat_deltas"("p_regression_lookback_hours" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_db_table_health"("p_limit" integer DEFAULT 200) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sampled_at desc), '[]'::jsonb)
  from (
    select *
    from helm_debug.db_table_samples
    order by sampled_at desc
    limit greatest(1, least(coalesce(p_limit, 200), 2000))
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_db_table_health"("p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_jobs_health"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_cron jsonb;
  v_cron_capability text := 'available';
  v_net_queue_depth bigint;
  v_net_queue_capability text := 'available';
  v_net_responses jsonb;
  v_net_responses_capability text := 'available';
begin
  begin
    select coalesce(jsonb_agg(row_to_json(j)), '[]'::jsonb) into v_cron
    from (
      select
        j.jobid,
        j.jobname,
        j.schedule,
        j.active,
        (
          select coalesce(jsonb_agg(row_to_json(r)), '[]'::jsonb)
          from (
            select
              d.status,
              d.start_time,
              d.end_time,
              case
                when d.end_time is not null and d.start_time is not null
                  then (extract(epoch from (d.end_time - d.start_time)) * 1000)::integer
                else null
              end as duration_ms,
              left(coalesce(d.return_message, ''), 200) as return_message
            from cron.job_run_details d
            where d.jobid = j.jobid
            order by d.start_time desc
            limit 20
          ) r
        ) as recent_runs
      from cron.job j
      order by j.jobid
    ) j;
  exception
    when undefined_table or insufficient_privilege then
      v_cron := null;
      v_cron_capability := 'unavailable';
  end;

  begin
    select count(*) into v_net_queue_depth from net.http_request_queue;
  exception
    when undefined_table or insufficient_privilege then
      v_net_queue_depth := null;
      v_net_queue_capability := 'unavailable';
  end;

  begin
    select coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb) into v_net_responses
    from (
      select
        status_code,
        (error_msg is not null) as has_error,
        count(*) as response_count
      from net._http_response
      where created >= clock_timestamp() - interval '24 hours'
      group by status_code, (error_msg is not null)
    ) s;
  exception
    when undefined_table or insufficient_privilege then
      v_net_responses := null;
      v_net_responses_capability := 'unavailable';
  end;

  return jsonb_build_object(
    'cron', v_cron,
    'cron_capability', v_cron_capability,
    'net_queue_depth', v_net_queue_depth,
    'net_queue_capability', v_net_queue_capability,
    'net_responses_24h', v_net_responses,
    'net_responses_capability', v_net_responses_capability
  );
end;
$$;

ALTER FUNCTION "public"."helm_debug_read_jobs_health"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_read_observability_sizes"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  from (
    select 'db_error_events'::text as table_name,
      pg_total_relation_size('helm_debug.db_error_events'::regclass) as total_bytes,
      (select count(*) from helm_debug.db_error_events) as row_count,
      (select count(*) from helm_debug.db_error_events where occurred_at >= clock_timestamp() - interval '1 day') as rows_last_24h
    union all
    select 'db_health_samples',
      pg_total_relation_size('helm_debug.db_health_samples'::regclass),
      (select count(*) from helm_debug.db_health_samples),
      (select count(*) from helm_debug.db_health_samples where sampled_at >= clock_timestamp() - interval '1 day')
    union all
    select 'db_stat_deltas',
      pg_total_relation_size('helm_debug.db_stat_deltas'::regclass),
      (select count(*) from helm_debug.db_stat_deltas),
      (select count(*) from helm_debug.db_stat_deltas where sampled_at >= clock_timestamp() - interval '1 day')
    union all
    select 'db_stat_prior_state',
      pg_total_relation_size('helm_debug.db_stat_prior_state'::regclass),
      (select count(*) from helm_debug.db_stat_prior_state),
      (select count(*) from helm_debug.db_stat_prior_state where last_seen_at >= clock_timestamp() - interval '1 day')
    union all
    select 'db_lock_incidents',
      pg_total_relation_size('helm_debug.db_lock_incidents'::regclass),
      (select count(*) from helm_debug.db_lock_incidents),
      (select count(*) from helm_debug.db_lock_incidents where detected_at >= clock_timestamp() - interval '1 day')
    union all
    select 'db_table_samples',
      pg_total_relation_size('helm_debug.db_table_samples'::regclass),
      (select count(*) from helm_debug.db_table_samples),
      (select count(*) from helm_debug.db_table_samples where sampled_at >= clock_timestamp() - interval '1 day')
  ) t
$$;

ALTER FUNCTION "public"."helm_debug_read_observability_sizes"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_record_trace_step"("p_trace_id" "uuid", "p_step_key" "text", "p_layer" "text", "p_status" "text", "p_requiredness" "text", "p_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug', 'helm_private'
    AS $$
declare
  v_metadata jsonb := helm_private.trace_safe_metadata(p_metadata);
  v_finished_at timestamptz := case when p_status in ('success', 'failure', 'skipped', 'missing', 'warning') then clock_timestamp() else null end;
begin
  insert into helm_debug.trace_steps (
    trace_id, step_key, parent_step_key, layer, category, status, requiredness,
    started_at, finished_at, duration_ms, table_name, function_name, trigger_name,
    error_code, error_summary, expected, observed, metadata
  ) values (
    p_trace_id,
    p_step_key,
    nullif(v_metadata ->> 'parent_step_key', ''),
    p_layer,
    nullif(v_metadata ->> 'category', ''),
    p_status,
    p_requiredness,
    coalesce(nullif(v_metadata ->> 'started_at', '')::timestamptz, clock_timestamp()),
    v_finished_at,
    nullif(v_metadata ->> 'duration_ms', '')::integer,
    nullif(v_metadata ->> 'table_name', ''),
    nullif(v_metadata ->> 'function_name', ''),
    nullif(v_metadata ->> 'trigger_name', ''),
    nullif(v_metadata ->> 'error_code', ''),
    nullif(v_metadata ->> 'error_summary', ''),
    v_metadata -> 'expected',
    v_metadata -> 'observed',
    v_metadata
  )
  on conflict (trace_id, step_key) do update set
    parent_step_key = excluded.parent_step_key,
    layer = excluded.layer,
    category = excluded.category,
    status = excluded.status,
    requiredness = excluded.requiredness,
    finished_at = coalesce(excluded.finished_at, helm_debug.trace_steps.finished_at),
    duration_ms = coalesce(excluded.duration_ms, helm_debug.trace_steps.duration_ms),
    table_name = coalesce(excluded.table_name, helm_debug.trace_steps.table_name),
    function_name = coalesce(excluded.function_name, helm_debug.trace_steps.function_name),
    trigger_name = coalesce(excluded.trigger_name, helm_debug.trace_steps.trigger_name),
    error_code = coalesce(excluded.error_code, helm_debug.trace_steps.error_code),
    error_summary = coalesce(excluded.error_summary, helm_debug.trace_steps.error_summary),
    expected = coalesce(excluded.expected, helm_debug.trace_steps.expected),
    observed = coalesce(excluded.observed, helm_debug.trace_steps.observed),
    metadata = helm_debug.trace_steps.metadata || excluded.metadata,
    updated_at = clock_timestamp();

  update helm_debug.trace_runs
  set observed_step_count = (
        select count(*) from helm_debug.trace_steps where trace_id = p_trace_id
      ),
      updated_at = clock_timestamp()
  where trace_id = p_trace_id;
end;
$$;

ALTER FUNCTION "public"."helm_debug_record_trace_step"("p_trace_id" "uuid", "p_step_key" "text", "p_layer" "text", "p_status" "text", "p_requiredness" "text", "p_metadata" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_start_trace"("p_trace_id" "uuid", "p_workflow" "text", "p_environment" "text", "p_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug', 'helm_private'
    AS $$
declare
  v_metadata jsonb := helm_private.trace_safe_metadata(p_metadata);
begin
  if p_workflow !~ '^golf[.]' then
    raise exception using errcode = '22023', message = 'Flight recorder workflow must be a Golf workflow.';
  end if;

  insert into helm_debug.trace_runs (
    trace_id, workflow, environment, round_id, team_id, player_id,
    sentry_trace_id, root_span_id, expected_step_count, metadata
  ) values (
    p_trace_id,
    p_workflow,
    left(coalesce(nullif(p_environment, ''), 'unknown'), 64),
    nullif(v_metadata ->> 'round_id', '')::uuid,
    nullif(v_metadata ->> 'team_id', '')::uuid,
    nullif(v_metadata ->> 'player_id', '')::uuid,
    nullif(v_metadata ->> 'sentry_trace_id', ''),
    nullif(v_metadata ->> 'root_span_id', ''),
    coalesce((v_metadata ->> 'expected_step_count')::integer, 0),
    v_metadata
  )
  on conflict (trace_id) do update set
    workflow = excluded.workflow,
    environment = excluded.environment,
    metadata = helm_debug.trace_runs.metadata || excluded.metadata,
    updated_at = clock_timestamp();

  return p_trace_id;
end;
$$;

ALTER FUNCTION "public"."helm_debug_start_trace"("p_trace_id" "uuid", "p_workflow" "text", "p_environment" "text", "p_metadata" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_debug_stat_statements_snapshot"("p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'extensions', 'helm_debug'
    AS $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 50));
  v_stats_reset timestamptz;
  v_current jsonb;
  v_prior jsonb;
begin
  select stats_reset into v_stats_reset from pg_stat_statements_info;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_current
  from (
    select
      s.queryid::text as queryid,
      s.calls,
      s.total_exec_time as total_exec_ms,
      s.mean_exec_time as mean_exec_ms,
      s.max_exec_time as max_exec_ms,
      s.rows,
      s.shared_blks_hit,
      s.shared_blks_read,
      s.temp_blks_read,
      s.temp_blks_written,
      coalesce(s.wal_bytes, 0) as wal_bytes,
      case
        when left(s.query, 200) ilike '%wal->>%' then 'realtime_wal_decode'
        when left(s.query, 200) ilike '%pg_publication%' then 'realtime_catalog'
        when left(s.query, 200) ilike '%pgrst_source%' or left(s.query, 200) ilike '%pgrst_call%' then 'postgrest_query'
        when left(s.query, 200) ilike '%cron.job%' then 'pg_cron_internal'
        when left(s.query, 200) ilike '%net.http%' or left(s.query, 200) ilike '%net_http%' then 'pg_net_internal'
        when left(s.query, 200) ilike '%helm_debug%' or left(s.query, 200) ilike '%record_db_%' then 'helm_observability'
        else 'unclassified'
      end as safe_query_class,
      case
        when left(s.query, 200) ilike '%wal->>%' or left(s.query, 200) ilike '%pg_publication%' then 'supabase_realtime'
        when left(s.query, 200) ilike '%pgrst_source%' or left(s.query, 200) ilike '%pgrst_call%' then 'helm_product'
        when left(s.query, 200) ilike '%cron.job%' then 'pg_cron_job'
        when left(s.query, 200) ilike '%net.http%' or left(s.query, 200) ilike '%net_http%' then 'pg_net_job'
        when left(s.query, 200) ilike '%helm_debug%' or left(s.query, 200) ilike '%record_db_%' then 'observability'
        else 'unknown'
      end as source_class
    from pg_stat_statements s
    where s.dbid = (select oid from pg_database where datname = current_database())
    order by s.total_exec_time desc
    limit v_limit
  ) t;

  select coalesce(jsonb_object_agg(p.queryid, to_jsonb(p) - 'queryid'), '{}'::jsonb) into v_prior
  from helm_debug.db_stat_prior_state p
  where p.queryid in (select jsonb_array_elements(v_current) ->> 'queryid');

  return jsonb_build_object(
    'stats_reset_at', v_stats_reset,
    'current', v_current,
    'prior', v_prior
  );
end;
$$;

ALTER FUNCTION "public"."helm_debug_stat_statements_snapshot"("p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_accept_invite"("p_token" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_invite  public.helm_lifting_coach_invites%ROWTYPE;
  v_user_id uuid := auth.uid();
  v_email   text;
  v_coach_id uuid;
BEGIN
  -- Must be authenticated
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('error', 'unauthenticated');
  END IF;

  -- Resolve the caller's email from public.users
  SELECT email INTO v_email
  FROM public.users
  WHERE id = v_user_id;

  IF v_email IS NULL THEN
    RETURN jsonb_build_object('error', 'user_not_found');
  END IF;

  -- Re-validate the token: status=pending, not expired, email matches
  SELECT * INTO v_invite
  FROM public.helm_lifting_coach_invites
  WHERE token  = p_token
    AND status = 'pending'
    AND expires_at > now()
    AND lower(email) = lower(v_email);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid_or_expired_invite');
  END IF;

  -- Stage-and-swap UPSERT for the coach profile
  INSERT INTO public.helm_lifting_coaches
    (user_id, organization_id, email, title, status, onboarding_completed)
  VALUES
    (v_user_id, v_invite.organization_id, v_email, v_invite.role_title, 'active', false)
  ON CONFLICT (user_id, organization_id)
  DO UPDATE SET
    status               = 'active',
    title                = COALESCE(EXCLUDED.title, helm_lifting_coaches.title),
    email                = COALESCE(EXCLUDED.email, helm_lifting_coaches.email),
    updated_at           = now()
  RETURNING id INTO v_coach_id;

  -- Flip the invite to accepted
  UPDATE public.helm_lifting_coach_invites
  SET status     = 'accepted',
      updated_at = now()
  WHERE id = v_invite.id;

  -- Downgrade every head-coach org viewer to can_edit=false (coach-active switch)
  -- This is a non-destructive UPDATE — viewer rows are preserved for SELECT access.
  UPDATE public.helm_lifting_org_viewers
  SET can_edit = false
  WHERE organization_id = v_invite.organization_id
    AND can_edit = true;

  RETURN jsonb_build_object(
    'ok',       true,
    'coach_id', v_coach_id,
    'org_id',   v_invite.organization_id
  );
END;
$$;

ALTER FUNCTION "public"."helm_lifting_accept_invite"("p_token" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_assign_team"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid", "p_team_name" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id  uuid := auth.uid();
  v_coach_id uuid;
  v_assign_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  -- Caller must be an active lifting coach for this org
  SELECT id INTO v_coach_id
  FROM public.helm_lifting_coaches
  WHERE user_id       = v_user_id
    AND organization_id = p_org
    AND status          = 'active';

  IF v_coach_id IS NULL THEN
    RAISE EXCEPTION 'not_a_lifting_coach_for_org';
  END IF;

  -- Upsert the assignment (stage-and-swap; reactivate if previously deactivated)
  INSERT INTO public.helm_lifting_coach_assignments
    (coach_id, organization_id, sport, team_id, team_name_snapshot, is_active, assigned_by_user_id)
  VALUES
    (v_coach_id, p_org, p_sport, p_team_id, p_team_name, true, v_user_id)
  ON CONFLICT (coach_id, sport, team_id)
  DO UPDATE SET
    is_active           = true,
    team_name_snapshot  = COALESCE(EXCLUDED.team_name_snapshot, helm_lifting_coach_assignments.team_name_snapshot),
    updated_at          = now()
  RETURNING id INTO v_assign_id;

  RETURN v_assign_id;
END;
$$;

ALTER FUNCTION "public"."helm_lifting_assign_team"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid", "p_team_name" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_can_edit_org"("p_org" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT (
    public.helm_lifting_coach_for_org(p_org)
    OR EXISTS (
      SELECT 1
      FROM public.helm_lifting_org_viewers v
      WHERE v.organization_id = p_org
        AND v.user_id         = auth.uid()
        AND v.can_edit        = true
    )
  );
$$;

ALTER FUNCTION "public"."helm_lifting_can_edit_org"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT public.helm_lifting_can_edit_org(p_org)
      OR EXISTS (
           SELECT 1
           FROM public.baseball_coaches bc
           JOIN public.baseball_team_coach_staff s ON s.coach_id = bc.id
           JOIN public.baseball_teams t ON t.id = s.team_id
           WHERE bc.user_id = (SELECT auth.uid())
             AND bc.organization_id = p_org
             AND t.organization_id = p_org
             AND (s.is_primary IS TRUE OR s.is_head_coach IS TRUE)
         )
      OR EXISTS (
           SELECT 1
           FROM public.golf_coaches gc
           JOIN public.golf_team_coach_staff s ON s.coach_id = gc.id
           JOIN public.golf_teams t ON t.id = s.team_id
           WHERE gc.user_id = (SELECT auth.uid())
             AND gc.organization_id = p_org
             AND t.organization_id = p_org
             AND s.is_primary IS TRUE
         );
$$;

ALTER FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."helm_lifting_can_invite_coach"("p_org" "uuid") IS 'Who may create or edit a Lift Lab coach invite for an organization (hlci_insert, hlci_update; S1, 2026-10-16): a Lift Lab editor of it, a primary or head coach on one of its baseball teams, or the primary coach on one of its golf teams. Mirrors verifyHeadCoachForOrg in src/app/lifting/actions/invites.ts.';

CREATE OR REPLACE FUNCTION "public"."helm_lifting_can_view_org"("p_org" "uuid", "p_sport" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT (
    public.helm_lifting_coach_for_org(p_org)
    OR EXISTS (
      SELECT 1
      FROM public.helm_lifting_org_viewers v
      WHERE v.organization_id = p_org
        AND v.user_id         = auth.uid()
        AND v.sport           = p_sport
    )
  );
$$;

ALTER FUNCTION "public"."helm_lifting_can_view_org"("p_org" "uuid", "p_sport" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_coach_for_org"("p_org" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.helm_lifting_coaches c
    WHERE c.organization_id = p_org
      AND c.user_id         = auth.uid()
      AND c.status          = 'active'
  );
$$;

ALTER FUNCTION "public"."helm_lifting_coach_for_org"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_is_head_coach_viewer"("p_org" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT public.helm_lifting_can_edit_org(p_org);
$$;

ALTER FUNCTION "public"."helm_lifting_is_head_coach_viewer"("p_org" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_is_my_athlete"("p_athlete" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.helm_lifting_athletes a
    WHERE a.id      = p_athlete
      AND a.user_id = auth.uid()
  );
$$;

ALTER FUNCTION "public"."helm_lifting_is_my_athlete"("p_athlete" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_mark_athlete_onboarded"("p_athlete_id" "uuid") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_onboarded_at timestamptz;
BEGIN
  IF p_athlete_id IS NULL OR NOT public.helm_lifting_is_my_athlete(p_athlete_id) THEN
    RETURN NULL;
  END IF;

  UPDATE public.helm_lifting_athletes
  SET onboarded_at = COALESCE(onboarded_at, now())
  WHERE id = p_athlete_id
  RETURNING onboarded_at INTO v_onboarded_at;

  RETURN v_onboarded_at;
END;
$$;

ALTER FUNCTION "public"."helm_lifting_mark_athlete_onboarded"("p_athlete_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_count   integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  IF NOT public.helm_lifting_can_edit_org(p_org) THEN
    RAISE EXCEPTION 'not_a_lifting_coach_for_org';
  END IF;

  IF p_sport = 'baseball' THEN
    INSERT INTO public.helm_lifting_athletes
      (organization_id, sport, sport_player_id, user_id, team_id, first_name, last_name, position, is_active)
    SELECT
      p_org,
      'baseball',
      bp.id,
      bp.user_id,
      p_team_id,
      bp.first_name,
      bp.last_name,
      bp.primary_position,
      true
    FROM public.baseball_players bp
    JOIN public.baseball_team_members btm ON btm.player_id = bp.id
    WHERE btm.team_id = p_team_id
    ON CONFLICT (organization_id, sport, sport_player_id) DO UPDATE SET
      -- Repair the account link once it exists; never blank one that does.
      user_id    = COALESCE(EXCLUDED.user_id, helm_lifting_athletes.user_id),
      -- Only fill an absent team; see the header for why this is not an
      -- overwrite.
      team_id    = COALESCE(helm_lifting_athletes.team_id, EXCLUDED.team_id),
      first_name = EXCLUDED.first_name,
      last_name  = EXCLUDED.last_name,
      position   = EXCLUDED.position,
      updated_at = now();
      -- is_active is ABSENT on purpose. See the header: including it would
      -- resurrect every cut player on every sync.

    GET DIAGNOSTICS v_count = ROW_COUNT;

  ELSIF p_sport = 'golf' THEN
    INSERT INTO public.helm_lifting_athletes
      (organization_id, sport, sport_player_id, user_id, team_id, first_name, last_name, position, is_active)
    SELECT
      p_org,
      'golf',
      gp.id,
      gp.user_id,
      p_team_id,
      gp.first_name,
      gp.last_name,
      NULL, -- golf_players has no primary_position equivalent
      true
    FROM public.golf_players gp
    JOIN public.golf_team_members gtm ON gtm.player_id = gp.id
    WHERE gtm.team_id = p_team_id
    ON CONFLICT (organization_id, sport, sport_player_id) DO UPDATE SET
      user_id    = COALESCE(EXCLUDED.user_id, helm_lifting_athletes.user_id),
      team_id    = COALESCE(helm_lifting_athletes.team_id, EXCLUDED.team_id),
      first_name = EXCLUDED.first_name,
      last_name  = EXCLUDED.last_name,
      updated_at = now();
      -- position is not refreshed for golf: the source has no equivalent
      -- column, so EXCLUDED.position is always NULL and writing it would blank
      -- anything a coach had set by hand.

    GET DIAGNOSTICS v_count = ROW_COUNT;

  ELSE
    RAISE EXCEPTION 'unsupported_sport: %', p_sport;
  END IF;

  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."helm_lifting_sync_org_athletes"("p_org" "uuid", "p_sport" "text", "p_team_id" "uuid") IS 'Seed/refresh helm_lifting_athletes for one (org, sport, team). Upserts identity fields — user_id (COALESCEd so a link is repaired but never blanked), names, position — so re-running Sync Athletes repairs an athlete seeded before their account was linked, which was previously permanent and locked them out of /lifting/dashboard forever. Deliberately does NOT touch is_active: including it would resurrect roster-deactivated players on every sync. Returns the number of rows inserted or updated.';

CREATE OR REPLACE FUNCTION "public"."hypopg_reset"() RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT extensions.hypopg_reset();
$$;

ALTER FUNCTION "public"."hypopg_reset"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."import_crm_competitor_research"("p_products" "jsonb", "p_proofs" "jsonb", "p_apply" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    result jsonb;
BEGIN
    IF jsonb_array_length(p_products) = 0 OR jsonb_array_length(p_proofs) = 0 THEN
        RAISE EXCEPTION 'The research file is empty';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('import_crm_competitor_research'));

    CREATE TEMP TABLE new_products ON COMMIT DROP AS
    SELECT * FROM jsonb_to_recordset(p_products) AS x (
        id text, name text, short_name text, company text, kind text,
        closeness bigint, price_line text, profile jsonb
    );

    -- The same school, team, product, page and summary is the same proof.
    CREATE TEMP TABLE new_proofs ON COMMIT DROP AS
    SELECT DISTINCT ON (y.natural_key) y.*
    FROM (
        SELECT
            encode(sha256(convert_to(concat_ws(
                E'\x1f', public.crm_school_key(x.school_name), x.program,
                x.competitor_id, x.source_url, x.summary
            ), 'UTF8')), 'hex') AS natural_key,
            x.*
        FROM ROWS FROM (
            jsonb_to_recordset(p_proofs) AS (
                competitor_id text, school_name text, division text,
                program text, summary text, evidence_type text,
                evidence_on date, evidence_exact text,
                evidence_date_text text, status text, confidence text,
                source_url text, page_opened boolean
            )
        ) WITH ORDINALITY AS x
    ) AS y
    ORDER BY y.natural_key, y.ordinality;

    SELECT jsonb_build_object(
        'products_new', (
            SELECT count(*) FROM pg_temp.new_products AS n
            WHERE NOT EXISTS (
                SELECT 1 FROM public.crm_competitors AS c WHERE c.id = n.id
            )
        ),
        'products_gone', (
            SELECT count(*) FROM public.crm_competitors AS c
            WHERE c.source = 'research' AND c.in_latest AND NOT EXISTS (
                SELECT 1 FROM pg_temp.new_products AS n WHERE n.id = c.id
            )
        ),
        'proofs_in_file', (SELECT count(*) FROM pg_temp.new_proofs),
        'proofs_new', (
            SELECT count(*) FROM pg_temp.new_proofs AS n
            WHERE NOT EXISTS (
                SELECT 1 FROM public.crm_school_evidence AS e
                WHERE e.natural_key = n.natural_key
            )
        ),
        'proofs_changed', (
            SELECT count(*)
            FROM pg_temp.new_proofs AS n
            INNER JOIN public.crm_school_evidence AS e USING (natural_key)
            WHERE (
                e.division, e.evidence_type, e.evidence_on, e.evidence_exact,
                substring(e.evidence_date_text, 'live [-0-9]+'),
                e.status, e.confidence, e.page_opened
            ) IS DISTINCT FROM (
                n.division, n.evidence_type, n.evidence_on, n.evidence_exact,
                substring(n.evidence_date_text, 'live [-0-9]+'),
                n.status, n.confidence, n.page_opened
            )
        ),
        'proofs_gone', (
            SELECT count(*) FROM public.crm_school_evidence AS e
            WHERE e.in_latest AND NOT EXISTS (
                SELECT 1 FROM pg_temp.new_proofs AS n
                WHERE n.natural_key = e.natural_key
            )
        )
    ) INTO result;

    IF p_apply THEN
        INSERT INTO public.crm_competitors AS c (
            id, name, short_name, company, kind, closeness, price_line, profile
        )
        SELECT
            n.id, n.name, n.short_name, n.company, n.kind,
            coalesce(n.closeness, 0), n.price_line, coalesce(n.profile, '{}')
        FROM pg_temp.new_products AS n
        ON CONFLICT (id) DO UPDATE SET
            name = excluded.name,
            short_name = excluded.short_name,
            company = excluded.company,
            kind = excluded.kind,
            closeness = excluded.closeness,
            price_line = excluded.price_line,
            profile = excluded.profile,
            in_latest = true,
            last_seen_at = now()
        WHERE c.source = 'research';

        UPDATE public.crm_competitors AS c SET in_latest = false
        WHERE c.source = 'research' AND c.in_latest AND NOT EXISTS (
            SELECT 1 FROM pg_temp.new_products AS n WHERE n.id = c.id
        );

        INSERT INTO public.crm_school_evidence AS e (
            natural_key, competitor_id, school_name, division, program, summary,
            evidence_type, evidence_on, evidence_exact, evidence_date_text,
            status, confidence, source_url, page_opened
        )
        SELECT
            n.natural_key, n.competitor_id, n.school_name, n.division,
            n.program, n.summary, n.evidence_type, n.evidence_on,
            n.evidence_exact, n.evidence_date_text, n.status, n.confidence,
            n.source_url, n.page_opened
        FROM pg_temp.new_proofs AS n
        ON CONFLICT (natural_key) DO UPDATE SET
            school_name = excluded.school_name,
            division = excluded.division,
            evidence_type = excluded.evidence_type,
            evidence_on = excluded.evidence_on,
            evidence_exact = excluded.evidence_exact,
            evidence_date_text = excluded.evidence_date_text,
            status = excluded.status,
            first_seen_at = CASE e.status WHEN excluded.status
                THEN e.first_seen_at ELSE now() END,
            confidence = excluded.confidence,
            page_opened = excluded.page_opened,
            in_latest = true,
            last_seen_at = now();

        UPDATE public.crm_school_evidence AS e SET in_latest = false
        WHERE e.in_latest AND NOT EXISTS (
            SELECT 1 FROM pg_temp.new_proofs AS n
            WHERE n.natural_key = e.natural_key
        );
    END IF;

    DROP TABLE pg_temp.new_products, pg_temp.new_proofs;
    RETURN result;
END;
$$;

ALTER FUNCTION "public"."import_crm_competitor_research"("p_products" "jsonb", "p_proofs" "jsonb", "p_apply" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."import_crm_competitor_research"("p_products" "jsonb", "p_proofs" "jsonb", "p_apply" boolean) IS 'Takes a research file, all or nothing, and says what is new. With p_apply false it only counts. Never touches answers, names or coaches.';

CREATE OR REPLACE FUNCTION "public"."ingest_external_round_atomic"("p_round" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    SET "lock_timeout" TO '15s'
    AS $$
declare
  v_round_id      uuid;
  v_hole          jsonb;
  v_shot          jsonb;
  v_hole_id       uuid;
  v_hole_number   int;
  v_hole_id_map   jsonb := '{}'::jsonb;
  v_shots_inserted int := 0;
  v_holes_inserted int := 0;
begin
  if p_round is null or jsonb_typeof(p_round) <> 'object' then
    raise exception 'ingest_external_round_atomic: p_round must be a json object';
  end if;

  insert into golf_rounds (
    player_id, round_date, course_name, course_city, course_state,
    tees_played, total_score, total_putts, total_fairways, total_fairways_hit,
    total_gir, total_gir_possible, total_penalties, holes_played,
    weather_conditions, round_type, status, notes
  ) values (
    (p_round->>'player_id')::uuid,
    (p_round->>'round_date')::date,
    p_round->>'course_name',
    p_round->>'course_city',
    p_round->>'course_state',
    p_round->>'tees_played',
    nullif(p_round->>'total_score','')::int,
    nullif(p_round->>'total_putts','')::int,
    nullif(p_round->>'total_fairways','')::int,
    nullif(p_round->>'total_fairways_hit','')::int,
    nullif(p_round->>'total_gir','')::int,
    nullif(p_round->>'total_gir_possible','')::int,
    nullif(p_round->>'total_penalties','')::int,
    nullif(p_round->>'holes_played','')::int,
    p_round->>'weather_conditions',
    coalesce(p_round->>'round_type', 'practice'),
    coalesce(p_round->>'status', 'completed'),
    p_round->>'notes'
  )
  returning id into v_round_id;

  if p_holes is not null and jsonb_typeof(p_holes) = 'array' then
    for v_hole in select * from jsonb_array_elements(p_holes) loop
      insert into golf_holes (
        round_id, hole_number, par, yardage, score, putts, fairway_hit, gir
      ) values (
        v_round_id,
        (v_hole->>'hole_number')::int,
        nullif(v_hole->>'par','')::int,
        nullif(v_hole->>'yardage','')::int,
        nullif(v_hole->>'score','')::int,
        nullif(v_hole->>'putts','')::int,
        nullif(v_hole->>'fairway_hit','')::boolean,
        nullif(v_hole->>'gir','')::boolean
      )
      returning id, hole_number into v_hole_id, v_hole_number;
      v_hole_id_map := v_hole_id_map || jsonb_build_object(v_hole_number::text, v_hole_id);
      v_holes_inserted := v_holes_inserted + 1;
    end loop;
  end if;

  if p_shots is not null and jsonb_typeof(p_shots) = 'array' then
    for v_shot in select * from jsonb_array_elements(p_shots) loop
      v_hole_id := nullif(v_hole_id_map->>(v_shot->>'hole_number'), '')::uuid;
      insert into golf_shots (
        round_id, hole_id, hole_number, shot_number, club_type, shot_type,
        lie_before, result, shot_distance, distance_to_hole_before,
        distance_to_hole_after, is_penalty, penalty_type
      ) values (
        v_round_id,
        v_hole_id,
        (v_shot->>'hole_number')::int,
        nullif(v_shot->>'shot_number','')::int,
        v_shot->>'club_type',
        v_shot->>'shot_type',
        v_shot->>'lie_before',
        v_shot->>'result',
        nullif(v_shot->>'shot_distance','')::numeric,
        nullif(v_shot->>'distance_to_hole_before','')::numeric,
        nullif(v_shot->>'distance_to_hole_after','')::numeric,
        coalesce(nullif(v_shot->>'is_penalty','')::boolean, false),
        v_shot->>'penalty_type'
      );
      v_shots_inserted := v_shots_inserted + 1;
    end loop;
  end if;

  return jsonb_build_object(
    'success', true,
    'round_id', v_round_id,
    'holes_inserted', v_holes_inserted,
    'shots_inserted', v_shots_inserted
  );
end;
$$;

ALTER FUNCTION "public"."ingest_external_round_atomic"("p_round" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'
  );
$$;

ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_player_recruiting_discoverable"("p_player_id" "uuid", "p_player_type" "public"."baseball_player_type", "p_activated" boolean) RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_coach_id    uuid := public.get_my_coach_id();
  v_coach_type  public.baseball_coach_type;
  v_player_type public.baseball_player_type := p_player_type;
  v_activated   boolean := p_activated;
BEGIN
  IF v_coach_id IS NULL OR p_player_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT coach_type INTO v_coach_type
    FROM public.baseball_coaches
   WHERE id = v_coach_id;

  IF v_coach_type IS NULL OR v_coach_type NOT IN ('college', 'juco') THEN
    RETURN false;
  END IF;

  IF v_activated IS NOT TRUE THEN
    RETURN false;
  END IF;

  IF v_player_type = 'college'::public.baseball_player_type THEN
    RETURN false;
  END IF;

  IF v_coach_type = 'juco' AND v_player_type = 'juco'::public.baseball_player_type THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.baseball_player_settings s
     WHERE s.player_id = p_player_id
       AND s.profile_visibility = 'private'
  ) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.baseball_team_members btm
    JOIN public.baseball_teams bt ON bt.id = btm.team_id
    JOIN public.organizations o ON o.id = bt.organization_id
    WHERE btm.player_id = p_player_id
      AND o.type IN ('high_school', 'showcase', 'juco')
  );
END;
$$;

ALTER FUNCTION "public"."is_baseball_player_recruiting_discoverable"("p_player_id" "uuid", "p_player_type" "public"."baseball_player_type", "p_activated" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_primary_coach"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.baseball_team_coach_staff s
    WHERE s.team_id = p_team_id
      AND s.coach_id = (
        SELECT id FROM public.baseball_coaches WHERE user_id = auth.uid() LIMIT 1
      )
      AND COALESCE(s.is_primary, false) = true
  );
$$;

ALTER FUNCTION "public"."is_baseball_primary_coach"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_coach"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM baseball_team_coach_staff tcs
    WHERE tcs.team_id = team_uuid
    AND tcs.coach_id = get_my_coach_id()
    AND COALESCE(tcs.status, 'active') = 'active'
  );
$$;

ALTER FUNCTION "public"."is_baseball_team_coach"("team_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_coach_v2"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM baseball_team_coach_staff
    WHERE team_id = p_team_id
      AND coach_id = (SELECT id FROM baseball_coaches WHERE user_id = auth.uid() LIMIT 1)
      AND COALESCE(status, 'active') = 'active'
  );
$$;

ALTER FUNCTION "public"."is_baseball_team_coach_v2"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_member"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.baseball_team_members btm
    JOIN public.baseball_players bp ON bp.id = btm.player_id
    WHERE btm.team_id = team_uuid
      AND bp.user_id = auth.uid()
      AND btm.status = 'active'
  );
END;
$$;

ALTER FUNCTION "public"."is_baseball_team_member"("team_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_member_v2"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM baseball_team_members
    WHERE team_id = p_team_id
      AND player_id = (SELECT id FROM baseball_players WHERE user_id = auth.uid() LIMIT 1)
  );
$$;

ALTER FUNCTION "public"."is_baseball_team_member_v2"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_player"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM baseball_team_members btm
    JOIN baseball_players bp ON bp.id = btm.player_id
    WHERE btm.team_id = team_uuid
    AND bp.user_id = auth.uid()
    AND btm.status = 'active'
  );
END;
$$;

ALTER FUNCTION "public"."is_baseball_team_player"("team_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_baseball_team_staff"("p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.baseball_team_coach_staff tcs
    WHERE tcs.team_id = p_team_id
      AND tcs.coach_id = public.get_my_coach_id()
      AND COALESCE(tcs.status, 'active') NOT IN ('suspended', 'removed', 'invited')
  );
$$;

ALTER FUNCTION "public"."is_baseball_team_staff"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_golf_coach"() RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.golf_coaches gc
    WHERE gc.user_id = auth.uid()
  );
END;
$$;

ALTER FUNCTION "public"."is_golf_coach"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_golf_coach"() IS 'True when the current auth.uid() has a golf_coaches row (any team/org) — the Course Library coach-open/player-blocked write gate (Decision-1 option A). Not team-scoped; see is_golf_team_coach(team_uuid) for team-scoped checks.';

CREATE OR REPLACE FUNCTION "public"."is_golf_team_coach"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM golf_team_coach_staff gtcs
    JOIN golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE gtcs.team_id = team_uuid
    AND gc.user_id = auth.uid()
  );
END;
$$;

ALTER FUNCTION "public"."is_golf_team_coach"("team_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM golf_team_coach_staff gtcs
    JOIN golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE gtcs.team_id = team_uuid
      AND gc.user_id = auth.uid()
      AND gtcs.role = 'head_coach'
  );
END;
$$;

ALTER FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_golf_team_head_coach"("team_uuid" "uuid") IS 'True if the current user is a head_coach (any is_primary) on the specified team. Use for team-management policies so a program head can manage BOTH of their teams. SECURITY DEFINER avoids RLS recursion.';

CREATE OR REPLACE FUNCTION "public"."is_golf_team_player"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM golf_team_members gtm
    JOIN golf_players gp ON gp.id = gtm.player_id
    WHERE gtm.team_id = team_uuid
    AND gp.user_id = auth.uid()
    AND gtm.status = 'active'
  );
END;
$$;

ALTER FUNCTION "public"."is_golf_team_player"("team_uuid" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM golf_team_coach_staff gtcs
    JOIN golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE gtcs.team_id = team_uuid
      AND gc.user_id = auth.uid()
      AND gtcs.is_primary = TRUE
  );
END;
$$;

ALTER FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_golf_team_primary_coach"("team_uuid" "uuid") IS 'Check if current user is a PRIMARY coach on the specified team. SECURITY DEFINER avoids RLS recursion.';

CREATE OR REPLACE FUNCTION "public"."is_in_team"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN public.is_team_coach(team_uuid) OR public.is_team_player(team_uuid);
END;
$$;

ALTER FUNCTION "public"."is_in_team"("team_uuid" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_in_team"("team_uuid" "uuid") IS 'v3 RLS helper: either-or convenience. True if the current user is a coach OR an active player on the given team. Use for team-scoped shared-read policies (Pattern 3 in docs/v3-rls-template.md).';

CREATE OR REPLACE FUNCTION "public"."is_super_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_allowlist WHERE user_id = auth.uid()
  );
$$;

ALTER FUNCTION "public"."is_super_admin"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_super_admin"() IS 'Helm Bridge gate: true iff auth.uid() is in admin_allowlist. SECURITY DEFINER so RLS policies and internally-gated RPCs can consult the (RLS-locked) allowlist. auth.uid() is NULL under service_role, so this returns false for service-role callers by design.';

CREATE OR REPLACE FUNCTION "public"."is_team_coach"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM golf_team_coach_staff s
    JOIN golf_coaches c ON c.id = s.coach_id
    WHERE s.team_id = team_uuid
      AND c.user_id = auth.uid()
  );
END;
$$;

ALTER FUNCTION "public"."is_team_coach"("team_uuid" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_team_coach"("team_uuid" "uuid") IS 'v3 RLS helper: true if the current user is on the given team''s coaching staff (any role). Broader than is_golf_team_primary_coach, which restricts to primary only.';

CREATE OR REPLACE FUNCTION "public"."is_team_player"("team_uuid" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM golf_team_members m
    JOIN golf_players p ON p.id = m.player_id
    WHERE m.team_id = team_uuid
      AND p.user_id = auth.uid()
      AND m.status = 'active'::team_member_status
  );
END;
$$;

ALTER FUNCTION "public"."is_team_player"("team_uuid" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."is_team_player"("team_uuid" "uuid") IS 'v3 RLS helper: true if the current user is an ACTIVE player on the given team. Players with status (pending|inactive|removed) return false.';

CREATE OR REPLACE FUNCTION "public"."is_user_on_team"("p_user_id" "uuid", "p_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_team_coach_staff tcs
    JOIN public.golf_coaches c ON c.id = tcs.coach_id
    WHERE tcs.team_id = p_team_id
      AND c.user_id = p_user_id
  ) OR EXISTS (
    SELECT 1
    FROM public.golf_team_members tm
    JOIN public.golf_players p ON p.id = tm.player_id
    WHERE tm.team_id = p_team_id
      AND p.user_id = p_user_id
      AND tm.status = 'active'
  );
$$;

ALTER FUNCTION "public"."is_user_on_team"("p_user_id" "uuid", "p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."log_crm_stage_transition"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO crm_stage_transitions (coach_id, from_status, to_status, changed_by, source)
    VALUES (NEW.id, OLD.status::text, NEW.status::text, auth.uid(), 'app');
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."log_crm_stage_transition"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."log_review_status_change"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO golf_review_events (review_id, player_id, actor_id, event_type, event_data)
    VALUES (
      NEW.id,
      NEW.player_id,
      NEW.published_by,
      CASE NEW.status
        WHEN 'published' THEN 'coach_published'
        ELSE 'review_generated'
      END,
      jsonb_build_object('old_status', OLD.status, 'new_status', NEW.status)
    );
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."log_review_status_change"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mark_golf_messages_read"(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN; -- unauthenticated -> no-op
  END IF;

  -- Participant check: never trust the caller-supplied conversation id on
  -- its own — only flip rows in a conversation the caller actually belongs
  -- to (same helper golf_conversations_select_v2/_update_v2 RLS policies
  -- are built on).
  IF NOT EXISTS (
    SELECT 1 FROM public.user_conversation_ids(v_uid) AS conv_id
    WHERE conv_id = p_conversation_id
  ) THEN
    RETURN;
  END IF;

  UPDATE golf_messages
  SET read = true
  WHERE conversation_id = p_conversation_id
    AND sender_id != v_uid
    AND read = false;

  -- Reading the chat takes off the caller's own "unread" mark.
  UPDATE golf_conversation_participants
  SET marked_unread_at = NULL
  WHERE conversation_id = p_conversation_id
    AND user_id = v_uid
    AND marked_unread_at IS NOT NULL;
END;
$function$;

ALTER FUNCTION "public"."mark_golf_messages_read"("p_conversation_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."mark_player_stats_stale"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE golf_player_stats_cache
  SET
    is_stale = TRUE,
    updated_at = NOW()
  WHERE player_id = p_player_id;
END;
$$;

ALTER FUNCTION "public"."mark_player_stats_stale"("p_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."mark_player_stats_stale"("p_player_id" "uuid") IS 'Marks a players stats cache as stale, indicating a refresh is needed';

CREATE OR REPLACE FUNCTION "public"."mark_task_reminder_sent"("p_task_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE golf_tasks
  SET reminder_sent = true
  WHERE id = p_task_id;

  RETURN FOUND;
END;
$$;

ALTER FUNCTION "public"."mark_task_reminder_sent"("p_task_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_shots gs
    JOIN public.golf_holes gh   ON gh.id = gs.hole_id
    JOIN public.golf_rounds gr  ON gr.id = gh.round_id
    JOIN public.golf_players gp ON gp.id = gr.player_id
    WHERE gs.id = p_shot_id
      AND gp.user_id = (SELECT auth.uid())
  );
$$;

ALTER FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."owns_golf_shot"("p_shot_id" "uuid") IS 'RLS helper for putt_details / approach_miss_details INSERT/UPDATE/DELETE. True when the caller is the player whose round the shot belongs to — the same predicate the old uncorrelated *_own policies expressed, correlated on shot_id so logging a round does not scan golf_shots.';

CREATE OR REPLACE FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE recorded_max_round integer;
BEGIN
  IF NEW.num_rounds IS NULL OR NEW.num_rounds < 1 OR NEW.num_rounds > 50 THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Qualifier round count must be between 1 and 50.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.num_rounds < OLD.num_rounds THEN
    SELECT coalesce(max(qualifier_round_number), 0) INTO recorded_max_round
    FROM public.golf_rounds
    WHERE qualifier_id = NEW.id AND qualifier_round_number IS NOT NULL AND status IN ('in_progress', 'completed');
    IF recorded_max_round > NEW.num_rounds THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = 'Qualifier round count cannot be reduced below a recorded round.',
        DETAIL = format('Round %s is already recorded for this qualifier.', recorded_max_round);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."prevent_golf_qualifier_round_cap_regression"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."prune_stale_player_standing"("p_team_ids" "uuid"[], "p_cutoff" timestamp with time zone) RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_deleted bigint;
  v_orphans bigint;
BEGIN
  IF p_team_ids IS NULL OR array_length(p_team_ids, 1) IS NULL OR p_cutoff IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.golf_player_standing s
  WHERE s.computed_at < p_cutoff
    AND EXISTS (
      SELECT 1 FROM public.golf_team_members tm
      WHERE tm.player_id = s.player_id
        AND tm.status = 'active'::team_member_status
        AND tm.team_id = ANY (p_team_ids)
    );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  DELETE FROM public.golf_player_standing s
  WHERE s.computed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.golf_team_members tm
      WHERE tm.player_id = s.player_id
        AND tm.status = 'active'::team_member_status
    );
  GET DIAGNOSTICS v_orphans = ROW_COUNT;

  RETURN v_deleted + v_orphans;
END;
$$;

ALTER FUNCTION "public"."prune_stale_player_standing"("p_team_ids" "uuid"[], "p_cutoff" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recalculate_baseball_season_stats"("p_player_id" "uuid", "p_team_id" "uuid", "p_season_year" integer DEFAULT (EXTRACT(year FROM "now"()))::integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_g integer := 0; v_ab integer := 0; v_r integer := 0; v_h integer := 0;
  v_doubles integer := 0; v_triples integer := 0; v_hr integer := 0; v_rbi integer := 0;
  v_bb integer := 0; v_k integer := 0; v_sb integer := 0; v_cs integer := 0;
  v_hbp integer := 0; v_sac integer := 0; v_sf integer := 0;
  v_ibb integer := 0; v_gidp integer := 0; v_roe integer := 0;
  v_two_out_rbi integer := 0; v_lob integer := 0;
  v_avg numeric(5,3); v_obp numeric(5,3); v_slg numeric(5,3); v_ops numeric(5,3);
  v_g_p integer := 0; v_w integer := 0; v_l integer := 0; v_sv integer := 0;
  v_ip numeric(6,1) := 0; v_h_allowed integer := 0; v_r_allowed integer := 0; v_er integer := 0;
  v_bb_allowed integer := 0; v_k_thrown integer := 0; v_hr_allowed integer := 0;
  v_gf integer := 0; v_holds integer := 0; v_blown integer := 0;
  v_bf integer := 0; v_p_hbp integer := 0; v_wp integer := 0;
  v_era numeric(5,2); v_whip numeric(5,3); v_k9 numeric(5,2); v_bb9 numeric(5,2);
  v_singles integer; v_pa integer;
BEGIN
  -- Body-level guard (preserved from 20260528000000): caller must be a coach of
  -- the target team; service_role bypasses for cron/import paths.
  IF current_setting('request.jwt.claims', true) IS NOT NULL
     AND coalesce(auth.role(), '') <> 'service_role'
     AND NOT public.is_baseball_team_coach_v2(p_team_id)
  THEN
    RAISE EXCEPTION 'forbidden: caller is not a coach of team %', p_team_id
      USING ERRCODE = '42501';
  END IF;

  -- ---- Batting aggregation (completed games — scope unchanged) ----
  SELECT
    COUNT(DISTINCT bsb.game_id)::integer,
    COALESCE(SUM(bsb.ab), 0)::integer,
    COALESCE(SUM(bsb.r), 0)::integer,
    COALESCE(SUM(bsb.h), 0)::integer,
    COALESCE(SUM(bsb.doubles), 0)::integer,
    COALESCE(SUM(bsb.triples), 0)::integer,
    COALESCE(SUM(bsb.hr), 0)::integer,
    COALESCE(SUM(bsb.rbi), 0)::integer,
    COALESCE(SUM(bsb.bb), 0)::integer,
    COALESCE(SUM(bsb.k), 0)::integer,
    COALESCE(SUM(bsb.sb), 0)::integer,
    COALESCE(SUM(bsb.cs), 0)::integer,
    COALESCE(SUM(bsb.hbp), 0)::integer,
    COALESCE(SUM(bsb.sac), 0)::integer,
    COALESCE(SUM(bsb.sf), 0)::integer,
    COALESCE(SUM(bsb.ibb), 0)::integer,
    COALESCE(SUM(bsb.gidp), 0)::integer,
    COALESCE(SUM(bsb.roe), 0)::integer,
    COALESCE(SUM(bsb.two_out_rbi), 0)::integer,
    COALESCE(SUM(bsb.lob), 0)::integer
  INTO
    v_g, v_ab, v_r, v_h, v_doubles, v_triples, v_hr, v_rbi,
    v_bb, v_k, v_sb, v_cs, v_hbp, v_sac, v_sf,
    v_ibb, v_gidp, v_roe, v_two_out_rbi, v_lob
  FROM baseball_box_score_batting bsb
  JOIN baseball_games g ON g.id = bsb.game_id
  WHERE bsb.player_id = p_player_id
    AND bsb.team_id = p_team_id
    AND g.status = 'completed'
    AND EXTRACT(YEAR FROM g.game_date)::integer = p_season_year;

  IF v_ab > 0 THEN
    v_avg := ROUND(v_h::numeric / v_ab, 3);
    v_singles := v_h - v_doubles - v_triples - v_hr;
    v_slg := ROUND((v_singles + 2 * v_doubles + 3 * v_triples + 4 * v_hr)::numeric / v_ab, 3);
  END IF;

  v_pa := v_ab + v_bb + v_hbp + v_sf;
  IF v_pa > 0 THEN
    v_obp := ROUND((v_h + v_bb + v_hbp)::numeric / v_pa, 3);
  END IF;
  IF v_obp IS NOT NULL AND v_slg IS NOT NULL THEN
    v_ops := ROUND(v_obp + v_slg, 3);
  END IF;

  -- ---- Pitching aggregation (scope unchanged) ----
  SELECT
    COUNT(DISTINCT bsp.game_id)::integer,
    COUNT(CASE WHEN bsp.result = 'W' THEN 1 END)::integer,
    COUNT(CASE WHEN bsp.result = 'L' THEN 1 END)::integer,
    COUNT(CASE WHEN bsp.result = 'S' THEN 1 END)::integer,
    COALESCE(SUM(bsp.ip), 0),
    COALESCE(SUM(bsp.h), 0)::integer,
    COALESCE(SUM(bsp.r), 0)::integer,
    COALESCE(SUM(bsp.er), 0)::integer,
    COALESCE(SUM(bsp.bb), 0)::integer,
    COALESCE(SUM(bsp.k), 0)::integer,
    COALESCE(SUM(bsp.hr), 0)::integer,
    COALESCE(SUM(bsp.gf), 0)::integer,
    COUNT(CASE WHEN bsp.result = 'H' THEN 1 END)::integer + COALESCE(SUM(bsp.holds), 0)::integer,
    COUNT(CASE WHEN bsp.result = 'BS' THEN 1 END)::integer + COALESCE(SUM(bsp.blown_saves), 0)::integer,
    COALESCE(SUM(bsp.bf), 0)::integer,
    COALESCE(SUM(bsp.hbp), 0)::integer,
    COALESCE(SUM(bsp.wp), 0)::integer
  INTO
    v_g_p, v_w, v_l, v_sv, v_ip, v_h_allowed, v_r_allowed, v_er,
    v_bb_allowed, v_k_thrown, v_hr_allowed,
    v_gf, v_holds, v_blown, v_bf, v_p_hbp, v_wp
  FROM baseball_box_score_pitching bsp
  JOIN baseball_games g ON g.id = bsp.game_id
  WHERE bsp.player_id = p_player_id
    AND bsp.team_id = p_team_id
    AND g.status = 'completed'
    AND EXTRACT(YEAR FROM g.game_date)::integer = p_season_year;

  IF v_ip > 0 THEN
    v_era := ROUND(9.0 * v_er / v_ip, 2);
    v_whip := ROUND((v_bb_allowed + v_h_allowed)::numeric / v_ip, 3);
    v_k9 := ROUND(9.0 * v_k_thrown / v_ip, 2);
    v_bb9 := ROUND(9.0 * v_bb_allowed / v_ip, 2);
  END IF;

  INSERT INTO baseball_player_season_stats (
    player_id, team_id, season_year,
    g, ab, r, h, doubles, triples, hr, rbi, bb, k, sb, cs, hbp, sac, sf,
    ibb, gidp, roe, two_out_rbi, lob,
    avg, obp, slg, ops,
    g_p, gs, w, l, sv, ip, h_allowed, r_allowed, er, bb_allowed, k_thrown, hr_allowed,
    gf, holds, blown_saves, bf, p_hbp, wp,
    era, whip, k9, bb9,
    last_updated
  )
  VALUES (
    p_player_id, p_team_id, p_season_year,
    v_g, v_ab, v_r, v_h, v_doubles, v_triples, v_hr, v_rbi, v_bb, v_k, v_sb, v_cs, v_hbp, v_sac, v_sf,
    v_ibb, v_gidp, v_roe, v_two_out_rbi, v_lob,
    v_avg, v_obp, v_slg, v_ops,
    v_g_p, 0, v_w, v_l, v_sv, v_ip, v_h_allowed, v_r_allowed, v_er, v_bb_allowed, v_k_thrown, v_hr_allowed,
    v_gf, v_holds, v_blown, v_bf, v_p_hbp, v_wp,
    v_era, v_whip, v_k9, v_bb9,
    now()
  )
  ON CONFLICT (player_id, team_id, season_year)
  DO UPDATE SET
    g = EXCLUDED.g, ab = EXCLUDED.ab, r = EXCLUDED.r, h = EXCLUDED.h,
    doubles = EXCLUDED.doubles, triples = EXCLUDED.triples, hr = EXCLUDED.hr,
    rbi = EXCLUDED.rbi, bb = EXCLUDED.bb, k = EXCLUDED.k, sb = EXCLUDED.sb,
    cs = EXCLUDED.cs, hbp = EXCLUDED.hbp, sac = EXCLUDED.sac, sf = EXCLUDED.sf,
    ibb = EXCLUDED.ibb, gidp = EXCLUDED.gidp, roe = EXCLUDED.roe,
    two_out_rbi = EXCLUDED.two_out_rbi, lob = EXCLUDED.lob,
    avg = EXCLUDED.avg, obp = EXCLUDED.obp, slg = EXCLUDED.slg, ops = EXCLUDED.ops,
    g_p = EXCLUDED.g_p, w = EXCLUDED.w, l = EXCLUDED.l, sv = EXCLUDED.sv,
    ip = EXCLUDED.ip, h_allowed = EXCLUDED.h_allowed, r_allowed = EXCLUDED.r_allowed,
    er = EXCLUDED.er, bb_allowed = EXCLUDED.bb_allowed, k_thrown = EXCLUDED.k_thrown,
    hr_allowed = EXCLUDED.hr_allowed,
    gf = EXCLUDED.gf, holds = EXCLUDED.holds, blown_saves = EXCLUDED.blown_saves,
    bf = EXCLUDED.bf, p_hbp = EXCLUDED.p_hbp, wp = EXCLUDED.wp,
    era = EXCLUDED.era, whip = EXCLUDED.whip, k9 = EXCLUDED.k9, bb9 = EXCLUDED.bb9,
    last_updated = now();
END;
$$;

ALTER FUNCTION "public"."recalculate_baseball_season_stats"("p_player_id" "uuid", "p_team_id" "uuid", "p_season_year" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recalculate_round_strokes_gained"("p_round_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_player_id UUID; v_is_test BOOLEAN; v_shot_count INTEGER;
  v_sg_off_tee NUMERIC := 0; v_sg_approach NUMERIC := 0; v_sg_around NUMERIC := 0;
  v_sg_putting NUMERIC := 0; v_sg_total NUMERIC := 0;
  v_scale NUMERIC := 1.0;
BEGIN
  PERFORM set_config('helm.golf_lifecycle_write', 'stats_cache', true);
  SELECT player_id, is_test INTO v_player_id, v_is_test FROM golf_rounds WHERE id = p_round_id;
  IF NOT FOUND THEN RETURN; END IF;

  -- A test (QA / demo) round carries no strokes gained: NULL keeps it out of
  -- the player cache and Standing, which aggregate only non-null SG.
  IF v_is_test THEN
    UPDATE golf_round_stats_cache SET strokes_gained_total=NULL, strokes_gained_tee=NULL,
      strokes_gained_approach=NULL, strokes_gained_around_green=NULL,
      strokes_gained_putting=NULL, updated_at=now()
    WHERE round_id=p_round_id AND (
      strokes_gained_total IS NOT NULL OR strokes_gained_tee IS NOT NULL
      OR strokes_gained_approach IS NOT NULL OR strokes_gained_around_green IS NOT NULL
      OR strokes_gained_putting IS NOT NULL);
    UPDATE golf_rounds SET strokes_gained_total=NULL, strokes_gained_tee=NULL,
      strokes_gained_approach=NULL, strokes_gained_around_green=NULL, strokes_gained_putting=NULL
    WHERE id=p_round_id AND (
      strokes_gained_total IS NOT NULL OR strokes_gained_tee IS NOT NULL
      OR strokes_gained_approach IS NOT NULL OR strokes_gained_around_green IS NOT NULL
      OR strokes_gained_putting IS NOT NULL);
    RETURN;
  END IF;

  v_scale := sg_scale_for_player(v_player_id);

  SELECT COUNT(*) INTO v_shot_count FROM golf_shots gs
  WHERE gs.round_id = p_round_id AND gs.shot_type IS NOT NULL AND gs.lie_before IS NOT NULL
    AND gs.distance_to_hole_before IS NOT NULL AND gs.distance_to_hole_before > 0
    AND (gs.distance_to_hole_after IS NOT NULL OR gs.putt_made = TRUE OR gs.result IN ('holed','hole'));
  IF v_shot_count > 0 THEN
    WITH normalized AS (
      SELECT gs.shot_type, gs.shot_number, gh.par,
        -- the shot after one the player marked blocked (recovery tap) starts on
        -- Broadie's recovery curve (20261023170000)
        CASE WHEN gs.shot_type='putting' THEN 'green'
          WHEN COALESCE(rc.from_blocked, FALSE) AND sg_normalize_lie(gs.lie_before) IN ('rough','other') THEN 'recovery'
          ELSE sg_normalize_lie(gs.lie_before) END AS lie_before_norm,
        CASE WHEN gs.distance_unit_before='feet' THEN gs.distance_to_hole_before/3.0 ELSE gs.distance_to_hole_before END AS dist_before_yards,
        (gs.putt_made=TRUE OR gs.result IN ('holed','hole')) AS is_holed,
        -- a shot ends where the next non-penalty shot starts; its own recorded
        -- end only for the last shot of the hole (20260928160000)
        CASE WHEN gs.putt_made=TRUE OR gs.result IN ('holed','hole') THEN 0
          WHEN nx.distance_to_hole_before IS NOT NULL THEN
            CASE WHEN nx.distance_unit_before='feet' THEN nx.distance_to_hole_before/3.0 ELSE nx.distance_to_hole_before END
          WHEN gs.distance_to_hole_after IS NOT NULL THEN
            CASE WHEN gs.distance_unit_after='feet' THEN gs.distance_to_hole_after/3.0 ELSE gs.distance_to_hole_after END
          ELSE 0 END AS dist_after_yards,
        CASE WHEN gs.putt_made=TRUE OR gs.result IN ('holed','hole') THEN 'green'
          WHEN nx.distance_to_hole_before IS NOT NULL THEN
            CASE WHEN nx.shot_type='putting' THEN 'green'
              WHEN gs.lie_after_recovery IS TRUE AND NOT COALESCE(gs.is_penalty, FALSE)
                   AND sg_normalize_lie(nx.lie_before) IN ('rough','other')
                   AND NOT EXISTS (SELECT 1 FROM golf_shots pm WHERE pm.hole_id = gs.hole_id
                     AND pm.shot_number > gs.shot_number AND pm.shot_number < nx.shot_number
                     AND COALESCE(pm.is_penalty, FALSE)) THEN 'recovery'
              ELSE sg_normalize_lie(nx.lie_before) END
          WHEN gs.lie_after IS NOT NULL THEN
            CASE WHEN gs.lie_after_recovery IS TRUE AND NOT COALESCE(gs.is_penalty, FALSE)
                 AND sg_normalize_lie(gs.lie_after) IN ('rough','other') THEN 'recovery'
            ELSE sg_normalize_lie(gs.lie_after) END
          ELSE NULL END AS lie_after_norm,
        COALESCE(gs.is_penalty,FALSE) AS is_penalty,
        org.has_origin AS org_found, org.lie_norm AS org_lie_norm, org.dist_yards AS org_dist_yards
      FROM golf_shots gs JOIN golf_holes gh ON gh.id=gs.hole_id
      LEFT JOIN LATERAL (
        SELECT n.shot_number, n.shot_type, n.lie_before, n.distance_to_hole_before, n.distance_unit_before
        FROM golf_shots n
        WHERE n.hole_id = gs.hole_id AND n.shot_number > gs.shot_number
          AND NOT COALESCE(n.is_penalty, FALSE)
          AND n.distance_to_hole_before IS NOT NULL AND n.distance_to_hole_before > 0
          AND (n.lie_before IS NOT NULL OR n.shot_type = 'putting')
        ORDER BY n.shot_number, n.id
        LIMIT 1
      ) nx ON TRUE
      -- recovery tap: this shot is the next shot (same rule as nx) of a
      -- non-penalty shot the player marked blocked (golf_shots.lie_after_recovery)
      LEFT JOIN LATERAL (
        SELECT TRUE AS from_blocked
        FROM golf_shots p
        WHERE NOT COALESCE(gs.is_penalty, FALSE)
          AND gs.distance_to_hole_before > 0 AND (gs.lie_before IS NOT NULL OR gs.shot_type = 'putting')
          AND p.hole_id = gs.hole_id AND p.shot_number < gs.shot_number
          AND p.lie_after_recovery IS TRUE AND NOT COALESCE(p.is_penalty, FALSE)
          AND NOT EXISTS (
            SELECT 1 FROM golf_shots m
            WHERE m.hole_id = gs.hole_id AND m.shot_number > p.shot_number AND m.shot_number < gs.shot_number
              AND (COALESCE(m.is_penalty, FALSE) OR (
                m.distance_to_hole_before IS NOT NULL AND m.distance_to_hole_before > 0
                AND (m.lie_before IS NOT NULL OR m.shot_type = 'putting'))))
        LIMIT 1
      ) rc ON TRUE
      -- where a penalty was earned: the nearest preceding non-penalty shot, else
      -- the nearest following one (TS resolvePenaltyOrigin); no row for a shot
      LEFT JOIN LATERAL (
        SELECT TRUE AS has_origin,
          CASE WHEN o.shot_type='putting' THEN 'green' ELSE sg_normalize_lie(o.lie_before) END AS lie_norm,
          CASE WHEN o.distance_to_hole_before IS NULL THEN NULL
               WHEN o.distance_unit_before='feet' THEN o.distance_to_hole_before/3.0
               ELSE o.distance_to_hole_before END AS dist_yards
        FROM golf_shots o
        WHERE COALESCE(gs.is_penalty, FALSE)
          AND o.hole_id = gs.hole_id AND o.shot_number <> gs.shot_number
          AND NOT COALESCE(o.is_penalty, FALSE) AND COALESCE(o.shot_type, '') <> 'penalty'
        ORDER BY (o.shot_number < gs.shot_number) DESC,
                 CASE WHEN o.shot_number < gs.shot_number THEN -o.shot_number ELSE o.shot_number END, o.id
        LIMIT 1
      ) org ON TRUE
      WHERE gs.round_id=p_round_id
        AND (COALESCE(gs.is_penalty, FALSE)
             OR (gs.shot_type IS NOT NULL AND gs.distance_to_hole_before IS NOT NULL AND gs.distance_to_hole_before>0))
    ),
    attributed AS (
      SELECT normalized.*,
        CASE WHEN org_found THEN org_lie_norm ELSE lie_before_norm END AS pen_lie,
        CASE WHEN org_found THEN org_dist_yards ELSE dist_before_yards END AS pen_dist_yards
      FROM normalized
    ),
    categorized AS (
      SELECT CASE
               WHEN is_penalty THEN
                 CASE WHEN pen_lie='tee' THEN (CASE WHEN par=3 THEN 'approach' ELSE 'off_tee' END)
                      WHEN pen_lie='green' THEN 'around_green'
                      WHEN pen_dist_yards<=50 THEN 'around_green'
                      ELSE 'approach' END
               WHEN shot_type='putting' THEN 'putting'
               WHEN shot_type='tee' THEN (CASE WHEN par=3 THEN 'approach' ELSE 'off_tee' END)
               WHEN shot_type='around_green' THEN 'around_green'
               ELSE 'approach' END AS category,
        CASE WHEN is_penalty THEN 0 ELSE sg_expected_strokes(lie_before_norm,dist_before_yards,v_scale) END AS exp_before,
        CASE WHEN is_penalty THEN 0 WHEN is_holed THEN 0 WHEN dist_after_yards>0 THEN sg_expected_strokes(lie_after_norm,dist_after_yards,v_scale) ELSE 0 END AS exp_after,
        CASE WHEN is_penalty THEN TRUE ELSE (is_holed OR dist_after_yards>0) END AS has_after
      FROM attributed WHERE dist_before_yards>0 OR is_penalty
    )
    SELECT
      ROUND(COALESCE(SUM(CASE WHEN category='off_tee' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
      ROUND(COALESCE(SUM(CASE WHEN category='approach' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
      ROUND(COALESCE(SUM(CASE WHEN category='around_green' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3),
      ROUND(COALESCE(SUM(CASE WHEN category='putting' AND has_after THEN exp_before-exp_after-1 END),0)::NUMERIC,3)
    INTO v_sg_off_tee, v_sg_approach, v_sg_around, v_sg_putting FROM categorized;
  ELSE
    SELECT sg_off_tee, sg_approach, sg_around_green, sg_putting
    INTO v_sg_off_tee, v_sg_approach, v_sg_around, v_sg_putting FROM sg_estimate_from_holes(p_round_id);
  END IF;
  v_sg_total := ROUND((COALESCE(v_sg_off_tee,0)+COALESCE(v_sg_approach,0)+COALESCE(v_sg_around,0)+COALESCE(v_sg_putting,0))::NUMERIC,3);
  INSERT INTO golf_round_stats_cache (id, round_id, player_id, strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting, created_at, updated_at)
  SELECT gen_random_uuid(), p_round_id, v_player_id, v_sg_total, v_sg_off_tee, v_sg_approach, v_sg_around, v_sg_putting, now(), now()
  WHERE NOT EXISTS (SELECT 1 FROM golf_round_stats_cache WHERE round_id=p_round_id);
  UPDATE golf_round_stats_cache SET strokes_gained_total=v_sg_total, strokes_gained_tee=v_sg_off_tee,
    strokes_gained_approach=v_sg_approach, strokes_gained_around_green=v_sg_around,
    strokes_gained_putting=v_sg_putting, updated_at=now() WHERE round_id=p_round_id;
  UPDATE golf_rounds SET strokes_gained_total=v_sg_total, strokes_gained_tee=v_sg_off_tee,
    strokes_gained_approach=v_sg_approach, strokes_gained_around_green=v_sg_around, strokes_gained_putting=v_sg_putting
  WHERE id=p_round_id AND (
    strokes_gained_total IS DISTINCT FROM v_sg_total OR strokes_gained_tee IS DISTINCT FROM v_sg_off_tee
    OR strokes_gained_approach IS DISTINCT FROM v_sg_approach OR strokes_gained_around_green IS DISTINCT FROM v_sg_around
    OR strokes_gained_putting IS DISTINCT FROM v_sg_putting);
END;
$$;

ALTER FUNCTION "public"."recalculate_round_strokes_gained"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recalculate_team_baseball_season_stats"("p_team_id" "uuid", "p_season_year" integer DEFAULT (EXTRACT(year FROM "now"()))::integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_player_id uuid;
BEGIN
  IF current_setting('request.jwt.claims', true) IS NOT NULL
     AND coalesce(auth.role(), '') <> 'service_role'
     AND NOT public.is_baseball_team_coach_v2(p_team_id)
  THEN
    RAISE EXCEPTION 'forbidden: caller is not a coach of team %', p_team_id
      USING ERRCODE = '42501';
  END IF;

  FOR v_player_id IN
    SELECT DISTINCT player_id FROM baseball_team_members WHERE team_id = p_team_id
  LOOP
    PERFORM recalculate_baseball_season_stats(v_player_id, p_team_id, p_season_year);
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."recalculate_team_baseball_season_stats"("p_team_id" "uuid", "p_season_year" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."reclassify_golf_round"("p_round_id" "uuid", "p_round_type" "text", "p_qualifier_id" "uuid", "p_qualifier_round_number" integer) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_round      public.golf_rounds%ROWTYPE;
  v_qualifier  public.golf_qualifiers%ROWTYPE;
  v_updated_id uuid;
  v_is_owner   boolean := false;
  v_is_coach   boolean := false;
  v_round_no   integer;
BEGIN
  IF p_round_type NOT IN ('practice', 'tournament', 'qualifier') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Unsupported round type.';
  END IF;

  SELECT * INTO v_round FROM public.golf_rounds WHERE id = p_round_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF v_round.status NOT IN ('completed', 'in_progress') THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Only a live or submitted round can be re-typed.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.golf_players gp
    WHERE gp.id = v_round.player_id AND gp.user_id = auth.uid()
  ) INTO v_is_owner;
  SELECT public.is_golf_team_coach(v_round.team_id) INTO v_is_coach;

  IF NOT (v_is_owner OR coalesce(v_is_coach, false)) THEN
    RAISE EXCEPTION USING ERRCODE = '42501',
      MESSAGE = 'You do not have permission to change this round.';
  END IF;

  IF p_round_type = 'qualifier' THEN
    IF p_qualifier_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'A qualifier round must be attached to a qualifier.';
    END IF;

    SELECT * INTO v_qualifier FROM public.golf_qualifiers WHERE id = p_qualifier_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'That qualifier does not exist.';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.golf_qualifier_entries e
      WHERE e.qualifier_id = p_qualifier_id AND e.player_id = v_round.player_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501',
        MESSAGE = 'This player is not entered in that qualifier.';
    END IF;

    IF v_round.team_id IS NOT NULL
      AND v_qualifier.team_id IS DISTINCT FROM v_round.team_id THEN
      RAISE EXCEPTION USING ERRCODE = '42501',
        MESSAGE = 'That qualifier belongs to a different team.';
    END IF;

    -- REMOVED 2026-08-31: the refusal on v_qualifier.status = 'completed'.
    -- Owner instruction: no time limit on correcting what a round counts toward.

    v_round_no := coalesce(p_qualifier_round_number, v_round.qualifier_round_number, 1);
    IF v_round_no < 1 OR v_round_no > coalesce(v_qualifier.num_rounds, 1) THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'That round number is outside this qualifier.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.golf_rounds r
      WHERE r.qualifier_id = p_qualifier_id
        AND r.player_id = v_round.player_id
        AND r.qualifier_round_number = v_round_no
        AND r.status <> 'abandoned'
        AND r.id <> p_round_id
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '23505',
        MESSAGE = 'That qualifier round number is already taken by another round.';
    END IF;
  END IF;

  PERFORM set_config('helm.golf_lifecycle_write', 'reclassify', true);

  UPDATE public.golf_rounds
  SET round_type = p_round_type,
      qualifier_id = CASE WHEN p_round_type = 'qualifier' THEN p_qualifier_id ELSE NULL END,
      qualifier_round_number = CASE WHEN p_round_type = 'qualifier' THEN v_round_no ELSE NULL END
  WHERE id = p_round_id
  RETURNING id INTO v_updated_id;

  RETURN v_updated_id;
END;
$$;

ALTER FUNCTION "public"."reclassify_golf_round"("p_round_id" "uuid", "p_round_type" "text", "p_qualifier_id" "uuid", "p_qualifier_round_number" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION public.recompute_golf_round_totals(p_round_id uuid) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE golf_rounds r
  SET
    -- NULL when no hole has a putt count: "not recorded", never 0 putts.
    total_putts = t.sum_putts,
    total_gir = COALESCE(t.sum_gir, 0),
    total_gir_possible = COALESCE(t.cnt_gir_known, 0),
    total_fairways_hit = COALESCE(t.sum_fwy_hit, 0),
    total_fairways = COALESCE(t.cnt_par4plus, 0),
    -- totals follow holes (20261114090100): on a completed round whose hole
    -- rows number holes_played and are all scored, total_score and
    -- score_to_par are the holes' own sums, as round-submit.ts computes them.
    -- Anything else (an in-progress save, the middle of a submit's hole
    -- rewrite) keeps what is stored.
    total_score = CASE
      WHEN r.status = 'completed'
       AND t.helm_holes > 0
       AND t.helm_holes = r.holes_played
       AND t.helm_scored = t.helm_holes
      THEN t.helm_score_sum
      ELSE r.total_score
    END,
    score_to_par = CASE
      WHEN r.status = 'completed'
       AND t.helm_holes > 0
       AND t.helm_holes = r.holes_played
       AND t.helm_scored = t.helm_holes
      THEN t.helm_score_sum - t.helm_par_sum
      ELSE r.score_to_par
    END
  FROM (
    SELECT
      SUM(h.putts) AS sum_putts,
      COUNT(*) AS helm_holes,
      COUNT(h.score) AS helm_scored,
      SUM(h.score) AS helm_score_sum,
      SUM(h.par) AS helm_par_sum,
      -- One GIR rule (20261115230000): public.golf_hole_gir, the function the
      -- hole's own flag is written by (shots when they record the whole hole,
      -- else score minus putts). A hole it cannot read is in neither count.
      SUM(CASE WHEN g.gir IS TRUE THEN 1 ELSE 0 END) AS sum_gir,
      SUM(CASE WHEN g.gir IS NOT NULL THEN 1 ELSE 0 END) AS cnt_gir_known,
      SUM(CASE WHEN h.par >= 4 AND h.fairway_hit = true THEN 1 ELSE 0 END) AS sum_fwy_hit,
      -- denominator: par-4/5 holes with a recorded fairway result (was: all par-4/5)
      SUM(CASE WHEN h.par >= 4 AND h.fairway_hit IS NOT NULL THEN 1 ELSE 0 END) AS cnt_par4plus
    FROM golf_holes AS h
    CROSS JOIN LATERAL (
      SELECT public.golf_hole_gir(
        h.par, h.score, h.putts,
        public.golf_hole_shot_to_green(h.round_id, h.hole_number, h.score)
      ) AS gir
    ) AS g
    WHERE h.round_id = p_round_id
  ) t
  WHERE r.id = p_round_id;
END
$$;

ALTER FUNCTION "public"."recompute_golf_round_totals"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."recompute_team_sg"("p_team_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE r RECORD; pid UUID;
BEGIN
  FOR r IN
    SELECT gr.id FROM golf_rounds gr
    JOIN golf_team_members tm ON tm.player_id = gr.player_id AND tm.status='active'
    WHERE tm.team_id = p_team_id AND gr.status = 'completed'
  LOOP
    PERFORM recalculate_round_strokes_gained(r.id);
  END LOOP;

  FOR pid IN
    SELECT tm.player_id FROM golf_team_members tm
    WHERE tm.team_id = p_team_id AND tm.status='active'
  LOOP
    PERFORM refresh_player_stats_cache(pid);
  END LOOP;

  PERFORM refresh_player_standing(ARRAY[p_team_id]);
  PERFORM refresh_player_standing_round_metrics(ARRAY[p_team_id]);
  PERFORM refresh_player_standing_shot_metrics(ARRAY[p_team_id]);
END;
$$;

ALTER FUNCTION "public"."recompute_team_sg"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_error_event"("p_service" "text", "p_environment" "text", "p_runtime" "text", "p_feature" "text", "p_action" "text", "p_operation" "text", "p_severity" "text", "p_expectedness" "text", "p_retryability" "text", "p_fingerprint" "text", "p_normalized_message" "text", "p_terminal" boolean DEFAULT true, "p_release_sha" "text" DEFAULT NULL::"text", "p_sport" "text" DEFAULT NULL::"text", "p_journey" "text" DEFAULT NULL::"text", "p_relation_name" "text" DEFAULT NULL::"text", "p_rpc_name" "text" DEFAULT NULL::"text", "p_function_name" "text" DEFAULT NULL::"text", "p_bucket_class" "text" DEFAULT NULL::"text", "p_error_code" "text" DEFAULT NULL::"text", "p_sqlstate" "text" DEFAULT NULL::"text", "p_postgrest_code" "text" DEFAULT NULL::"text", "p_auth_code" "text" DEFAULT NULL::"text", "p_storage_code" "text" DEFAULT NULL::"text", "p_http_status" integer DEFAULT NULL::integer, "p_safe_details" "text" DEFAULT NULL::"text", "p_safe_hint" "text" DEFAULT NULL::"text", "p_helm_trace_id" "text" DEFAULT NULL::"text", "p_sentry_trace_id" "text" DEFAULT NULL::"text", "p_sentry_span_id" "text" DEFAULT NULL::"text", "p_duration_ms" integer DEFAULT NULL::integer, "p_attempt" integer DEFAULT NULL::integer, "p_safe_metadata" "jsonb" DEFAULT '{}'::"jsonb", "p_force_individual_row" boolean DEFAULT false) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_id uuid;
  v_bucket timestamptz := date_trunc('hour', clock_timestamp());
  -- helm_private.trace_safe_metadata already exists (20260825200811) and
  -- strips the same accidental top-level secret keys; reused rather than
  -- redefined so the two observability writers cannot drift apart on this
  -- one rule.
  v_safe_metadata jsonb := helm_private.trace_safe_metadata(p_safe_metadata);
begin
  if p_force_individual_row then
    insert into helm_debug.db_error_events (
      service, environment, runtime, feature, action, operation, severity,
      expectedness, retryability, fingerprint, normalized_message, terminal,
      release_sha, sport, journey, relation_name, rpc_name, function_name,
      bucket_class, error_code, sqlstate, postgrest_code, auth_code,
      storage_code, http_status, safe_details, safe_hint, helm_trace_id,
      sentry_trace_id, sentry_span_id, duration_ms, attempt, safe_metadata,
      bucket_started_at, is_individual
    ) values (
      p_service, p_environment, p_runtime, p_feature, p_action, p_operation,
      p_severity, p_expectedness, p_retryability, p_fingerprint,
      p_normalized_message, p_terminal, p_release_sha, p_sport, p_journey,
      p_relation_name, p_rpc_name, p_function_name, p_bucket_class,
      p_error_code, p_sqlstate, p_postgrest_code, p_auth_code,
      p_storage_code, p_http_status, p_safe_details, p_safe_hint,
      p_helm_trace_id, p_sentry_trace_id, p_sentry_span_id, p_duration_ms,
      p_attempt, v_safe_metadata, v_bucket, true
    )
    returning id into v_id;
    return v_id;
  end if;

  insert into helm_debug.db_error_events (
    service, environment, runtime, feature, action, operation, severity,
    expectedness, retryability, fingerprint, normalized_message, terminal,
    release_sha, sport, journey, relation_name, rpc_name, function_name,
    bucket_class, error_code, sqlstate, postgrest_code, auth_code,
    storage_code, http_status, safe_details, safe_hint, helm_trace_id,
    sentry_trace_id, sentry_span_id, duration_ms, attempt, safe_metadata,
    bucket_started_at
  ) values (
    p_service, p_environment, p_runtime, p_feature, p_action, p_operation,
    p_severity, p_expectedness, p_retryability, p_fingerprint,
    p_normalized_message, p_terminal, p_release_sha, p_sport, p_journey,
    p_relation_name, p_rpc_name, p_function_name, p_bucket_class,
    p_error_code, p_sqlstate, p_postgrest_code, p_auth_code, p_storage_code,
    p_http_status, p_safe_details, p_safe_hint, p_helm_trace_id,
    p_sentry_trace_id, p_sentry_span_id, p_duration_ms, p_attempt,
    v_safe_metadata, v_bucket
  )
  on conflict (fingerprint, bucket_started_at) where not is_individual
  do update set
    occurrence_count = helm_debug.db_error_events.occurrence_count + 1,
    last_seen_at = clock_timestamp(),
    -- Refresh the evidence to the LATEST occurrence, not the first — a
    -- fingerprint's normalized_message/safe_details can legitimately vary
    -- occurrence to occurrence (e.g. a duration or a changed hint), and the
    -- most recent one is the more useful one for triage.
    normalized_message = excluded.normalized_message,
    safe_details = excluded.safe_details,
    safe_hint = excluded.safe_hint,
    duration_ms = excluded.duration_ms,
    attempt = excluded.attempt,
    helm_trace_id = excluded.helm_trace_id,
    sentry_trace_id = excluded.sentry_trace_id,
    sentry_span_id = excluded.sentry_span_id,
    severity = excluded.severity,
    expectedness = excluded.expectedness,
    terminal = excluded.terminal,
    safe_metadata = excluded.safe_metadata
  returning id into v_id;

  return v_id;
end;
$$;

ALTER FUNCTION "public"."record_db_error_event"("p_service" "text", "p_environment" "text", "p_runtime" "text", "p_feature" "text", "p_action" "text", "p_operation" "text", "p_severity" "text", "p_expectedness" "text", "p_retryability" "text", "p_fingerprint" "text", "p_normalized_message" "text", "p_terminal" boolean, "p_release_sha" "text", "p_sport" "text", "p_journey" "text", "p_relation_name" "text", "p_rpc_name" "text", "p_function_name" "text", "p_bucket_class" "text", "p_error_code" "text", "p_sqlstate" "text", "p_postgrest_code" "text", "p_auth_code" "text", "p_storage_code" "text", "p_http_status" integer, "p_safe_details" "text", "p_safe_hint" "text", "p_helm_trace_id" "text", "p_sentry_trace_id" "text", "p_sentry_span_id" "text", "p_duration_ms" integer, "p_attempt" integer, "p_safe_metadata" "jsonb", "p_force_individual_row" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_health_sample"("p_stats_reset_at" timestamp with time zone, "p_connections_total" integer, "p_connections_active" integer, "p_connections_idle_in_tx" integer, "p_connections_waiting_lock" integer, "p_connections_pct_max" numeric, "p_longest_active_ms" integer, "p_longest_idle_in_tx_ms" integer, "p_longest_lock_wait_ms" integer, "p_xact_commit" bigint, "p_xact_rollback" bigint, "p_deadlocks" bigint, "p_conflicts" bigint, "p_tup_returned" bigint, "p_tup_fetched" bigint, "p_tup_inserted" bigint, "p_tup_updated" bigint, "p_tup_deleted" bigint, "p_temp_files" bigint, "p_temp_bytes" bigint, "p_blks_read" bigint, "p_blks_hit" bigint, "p_db_size_bytes" bigint, "p_xact_commit_delta" bigint, "p_xact_rollback_delta" bigint, "p_deadlocks_delta" bigint, "p_conflicts_delta" bigint, "p_tup_returned_delta" bigint, "p_tup_fetched_delta" bigint, "p_tup_inserted_delta" bigint, "p_tup_updated_delta" bigint, "p_tup_deleted_delta" bigint, "p_temp_files_delta" bigint, "p_temp_bytes_delta" bigint, "p_blks_read_delta" bigint, "p_blks_hit_delta" bigint, "p_cache_hit_ratio" numeric, "p_collector_status" "text" DEFAULT 'ok'::"text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_id bigint;
begin
  insert into helm_debug.db_health_samples (
    stats_reset_at, connections_total, connections_active,
    connections_idle_in_tx, connections_waiting_lock, connections_pct_max,
    longest_active_ms, longest_idle_in_tx_ms, longest_lock_wait_ms,
    xact_commit, xact_rollback, deadlocks, conflicts, tup_returned,
    tup_fetched, tup_inserted, tup_updated, tup_deleted, temp_files,
    temp_bytes, blks_read, blks_hit, db_size_bytes, xact_commit_delta,
    xact_rollback_delta, deadlocks_delta, conflicts_delta,
    tup_returned_delta, tup_fetched_delta, tup_inserted_delta,
    tup_updated_delta, tup_deleted_delta, temp_files_delta,
    temp_bytes_delta, blks_read_delta, blks_hit_delta, cache_hit_ratio,
    collector_status
  ) values (
    p_stats_reset_at, p_connections_total, p_connections_active,
    p_connections_idle_in_tx, p_connections_waiting_lock,
    p_connections_pct_max, p_longest_active_ms, p_longest_idle_in_tx_ms,
    p_longest_lock_wait_ms, p_xact_commit, p_xact_rollback, p_deadlocks,
    p_conflicts, p_tup_returned, p_tup_fetched, p_tup_inserted,
    p_tup_updated, p_tup_deleted, p_temp_files, p_temp_bytes, p_blks_read,
    p_blks_hit, p_db_size_bytes, p_xact_commit_delta, p_xact_rollback_delta,
    p_deadlocks_delta, p_conflicts_delta, p_tup_returned_delta,
    p_tup_fetched_delta, p_tup_inserted_delta, p_tup_updated_delta,
    p_tup_deleted_delta, p_temp_files_delta, p_temp_bytes_delta,
    p_blks_read_delta, p_blks_hit_delta, p_cache_hit_ratio,
    coalesce(p_collector_status, 'ok')
  )
  returning id into v_id;

  return v_id;
end;
$$;

ALTER FUNCTION "public"."record_db_health_sample"("p_stats_reset_at" timestamp with time zone, "p_connections_total" integer, "p_connections_active" integer, "p_connections_idle_in_tx" integer, "p_connections_waiting_lock" integer, "p_connections_pct_max" numeric, "p_longest_active_ms" integer, "p_longest_idle_in_tx_ms" integer, "p_longest_lock_wait_ms" integer, "p_xact_commit" bigint, "p_xact_rollback" bigint, "p_deadlocks" bigint, "p_conflicts" bigint, "p_tup_returned" bigint, "p_tup_fetched" bigint, "p_tup_inserted" bigint, "p_tup_updated" bigint, "p_tup_deleted" bigint, "p_temp_files" bigint, "p_temp_bytes" bigint, "p_blks_read" bigint, "p_blks_hit" bigint, "p_db_size_bytes" bigint, "p_xact_commit_delta" bigint, "p_xact_rollback_delta" bigint, "p_deadlocks_delta" bigint, "p_conflicts_delta" bigint, "p_tup_returned_delta" bigint, "p_tup_fetched_delta" bigint, "p_tup_inserted_delta" bigint, "p_tup_updated_delta" bigint, "p_tup_deleted_delta" bigint, "p_temp_files_delta" bigint, "p_temp_bytes_delta" bigint, "p_blks_read_delta" bigint, "p_blks_hit_delta" bigint, "p_cache_hit_ratio" numeric, "p_collector_status" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_lock_incident"("p_kind" "text", "p_severity" "text", "p_role_class" "text", "p_wait_ms" integer, "p_blocked_query_class" "text" DEFAULT NULL::"text", "p_blocking_query_class" "text" DEFAULT NULL::"text", "p_blocked_pid_count" integer DEFAULT NULL::integer, "p_relation_name" "text" DEFAULT NULL::"text", "p_feature" "text" DEFAULT NULL::"text", "p_action" "text" DEFAULT NULL::"text", "p_release_sha" "text" DEFAULT NULL::"text", "p_helm_trace_id" "text" DEFAULT NULL::"text", "p_safe_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_id bigint;
  v_existing_id bigint;
begin
  select id into v_existing_id
  from helm_debug.db_lock_incidents
  where kind = p_kind
    and blocked_query_class is not distinct from p_blocked_query_class
    and resolved_at is null
    and detected_at >= clock_timestamp() - interval '15 minutes'
  order by detected_at desc
  limit 1;

  if v_existing_id is not null then
    update helm_debug.db_lock_incidents
    set wait_ms = p_wait_ms,
        detected_at = clock_timestamp(),
        severity = p_severity,
        blocking_query_class = coalesce(p_blocking_query_class, blocking_query_class),
        blocked_pid_count = coalesce(p_blocked_pid_count, blocked_pid_count),
        relation_name = coalesce(p_relation_name, relation_name),
        feature = coalesce(p_feature, feature),
        action = coalesce(p_action, action),
        release_sha = coalesce(p_release_sha, release_sha),
        helm_trace_id = coalesce(p_helm_trace_id, helm_trace_id),
        safe_metadata = coalesce(p_safe_metadata, safe_metadata)
    where id = v_existing_id;
    return v_existing_id;
  end if;

  insert into helm_debug.db_lock_incidents (
    kind, severity, role_class, wait_ms, blocked_query_class,
    blocking_query_class, blocked_pid_count, relation_name, feature,
    action, release_sha, helm_trace_id, safe_metadata
  ) values (
    p_kind, p_severity, p_role_class, p_wait_ms, p_blocked_query_class,
    p_blocking_query_class, p_blocked_pid_count, p_relation_name, p_feature,
    p_action, p_release_sha, p_helm_trace_id, coalesce(p_safe_metadata, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;

ALTER FUNCTION "public"."record_db_lock_incident"("p_kind" "text", "p_severity" "text", "p_role_class" "text", "p_wait_ms" integer, "p_blocked_query_class" "text", "p_blocking_query_class" "text", "p_blocked_pid_count" integer, "p_relation_name" "text", "p_feature" "text", "p_action" "text", "p_release_sha" "text", "p_helm_trace_id" "text", "p_safe_metadata" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_platform_sample"("p_db_up" smallint, "p_cpu_pct" numeric, "p_memory_pct" numeric, "p_connections_used" integer, "p_connections_max" integer, "p_pool_saturation_pct" numeric, "p_wal_or_replication_lag_seconds" numeric, "p_io_pressure" numeric, "p_db_size_bytes" bigint, "p_autovacuum_or_bloat_signal" numeric, "p_postgrest_pool_used" integer, "p_postgrest_pool_max" integer, "p_postgrest_pool_saturation_pct" numeric, "p_auth_pool_used" integer, "p_auth_pool_max" integer, "p_auth_pool_saturation_pct" numeric, "p_realtime_subscriptions" integer, "p_source_status" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_id bigint;
begin
  insert into helm_debug.db_platform_samples (
    db_up, cpu_pct, memory_pct, connections_used, connections_max,
    pool_saturation_pct, wal_or_replication_lag_seconds, io_pressure,
    db_size_bytes, autovacuum_or_bloat_signal, postgrest_pool_used,
    postgrest_pool_max, postgrest_pool_saturation_pct, auth_pool_used,
    auth_pool_max, auth_pool_saturation_pct, realtime_subscriptions,
    source_status
  ) values (
    p_db_up, p_cpu_pct, p_memory_pct, p_connections_used, p_connections_max,
    p_pool_saturation_pct, p_wal_or_replication_lag_seconds, p_io_pressure,
    p_db_size_bytes, p_autovacuum_or_bloat_signal, p_postgrest_pool_used,
    p_postgrest_pool_max, p_postgrest_pool_saturation_pct, p_auth_pool_used,
    p_auth_pool_max, p_auth_pool_saturation_pct, p_realtime_subscriptions,
    coalesce(p_source_status, 'unreachable')
  )
  returning id into v_id;

  return v_id;
end;
$$;

ALTER FUNCTION "public"."record_db_platform_sample"("p_db_up" smallint, "p_cpu_pct" numeric, "p_memory_pct" numeric, "p_connections_used" integer, "p_connections_max" integer, "p_pool_saturation_pct" numeric, "p_wal_or_replication_lag_seconds" numeric, "p_io_pressure" numeric, "p_db_size_bytes" bigint, "p_autovacuum_or_bloat_signal" numeric, "p_postgrest_pool_used" integer, "p_postgrest_pool_max" integer, "p_postgrest_pool_saturation_pct" numeric, "p_auth_pool_used" integer, "p_auth_pool_max" integer, "p_auth_pool_saturation_pct" numeric, "p_realtime_subscriptions" integer, "p_source_status" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_stat_snapshot"("p_sampled_at" timestamp with time zone, "p_stats_reset_at" timestamp with time zone, "p_delta_rows" "jsonb", "p_prior_state_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_row jsonb;
  v_count integer := 0;
begin
  for v_row in select * from jsonb_array_elements(coalesce(p_delta_rows, '[]'::jsonb))
  loop
    insert into helm_debug.db_stat_deltas (
      sampled_at, stats_reset_at, queryid, safe_query_class, source_class,
      calls_delta, total_exec_ms_delta, mean_exec_ms_window,
      max_exec_ms_observed, rows_delta, wal_bytes_delta,
      shared_blks_hit_delta, shared_blks_read_delta, temp_blks_read_delta,
      temp_blks_written_delta, regression_flags, baseline_status
    ) values (
      p_sampled_at, p_stats_reset_at,
      v_row ->> 'queryid',
      v_row ->> 'safeQueryClass',
      v_row ->> 'sourceClass',
      nullif(v_row ->> 'callsDelta', '')::bigint,
      nullif(v_row ->> 'totalExecMsDelta', '')::numeric,
      nullif(v_row ->> 'meanExecMsWindow', '')::numeric,
      nullif(v_row ->> 'maxExecMsObserved', '')::numeric,
      nullif(v_row ->> 'rowsDelta', '')::bigint,
      nullif(v_row ->> 'walBytesDelta', '')::bigint,
      nullif(v_row ->> 'sharedBlksHitDelta', '')::bigint,
      nullif(v_row ->> 'sharedBlksReadDelta', '')::bigint,
      nullif(v_row ->> 'tempBlksReadDelta', '')::bigint,
      nullif(v_row ->> 'tempBlksWrittenDelta', '')::bigint,
      coalesce(
        array(select jsonb_array_elements_text(v_row -> 'regressionFlags')),
        '{}'
      ),
      coalesce(v_row ->> 'baselineStatus', 'collecting')
    );
    v_count := v_count + 1;
  end loop;

  for v_row in select * from jsonb_array_elements(coalesce(p_prior_state_rows, '[]'::jsonb))
  loop
    insert into helm_debug.db_stat_prior_state (
      queryid, last_seen_at, stats_reset_at, calls, total_exec_ms, rows,
      shared_blks_hit, shared_blks_read, temp_blks_read, temp_blks_written,
      wal_bytes, mean_exec_ms_baseline, max_exec_ms_baseline,
      rows_per_call_baseline, sample_count, baseline_status
    ) values (
      v_row ->> 'queryid', p_sampled_at, p_stats_reset_at,
      (v_row ->> 'calls')::bigint,
      (v_row ->> 'totalExecMs')::numeric,
      (v_row ->> 'rows')::bigint,
      (v_row ->> 'sharedBlksHit')::bigint,
      (v_row ->> 'sharedBlksRead')::bigint,
      (v_row ->> 'tempBlksRead')::bigint,
      (v_row ->> 'tempBlksWritten')::bigint,
      (v_row ->> 'walBytes')::bigint,
      nullif(v_row ->> 'meanExecMsBaseline', '')::numeric,
      nullif(v_row ->> 'maxExecMsBaseline', '')::numeric,
      nullif(v_row ->> 'rowsPerCallBaseline', '')::numeric,
      coalesce((v_row ->> 'sampleCount')::integer, 0),
      coalesce(v_row ->> 'baselineStatus', 'collecting')
    )
    on conflict (queryid) do update set
      last_seen_at = excluded.last_seen_at,
      stats_reset_at = excluded.stats_reset_at,
      calls = excluded.calls,
      total_exec_ms = excluded.total_exec_ms,
      rows = excluded.rows,
      shared_blks_hit = excluded.shared_blks_hit,
      shared_blks_read = excluded.shared_blks_read,
      temp_blks_read = excluded.temp_blks_read,
      temp_blks_written = excluded.temp_blks_written,
      wal_bytes = excluded.wal_bytes,
      mean_exec_ms_baseline = excluded.mean_exec_ms_baseline,
      max_exec_ms_baseline = excluded.max_exec_ms_baseline,
      rows_per_call_baseline = excluded.rows_per_call_baseline,
      sample_count = excluded.sample_count,
      baseline_status = excluded.baseline_status;
  end loop;

  return v_count;
end;
$$;

ALTER FUNCTION "public"."record_db_stat_snapshot"("p_sampled_at" timestamp with time zone, "p_stats_reset_at" timestamp with time zone, "p_delta_rows" "jsonb", "p_prior_state_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_db_table_samples"("p_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'helm_debug'
    AS $$
declare
  v_row jsonb;
  v_count integer := 0;
begin
  for v_row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    insert into helm_debug.db_table_samples (
      relation_name, n_live_tup, n_dead_tup, dead_ratio, last_autovacuum,
      last_autoanalyze, seq_scan, idx_scan, n_tup_ins, n_tup_upd, n_tup_del,
      total_bytes, index_bytes, n_dead_tup_delta, seq_scan_delta,
      idx_scan_delta, n_tup_ins_delta, n_tup_upd_delta, n_tup_del_delta,
      collector_status
    ) values (
      v_row ->> 'relationName',
      (v_row ->> 'nLiveTup')::bigint,
      (v_row ->> 'nDeadTup')::bigint,
      nullif(v_row ->> 'deadRatio', '')::numeric,
      nullif(v_row ->> 'lastAutovacuum', '')::timestamptz,
      nullif(v_row ->> 'lastAutoanalyze', '')::timestamptz,
      (v_row ->> 'seqScan')::bigint,
      (v_row ->> 'idxScan')::bigint,
      (v_row ->> 'nTupIns')::bigint,
      (v_row ->> 'nTupUpd')::bigint,
      (v_row ->> 'nTupDel')::bigint,
      (v_row ->> 'totalBytes')::bigint,
      (v_row ->> 'indexBytes')::bigint,
      nullif(v_row ->> 'nDeadTupDelta', '')::bigint,
      nullif(v_row ->> 'seqScanDelta', '')::bigint,
      nullif(v_row ->> 'idxScanDelta', '')::bigint,
      nullif(v_row ->> 'nTupInsDelta', '')::bigint,
      nullif(v_row ->> 'nTupUpdDelta', '')::bigint,
      nullif(v_row ->> 'nTupDelDelta', '')::bigint,
      coalesce(v_row ->> 'collectorStatus', 'ok')
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

ALTER FUNCTION "public"."record_db_table_samples"("p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."record_round_coachhelm_terminal_state"("p_round_id" "uuid", "p_analyzed_at" timestamp with time zone, "p_failed_at" timestamp with time zone, "p_failure_reason" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE updated_round_id uuid;
BEGIN
  PERFORM set_config('helm.golf_lifecycle_write', 'coachhelm_terminal', true);
  UPDATE public.golf_rounds
  SET coachhelm_analyzed_at = p_analyzed_at, coachhelm_failed_at = p_failed_at, coachhelm_failure_reason = p_failure_reason
  WHERE id = p_round_id AND status = 'completed'
  RETURNING id INTO updated_round_id;
  RETURN updated_round_id;
END;
$$;

ALTER FUNCTION "public"."record_round_coachhelm_terminal_state"("p_round_id" "uuid", "p_analyzed_at" timestamp with time zone, "p_failed_at" timestamp with time zone, "p_failure_reason" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."record_round_coachhelm_terminal_state"("p_round_id" "uuid", "p_analyzed_at" timestamp with time zone, "p_failed_at" timestamp with time zone, "p_failure_reason" "text") IS 'Service-only terminal metadata writer for completed-round CoachHelm
processing.';

CREATE OR REPLACE FUNCTION "public"."refresh_crm_coach_engagement"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Transaction-scoped: released on COMMIT *and* on ROLLBACK, so a failed
  -- refresh cannot strand the lock in a pooled PostgREST connection.
  PERFORM pg_advisory_xact_lock(7777);
  REFRESH MATERIALIZED VIEW CONCURRENTLY crm_coach_engagement;
END; $$;

ALTER FUNCTION "public"."refresh_crm_coach_engagement"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."refresh_player_standing"("p_team_ids" "uuid"[]) RETURNS TABLE("metric_id" "text", "rows_upserted" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_bindings text[][] := ARRAY[
    ['sg_total',                  'cache.sg_total_per_round',          'higher_better'],
    ['sg_ott',                    'cache.sg_tee_per_round',            'higher_better'],
    ['sg_approach',               'cache.sg_approach_per_round',       'higher_better'],
    ['sg_around_green',           'cache.sg_around_green_per_round',   'higher_better'],
    ['sg_putting',                'cache.sg_putting_per_round',        'higher_better'],
    ['putts_made_3_5ft_pct',      'cache.putt_make_pct_3_5ft',         'higher_better'],
    ['putts_made_5_10ft_pct',     'cache.putt_make_pct_5_10ft',        'higher_better'],
    ['putts_made_10_15ft_pct',    'cache.putt_make_pct_10_15ft',       'higher_better'],
    ['gir_pct',                   'cache.gir_percentage',              'higher_better'],
    ['scrambling_pct_sand',       'cache.sand_save_percentage',        'higher_better'],
    ['penalty_rate_per_round',    'cache.penalty_strokes_per_round',   'lower_better'],
    ['big_number_rate',           'CASE WHEN COALESCE(cache.eagles,0)+COALESCE(cache.birdies,0)+COALESCE(cache.pars,0)+COALESCE(cache.bogeys,0)+COALESCE(cache.double_bogeys,0)+COALESCE(cache.triple_plus,0) > 0 THEN 100.0 * (COALESCE(cache.double_bogeys,0)+COALESCE(cache.triple_plus,0))::numeric / (COALESCE(cache.eagles,0)+COALESCE(cache.birdies,0)+COALESCE(cache.pars,0)+COALESCE(cache.bogeys,0)+COALESCE(cache.double_bogeys,0)+COALESCE(cache.triple_plus,0)) ELSE NULL END',
                                                                       'lower_better'],
    ['scoring_par_3',             'cache.par3_average',                'lower_better'],
    ['scoring_par_4',             'cache.par4_average',                'lower_better'],
    ['scoring_par_5',             'cache.par5_average',                'lower_better'],
    ['putts_made_15_25ft_pct',    'cache.putt_make_pct_15_25ft',       'higher_better'],
    ['putts_made_25_plus_ft_pct', 'cache.putt_make_pct_25_plus_ft',    'higher_better']
  ];
  v_n int := array_length(v_bindings, 1);
  v_i int; v_metric text; v_expr text; v_dir text; v_rank_order text; v_sql text; v_rows bigint;
  v_min_cohort_n constant int := 8;
  v_min_team_n constant int := 5;
BEGIN
  IF p_team_ids IS NULL OR array_length(p_team_ids, 1) IS NULL THEN RETURN; END IF;
  v_i := 1;
  WHILE v_i <= v_n LOOP
    v_metric := v_bindings[v_i][1];
    v_expr   := v_bindings[v_i][2];
    v_dir    := v_bindings[v_i][3];
    v_rank_order := CASE WHEN v_dir = 'lower_better' THEN 'DESC' ELSE 'ASC' END;
    v_sql := format($q$
      WITH team_values AS (
        SELECT p.id AS player_id, tm.team_id,
               COALESCE(t.gender, 'mens') AS gender,
               (%s) AS player_value
        FROM public.golf_players p
        JOIN public.golf_team_members tm ON tm.player_id = p.id AND tm.status = 'active'::team_member_status
        JOIN public.golf_teams t ON t.id = tm.team_id
        JOIN public.golf_player_stats_cache cache ON cache.player_id = p.id
        WHERE tm.team_id = ANY($1) AND cache.rounds_played >= 5 AND (%s) IS NOT NULL
      ),
      team_stats AS (SELECT team_id, AVG(player_value) AS team_avg, COUNT(*) AS team_n FROM team_values GROUP BY team_id),
      ranked AS (
        SELECT tv.player_id, tv.team_id, tv.gender, tv.player_value, ts.team_avg, ts.team_n,
          100 * (PERCENT_RANK() OVER (PARTITION BY tv.team_id ORDER BY tv.player_value %s)) AS team_pct
        FROM team_values tv JOIN team_stats ts ON ts.team_id = tv.team_id
      ),
      population_values AS (
        SELECT DISTINCT p.id AS player_id,
               COALESCE(t.gender, 'mens') AS gender,
               (%s) AS player_value
        FROM public.golf_players p
        JOIN public.golf_team_members tm ON tm.player_id = p.id AND tm.status = 'active'::team_member_status
        JOIN public.golf_teams t ON t.id = tm.team_id
        JOIN public.golf_player_stats_cache cache ON cache.player_id = p.id
        WHERE cache.rounds_played >= 5 AND (%s) IS NOT NULL
      ),
      pop_stats AS (SELECT gender, AVG(player_value) AS level_avg, COUNT(*) AS level_n FROM population_values GROUP BY gender),
      pop_ranked AS (SELECT player_id, gender, 100 * (PERCENT_RANK() OVER (PARTITION BY gender ORDER BY player_value %s)) AS level_pct FROM population_values),
      pga AS (SELECT pga_tour_value, pga_p50 FROM public.golf_pga_standards WHERE metric_id = $2 ORDER BY season DESC LIMIT 1)
      INSERT INTO public.golf_player_standing AS s (
        player_id, metric_id, player_value, team_avg, team_n, team_pct,
        level_avg, level_n, level_pct, pga_value, pga_delta, computed_at
      )
      SELECT
        r.player_id, $2::text, r.player_value, r.team_avg, r.team_n::int,
        CASE WHEN r.team_n >= $4 THEN r.team_pct ELSE NULL END,
        CASE WHEN ps.level_n >= $3 THEN ps.level_avg ELSE NULL END,
        ps.level_n::int,
        CASE WHEN ps.level_n >= $3 THEN pr.level_pct ELSE NULL END,
        COALESCE(pga.pga_tour_value, pga.pga_p50),
        r.player_value - COALESCE(pga.pga_tour_value, pga.pga_p50), now()
      FROM ranked r
      JOIN pop_stats ps ON ps.gender = r.gender
      LEFT JOIN pop_ranked pr ON pr.player_id = r.player_id AND pr.gender = r.gender
      CROSS JOIN pga
      WHERE COALESCE(pga.pga_tour_value, pga.pga_p50) IS NOT NULL
      ON CONFLICT (player_id, metric_id) DO UPDATE
      SET player_value = EXCLUDED.player_value, team_avg = EXCLUDED.team_avg, team_n = EXCLUDED.team_n,
          team_pct = EXCLUDED.team_pct, level_avg = EXCLUDED.level_avg, level_n = EXCLUDED.level_n,
          level_pct = EXCLUDED.level_pct, pga_value = EXCLUDED.pga_value, pga_delta = EXCLUDED.pga_delta, computed_at = now();
    $q$, v_expr, v_expr, v_rank_order, v_expr, v_expr, v_rank_order);
    EXECUTE v_sql USING p_team_ids, v_metric, v_min_cohort_n, v_min_team_n;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    metric_id := v_metric; rows_upserted := v_rows; RETURN NEXT;
    v_i := v_i + 1;
  END LOOP;
END;
$_$;

ALTER FUNCTION "public"."refresh_player_standing"("p_team_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."refresh_player_standing"("p_team_ids" "uuid"[]) IS 'v3 W11 + gender-scoped level cohort (audit P3, 2026-06-09). Loops over the metric bindings and upserts golf_player_standing rows for the given team chunk. team_avg/team_pct per team (MIN_TEAM_N=5); level_avg/level_n/level_pct are now an app-wide cohort SCOPED BY golf_teams.gender (MIN_COHORT_N=8) so women and men no longer share a pooled baseline. Trusted SECURITY DEFINER — value expressions come from the function body, not the caller.';

CREATE OR REPLACE FUNCTION "public"."refresh_player_standing_round_metrics"("p_team_ids" "uuid"[]) RETURNS TABLE("out_metric_id" "text", "out_rows_upserted" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_window_days int := 90;
  v_min_rounds int := 5;
  v_rows bigint;
  v_min_team_n constant int := 5;
  v_min_cohort_n constant int := 8;
BEGIN
  IF p_team_ids IS NULL OR array_length(p_team_ids, 1) IS NULL THEN
    RETURN;
  END IF;
  -- NUM-24: pressure gap per src/lib/golf/metrics/pressure-gap.ts: 18-hole
  -- to-par basis and the legacy 'qualifying' spelling. Floors stay 3/3/5.
  -- Q-128: the pressure gap is a score figure (round to par), so a round
  -- posted as a total only counts in it: golf_round_is_score_countable.
  WITH team_values AS (
    SELECT
      p.id AS player_id,
      tm.team_id,
      COALESCE(t.gender, 'mens') AS gender,
      AVG(r.score_to_par::numeric * 18 / NULLIF(COALESCE(r.holes_played, 18), 0)) FILTER (WHERE r.round_type IN ('tournament','qualifier','qualifying'))
        - AVG(r.score_to_par::numeric * 18 / NULLIF(COALESCE(r.holes_played, 18), 0)) FILTER (WHERE r.round_type = 'practice')
        AS player_value
    FROM public.golf_players p
    JOIN public.golf_team_members tm
      ON tm.player_id = p.id
     AND tm.status = 'active'::team_member_status
    JOIN public.golf_teams t
      ON t.id = tm.team_id
    JOIN public.golf_rounds r
      ON r.player_id = p.id
     AND public.golf_round_is_score_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
     AND r.round_date > (CURRENT_DATE - (v_window_days || ' days')::interval)
    WHERE tm.team_id = ANY(p_team_ids)
    GROUP BY p.id, tm.team_id, COALESCE(t.gender, 'mens')
    HAVING
      COUNT(*) FILTER (WHERE r.round_type IN ('tournament','qualifier','qualifying') AND r.score_to_par IS NOT NULL) >= 3
      AND COUNT(*) FILTER (WHERE r.round_type = 'practice' AND r.score_to_par IS NOT NULL) >= 3
      AND COUNT(*) >= v_min_rounds
  ),
  team_stats AS (
    SELECT team_id, AVG(player_value) AS team_avg, COUNT(*) AS team_n
    FROM team_values
    WHERE player_value IS NOT NULL
    GROUP BY team_id
  ),
  ranked AS (
    SELECT
      tv.player_id,
      tv.team_id,
      tv.gender,
      tv.player_value,
      ts.team_avg,
      ts.team_n,
      100 * (PERCENT_RANK() OVER (PARTITION BY tv.team_id ORDER BY tv.player_value DESC)) AS team_pct
    FROM team_values tv
    JOIN team_stats ts ON ts.team_id = tv.team_id
    WHERE tv.player_value IS NOT NULL
  ),
  population_values AS (
    SELECT DISTINCT player_id, gender, player_value FROM (
      SELECT
        p.id AS player_id,
        tm.team_id,
        COALESCE(t.gender, 'mens') AS gender,
        AVG(r.score_to_par::numeric * 18 / NULLIF(COALESCE(r.holes_played, 18), 0)) FILTER (WHERE r.round_type IN ('tournament','qualifier','qualifying'))
          - AVG(r.score_to_par::numeric * 18 / NULLIF(COALESCE(r.holes_played, 18), 0)) FILTER (WHERE r.round_type = 'practice')
          AS player_value
      FROM public.golf_players p
      JOIN public.golf_team_members tm
        ON tm.player_id = p.id
       AND tm.status = 'active'::team_member_status
      JOIN public.golf_teams t
        ON t.id = tm.team_id
      JOIN public.golf_rounds r
        ON r.player_id = p.id
       AND public.golf_round_is_score_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
       AND r.round_date > (CURRENT_DATE - (v_window_days || ' days')::interval)
      GROUP BY p.id, tm.team_id, COALESCE(t.gender, 'mens')
      HAVING
        COUNT(*) FILTER (WHERE r.round_type IN ('tournament','qualifier','qualifying') AND r.score_to_par IS NOT NULL) >= 3
        AND COUNT(*) FILTER (WHERE r.round_type = 'practice' AND r.score_to_par IS NOT NULL) >= 3
        AND COUNT(*) >= v_min_rounds
    ) pop
    WHERE pop.player_value IS NOT NULL
  ),
  pop_stats AS (
    SELECT gender, AVG(player_value) AS level_avg, COUNT(*) AS level_n
    FROM population_values
    GROUP BY gender
  ),
  pop_ranked AS (
    SELECT
      player_id,
      gender,
      100 * (PERCENT_RANK() OVER (PARTITION BY gender ORDER BY player_value DESC)) AS level_pct
    FROM population_values
  ),
  pga AS (
    SELECT pga_tour_value, pga_p50
    FROM public.golf_pga_standards
    WHERE metric_id = 'practice_tournament_delta'
    ORDER BY season DESC
    LIMIT 1
  )
  INSERT INTO public.golf_player_standing AS s (
    player_id, metric_id, player_value, team_avg, team_n, team_pct,
    level_avg, level_n, level_pct,
    pga_value, pga_delta, computed_at
  )
  SELECT
    r.player_id,
    'practice_tournament_delta'::text,
    r.player_value,
    r.team_avg,
    r.team_n::int,
    CASE WHEN r.team_n >= v_min_team_n THEN r.team_pct ELSE NULL END,
    CASE WHEN ps.level_n >= v_min_cohort_n THEN ps.level_avg ELSE NULL END,
    ps.level_n::int,
    CASE WHEN ps.level_n >= v_min_cohort_n THEN pr.level_pct ELSE NULL END,
    COALESCE(pga.pga_tour_value, pga.pga_p50),
    r.player_value - COALESCE(pga.pga_tour_value, pga.pga_p50),
    now()
  FROM ranked r
  JOIN pop_stats ps ON ps.gender = r.gender
  LEFT JOIN pop_ranked pr ON pr.player_id = r.player_id AND pr.gender = r.gender
  CROSS JOIN pga
  WHERE COALESCE(pga.pga_tour_value, pga.pga_p50) IS NOT NULL
  ON CONFLICT (player_id, metric_id) DO UPDATE
  SET player_value = EXCLUDED.player_value,
      team_avg     = EXCLUDED.team_avg,
      team_n       = EXCLUDED.team_n,
      team_pct     = EXCLUDED.team_pct,
      level_avg    = EXCLUDED.level_avg,
      level_n      = EXCLUDED.level_n,
      level_pct    = EXCLUDED.level_pct,
      pga_value    = EXCLUDED.pga_value,
      pga_delta    = EXCLUDED.pga_delta,
      computed_at  = now();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  out_metric_id := 'practice_tournament_delta';
  out_rows_upserted := v_rows;
  RETURN NEXT;
  -- Q-128: the opening-hole gap reads holes, so it keeps the hole rule
  -- (golf_round_is_countable); a total-only round has no holes to read.
  WITH team_values AS (
    SELECT
      p.id AS player_id,
      tm.team_id,
      COALESCE(t.gender, 'mens') AS gender,
      AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number = 1)
        - AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number BETWEEN 2 AND 18)
        AS player_value
    FROM public.golf_players p
    JOIN public.golf_team_members tm
      ON tm.player_id = p.id
     AND tm.status = 'active'::team_member_status
    JOIN public.golf_teams t
      ON t.id = tm.team_id
    JOIN public.golf_rounds r
      ON r.player_id = p.id
     AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
     AND r.round_date > (CURRENT_DATE - (v_window_days || ' days')::interval)
    JOIN public.golf_holes h
      ON h.round_id = r.id
     AND h.score IS NOT NULL
     AND h.par IS NOT NULL
    WHERE tm.team_id = ANY(p_team_ids)
    GROUP BY p.id, tm.team_id, COALESCE(t.gender, 'mens')
    HAVING
      COUNT(DISTINCT r.id) >= v_min_rounds
      AND COUNT(*) FILTER (WHERE h.hole_number = 1) > 0
      AND COUNT(*) FILTER (WHERE h.hole_number BETWEEN 2 AND 18) > 0
  ),
  team_stats AS (
    SELECT team_id, AVG(player_value) AS team_avg, COUNT(*) AS team_n
    FROM team_values
    WHERE player_value IS NOT NULL
    GROUP BY team_id
  ),
  ranked AS (
    SELECT
      tv.player_id,
      tv.team_id,
      tv.gender,
      tv.player_value,
      ts.team_avg,
      ts.team_n,
      100 * (PERCENT_RANK() OVER (PARTITION BY tv.team_id ORDER BY tv.player_value DESC)) AS team_pct
    FROM team_values tv
    JOIN team_stats ts ON ts.team_id = tv.team_id
    WHERE tv.player_value IS NOT NULL
  ),
  population_values AS (
    SELECT DISTINCT player_id, gender, player_value FROM (
      SELECT
        p.id AS player_id,
        tm.team_id,
        COALESCE(t.gender, 'mens') AS gender,
        AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number = 1)
          - AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number BETWEEN 2 AND 18)
          AS player_value
      FROM public.golf_players p
      JOIN public.golf_team_members tm
        ON tm.player_id = p.id
       AND tm.status = 'active'::team_member_status
      JOIN public.golf_teams t
        ON t.id = tm.team_id
      JOIN public.golf_rounds r
        ON r.player_id = p.id
       AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
       AND r.round_date > (CURRENT_DATE - (v_window_days || ' days')::interval)
      JOIN public.golf_holes h
        ON h.round_id = r.id
       AND h.score IS NOT NULL
       AND h.par IS NOT NULL
      GROUP BY p.id, tm.team_id, COALESCE(t.gender, 'mens')
      HAVING
        COUNT(DISTINCT r.id) >= v_min_rounds
        AND COUNT(*) FILTER (WHERE h.hole_number = 1) > 0
        AND COUNT(*) FILTER (WHERE h.hole_number BETWEEN 2 AND 18) > 0
    ) pop
    WHERE pop.player_value IS NOT NULL
  ),
  pop_stats AS (
    SELECT gender, AVG(player_value) AS level_avg, COUNT(*) AS level_n
    FROM population_values
    GROUP BY gender
  ),
  pop_ranked AS (
    SELECT
      player_id,
      gender,
      100 * (PERCENT_RANK() OVER (PARTITION BY gender ORDER BY player_value DESC)) AS level_pct
    FROM population_values
  ),
  pga AS (
    SELECT pga_tour_value, pga_p50
    FROM public.golf_pga_standards
    WHERE metric_id = 'opening_hole_delta'
    ORDER BY season DESC
    LIMIT 1
  )
  INSERT INTO public.golf_player_standing AS s (
    player_id, metric_id, player_value, team_avg, team_n, team_pct,
    level_avg, level_n, level_pct,
    pga_value, pga_delta, computed_at
  )
  SELECT
    r.player_id,
    'opening_hole_delta'::text,
    r.player_value,
    r.team_avg,
    r.team_n::int,
    CASE WHEN r.team_n >= v_min_team_n THEN r.team_pct ELSE NULL END,
    CASE WHEN ps.level_n >= v_min_cohort_n THEN ps.level_avg ELSE NULL END,
    ps.level_n::int,
    CASE WHEN ps.level_n >= v_min_cohort_n THEN pr.level_pct ELSE NULL END,
    COALESCE(pga.pga_tour_value, pga.pga_p50),
    r.player_value - COALESCE(pga.pga_tour_value, pga.pga_p50),
    now()
  FROM ranked r
  JOIN pop_stats ps ON ps.gender = r.gender
  LEFT JOIN pop_ranked pr ON pr.player_id = r.player_id AND pr.gender = r.gender
  CROSS JOIN pga
  WHERE COALESCE(pga.pga_tour_value, pga.pga_p50) IS NOT NULL
  ON CONFLICT (player_id, metric_id) DO UPDATE
  SET player_value = EXCLUDED.player_value,
      team_avg     = EXCLUDED.team_avg,
      team_n       = EXCLUDED.team_n,
      team_pct     = EXCLUDED.team_pct,
      level_avg    = EXCLUDED.level_avg,
      level_n      = EXCLUDED.level_n,
      level_pct    = EXCLUDED.level_pct,
      pga_value    = EXCLUDED.pga_value,
      pga_delta    = EXCLUDED.pga_delta,
      computed_at  = now();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  out_metric_id := 'opening_hole_delta';
  out_rows_upserted := v_rows;
  RETURN NEXT;
END;
$$;

ALTER FUNCTION "public"."refresh_player_standing_round_metrics"("p_team_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."refresh_player_standing_round_metrics"("p_team_ids" "uuid"[]) IS 'v3 W24 prep + cohort baseline (SC3, 2026-06-06) + gender-scoped level cohort (audit P3, 2026-06-09). Round-level standing for practice_tournament_delta + opening_hole_delta with per-team team_avg/team_pct AND an app-wide college-population level_avg/level_n/level_pct now SCOPED BY golf_teams.gender (MIN_COHORT_N=8) so women and men no longer share a pooled baseline. team_pct is NULLed when team_n<5 (tiny-N percentile guard, EC-2). Companion to refresh_player_standing. Same (metric_id, rows_upserted) return shape (aliased out_*). pg-2 (2026-06-09): pressure buckets gated at >=3 to match the TS MIN_ROUNDS_PER_BUCKET floor.';

CREATE OR REPLACE FUNCTION "public"."refresh_player_standing_shot_metrics"("p_team_ids" "uuid"[]) RETURNS TABLE("out_metric_id" "text", "out_rows_upserted" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_bands text[][] := ARRAY[
    ['approach_proximity_50_125ft',   '50',  '125'],
    ['approach_proximity_125_175ft',  '125', '175'],
    ['approach_proximity_175_plus_ft','175', '100000']
  ];
  v_n int := array_length(v_bands, 1);
  v_i int;
  v_metric text;
  v_lo numeric;
  v_hi numeric;
  v_rows bigint;
  v_min_greens constant int := 3;
  v_min_cohort_n constant int := 8;
  v_min_team_n constant int := 5;
BEGIN
  IF p_team_ids IS NULL OR array_length(p_team_ids, 1) IS NULL THEN
    RETURN;
  END IF;
  v_i := 1;
  WHILE v_i <= v_n LOOP
    v_metric := v_bands[v_i][1];
    v_lo := v_bands[v_i][2]::numeric;
    v_hi := v_bands[v_i][3]::numeric;
    WITH base AS (
      SELECT
        p.id AS player_id,
        AVG(
          CASE WHEN lower(coalesce(s.distance_unit_after, 'feet')) = 'yards'
               THEN s.distance_to_hole_after * 3.0
               ELSE s.distance_to_hole_after END
        ) AS player_value,
        COUNT(*) AS greens
      FROM public.golf_players p
      JOIN public.golf_team_members tmx
        ON tmx.player_id = p.id AND tmx.status = 'active'::team_member_status
      JOIN public.golf_rounds r
        ON r.player_id = p.id AND r.status = 'completed'
      JOIN public.golf_shots s
        ON s.round_id = r.id
       AND s.shot_type = 'approach'
       AND s.distance_to_hole_before IS NOT NULL
       AND s.distance_to_hole_after IS NOT NULL
       AND (lower(coalesce(s.result, '')) IN ('green', 'hole', 'gir')
            OR lower(coalesce(s.lie_after, '')) = 'green')
       AND (CASE WHEN lower(coalesce(s.distance_unit_before, 'yards')) = 'feet'
                 THEN s.distance_to_hole_before / 3.0
                 ELSE s.distance_to_hole_before END) >= v_lo
       AND (CASE WHEN lower(coalesce(s.distance_unit_before, 'yards')) = 'feet'
                 THEN s.distance_to_hole_before / 3.0
                 ELSE s.distance_to_hole_before END) < v_hi
      GROUP BY p.id
      HAVING COUNT(*) >= v_min_greens
    ),
    team_values AS (
      SELECT b.player_id, tm.team_id, COALESCE(t.gender, 'mens') AS gender, b.player_value
      FROM base b
      JOIN public.golf_team_members tm
        ON tm.player_id = b.player_id AND tm.status = 'active'::team_member_status
      JOIN public.golf_teams t
        ON t.id = tm.team_id
      WHERE tm.team_id = ANY (p_team_ids)
    ),
    team_stats AS (
      SELECT team_id, AVG(player_value) AS team_avg, COUNT(*) AS team_n
      FROM team_values GROUP BY team_id
    ),
    ranked AS (
      SELECT tv.player_id, tv.team_id, tv.gender, tv.player_value, ts.team_avg, ts.team_n,
        100 * (PERCENT_RANK() OVER (PARTITION BY tv.team_id ORDER BY tv.player_value DESC)) AS team_pct
      FROM team_values tv JOIN team_stats ts ON ts.team_id = tv.team_id
    ),
    population_values AS (
      SELECT DISTINCT b.player_id, COALESCE(t.gender, 'mens') AS gender, b.player_value
      FROM base b
      JOIN public.golf_team_members tm
        ON tm.player_id = b.player_id AND tm.status = 'active'::team_member_status
      JOIN public.golf_teams t
        ON t.id = tm.team_id
    ),
    pop_stats AS (
      SELECT gender, AVG(player_value) AS level_avg, COUNT(*) AS level_n
      FROM population_values GROUP BY gender
    ),
    pop_ranked AS (
      SELECT player_id, gender,
        100 * (PERCENT_RANK() OVER (PARTITION BY gender ORDER BY player_value DESC)) AS level_pct
      FROM population_values
    ),
    pga AS (
      SELECT pga_tour_value, pga_p50 FROM public.golf_pga_standards
      WHERE metric_id = v_metric ORDER BY season DESC LIMIT 1
    )
    INSERT INTO public.golf_player_standing AS s (
      player_id, metric_id, player_value, team_avg, team_n, team_pct,
      level_avg, level_n, level_pct, pga_value, pga_delta, computed_at
    )
    SELECT r.player_id, v_metric, r.player_value, r.team_avg, r.team_n::int,
      CASE WHEN r.team_n >= v_min_team_n THEN r.team_pct ELSE NULL END,
      CASE WHEN ps.level_n >= v_min_cohort_n THEN ps.level_avg ELSE NULL END,
      ps.level_n::int,
      CASE WHEN ps.level_n >= v_min_cohort_n THEN pr.level_pct ELSE NULL END,
      COALESCE(pga.pga_tour_value, pga.pga_p50),
      r.player_value - COALESCE(pga.pga_tour_value, pga.pga_p50), now()
    FROM ranked r
    JOIN pop_stats ps ON ps.gender = r.gender
    LEFT JOIN pop_ranked pr ON pr.player_id = r.player_id AND pr.gender = r.gender
    CROSS JOIN pga
    WHERE COALESCE(pga.pga_tour_value, pga.pga_p50) IS NOT NULL
    ON CONFLICT (player_id, metric_id) DO UPDATE
    SET player_value = EXCLUDED.player_value, team_avg = EXCLUDED.team_avg, team_n = EXCLUDED.team_n,
        team_pct = EXCLUDED.team_pct, level_avg = EXCLUDED.level_avg, level_n = EXCLUDED.level_n,
        level_pct = EXCLUDED.level_pct, pga_value = EXCLUDED.pga_value, pga_delta = EXCLUDED.pga_delta,
        computed_at = now();
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    out_metric_id := v_metric;
    out_rows_upserted := v_rows;
    RETURN NEXT;
    v_i := v_i + 1;
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."refresh_player_standing_shot_metrics"("p_team_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."refresh_player_standing_shot_metrics"("p_team_ids" "uuid"[]) IS 'v3 2026-06-05 + tiny-N team_pct guard (EC-2, 2026-06-06) + gender-scoped level cohort (audit P3, 2026-06-09). Shot-level approach-proximity-by-band standings (50-125 / 125-175 / 175+ yd, on-green feet) with team + app-wide cohort (now SCOPED BY golf_teams.gender, MIN_COHORT_N=8) + PGA. team_pct is NULLed when team_n<5. Companion to refresh_player_standing; same (metric_id, rows_upserted) shape (aliased out_*). MIN_GREENS=3 per band.';

CREATE OR REPLACE FUNCTION "public"."refresh_player_stats_cache"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
BEGIN
  DELETE FROM golf_round_stats_cache WHERE player_id = p_player_id;

  IF NOT EXISTS (SELECT 1 FROM golf_rounds WHERE player_id = p_player_id AND status = 'completed') THEN
    DELETE FROM golf_player_stats_cache WHERE player_id = p_player_id;
    RETURN;
  END IF;

  INSERT INTO golf_round_stats_cache (
    round_id, player_id, total_score, score_to_par, front_nine, back_nine,
    fairways_hit, fairways_total, greens_hit, greens_total, total_putts, one_putts, three_putts,
    scrambles_converted, scramble_attempts, sand_saves, sand_attempts,
    eagles, birdies, pars, bogeys, double_bogeys, triple_plus, penalty_strokes, driving_distance_avg,
    strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting,
    created_at, updated_at
  )
  SELECT
    r.id, r.player_id, r.total_score, r.score_to_par,
    COALESCE(r.front_nine, SUM(h.score) FILTER (WHERE h.hole_number <= 9), 0),
    COALESCE(r.back_nine, SUM(h.score) FILTER (WHERE h.hole_number > 9), 0),
    COALESCE(r.total_fairways_hit, COUNT(*) FILTER (WHERE h.fairway_hit = true)),
    COALESCE(r.total_fairways, COUNT(*) FILTER (WHERE h.par > 3 AND h.fairway_hit IS NOT NULL)),
    COALESCE(r.total_gir, COUNT(*) FILTER (WHERE h.gir = true)),
    COALESCE(r.total_gir_possible, COUNT(*) FILTER (WHERE h.score IS NOT NULL)),
    COALESCE(r.total_putts, SUM(h.putts)),
    COALESCE(COUNT(*) FILTER (WHERE h.putts = 1), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.putts >= 3), 0),
    -- Scrambling counts sand saves (20261116200000), as update_round_stats_cache does.
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND ((h.gir = false AND (h.score - h.par) <= 0) OR h.sand_save = true)), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.gir = false OR h.sand_save IS NOT NULL)), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.sand_save = true), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.sand_save IS NOT NULL), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) <= -2), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) = -1), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) = 0), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) = 1), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) = 2), 0),
    COALESCE(COUNT(*) FILTER (WHERE h.score IS NOT NULL AND (h.score - h.par) >= 3), 0),
    SUM(COALESCE(h.penalty_strokes, 0)),
    (SELECT AVG(gs.shot_distance) FROM golf_shots gs JOIN golf_holes gh ON gh.id = gs.hole_id
      WHERE gh.round_id = r.id AND gs.shot_type = 'tee' AND gs.shot_distance IS NOT NULL AND gs.shot_distance > 0),
    r.strokes_gained_total, r.strokes_gained_tee, r.strokes_gained_approach, r.strokes_gained_around_green, r.strokes_gained_putting,
    NOW(), NOW()
  FROM golf_rounds r
  LEFT JOIN golf_holes h ON h.round_id = r.id
  WHERE r.player_id = p_player_id AND r.status = 'completed'
  GROUP BY r.id, r.player_id, r.total_score, r.score_to_par, r.front_nine, r.back_nine,
    r.total_fairways_hit, r.total_fairways, r.total_gir, r.total_gir_possible, r.total_putts, r.total_penalties,
    r.strokes_gained_total, r.strokes_gained_tee, r.strokes_gained_approach, r.strokes_gained_around_green, r.strokes_gained_putting
  ON CONFLICT (round_id) DO UPDATE SET
    total_score = EXCLUDED.total_score, score_to_par = EXCLUDED.score_to_par,
    front_nine = EXCLUDED.front_nine, back_nine = EXCLUDED.back_nine,
    fairways_hit = EXCLUDED.fairways_hit, fairways_total = EXCLUDED.fairways_total,
    greens_hit = EXCLUDED.greens_hit, greens_total = EXCLUDED.greens_total,
    total_putts = EXCLUDED.total_putts, one_putts = EXCLUDED.one_putts, three_putts = EXCLUDED.three_putts,
    scrambles_converted = EXCLUDED.scrambles_converted, scramble_attempts = EXCLUDED.scramble_attempts,
    sand_saves = EXCLUDED.sand_saves, sand_attempts = EXCLUDED.sand_attempts,
    eagles = EXCLUDED.eagles, birdies = EXCLUDED.birdies, pars = EXCLUDED.pars,
    bogeys = EXCLUDED.bogeys, double_bogeys = EXCLUDED.double_bogeys, triple_plus = EXCLUDED.triple_plus,
    penalty_strokes = EXCLUDED.penalty_strokes, driving_distance_avg = EXCLUDED.driving_distance_avg,
    strokes_gained_total = EXCLUDED.strokes_gained_total, strokes_gained_tee = EXCLUDED.strokes_gained_tee,
    strokes_gained_approach = EXCLUDED.strokes_gained_approach, strokes_gained_around_green = EXCLUDED.strokes_gained_around_green,
    strokes_gained_putting = EXCLUDED.strokes_gained_putting, updated_at = NOW();

  UPDATE golf_player_stats_cache psc
  SET par3_average = sub.par3_avg, par4_average = sub.par4_avg, par5_average = sub.par5_avg,
      up_and_down_percentage = sub.ud_pct, updated_at = NOW()
  FROM (
    SELECT AVG(h.score) FILTER (WHERE h.par = 3) AS par3_avg,
           AVG(h.score) FILTER (WHERE h.par = 4) AS par4_avg,
           AVG(h.score) FILTER (WHERE h.par = 5) AS par5_avg,
           CASE WHEN COUNT(*) FILTER (WHERE h.up_and_down IS NOT NULL) > 0
                THEN 100.0 * COUNT(*) FILTER (WHERE h.up_and_down IS TRUE)
                     / COUNT(*) FILTER (WHERE h.up_and_down IS NOT NULL)
           END AS ud_pct
    FROM golf_holes h JOIN golf_rounds r ON r.id = h.round_id
    WHERE r.player_id = p_player_id AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
  ) sub
  WHERE psc.player_id = p_player_id;

  PERFORM update_player_putt_make_pct(p_player_id);

  PERFORM update_player_distance_proximity(p_player_id);

  UPDATE golf_player_stats_cache SET is_stale = false, updated_at = NOW() WHERE player_id = p_player_id;
END;
$$;

ALTER FUNCTION "public"."refresh_player_stats_cache"("p_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."refresh_player_stats_cache"("p_player_id" "uuid") IS 'RPC function to fully recompute stats cache for a specific player. Normalizes all per-round stats to 18-hole equivalents.';

CREATE OR REPLACE FUNCTION "public"."release_baseball_team_invitation_redemption"("p_invitation_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.baseball_team_invitations
  SET used_count = GREATEST(COALESCE(used_count, 0) - 1, 0)
  WHERE id = p_invitation_id;
END;
$$;

ALTER FUNCTION "public"."release_baseball_team_invitation_redemption"("p_invitation_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."release_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_holder_token" "uuid") RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  DELETE FROM public.golf_round_recap_locks
  WHERE round_id = p_round_id
    AND revision = p_revision
    AND kind = p_kind
    AND holder_token = p_holder_token;
$$;

ALTER FUNCTION "public"."release_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_holder_token" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."release_round_recap_lock"("p_round_id" "uuid", "p_revision" integer, "p_kind" "text", "p_holder_token" "uuid") IS 'Releases a golf_round_recap_locks row only when the caller supplies the exact holder_token it was issued at claim time — a slow winner whose lease already expired (and was reclaimed by a new holder) can never delete the new holder''s row out from under it. service_role only.';

CREATE OR REPLACE FUNCTION "public"."resolve_admin_event"("p_event_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.admin_events
  SET resolved = true,
      resolved_at = now(),
      resolved_by = auth.uid()
  WHERE id = ANY(p_event_ids)
    AND resolved = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."resolve_admin_event"("p_event_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."resolve_baseball_team_by_join_code"("p_join_code" "text") RETURNS TABLE("id" "uuid", "name" "text", "team_type" "public"."baseball_coach_type", "organization_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT bt.id, bt.name, bt.team_type, bt.organization_id
  FROM public.baseball_teams bt
  WHERE bt.join_code = p_join_code
  LIMIT 1;
$$;

ALTER FUNCTION "public"."resolve_baseball_team_by_join_code"("p_join_code" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."resolve_baseball_team_invitation_by_code"("p_code" "text") RETURNS TABLE("invitation_id" "uuid", "team_id" "uuid", "expires_at" timestamp with time zone, "is_active" boolean, "max_uses" integer, "used_count" integer, "team_name" "text", "team_type" "public"."baseball_coach_type", "organization_name" "text", "organization_city" "text", "organization_state" "text", "organization_logo_url" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    bti.id,
    bti.team_id,
    bti.expires_at,
    bti.is_active,
    bti.max_uses,
    bti.used_count,
    bt.name,
    bt.team_type,
    o.name,
    o.location_city,
    o.location_state,
    o.logo_url
  FROM public.baseball_team_invitations bti
  JOIN public.baseball_teams bt ON bt.id = bti.team_id
  LEFT JOIN public.organizations o ON o.id = bt.organization_id
  WHERE bti.code = p_code
  LIMIT 1;
$$;

ALTER FUNCTION "public"."resolve_baseball_team_invitation_by_code"("p_code" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."revoke_user_sessions"("p_user_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  INSERT INTO public.audit_log (user_id, action, table_name, record_id, new_data)
  VALUES (auth.uid(), 'admin.revoke_sessions', 'auth.sessions', p_user_id,
          jsonb_build_object('revoked_count', v_count, 'target_user', p_user_id));

  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."revoke_user_sessions"("p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."run_integrity_checks"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v jsonb := '[]'::jsonb;
  n bigint;
  sample jsonb;
BEGIN
  SELECT count(*), COALESCE(jsonb_agg(id) FILTER (WHERE rn <= 5), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT m.id, row_number() OVER () AS rn
    FROM golf_team_members m
    LEFT JOIN golf_teams t ON t.id = m.team_id
    WHERE m.team_id IS NOT NULL AND t.id IS NULL
  ) q;
  v := v || jsonb_build_object('check', 'orphaned_golf_team_members',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  SELECT count(*), COALESCE(jsonb_agg(id) FILTER (WHERE rn <= 5), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT c.id, row_number() OVER () AS rn
    FROM golf_player_stats_cache c
    LEFT JOIN golf_players p ON p.id = c.player_id
    WHERE p.id IS NULL
  ) q;
  v := v || jsonb_build_object('check', 'stats_cache_deleted_players',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  SELECT count(*) INTO n FROM (
    SELECT 1 WHERE NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema='public' AND table_name='admin_allowlist')
    UNION ALL
    SELECT 1 WHERE NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='admin_events' AND column_name='fingerprint')
    UNION ALL
    SELECT 1 WHERE NOT EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
      WHERE ns.nspname='public' AND p.proname='is_super_admin')
  ) missing;
  v := v || jsonb_build_object('check', 'bridge_schema_canaries',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', '[]'::jsonb);
  SELECT count(*), COALESCE(jsonb_agg(objname) FILTER (WHERE rn <= 5), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT c.relname AS objname, row_number() OVER () AS rn
    FROM pg_class c
    JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE ns.nspname = 'public'
      AND c.relname IN ('admin_allowlist', 'admin_events', 'error_logs', 'background_job_logs', 'audit_log', 'login_attempts')
      AND (has_table_privilege('anon', c.oid, 'SELECT')
        OR has_table_privilege('anon', c.oid, 'INSERT')
        OR has_table_privilege('anon', c.oid, 'UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE'))
  ) q;
  v := v || jsonb_build_object('check', 'anon_grant_drift',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  SELECT count(*), COALESCE(jsonb_agg(objname) FILTER (WHERE rn <= 15), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT t.tbl AS objname, row_number() OVER () AS rn
    FROM unnest(ARRAY[
      'demo_requests', 'crm_coaches', 'crm_contact_log', 'crm_events',
      'crm_email_templates', 'crm_notes', 'crm_replies', 'crm_segments',
      'crm_sequences', 'crm_sequence_steps', 'crm_sequence_enrollments',
      'crm_tasks', 'crm_automations', 'crm_email_suppressions', 'email_events'
    ]) AS t(tbl)
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = t.tbl
        AND p.cmd IN ('SELECT', 'ALL')
        AND p.roles && ARRAY['authenticated', 'public']::name[]
    )
  ) q;
  v := v || jsonb_build_object('check', 'admin_count_vs_list_readability',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  SELECT count(*), COALESCE(jsonb_agg(id) FILTER (WHERE rn <= 5), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT r.id, row_number() OVER (ORDER BY r.created_at DESC) AS rn
    FROM golf_rounds r
    WHERE r.status = 'completed'
      AND r.id <> ALL (ARRAY[
        '0b000000-0000-4000-b000-000000000001',
        '0b000000-0000-4000-b000-000000000002',
        '0b000000-0000-4000-b000-000000000003',
        '0b000000-0000-4000-b000-000000000004'
      ]::uuid[])
      AND NOT EXISTS (
        SELECT 1 FROM golf_holes h
        WHERE h.round_id = r.id AND h.score IS NOT NULL
      )
      -- Q-123: a total-only round has no holes by design.
      AND NOT (r.front_nine IS NULL AND r.back_nine IS NULL AND r.total_score IS NOT NULL)
  ) q;
  v := v || jsonb_build_object('check', 'completed_round_zero_scored_holes',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  -- Totals follow holes (20261114090100): a completed round whose hole rows
  -- number holes_played and are all scored stores their sum as its total.
  SELECT count(*), COALESCE(jsonb_agg(id) FILTER (WHERE rn <= 5), '[]'::jsonb)
  INTO n, sample
  FROM (
    SELECT r.id, row_number() OVER (ORDER BY r.created_at DESC) AS rn
    FROM golf_rounds r
    JOIN (
      SELECT h.round_id, count(*) AS holes, count(h.score) AS scored, sum(h.score) AS score_sum
      FROM golf_holes h
      GROUP BY h.round_id
    ) t ON t.round_id = r.id
    WHERE r.status = 'completed'
      AND t.holes = r.holes_played
      AND t.scored = t.holes
      AND r.total_score IS DISTINCT FROM t.score_sum
  ) q;
  v := v || jsonb_build_object('check', 'completed_round_total_vs_holes',
    'status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'sample', sample);
  RETURN v;
END;
$$;

ALTER FUNCTION "public"."run_integrity_checks"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."save_baseball_full_box_score"("p_game_id" "uuid", "p_batting" "jsonb", "p_pitching" "jsonb", "p_our_score" integer, "p_opponent_score" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_coach_id uuid;
  v_team_id uuid;
  v_season_year integer;
  v_player_id uuid;
  v_bat jsonb;
  v_pit jsonb;
  v_batting_player_ids uuid[] := ARRAY[]::uuid[];
  v_pitching_player_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT bc.id INTO v_coach_id
  FROM public.baseball_coaches bc
  WHERE bc.user_id = v_user_id;

  IF v_coach_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Coach profile not found');
  END IF;

  SELECT bg.team_id, EXTRACT(YEAR FROM bg.game_date)::integer
  INTO v_team_id, v_season_year
  FROM public.baseball_games bg
  WHERE bg.id = p_game_id;

  IF v_team_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not found');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.baseball_team_coach_staff tcs
    WHERE tcs.team_id = v_team_id
      AND tcs.coach_id = v_coach_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Access denied');
  END IF;

  IF p_batting IS NOT NULL AND jsonb_typeof(p_batting) = 'array' THEN
    SELECT COALESCE(array_agg((elem->>'player_id')::uuid), ARRAY[]::uuid[])
    INTO v_batting_player_ids
    FROM jsonb_array_elements(p_batting) AS elem
    WHERE elem->>'player_id' IS NOT NULL;

    FOR v_bat IN SELECT * FROM jsonb_array_elements(p_batting)
    LOOP
      INSERT INTO public.baseball_box_score_batting (
        game_id, player_id, team_id, batting_order,
        ab, r, h, doubles, triples, hr, rbi, bb, k, sb, cs, hbp, sac, sf, lob,
        avg, obp, slg, ops
      ) VALUES (
        p_game_id,
        (v_bat->>'player_id')::uuid,
        v_team_id,
        NULLIF(v_bat->>'batting_order', '')::integer,
        COALESCE((v_bat->>'ab')::integer, 0),
        COALESCE((v_bat->>'r')::integer, 0),
        COALESCE((v_bat->>'h')::integer, 0),
        COALESCE((v_bat->>'doubles')::integer, 0),
        COALESCE((v_bat->>'triples')::integer, 0),
        COALESCE((v_bat->>'hr')::integer, 0),
        COALESCE((v_bat->>'rbi')::integer, 0),
        COALESCE((v_bat->>'bb')::integer, 0),
        COALESCE((v_bat->>'k')::integer, 0),
        COALESCE((v_bat->>'sb')::integer, 0),
        COALESCE((v_bat->>'cs')::integer, 0),
        COALESCE((v_bat->>'hbp')::integer, 0),
        COALESCE((v_bat->>'sac')::integer, 0),
        COALESCE((v_bat->>'sf')::integer, 0),
        COALESCE((v_bat->>'lob')::integer, 0),
        NULLIF(v_bat->>'avg', '')::numeric,
        NULLIF(v_bat->>'obp', '')::numeric,
        NULLIF(v_bat->>'slg', '')::numeric,
        NULLIF(v_bat->>'ops', '')::numeric
      )
      ON CONFLICT (game_id, player_id) DO UPDATE SET
        team_id = EXCLUDED.team_id,
        batting_order = EXCLUDED.batting_order,
        ab = EXCLUDED.ab,
        r = EXCLUDED.r,
        h = EXCLUDED.h,
        doubles = EXCLUDED.doubles,
        triples = EXCLUDED.triples,
        hr = EXCLUDED.hr,
        rbi = EXCLUDED.rbi,
        bb = EXCLUDED.bb,
        k = EXCLUDED.k,
        sb = EXCLUDED.sb,
        cs = EXCLUDED.cs,
        hbp = EXCLUDED.hbp,
        sac = EXCLUDED.sac,
        sf = EXCLUDED.sf,
        lob = EXCLUDED.lob,
        avg = EXCLUDED.avg,
        obp = EXCLUDED.obp,
        slg = EXCLUDED.slg,
        ops = EXCLUDED.ops;
    END LOOP;
  END IF;

  DELETE FROM public.baseball_box_score_batting
  WHERE game_id = p_game_id
    AND player_id <> ALL (v_batting_player_ids);

  IF p_pitching IS NOT NULL AND jsonb_typeof(p_pitching) = 'array' THEN
    SELECT COALESCE(array_agg((elem->>'player_id')::uuid), ARRAY[]::uuid[])
    INTO v_pitching_player_ids
    FROM jsonb_array_elements(p_pitching) AS elem
    WHERE elem->>'player_id' IS NOT NULL;

    FOR v_pit IN SELECT * FROM jsonb_array_elements(p_pitching)
    LOOP
      INSERT INTO public.baseball_box_score_pitching (
        game_id, player_id, team_id,
        ip, h, r, er, bb, k, hr, pitch_count, strikes, result,
        era, whip, k9, bb9
      ) VALUES (
        p_game_id,
        (v_pit->>'player_id')::uuid,
        v_team_id,
        COALESCE(NULLIF(v_pit->>'ip', '')::numeric, 0),
        COALESCE((v_pit->>'h')::integer, 0),
        COALESCE((v_pit->>'r')::integer, 0),
        COALESCE((v_pit->>'er')::integer, 0),
        COALESCE((v_pit->>'bb')::integer, 0),
        COALESCE((v_pit->>'k')::integer, 0),
        COALESCE((v_pit->>'hr')::integer, 0),
        NULLIF(v_pit->>'pitch_count', '')::integer,
        NULLIF(v_pit->>'strikes', '')::integer,
        NULLIF(v_pit->>'result', ''),
        NULLIF(v_pit->>'era', '')::numeric,
        NULLIF(v_pit->>'whip', '')::numeric,
        NULLIF(v_pit->>'k9', '')::numeric,
        NULLIF(v_pit->>'bb9', '')::numeric
      )
      ON CONFLICT (game_id, player_id) DO UPDATE SET
        team_id = EXCLUDED.team_id,
        ip = EXCLUDED.ip,
        h = EXCLUDED.h,
        r = EXCLUDED.r,
        er = EXCLUDED.er,
        bb = EXCLUDED.bb,
        k = EXCLUDED.k,
        hr = EXCLUDED.hr,
        pitch_count = EXCLUDED.pitch_count,
        strikes = EXCLUDED.strikes,
        result = EXCLUDED.result,
        era = EXCLUDED.era,
        whip = EXCLUDED.whip,
        k9 = EXCLUDED.k9,
        bb9 = EXCLUDED.bb9;
    END LOOP;
  END IF;

  DELETE FROM public.baseball_box_score_pitching
  WHERE game_id = p_game_id
    AND player_id <> ALL (v_pitching_player_ids);

  UPDATE public.baseball_games
  SET status = 'completed',
      our_score = p_our_score,
      opponent_score = p_opponent_score,
      updated_at = now()
  WHERE id = p_game_id;

  FOR v_player_id IN
    SELECT DISTINCT player_id FROM (
      SELECT player_id FROM public.baseball_box_score_batting WHERE game_id = p_game_id
      UNION
      SELECT player_id FROM public.baseball_box_score_pitching WHERE game_id = p_game_id
    ) players
  LOOP
    BEGIN
      PERFORM public.recalculate_baseball_season_stats(v_player_id, v_team_id, v_season_year);
    EXCEPTION
      WHEN OTHERS THEN
        RAISE WARNING 'save_baseball_full_box_score: recalc failed for player % game % season %: % (SQLSTATE %)',
          v_player_id, p_game_id, v_season_year, SQLERRM, SQLSTATE;
    END;
  END LOOP;

  RETURN jsonb_build_object('success', true);
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Box score save failed',
      'error_detail', SQLERRM,
      'error_code', SQLSTATE
    );
END;
$$;

ALTER FUNCTION "public"."save_baseball_full_box_score"("p_game_id" "uuid", "p_batting" "jsonb", "p_pitching" "jsonb", "p_our_score" integer, "p_opponent_score" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb" DEFAULT NULL::"jsonb", "p_approach_details" "jsonb" DEFAULT NULL::"jsonb", "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '20s'
    SET "lock_timeout" TO '10s'
    AS $$
DECLARE
  v_player_id UUID;
  v_round_status TEXT;
  v_current_updated_at TIMESTAMPTZ;
  v_hole_record JSONB;
  v_shot_group JSONB;
  v_shot JSONB;
  v_detail JSONB;
  v_inserted_holes JSONB := '[]'::JSONB;
  v_inserted_shots JSONB := '[]'::JSONB;
  v_hole_id UUID;
  v_hole_number INT;
  v_shot_id UUID;
  v_new_updated_at TIMESTAMPTZ;
  v_warnings JSONB := '[]'::JSONB;
  v_err_state TEXT;
  v_err_msg TEXT;
  -- Sanitized values
  v_distance_feet NUMERIC;
  v_break_direction TEXT;
  v_lie_type TEXT;
  v_miss_direction TEXT;
  v_distance_from_green NUMERIC;
  v_estimated_break INT;
BEGIN
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  PERFORM helm_private.configure_trace_context(p_round_data);
  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic', NULL, 'enter', 'started', jsonb_build_object('function', 'save_partial_round_atomic'));
  SELECT id INTO v_player_id FROM golf_players WHERE user_id = auth.uid();

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Player profile not found for authenticated user.'
    );
  END IF;

  -- SINGLE-FLIGHT GUARD. NOWAIT means: if any writer already holds this
  -- round's row (a concurrent auto-save mid-transaction, or a submit), do not
  -- queue behind it — skip this save. The caller treats 'busy' as a no-op and
  -- the next auto-save tick re-sends the full state.
  BEGIN
    SELECT status, updated_at INTO v_round_status, v_current_updated_at
    FROM golf_rounds
    WHERE id = p_round_id
      AND player_id = v_player_id
    FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'busy'
    );
  END;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Round not found or you do not have permission to update it.'
    );
  END IF;

  IF v_round_status = 'completed' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Round has already been completed. Auto-save skipped.'
    );
  END IF;

  -- Optimistic locking: reject if the round was modified since the client last saved
  IF p_expected_updated_at IS NOT NULL
     AND v_current_updated_at IS NOT NULL
     AND v_current_updated_at > p_expected_updated_at THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'conflict'
    );
  END IF;


  -- Validate before the round row, holes, or shots are changed. Returning a
  -- normal ActionResult keeps the prior durable graph available to Continue
  -- Round and avoids turning a stale browser payload into destructive work.
  IF p_shots IS NOT NULL AND jsonb_typeof(p_shots) <> 'array' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_snapshot',
      'error', 'Your round snapshot could not be verified. Your saved shots are safe; please retry.'
    );
  END IF;

  IF p_shots IS NOT NULL AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_shots) AS shot_group
    WHERE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(p_holes) = 'array' THEN p_holes
          ELSE '[]'::jsonb
        END
      ) AS hole_record
      WHERE hole_record->>'hole_number' = shot_group->>'hole_number'
    )
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_snapshot',
      'error', 'Your round snapshot could not be verified. Your saved shots are safe; please retry.'
    );
  END IF;


  v_new_updated_at := NOW();

  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic.update_round', 'db.save_partial_round_atomic', 'before', 'started', jsonb_build_object('table', 'golf_rounds'));
  UPDATE golf_rounds SET
    course_name = COALESCE(p_round_data->>'course_name', course_name),
    course_city = p_round_data->>'course_city',
    course_state = p_round_data->>'course_state',
    course_rating = CASE WHEN p_round_data->>'course_rating' IS NULL THEN NULL ELSE (p_round_data->>'course_rating')::NUMERIC END,
    course_slope = CASE WHEN p_round_data->>'course_slope' IS NULL THEN NULL ELSE (p_round_data->>'course_slope')::INT END,
    tees_played = p_round_data->>'tees_played', tee_id = CASE WHEN p_round_data->>'tee_id' IS NULL THEN NULL ELSE (p_round_data->>'tee_id')::uuid END, course_id = COALESCE((p_round_data->>'course_id')::uuid, course_id),
    round_type = case when qualifier_id is not null then 'qualifier' else coalesce(p_round_data->>'round_type', round_type) end,
    round_date = COALESCE((p_round_data->>'round_date')::DATE, round_date),
    holes_played = COALESCE((p_round_data->>'holes_played')::INT, holes_played),
    current_hole = CASE WHEN p_round_data->>'current_hole' IS NULL THEN current_hole ELSE (p_round_data->>'current_hole')::INT END,
    draft_data = CASE
      WHEN p_round_data->'draft_data' IS NOT NULL
      THEN p_round_data->'draft_data'
      ELSE draft_data
    END,
    updated_at = v_new_updated_at
  WHERE id = p_round_id
    AND player_id = v_player_id;

  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic.replace_snapshot', 'db.save_partial_round_atomic', 'before', 'started', jsonb_build_object('tables', jsonb_build_array('golf_shots', 'golf_holes')));
  -- One totals write after the hole rewrite, not one per hole row
  -- (20261023152000_round_save_one_totals_write.sql).
  PERFORM set_config('helm.defer_round_totals', 'on', true);
  DELETE FROM golf_shots WHERE round_id = p_round_id;
  DELETE FROM golf_holes WHERE round_id = p_round_id;

  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic.insert_holes', 'db.save_partial_round_atomic', 'before', 'started', jsonb_build_object('expected_holes', coalesce(jsonb_array_length(p_holes), 0)));
  IF p_holes IS NOT NULL AND jsonb_array_length(p_holes) > 0 THEN
    FOR v_hole_record IN SELECT * FROM jsonb_array_elements(p_holes)
    LOOP
      INSERT INTO golf_holes (
        round_id, hole_number, par, score, putts,
        fairway_hit, gir, penalty_strokes,
        up_and_down, sand_save, yardage
      ) VALUES (
        p_round_id,
        (v_hole_record->>'hole_number')::INT,
        (v_hole_record->>'par')::INT,
        CASE WHEN v_hole_record->>'score' IS NULL THEN NULL ELSE (v_hole_record->>'score')::INT END,
        CASE WHEN v_hole_record->>'putts' IS NULL THEN NULL ELSE (v_hole_record->>'putts')::INT END,
        CASE WHEN v_hole_record->>'fairway_hit' IS NULL THEN NULL ELSE (v_hole_record->>'fairway_hit')::BOOLEAN END,
        CASE WHEN v_hole_record->>'gir' IS NULL THEN NULL ELSE (v_hole_record->>'gir')::BOOLEAN END,
        CASE WHEN v_hole_record->>'penalty_strokes' IS NULL THEN NULL ELSE (v_hole_record->>'penalty_strokes')::INT END,
        CASE WHEN v_hole_record->>'up_and_down' IS NULL THEN NULL ELSE (v_hole_record->>'up_and_down')::BOOLEAN END,
        CASE WHEN v_hole_record->>'sand_save' IS NULL THEN NULL ELSE (v_hole_record->>'sand_save')::BOOLEAN END,
        CASE WHEN v_hole_record->>'yardage' IS NULL THEN NULL ELSE (v_hole_record->>'yardage')::INT END
      )
      RETURNING id, hole_number INTO v_hole_id, v_hole_number;

      v_inserted_holes := v_inserted_holes || jsonb_build_object(
        'hole_id', v_hole_id,
        'hole_number', v_hole_number
      );
    END LOOP;
  END IF;

  IF current_setting('helm.defer_round_totals', true) = 'dirty' THEN
    PERFORM set_config('helm.defer_round_totals', 'off', true);
    PERFORM public.recompute_golf_round_totals(p_round_id);
  ELSE
    PERFORM set_config('helm.defer_round_totals', 'off', true);
  END IF;

  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic.insert_shots', 'db.save_partial_round_atomic', 'before', 'started', jsonb_build_object('shot_groups', coalesce(jsonb_array_length(p_shots), 0)));
  IF p_shots IS NOT NULL AND jsonb_array_length(p_shots) > 0 THEN
    FOR v_shot_group IN SELECT * FROM jsonb_array_elements(p_shots)
    LOOP
      v_hole_number := (v_shot_group->>'hole_number')::INT;
      SELECT (elem->>'hole_id')::UUID INTO v_hole_id
      FROM jsonb_array_elements(v_inserted_holes) elem
      WHERE (elem->>'hole_number')::INT = v_hole_number
      LIMIT 1;


      IF v_hole_id IS NULL THEN
        RAISE EXCEPTION USING
          ERRCODE = '22023',
          MESSAGE = 'Round snapshot has a shot group without a persisted hole.',
          DETAIL = format('round_id=%s hole_number=%s', p_round_id, v_hole_number),
          HINT = 'Retry with a complete round snapshot.';
      END IF;


      FOR v_shot IN SELECT * FROM jsonb_array_elements(v_shot_group->'shots')
      LOOP
        INSERT INTO golf_shots (
          round_id, hole_id, hole_number, shot_number,
          shot_type, club_type, lie_before, lie_after,
          distance_to_hole_before, distance_unit_before,
          result, distance_to_hole_after, distance_unit_after,
          shot_distance, miss_direction,
          putt_break, putt_slope, putt_distance_feet, putt_made,
          is_penalty, penalty_type
        ) VALUES (
          p_round_id,
          v_hole_id,
          v_hole_number,
          (v_shot->>'shot_number')::INT,
          v_shot->>'shot_type',
          v_shot->>'club_type',
          v_shot->>'lie_before',
          v_shot->>'lie_after',
          (v_shot->>'distance_to_hole_before')::NUMERIC,
          v_shot->>'distance_unit_before',
          v_shot->>'result',
          CASE WHEN v_shot->>'distance_to_hole_after' IS NULL THEN NULL ELSE (v_shot->>'distance_to_hole_after')::NUMERIC END,
          v_shot->>'distance_unit_after',
          CASE WHEN v_shot->>'shot_distance' IS NULL THEN NULL ELSE (v_shot->>'shot_distance')::NUMERIC END,
          v_shot->>'miss_direction',
          v_shot->>'putt_break',
          v_shot->>'putt_slope',
          CASE WHEN v_shot->>'putt_distance_feet' IS NULL THEN NULL ELSE (v_shot->>'putt_distance_feet')::NUMERIC END,
          CASE WHEN v_shot->>'putt_made' IS NULL THEN NULL ELSE (v_shot->>'putt_made')::BOOLEAN END,
          COALESCE((v_shot->>'is_penalty')::BOOLEAN, false),
          v_shot->>'penalty_type'
        )
        RETURNING id INTO v_shot_id;

        v_inserted_shots := v_inserted_shots || jsonb_build_object(
          'shot_id', v_shot_id,
          'hole_number', v_hole_number,
          'shot_number', (v_shot->>'shot_number')::INT
        );
      END LOOP;
    END LOOP;
  END IF;

  -- Insert putt_details with SANITIZATION + resilient savepoints
  IF p_putt_details IS NOT NULL AND jsonb_array_length(p_putt_details) > 0 THEN
    FOR v_detail IN SELECT * FROM jsonb_array_elements(p_putt_details)
    LOOP
      SELECT (elem->>'shot_id')::UUID INTO v_shot_id
      FROM jsonb_array_elements(v_inserted_shots) elem
      WHERE (elem->>'hole_number')::INT = (v_detail->>'hole_number')::INT
        AND (elem->>'shot_number')::INT = (v_detail->>'shot_number')::INT
      LIMIT 1;

      IF v_shot_id IS NOT NULL THEN
        -- Sanitize distance_feet: clamp to 0-500
        BEGIN
          v_distance_feet := (v_detail->>'distance_feet')::NUMERIC;
          IF v_distance_feet IS NOT NULL THEN
            v_distance_feet := GREATEST(0, LEAST(500, v_distance_feet));
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_distance_feet := NULL;
        END;

        -- Sanitize break_direction
        v_break_direction := v_detail->>'break_direction';
        IF v_break_direction IS NOT NULL AND v_break_direction NOT IN ('left_to_right', 'right_to_left', 'straight', 'multiple') THEN
          v_break_direction := NULL;
        END IF;

        -- Sanitize estimated_break_inches: clamp to 0-120
        BEGIN
          v_estimated_break := (v_detail->>'estimated_break_inches')::INT;
          IF v_estimated_break IS NOT NULL THEN
            v_estimated_break := GREATEST(0, LEAST(120, v_estimated_break));
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_estimated_break := NULL;
        END;

        BEGIN
          INSERT INTO putt_details (shot_id, miss_tags, break_direction, estimated_break_inches, distance_feet, made)
          VALUES (
            v_shot_id,
            CASE WHEN v_detail->'miss_tags' IS NULL THEN '{}' ELSE ARRAY(SELECT jsonb_array_elements_text(v_detail->'miss_tags')) END,
            v_break_direction,
            v_estimated_break,
            v_distance_feet,
            CASE WHEN v_detail->>'made' IS NULL THEN NULL ELSE (v_detail->>'made')::BOOLEAN END
          );
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_err_state = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
          v_warnings := v_warnings || jsonb_build_object(
            'step', 'insert_putt_details',
            'hole_number', (v_detail->>'hole_number')::INT,
            'shot_number', (v_detail->>'shot_number')::INT,
            'error_code', v_err_state,
            'error', v_err_msg,
            'failing_data', v_detail
          );
        END;
      END IF;
    END LOOP;
  END IF;

  -- Insert approach_miss_details with SANITIZATION + resilient savepoints
  IF p_approach_details IS NOT NULL AND jsonb_array_length(p_approach_details) > 0 THEN
    FOR v_detail IN SELECT * FROM jsonb_array_elements(p_approach_details)
    LOOP
      SELECT (elem->>'shot_id')::UUID INTO v_shot_id
      FROM jsonb_array_elements(v_inserted_shots) elem
      WHERE (elem->>'hole_number')::INT = (v_detail->>'hole_number')::INT
        AND (elem->>'shot_number')::INT = (v_detail->>'shot_number')::INT
      LIMIT 1;

      IF v_shot_id IS NOT NULL THEN
        -- Sanitize lie_type: NULL if not in expanded allowed list
        v_lie_type := v_detail->>'lie_type';
        IF v_lie_type IS NOT NULL AND v_lie_type NOT IN (
          'fairway', 'rough', 'sand', 'bunker', 'recovery', 'hazard',
          'green', 'tee', 'other', 'penalty', 'deep_rough'
        ) THEN
          v_lie_type := NULL;
        END IF;

        -- Sanitize miss_direction
        v_miss_direction := v_detail->>'miss_direction';
        IF v_miss_direction IS NOT NULL AND v_miss_direction NOT IN (
          'short', 'long', 'left', 'right', 'short_left', 'short_right', 'long_left', 'long_right'
        ) THEN
          v_miss_direction := NULL;
        END IF;

        -- Sanitize distance_from_green_yards: clamp >= 0
        BEGIN
          v_distance_from_green := (v_detail->>'distance_from_green_yards')::NUMERIC;
          IF v_distance_from_green IS NOT NULL AND v_distance_from_green < 0 THEN
            v_distance_from_green := 0;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_distance_from_green := NULL;
        END;

        BEGIN
          INSERT INTO approach_miss_details (shot_id, miss_direction, lie_type, distance_from_green_yards)
          VALUES (
            v_shot_id,
            v_miss_direction,
            v_lie_type,
            v_distance_from_green
          );
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_err_state = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
          v_warnings := v_warnings || jsonb_build_object(
            'step', 'insert_approach_miss_details',
            'hole_number', (v_detail->>'hole_number')::INT,
            'shot_number', (v_detail->>'shot_number')::INT,
            'error_code', v_err_state,
            'error', v_err_msg,
            'failing_data', v_detail
          );
        END;
      END IF;
    END LOOP;
  END IF;

  PERFORM helm_private.trace_checkpoint('db.save_partial_round_atomic.commit', 'db.save_partial_round_atomic', 'before_return', 'success', jsonb_build_object('round_id', p_round_id, 'holes', jsonb_array_length(v_inserted_holes), 'shots', jsonb_array_length(v_inserted_shots)));
  RETURN jsonb_build_object(
    'success', true,
    'round_id', p_round_id,
    'updated_at', v_new_updated_at,
    'warnings', v_warnings
  );
EXCEPTION WHEN OTHERS THEN
  BEGIN
    PERFORM helm_private.trace_exception_checkpoint(p_round_data, 'db.save_partial_round_atomic.exception', 'db.save_partial_round_atomic', SQLSTATE, SQLERRM);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RAISE;
END;
$$;

ALTER FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."save_partial_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Auto-save for an in-progress round. Single-flight per round: FOR UPDATE NOWAIT on the golf_rounds row, returning {success:false, error:busy} when any writer (another auto-save or a submit) already holds it. Callers treat busy as a silent skip - every save carries the full round state, so the next tick covers it.';

CREATE OR REPLACE FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT helm_private.save_round_ai_recap(p_round_id, p_recap, auth.uid());
$$;

ALTER FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text") IS 'Definer-boundary wrapper for helm_private.save_round_ai_recap. Must stay SECURITY DEFINER: helm_private grants no USAGE to authenticated, so an invoker wrapper cannot reach the implementation (see 20260825233000).';

CREATE OR REPLACE FUNCTION "public"."select_stalest_teams"("p_limit" integer) RETURNS TABLE("team_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT t.id AS team_id
  FROM public.golf_teams t
  LEFT JOIN LATERAL (
    SELECT MIN(s.computed_at) AS oldest_standing
    FROM public.golf_team_members tm
    JOIN public.golf_player_standing s ON s.player_id = tm.player_id
    WHERE tm.team_id = t.id AND tm.status = 'active'::team_member_status
  ) f ON TRUE
  ORDER BY f.oldest_standing ASC NULLS FIRST, t.created_at ASC
  LIMIT GREATEST(COALESCE(p_limit, 0), 0);
$$;

ALTER FUNCTION "public"."select_stalest_teams"("p_limit" integer) OWNER TO "postgres";

-- Clubhouse A+ rows 104/105/121 (2026-10-24, held): 20261024150000 and 20261024151000.
CREATE OR REPLACE FUNCTION public.clear_dirty_standing_teams(p_team_ids uuid[], p_marked_ats timestamptz[])
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  v_cleared integer;
BEGIN
  -- Lock the rows first, in team order (the mark's order), so a clear and a
  -- mark on overlapping teams cannot lock them in opposite orders.
  PERFORM 1
     FROM public.golf_standing_refresh_queue q
     JOIN unnest(p_team_ids, p_marked_ats) AS seen(team_id, marked_at) ON seen.team_id = q.team_id
    WHERE q.marked_at <= seen.marked_at
    ORDER BY q.team_id
      FOR UPDATE OF q;

  DELETE FROM public.golf_standing_refresh_queue q
   USING unnest(p_team_ids, p_marked_ats) AS seen(team_id, marked_at)
   WHERE q.team_id = seen.team_id
     AND q.marked_at <= seen.marked_at;
  GET DIAGNOSTICS v_cleared = ROW_COUNT;
  RETURN v_cleared;
END;
$$;

ALTER FUNCTION public.clear_dirty_standing_teams(uuid[], timestamptz[]) OWNER TO "postgres";

COMMENT ON FUNCTION public.clear_dirty_standing_teams(uuid[], timestamptz[]) IS 'Clears the marks a refresh run has covered: a team''s row goes only if its marked_at is not later than the value the run read, so a round saved during the refresh keeps its team dirty. Returns the rows removed. service_role only.';

CREATE OR REPLACE FUNCTION public.golf_season_start(p_tz text, p_at timestamptz DEFAULT now())
  RETURNS date
  LANGUAGE sql
  STABLE
  SET search_path = pg_catalog, public
AS $$
  WITH zone AS (
    SELECT CASE
             WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name = p_tz) THEN p_tz
             ELSE 'America/New_York'
           END AS tz
  ),
  local_day AS (
    SELECT (p_at AT TIME ZONE zone.tz)::date AS d FROM zone
  )
  SELECT make_date(
           EXTRACT(YEAR FROM d)::integer - CASE WHEN EXTRACT(MONTH FROM d) >= 8 THEN 0 ELSE 1 END,
           8, 1)
    FROM local_day;
$$;

ALTER FUNCTION public.golf_season_start(text, timestamptz) OWNER TO "postgres";

COMMENT ON FUNCTION public.golf_season_start(text, timestamptz) IS 'Owner decision 9 (2026-10-24): the golf season starts 1 August on the team''s wall clock. Returns that date for the season p_at falls in, read in p_tz; a zone Postgres does not know reads America/New_York, the product default. SQL twin of seasonStartDate (src/clubhouse/data/season.ts).';

CREATE OR REPLACE FUNCTION public.mark_team_standing_dirty(p_player_id uuid)
  RETURNS integer
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
  SET lock_timeout = '2s'
AS $$
  -- Team order is fixed so two marks on overlapping teams lock rows in the
  -- same order.
  WITH teams AS (
    SELECT DISTINCT tm.team_id
      FROM public.golf_team_members tm
     WHERE tm.player_id = p_player_id
       AND tm.status = 'active'::public.team_member_status
  ),
  marked AS (
    INSERT INTO public.golf_standing_refresh_queue AS q (team_id)
    SELECT t.team_id FROM teams t ORDER BY t.team_id
    ON CONFLICT (team_id) DO UPDATE
      SET marked_at = now(), marks = q.marks + 1
    RETURNING 1
  )
  SELECT count(*)::integer FROM marked;
$$;

ALTER FUNCTION public.mark_team_standing_dirty(uuid) OWNER TO "postgres";

COMMENT ON FUNCTION public.mark_team_standing_dirty(uuid) IS 'Marks every team the player is active on as needing a Standing refresh; returns how many teams were marked. Called after a round save through the service client (never inside the save). service_role only.';

CREATE OR REPLACE FUNCTION public.refresh_player_standing_season(p_team_ids uuid[])
  RETURNS TABLE (out_metric_id text, out_rows_upserted bigint)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
DECLARE
  v_min_rounds constant int := 5;         -- cache-metric gate (cache.rounds_played >= 5)
  v_min_team_n constant int := 5;         -- team percentile floor (20260925120000)
  v_min_cohort_n constant int := 8;       -- cohort floor
  v_min_attempts constant int := 10;      -- approach proximity: shots
  v_min_shot_rounds constant int := 3;    -- approach proximity: rounds
  v_min_greens constant int := 3;         -- approach proximity: on-green figure
BEGIN
  IF p_team_ids IS NULL OR array_length(p_team_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  -- Single flight: the nightly run and the dirty pass queue behind each other.
  PERFORM pg_advisory_xact_lock(hashtext('public.refresh_player_standing_season'));

  RETURN QUERY
  WITH
  -- golf_season_start reads pg_timezone_names (tens to hundreds of ms a
  -- call), so it runs once per distinct zone and once for the default, never
  -- per member (MATERIALIZED, so neither is inlined and re-run per row).
  zones AS MATERIALIZED (
    SELECT tz.timezone, public.golf_season_start(tz.timezone) AS season_start
      FROM (SELECT DISTINCT s.timezone FROM public.golf_team_settings s) tz
  ),
  default_start AS MATERIALIZED (
    SELECT public.golf_season_start('America/New_York') AS d
  ),
  -- Every active membership app-wide: the cohort is app-wide.
  members AS (
    SELECT tm.player_id, tm.team_id, COALESCE(t.gender, 'mens') AS gender,
           COALESCE(z.season_start, ds.d) AS season_start
      FROM public.golf_team_members tm
      JOIN public.golf_teams t ON t.id = tm.team_id
      CROSS JOIN default_start ds
      LEFT JOIN public.golf_team_settings s ON s.team_id = tm.team_id
      LEFT JOIN zones z ON z.timezone IS NOT DISTINCT FROM s.timezone
     WHERE tm.status = 'active'::public.team_member_status
  ),
  player_season AS (
    SELECT m.player_id, MIN(m.season_start) AS season_start
      FROM members m
     GROUP BY m.player_id
  ),
  season_rounds AS (
    SELECT r.id, r.player_id, r.status, r.round_type, r.score_to_par, r.holes_played,
           public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total) AS hole_ok,
           public.golf_round_is_score_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total) AS score_ok,
           (r.status = 'completed' AND r.total_score IS NOT NULL) AS putt_ok
      FROM public.golf_rounds r
      JOIN player_season ps ON ps.player_id = r.player_id
     WHERE r.round_date >= ps.season_start
       AND NOT r.is_test
  ),
  -- golf_round_stats_cache over hole-countable season rounds
  -- (update_player_stats_complete's sums, season-bounded).
  rsc AS (
    SELECT sr.player_id,
           COUNT(*) AS rounds,
           COALESCE(SUM(COALESCE(sr.holes_played, 18)), 0) AS holes,
           SUM(c.greens_hit) AS greens_hit, SUM(c.greens_total) AS greens_total,
           SUM(c.sand_saves) AS sand_saves, SUM(c.sand_attempts) AS sand_attempts,
           SUM(c.penalty_strokes) AS penalties,
           SUM(COALESCE(c.eagles, 0) + COALESCE(c.birdies, 0) + COALESCE(c.pars, 0) + COALESCE(c.bogeys, 0) + COALESCE(c.double_bogeys, 0) + COALESCE(c.triple_plus, 0)) AS scored_holes,
           SUM(COALESCE(c.double_bogeys, 0) + COALESCE(c.triple_plus, 0)) AS big_holes,
           AVG(c.strokes_gained_total) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_total,
           AVG(c.strokes_gained_tee) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_ott,
           AVG(c.strokes_gained_approach) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_approach,
           AVG(c.strokes_gained_around_green) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_around_green,
           AVG(c.strokes_gained_putting) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_putting,
           COUNT(*) FILTER (WHERE c.strokes_gained_total IS NOT NULL) AS sg_n,
           COUNT(*) FILTER (WHERE c.greens_total > 0) AS gir_n,
           COUNT(*) FILTER (WHERE c.sand_attempts > 0) AS sand_n
      FROM season_rounds sr
      JOIN public.golf_round_stats_cache c ON c.round_id = sr.id
     WHERE sr.hole_ok
     GROUP BY sr.player_id
  ),
  par_scoring AS (
    SELECT sr.player_id,
           AVG(h.score) FILTER (WHERE h.par = 3) AS par3, COUNT(DISTINCT sr.id) FILTER (WHERE h.par = 3 AND h.score IS NOT NULL) AS par3_n,
           AVG(h.score) FILTER (WHERE h.par = 4) AS par4, COUNT(DISTINCT sr.id) FILTER (WHERE h.par = 4 AND h.score IS NOT NULL) AS par4_n,
           AVG(h.score) FILTER (WHERE h.par = 5) AS par5, COUNT(DISTINCT sr.id) FILTER (WHERE h.par = 5 AND h.score IS NOT NULL) AS par5_n
      FROM season_rounds sr
      JOIN public.golf_holes h ON h.round_id = sr.id
     WHERE sr.hole_ok
     GROUP BY sr.player_id
  ),
  putts AS (
    SELECT sr.player_id, sr.id AS round_id,
           LEAST(GREATEST(gs.distance_to_hole_before, 0), 120) AS feet,
           (gs.result = 'hole' OR gs.putt_made IS TRUE) AS made
      FROM season_rounds sr
      JOIN public.golf_shots gs ON gs.round_id = sr.id
     WHERE sr.hole_ok AND sr.putt_ok
       AND lower(gs.shot_type) = 'putting'
       AND gs.distance_to_hole_before IS NOT NULL
  ),
  putt_bands AS (
    SELECT p.player_id, b.metric_id,
           ROUND(100.0 * COUNT(*) FILTER (WHERE p.made) / NULLIF(COUNT(*), 0), 1) AS player_value,
           COUNT(DISTINCT p.round_id) AS rounds_n
      FROM putts p
      JOIN (VALUES
              ('putts_made_3_5ft_pct',      3::numeric,  5::numeric),
              ('putts_made_5_10ft_pct',     5::numeric,  10::numeric),
              ('putts_made_10_15ft_pct',    10::numeric, 15::numeric),
              ('putts_made_15_25ft_pct',    15::numeric, 25::numeric),
              ('putts_made_25_plus_ft_pct', 25::numeric, 1000::numeric)
           ) AS b(metric_id, lo, hi)
        ON p.feet > b.lo AND p.feet <= b.hi
     GROUP BY p.player_id, b.metric_id
  ),
  -- The 17 cache metrics, gated at 5 hole-countable season rounds.
  cache_vals AS (
    SELECT x.player_id, x.metric_id, x.player_value, x.rounds_n
      FROM rsc
      LEFT JOIN par_scoring ps ON ps.player_id = rsc.player_id
      CROSS JOIN LATERAL (VALUES
        (rsc.player_id, 'sg_total',               ROUND(rsc.sg_total, 2),        rsc.sg_n),
        (rsc.player_id, 'sg_ott',                 ROUND(rsc.sg_ott, 2),          rsc.sg_n),
        (rsc.player_id, 'sg_approach',            ROUND(rsc.sg_approach, 2),     rsc.sg_n),
        (rsc.player_id, 'sg_around_green',        ROUND(rsc.sg_around_green, 2), rsc.sg_n),
        (rsc.player_id, 'sg_putting',             ROUND(rsc.sg_putting, 2),      rsc.sg_n),
        (rsc.player_id, 'gir_pct',                CASE WHEN rsc.greens_total > 0 THEN ROUND(100.0 * rsc.greens_hit / rsc.greens_total, 2) END, rsc.gir_n),
        (rsc.player_id, 'scrambling_pct_sand',    CASE WHEN rsc.sand_attempts > 0 THEN ROUND(100.0 * rsc.sand_saves / rsc.sand_attempts, 2) END, rsc.sand_n),
        (rsc.player_id, 'penalty_rate_per_round', CASE WHEN rsc.holes > 0 THEN ROUND(rsc.penalties::numeric / rsc.holes * 18, 2)
                                                       WHEN rsc.rounds > 0 THEN ROUND(rsc.penalties::numeric / rsc.rounds, 2) END, rsc.rounds),
        (rsc.player_id, 'big_number_rate',        CASE WHEN rsc.scored_holes > 0 THEN 100.0 * rsc.big_holes / rsc.scored_holes END, rsc.rounds),
        (rsc.player_id, 'scoring_par_3',          ROUND(ps.par3, 2), COALESCE(ps.par3_n, 0)),
        (rsc.player_id, 'scoring_par_4',          ROUND(ps.par4, 2), COALESCE(ps.par4_n, 0)),
        (rsc.player_id, 'scoring_par_5',          ROUND(ps.par5, 2), COALESCE(ps.par5_n, 0))
      ) AS x(player_id, metric_id, player_value, rounds_n)
     WHERE rsc.rounds >= v_min_rounds
    UNION ALL
    SELECT pb.player_id, pb.metric_id, pb.player_value, pb.rounds_n
      FROM putt_bands pb
      JOIN rsc ON rsc.player_id = pb.player_id AND rsc.rounds >= v_min_rounds
  ),
  -- Pressure gap: refresh_player_standing_round_metrics' rule over the season.
  pressure_vals AS (
    SELECT sr.player_id, 'practice_tournament_delta'::text AS metric_id,
           AVG(sr.score_to_par::numeric * 18 / NULLIF(COALESCE(sr.holes_played, 18), 0)) FILTER (WHERE sr.round_type IN ('tournament', 'qualifier', 'qualifying'))
             - AVG(sr.score_to_par::numeric * 18 / NULLIF(COALESCE(sr.holes_played, 18), 0)) FILTER (WHERE sr.round_type = 'practice') AS player_value,
           COUNT(*) FILTER (WHERE sr.round_type IN ('tournament', 'qualifier', 'qualifying', 'practice') AND sr.score_to_par IS NOT NULL) AS rounds_n
      FROM season_rounds sr
     WHERE sr.score_ok
     GROUP BY sr.player_id
    HAVING COUNT(*) FILTER (WHERE sr.round_type IN ('tournament', 'qualifier', 'qualifying') AND sr.score_to_par IS NOT NULL) >= 3
       AND COUNT(*) FILTER (WHERE sr.round_type = 'practice' AND sr.score_to_par IS NOT NULL) >= 3
       AND COUNT(*) >= v_min_rounds
  ),
  -- Opening hole gap: the same function's rule over the season.
  opening_vals AS (
    SELECT sr.player_id, 'opening_hole_delta'::text AS metric_id,
           AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number = 1)
             - AVG((h.score - h.par)::numeric) FILTER (WHERE h.hole_number BETWEEN 2 AND 18) AS player_value,
           COUNT(DISTINCT sr.id) AS rounds_n
      FROM season_rounds sr
      JOIN public.golf_holes h ON h.round_id = sr.id AND h.score IS NOT NULL AND h.par IS NOT NULL
     WHERE sr.hole_ok
     GROUP BY sr.player_id
    HAVING COUNT(DISTINCT sr.id) >= v_min_rounds
       AND COUNT(*) FILTER (WHERE h.hole_number = 1) > 0
       AND COUNT(*) FILTER (WHERE h.hole_number BETWEEN 2 AND 18) > 0
  ),
  -- Approach proximity: refresh_player_standing_shot_metrics' all-shot rule
  -- over the season.
  shots AS (
    SELECT sr.player_id, sr.id AS round_id, b.metric_id, h.par,
           (lower(coalesce(s.result, '')) IN ('green', 'hole', 'gir') OR lower(coalesce(s.lie_after, '')) = 'green') AS on_green,
           (CASE WHEN lower(coalesce(s.distance_unit_after, 'feet')) = 'yards' THEN s.distance_to_hole_after * 3.0 ELSE s.distance_to_hole_after END) AS after_ft
      FROM season_rounds sr
      JOIN public.golf_shots s
        ON s.round_id = sr.id
       AND s.shot_type = 'approach'
       AND s.distance_to_hole_before IS NOT NULL
       AND s.distance_to_hole_after IS NOT NULL
      JOIN (VALUES
              ('approach_proximity_50_125ft',    50::numeric,  125::numeric),
              ('approach_proximity_125_175ft',   125::numeric, 175::numeric),
              ('approach_proximity_175_plus_ft', 175::numeric, 100000::numeric)
           ) AS b(metric_id, lo, hi)
        ON (CASE WHEN lower(coalesce(s.distance_unit_before, 'yards')) = 'feet' THEN s.distance_to_hole_before / 3.0 ELSE s.distance_to_hole_before END) >= b.lo
       AND (CASE WHEN lower(coalesce(s.distance_unit_before, 'yards')) = 'feet' THEN s.distance_to_hole_before / 3.0 ELSE s.distance_to_hole_before END) < b.hi
      LEFT JOIN public.golf_holes h ON h.id = s.hole_id
     WHERE sr.status = 'completed'
  ),
  shot_tagged AS (
    SELECT sh.*,
           (sh.metric_id = 'approach_proximity_175_plus_ft' AND sh.par IS NOT DISTINCT FROM 5 AND NOT sh.on_green) AS is_likely_layup
      FROM shots sh
  ),
  shot_vals AS (
    SELECT st.player_id, st.metric_id,
           AVG(st.after_ft) FILTER (WHERE NOT st.is_likely_layup) AS player_value,
           COUNT(DISTINCT st.round_id) FILTER (WHERE NOT st.is_likely_layup) AS rounds_n,
           CASE WHEN COUNT(*) FILTER (WHERE NOT st.is_likely_layup AND st.on_green) >= v_min_greens
                THEN AVG(st.after_ft) FILTER (WHERE NOT st.is_likely_layup AND st.on_green) END AS on_green_avg,
           COUNT(*) FILTER (WHERE st.is_likely_layup) AS layup_n
      FROM shot_tagged st
     GROUP BY st.player_id, st.metric_id
    HAVING COUNT(*) FILTER (WHERE NOT st.is_likely_layup) >= v_min_attempts
       AND COUNT(DISTINCT st.round_id) FILTER (WHERE NOT st.is_likely_layup) >= v_min_shot_rounds
  ),
  vals AS (
    SELECT cv.player_id, cv.metric_id, cv.player_value, cv.rounds_n::int AS rounds_n,
           NULL::text AS basis, NULL::numeric AS on_green_avg, NULL::int AS layup_n
      FROM cache_vals cv
     WHERE cv.player_value IS NOT NULL
    UNION ALL
    SELECT pv.player_id, pv.metric_id, pv.player_value, pv.rounds_n::int, NULL, NULL, NULL
      FROM pressure_vals pv
     WHERE pv.player_value IS NOT NULL
    UNION ALL
    SELECT ov.player_id, ov.metric_id, ov.player_value, ov.rounds_n::int, NULL, NULL, NULL
      FROM opening_vals ov
     WHERE ov.player_value IS NOT NULL
    UNION ALL
    SELECT sv.player_id, sv.metric_id, sv.player_value, sv.rounds_n::int, 'all_shot', sv.on_green_avg, sv.layup_n::int
      FROM shot_vals sv
     WHERE sv.player_value IS NOT NULL
  ),
  -- Direction, as the lifetime functions rank: higher is better unless listed.
  lower_better (metric_id) AS (
    VALUES ('penalty_rate_per_round'), ('big_number_rate'), ('scoring_par_3'), ('scoring_par_4'), ('scoring_par_5'),
           ('practice_tournament_delta'), ('opening_hole_delta'),
           ('approach_proximity_50_125ft'), ('approach_proximity_125_175ft'), ('approach_proximity_175_plus_ft')
  ),
  vals_team AS (
    SELECT v.*, m.team_id, m.gender,
           CASE WHEN lb.metric_id IS NOT NULL THEN -v.player_value ELSE v.player_value END AS rank_value
      FROM vals v
      JOIN members m ON m.player_id = v.player_id
      LEFT JOIN lower_better lb ON lb.metric_id = v.metric_id
  ),
  team_ranked AS (
    SELECT vt.*,
           AVG(vt.player_value) OVER (PARTITION BY vt.team_id, vt.metric_id) AS team_avg,
           COUNT(*) OVER (PARTITION BY vt.team_id, vt.metric_id) AS team_n,
           100 * PERCENT_RANK() OVER (PARTITION BY vt.team_id, vt.metric_id ORDER BY vt.rank_value ASC) AS team_pct
      FROM vals_team vt
     WHERE vt.team_id = ANY (p_team_ids)
  ),
  -- One row per (player, metric) even for a player on two chunk teams: the
  -- larger team, then the lower team id.
  chosen AS (
    SELECT DISTINCT ON (tr.player_id, tr.metric_id) tr.*
      FROM team_ranked tr
     ORDER BY tr.player_id, tr.metric_id, tr.team_n DESC, tr.team_id
  ),
  population AS (
    SELECT DISTINCT vt.player_id, vt.gender, vt.metric_id, vt.player_value, vt.rank_value
      FROM vals_team vt
  ),
  pop_stats AS (
    SELECT p.gender, p.metric_id, AVG(p.player_value) AS level_avg, COUNT(*) AS level_n
      FROM population p
     GROUP BY p.gender, p.metric_id
  ),
  pop_ranked AS (
    SELECT p.player_id, p.gender, p.metric_id,
           100 * PERCENT_RANK() OVER (PARTITION BY p.gender, p.metric_id ORDER BY p.rank_value ASC) AS level_pct
      FROM population p
  ),
  upserted AS (
    INSERT INTO public.golf_player_standing_season AS s (
      player_id, metric_id, player_value, team_avg, team_n, team_pct,
      level_avg, level_n, level_pct, pga_value, pga_delta,
      basis, on_green_proximity_feet, layup_excluded_n, rounds_n, season_start, computed_at
    )
    SELECT c.player_id, c.metric_id, c.player_value, c.team_avg, c.team_n::int,
           CASE WHEN c.team_n >= v_min_team_n THEN c.team_pct END,
           CASE WHEN ps.level_n >= v_min_cohort_n THEN ps.level_avg END,
           ps.level_n::int,
           CASE WHEN ps.level_n >= v_min_cohort_n THEN pr.level_pct END,
           pga.value,
           c.player_value - pga.value,
           c.basis, c.on_green_avg, c.layup_n, c.rounds_n, pse.season_start, now()
      FROM chosen c
      JOIN player_season pse ON pse.player_id = c.player_id
      JOIN pop_stats ps ON ps.gender = c.gender AND ps.metric_id = c.metric_id
      LEFT JOIN pop_ranked pr ON pr.player_id = c.player_id AND pr.gender = c.gender AND pr.metric_id = c.metric_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(g.pga_tour_value, g.pga_p50) AS value
          FROM public.golf_pga_standards g
         WHERE g.metric_id = c.metric_id AND g.tour = 'pga'
         ORDER BY g.season DESC
         LIMIT 1
      ) pga
     WHERE pga.value IS NOT NULL
    ON CONFLICT (player_id, metric_id) DO UPDATE
      SET player_value = EXCLUDED.player_value, team_avg = EXCLUDED.team_avg, team_n = EXCLUDED.team_n,
          team_pct = EXCLUDED.team_pct, level_avg = EXCLUDED.level_avg, level_n = EXCLUDED.level_n,
          level_pct = EXCLUDED.level_pct, pga_value = EXCLUDED.pga_value, pga_delta = EXCLUDED.pga_delta,
          basis = EXCLUDED.basis, on_green_proximity_feet = EXCLUDED.on_green_proximity_feet,
          layup_excluded_n = EXCLUDED.layup_excluded_n, rounds_n = EXCLUDED.rounds_n,
          season_start = EXCLUDED.season_start, computed_at = now()
    RETURNING s.metric_id
  )
  SELECT u.metric_id, COUNT(*)::bigint
    FROM upserted u
   GROUP BY u.metric_id
   ORDER BY u.metric_id;

  -- The chunk's players' rows this run did not rewrite: under a floor now,
  -- last season's, or a member who is no longer active on any team. now() is
  -- this transaction's start, so every row written above carries it. A
  -- player inactive here but active on a team outside the chunk keeps their
  -- rows (that team's run writes them).
  DELETE FROM public.golf_player_standing_season s
   WHERE s.computed_at < now()
     AND (
       s.player_id IN (
         SELECT tm.player_id
           FROM public.golf_team_members tm
          WHERE tm.team_id = ANY (p_team_ids)
            AND tm.status = 'active'::public.team_member_status
       )
       OR (
         s.player_id IN (SELECT tm.player_id FROM public.golf_team_members tm WHERE tm.team_id = ANY (p_team_ids))
         AND NOT EXISTS (
           SELECT 1 FROM public.golf_team_members a
            WHERE a.player_id = s.player_id
              AND a.status = 'active'::public.team_member_status
         )
       )
     );
END;
$$;

ALTER FUNCTION public.refresh_player_standing_season(uuid[]) OWNER TO "postgres";

COMMENT ON FUNCTION public.refresh_player_standing_season(uuid[]) IS 'Clubhouse Standing for this season (owner decision 9, 2026-10-24). For the given team chunk, writes golf_player_standing_season: every Standing metric over the rounds since 1 August in the team''s time zone (golf_season_start), with rounds_n per row, ranked against the team (MIN_TEAM_N=5) and the gender-scoped app-wide cohort (MIN_COHORT_N=8) on the lifetime functions'' rules; then deletes the chunk players'' rows it did not rewrite. Takes a transaction advisory lock (single flight). Returns (metric, rows upserted). SECURITY DEFINER, service_role only. golf_player_standing is not touched.';

CREATE OR REPLACE FUNCTION public.select_dirty_standing_teams(
  p_limit integer,
  p_quiet_seconds integer DEFAULT 180,
  p_max_wait_seconds integer DEFAULT 1800
)
  RETURNS TABLE (team_id uuid, marked_at timestamptz)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT q.team_id, q.marked_at
    FROM public.golf_standing_refresh_queue q
   WHERE q.marked_at <= now() - make_interval(secs => GREATEST(COALESCE(p_quiet_seconds, 0), 0))
      OR q.first_marked_at <= now() - make_interval(secs => GREATEST(COALESCE(p_max_wait_seconds, 0), 0))
   ORDER BY q.first_marked_at ASC, q.team_id ASC
   LIMIT GREATEST(COALESCE(p_limit, 0), 0);
$$;

ALTER FUNCTION public.select_dirty_standing_teams(integer, integer, integer) OWNER TO "postgres";

COMMENT ON FUNCTION public.select_dirty_standing_teams(integer, integer, integer) IS 'Read-only. Up to p_limit dirty teams that have been quiet for p_quiet_seconds since their last mark (the debounce), or dirty for longer than p_max_wait_seconds (the cap), oldest mark first, with the marked_at the caller must hand back to clear_dirty_standing_teams. service_role only.';

CREATE OR REPLACE FUNCTION "public"."set_calendar_feed_token"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.feed_token IS NULL OR NEW.feed_token = '' THEN
    NEW.feed_token = encode(gen_random_bytes(32), 'hex');
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."set_calendar_feed_token"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."set_document_version_number"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Get next version number for this document
  SELECT COALESCE(MAX(version_number), 0) + 1 INTO NEW.version_number
  FROM golf_document_versions
  WHERE document_id = NEW.document_id;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."set_document_version_number"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_baseline_scale"("p_key" "text") RETURNS numeric
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT CASE p_key
    WHEN 'pga_tour' THEN 1.000
    WHEN 'womens'   THEN 1.083
    ELSE 1.000
  END;
$$;

ALTER FUNCTION "public"."sg_baseline_scale"("p_key" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_estimate_from_holes"("p_round_id" "uuid") RETURNS TABLE("sg_off_tee" numeric, "sg_approach" numeric, "sg_around_green" numeric, "sg_putting" numeric)
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  r_off_tee      NUMERIC := 0;
  r_approach     NUMERIC := 0;
  r_around_green NUMERIC := 0;
  r_putting      NUMERIC := 0;
BEGIN
  SELECT
    ROUND(SUM(1.75 - COALESCE(h.putts, 1.75))::NUMERIC, 2),
    ROUND(SUM(
      CASE WHEN h.par >= 4 THEN
        CASE h.fairway_hit WHEN TRUE THEN 0.20 WHEN FALSE THEN -0.15 ELSE 0 END
      ELSE 0 END
    )::NUMERIC, 2),
    ROUND(SUM(
      CASE h.gir WHEN TRUE THEN 0.25 WHEN FALSE THEN -0.20 ELSE 0 END
    )::NUMERIC, 2),
    ROUND(SUM(
      CASE
        WHEN h.gir = FALSE AND h.up_and_down = TRUE  THEN  0.50
        WHEN h.gir = FALSE AND h.up_and_down = FALSE THEN -0.30
        ELSE 0
      END +
      CASE
        WHEN h.sand_save = TRUE  THEN  0.30
        WHEN h.sand_save = FALSE THEN -0.40
        ELSE 0
      END
    )::NUMERIC, 2)
  INTO r_putting, r_off_tee, r_approach, r_around_green
  FROM golf_holes h
  WHERE h.round_id = p_round_id;

  RETURN QUERY SELECT
    COALESCE(r_off_tee,      0),
    COALESCE(r_approach,     0),
    COALESCE(r_around_green, 0),
    COALESCE(r_putting,      0);
END;
$$;

ALTER FUNCTION "public"."sg_estimate_from_holes"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_distances NUMERIC[]; v_strokes NUMERIC[]; v_distance NUMERIC;
  n INTEGER; i INTEGER; ud NUMERIC; ld NUMERIC; us NUMERIC; ls NUMERIC;
BEGIN
  IF p_lie = 'green' THEN
    -- Feet. Not in Table B.1; unchanged since 20260606140000.
    v_distance  := p_distance_yards * 3.0;
    v_distances := ARRAY[90,60,50,40,30,20,15,10,9,8,7,6,5,4,3,2,1,0]::NUMERIC[];
    v_strokes   := ARRAY[2.40,2.21,2.14,2.06,1.98,1.87,1.78,1.61,1.56,1.50,
                         1.42,1.34,1.23,1.13,1.04,1.01,1.00,0]::NUMERIC[];
  ELSIF p_lie = 'tee' THEN
    -- Broadie, Interfaces 42(2), Appendix B, Table B.1, tee column (from 100 yd).
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100]::NUMERIC[];
    v_strokes   := ARRAY[4.82,4.79,4.74,4.65,4.54,4.41,4.28,4.17,4.08,4.02,3.99,3.96,3.92,3.86,3.79,3.71,3.65,3.45,3.25,3.17,3.12,3.05,2.99,2.97,2.99,2.92]::NUMERIC[];
  ELSIF p_lie = 'fairway' THEN
    -- Table B.1, fairway column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[4.89,4.82,4.74,4.66,4.58,4.50,4.42,4.34,4.27,4.19,4.11,4.03,3.95,3.88,3.84,3.78,3.69,3.58,3.45,3.32,3.19,3.08,2.98,2.91,2.85,2.80,2.77,2.75,2.72,2.70,2.66,2.60,2.52,2.40,2.18]::NUMERIC[];
  ELSIF p_lie = 'rough' THEN
    -- Table B.1, rough column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.25,5.15,5.06,4.96,4.87,4.77,4.68,4.58,4.49,4.40,4.30,4.21,4.11,4.02,3.95,3.90,3.83,3.74,3.64,3.53,3.42,3.31,3.23,3.15,3.08,3.02,2.99,2.96,2.93,2.91,2.87,2.78,2.70,2.59,2.34]::NUMERIC[];
  ELSIF p_lie = 'sand' THEN
    -- Table B.1, sand column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[6.10,5.96,5.82,5.68,5.54,5.40,5.25,5.11,4.97,4.83,4.69,4.55,4.41,4.26,4.12,4.04,4.00,3.93,3.84,3.70,3.55,3.40,3.28,3.22,3.21,3.23,3.24,3.24,3.21,3.15,2.92,2.82,2.66,2.53,2.43]::NUMERIC[];
  ELSIF p_lie = 'other' THEN
    -- 'Other' (catch-all: trees, pine straw, waste, hazard edges), the owner's
    -- rule of 20261023170000 on Table B.1's rows: the rough curve to 50 yd,
    -- halfway between rough and recovery from 100 yd, a straight blend between.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.475,5.375,5.285,5.185,5.095,4.995,4.905,4.805,4.715,4.62,4.525,4.435,4.335,4.23,4.13,4.05,3.965,3.885,3.805,3.725,3.645,3.565,3.52,3.475,3.43,3.41,3.322,3.224,3.112,3.002,2.87,2.78,2.70,2.59,2.34]::NUMERIC[];
  ELSIF p_lie = 'recovery' THEN
    -- Blocked (recovery tap): Table B.1, recovery column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.70,5.60,5.51,5.41,5.32,5.22,5.13,5.03,4.94,4.84,4.75,4.66,4.56,4.44,4.31,4.20,4.10,4.03,3.97,3.92,3.87,3.82,3.81,3.80,3.78,3.80,3.82,3.84,3.84,3.83,3.79,3.71,3.57,3.51,3.45]::NUMERIC[];
  ELSE
    -- Unknown lie: the fairway curve.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[4.89,4.82,4.74,4.66,4.58,4.50,4.42,4.34,4.27,4.19,4.11,4.03,3.95,3.88,3.84,3.78,3.69,3.58,3.45,3.32,3.19,3.08,2.98,2.91,2.85,2.80,2.77,2.75,2.72,2.70,2.66,2.60,2.52,2.40,2.18]::NUMERIC[];
  END IF;
  IF v_distance <= 0 THEN RETURN 0; END IF;
  n := array_length(v_distances, 1);
  IF v_distance >= v_distances[1] THEN RETURN v_strokes[1]; END IF;
  IF v_distance <= v_distances[n] THEN RETURN v_strokes[n]; END IF;
  FOR i IN 1..(n-1) LOOP
    ud := v_distances[i]; ld := v_distances[i+1];
    IF v_distance <= ud AND v_distance >= ld THEN
      us := v_strokes[i]; ls := v_strokes[i+1];
      RETURN ls + (v_distance - ld)/(ud - ld)*(us - ls);
    END IF;
  END LOOP;
  RETURN 3.0;
END;
$$;

ALTER FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric, "p_scale" numeric DEFAULT 1.0) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_distances NUMERIC[]; v_strokes NUMERIC[]; v_distance NUMERIC;
  n INTEGER; i INTEGER; ud NUMERIC; ld NUMERIC; us NUMERIC; ls NUMERIC;
  v_es NUMERIC;
BEGIN
  IF p_lie = 'green' THEN
    -- Feet. Not in Table B.1; unchanged since 20260606140000.
    v_distance  := p_distance_yards * 3.0;
    v_distances := ARRAY[90,60,50,40,30,20,15,10,9,8,7,6,5,4,3,2,1,0]::NUMERIC[];
    v_strokes   := ARRAY[2.40,2.21,2.14,2.06,1.98,1.87,1.78,1.61,1.56,1.50,
                         1.42,1.34,1.23,1.13,1.04,1.01,1.00,0]::NUMERIC[];
  ELSIF p_lie = 'tee' THEN
    -- Broadie, Interfaces 42(2), Appendix B, Table B.1, tee column (from 100 yd).
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100]::NUMERIC[];
    v_strokes   := ARRAY[4.82,4.79,4.74,4.65,4.54,4.41,4.28,4.17,4.08,4.02,3.99,3.96,3.92,3.86,3.79,3.71,3.65,3.45,3.25,3.17,3.12,3.05,2.99,2.97,2.99,2.92]::NUMERIC[];
  ELSIF p_lie = 'fairway' THEN
    -- Table B.1, fairway column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[4.89,4.82,4.74,4.66,4.58,4.50,4.42,4.34,4.27,4.19,4.11,4.03,3.95,3.88,3.84,3.78,3.69,3.58,3.45,3.32,3.19,3.08,2.98,2.91,2.85,2.80,2.77,2.75,2.72,2.70,2.66,2.60,2.52,2.40,2.18]::NUMERIC[];
  ELSIF p_lie = 'rough' THEN
    -- Table B.1, rough column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.25,5.15,5.06,4.96,4.87,4.77,4.68,4.58,4.49,4.40,4.30,4.21,4.11,4.02,3.95,3.90,3.83,3.74,3.64,3.53,3.42,3.31,3.23,3.15,3.08,3.02,2.99,2.96,2.93,2.91,2.87,2.78,2.70,2.59,2.34]::NUMERIC[];
  ELSIF p_lie = 'sand' THEN
    -- Table B.1, sand column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[6.10,5.96,5.82,5.68,5.54,5.40,5.25,5.11,4.97,4.83,4.69,4.55,4.41,4.26,4.12,4.04,4.00,3.93,3.84,3.70,3.55,3.40,3.28,3.22,3.21,3.23,3.24,3.24,3.21,3.15,2.92,2.82,2.66,2.53,2.43]::NUMERIC[];
  ELSIF p_lie = 'other' THEN
    -- 'Other' (catch-all: trees, pine straw, waste, hazard edges), the owner's
    -- rule of 20261023170000 on Table B.1's rows: the rough curve to 50 yd,
    -- halfway between rough and recovery from 100 yd, a straight blend between.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.475,5.375,5.285,5.185,5.095,4.995,4.905,4.805,4.715,4.62,4.525,4.435,4.335,4.23,4.13,4.05,3.965,3.885,3.805,3.725,3.645,3.565,3.52,3.475,3.43,3.41,3.322,3.224,3.112,3.002,2.87,2.78,2.70,2.59,2.34]::NUMERIC[];
  ELSIF p_lie = 'recovery' THEN
    -- Blocked (recovery tap): Table B.1, recovery column.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[5.70,5.60,5.51,5.41,5.32,5.22,5.13,5.03,4.94,4.84,4.75,4.66,4.56,4.44,4.31,4.20,4.10,4.03,3.97,3.92,3.87,3.82,3.81,3.80,3.78,3.80,3.82,3.84,3.84,3.83,3.79,3.71,3.57,3.51,3.45]::NUMERIC[];
  ELSE
    -- Unknown lie: the fairway curve.
    v_distance  := p_distance_yards;
    v_distances := ARRAY[600,580,560,540,520,500,480,460,440,420,400,380,360,340,320,300,280,260,240,220,200,180,160,140,120,100,90,80,70,60,50,40,30,20,10]::NUMERIC[];
    v_strokes   := ARRAY[4.89,4.82,4.74,4.66,4.58,4.50,4.42,4.34,4.27,4.19,4.11,4.03,3.95,3.88,3.84,3.78,3.69,3.58,3.45,3.32,3.19,3.08,2.98,2.91,2.85,2.80,2.77,2.75,2.72,2.70,2.66,2.60,2.52,2.40,2.18]::NUMERIC[];
  END IF;
  IF v_distance <= 0 THEN RETURN 0; END IF;
  n := array_length(v_distances, 1);
  IF v_distance >= v_distances[1] THEN
    v_es := v_strokes[1];
  ELSIF v_distance <= v_distances[n] THEN
    v_es := v_strokes[n];
  ELSE
    v_es := 3.0;
    FOR i IN 1..(n-1) LOOP
      ud := v_distances[i]; ld := v_distances[i+1];
      IF v_distance <= ud AND v_distance >= ld THEN
        us := v_strokes[i]; ls := v_strokes[i+1];
        v_es := ls + (v_distance - ld)/(ud - ld)*(us - ls);
        EXIT;
      END IF;
    END LOOP;
  END IF;
  -- The team's baseline scale prices the off-green game only (SC-04): a putt
  -- keeps the Tour putting curve, so a holed 1-foot putt gains 0.00 on every
  -- baseline instead of +0.083 on the women's.
  IF p_lie = 'green' THEN
    RETURN v_es;
  END IF;
  RETURN v_es * COALESCE(p_scale, 1.0);
END;
$$;

ALTER FUNCTION "public"."sg_expected_strokes"("p_lie" "text", "p_distance_yards" numeric, "p_scale" numeric) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_normalize_lie"("p_lie" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  CASE lower(coalesce(p_lie, 'fairway'))
    WHEN 'tee', 'teebox'                                           THEN RETURN 'tee';
    WHEN 'fairway'                                                 THEN RETURN 'fairway';
    WHEN 'rough', 'primary_rough'                                  THEN RETURN 'rough';
    WHEN 'sand', 'bunker', 'greenside_bunker', 'fairway_bunker'    THEN RETURN 'sand';
    WHEN 'green', 'fringe'                                         THEN RETURN 'green';
    WHEN 'other'                                                   THEN RETURN 'other';
    WHEN 'recovery'                                                THEN RETURN 'recovery';
    ELSE                                                                RETURN 'fairway';
  END CASE;
END;
$$;

ALTER FUNCTION "public"."sg_normalize_lie"("p_lie" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sg_scale_for_player"("p_player_id" "uuid") RETURNS numeric
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE v_gender TEXT; v_baseline TEXT;
BEGIN
  SELECT t.gender, gts.sg_baseline INTO v_gender, v_baseline
  FROM golf_team_members tm
  JOIN golf_teams t ON t.id = tm.team_id
  LEFT JOIN golf_team_settings gts ON gts.team_id = t.id
  WHERE tm.player_id = p_player_id AND tm.status = 'active'
  ORDER BY tm.created_at NULLS LAST
  LIMIT 1;
  RETURN sg_baseline_scale(COALESCE(v_baseline, CASE WHEN v_gender = 'womens' THEN 'womens' ELSE 'pga_tour' END));
END;
$$;

ALTER FUNCTION "public"."sg_scale_for_player"("p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT p_org_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM baseball_coaches me
    WHERE me.user_id = (SELECT auth.uid())
      AND me.organization_id = p_org_id
  );
$$;

ALTER FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."shares_my_baseball_organization"("p_org_id" "uuid") IS 'True when the caller coaches in the given organization. Exists so baseball_coaches_select can scope to the caller''s own program without an inline subquery over baseball_coaches, which would re-enter that policy and raise "infinite recursion detected in policy". EXISTS rather than LIMIT 1 so a coach holding rows in two organizations matches both.';

CREATE OR REPLACE FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT p_org_id IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.golf_coaches c
      WHERE c.user_id = (SELECT auth.uid())
        AND c.organization_id = p_org_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.golf_team_members m
      JOIN public.golf_players p ON p.id = m.player_id
      JOIN public.golf_teams   t ON t.id = m.team_id
      WHERE p.user_id = (SELECT auth.uid())
        AND t.organization_id = p_org_id
    )
  );
$$;

ALTER FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."shares_my_golf_organization"("p_org_id" "uuid") IS 'True when the caller belongs to the given organization, as a coach or as a player on one of its teams. Mirrors shares_my_baseball_organization. Used by golf_coaches RLS (#1258).';

CREATE OR REPLACE FUNCTION "public"."stamp_organization_creator"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := (SELECT auth.uid());
    NEW.created_at := now();
  ELSE
    NEW.id := OLD.id;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."stamp_organization_creator"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."stamp_organization_creator"() IS 'S1 (2026-10-16): a client insert records its creator and the real time; a client update cannot change id, created_by or created_at, which coach_organization_is_claimable and can_delete_organization trust. Server code and definer functions are not checked.';

CREATE OR REPLACE FUNCTION "public"."stop_sequences_on_reply"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.coach_id IS NOT NULL THEN
    UPDATE crm_sequence_enrollments
       SET status = 'stopped', stopped_at = NEW.received_at, stop_reason = 'replied'
     WHERE coach_id = NEW.coach_id AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."stop_sequences_on_reply"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb" DEFAULT '[]'::"jsonb", "p_approach_details" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    SET "statement_timeout" TO '30s'
    SET "lock_timeout" TO '15s'
    AS $_$
DECLARE
  v_player_id UUID;
  v_hole_record JSONB;
  v_shot_group JSONB;
  v_shot JSONB;
  v_inserted_holes JSONB := '[]'::JSONB;
  v_inserted_shots JSONB := '[]'::JSONB;
  v_hole_id UUID;
  v_hole_number INT;
  v_shot_id UUID;
  v_shot_number INT;
  v_putt JSONB;
  v_approach JSONB;
  v_target_shot_id UUID;
  v_warnings JSONB := '[]'::JSONB;
  v_err_state TEXT;
  v_err_msg TEXT;
  v_distance_feet NUMERIC;
  v_break_direction TEXT;
  v_lie_type TEXT;
  v_miss_direction TEXT;
  v_distance_from_green NUMERIC;
  v_estimated_break INT;
  v_expected_holes INT;
  v_supplied_holes INT := 0;
  v_null_score_holes INT := 0;
  v_null_putt_holes INT := 0;
  v_hole_score_sum INT := 0;
  v_hole_putt_sum INT := 0;
  v_distinct_hole_numbers INT := 0;
  v_min_hole_number INT;
  v_max_hole_number INT;
BEGIN
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  PERFORM helm_private.configure_trace_context(p_round_data);
  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic', NULL, 'enter', 'started', jsonb_build_object('function', 'submit_round_atomic'));
  SELECT id INTO v_player_id FROM golf_players WHERE user_id = auth.uid();

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player profile not found.');
  END IF;

  -- SINGLE-FLIGHT GUARD (bounded wait, not NOWAIT -- see header). If a
  -- same-round auto-save (or a second submit) already holds this row, wait up
  -- to 3s for it to release rather than failing on first contact; if the
  -- round is still locked past that, fail fast with 'busy' instead of queuing
  -- behind the function's ambient 15s lock_timeout.
  BEGIN
    SET LOCAL lock_timeout = '3s';
    PERFORM 1 FROM golf_rounds
    WHERE id = p_round_id
      AND player_id = v_player_id
      AND status != 'completed'
    FOR UPDATE;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('success', false, 'error', 'busy');
  END;
  SET LOCAL lock_timeout = '15s';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Round not found, already completed, or no permission.');
  END IF;

  -- Optimistic lock (swap audit C-6): the caller's last acknowledged
  -- updated_at. The row is already locked above, so this read is current.
  IF NULLIF(p_round_data->>'expected_updated_at', '') IS NOT NULL
     AND (SELECT updated_at FROM golf_rounds WHERE id = p_round_id)
         > (p_round_data->>'expected_updated_at')::timestamptz THEN
    RETURN jsonb_build_object('success', false, 'error', 'conflict');
  END IF;

  IF p_holes IS NULL OR jsonb_typeof(p_holes) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Round submission requires a complete hole payload.');
  END IF;

  v_supplied_holes := jsonb_array_length(p_holes);
  v_expected_holes := COALESCE((p_round_data->>'holes_played')::INT, v_supplied_holes);

  IF v_supplied_holes = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Round submission requires at least one hole.');
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE elem->>'score' IS NULL),
    COUNT(*) FILTER (WHERE elem->>'putts' IS NULL),
    COALESCE(SUM(CASE WHEN elem->>'score' IS NULL THEN 0 ELSE (elem->>'score')::INT END), 0),
    COALESCE(SUM(CASE WHEN elem->>'putts' IS NULL THEN 0 ELSE (elem->>'putts')::INT END), 0),
    COUNT(DISTINCT (elem->>'hole_number')::INT),
    MIN((elem->>'hole_number')::INT),
    MAX((elem->>'hole_number')::INT)
  INTO
    v_null_score_holes, v_null_putt_holes, v_hole_score_sum, v_hole_putt_sum,
    v_distinct_hole_numbers, v_min_hole_number, v_max_hole_number
  FROM jsonb_array_elements(p_holes) elem;

  IF v_supplied_holes <> v_expected_holes THEN
    RETURN jsonb_build_object('success', false, 'error', format('Hole count mismatch: expected %s got %s.', v_expected_holes, v_supplied_holes));
  END IF;

  IF v_distinct_hole_numbers <> v_supplied_holes
     OR COALESCE(v_min_hole_number, 0) <> 1
     OR COALESCE(v_max_hole_number, 0) <> v_expected_holes THEN
    RETURN jsonb_build_object('success', false, 'error', 'Requires one complete hole entry for every hole.');
  END IF;

  IF v_null_score_holes > 0 OR v_null_putt_holes > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', format('%s scores and %s putts missing.', v_null_score_holes, v_null_putt_holes));
  END IF;

  IF p_round_data->>'total_score' IS NOT NULL AND v_hole_score_sum <> (p_round_data->>'total_score')::INT THEN
    RETURN jsonb_build_object('success', false, 'error', format('Score mismatch: round %s vs holes %s.', (p_round_data->>'total_score')::INT, v_hole_score_sum));
  END IF;

  IF p_round_data->>'total_putts' IS NOT NULL AND v_hole_putt_sum <> (p_round_data->>'total_putts')::INT THEN
    RETURN jsonb_build_object('success', false, 'error', format('Putt mismatch: round %s vs holes %s.', (p_round_data->>'total_putts')::INT, v_hole_putt_sum));
  END IF;


  -- The action layer validates these conditions for a helpful UI error. Keep
  -- this SECURITY DEFINER guard too: a direct RPC must not bypass a coach's
  -- manual closure or finish a legacy qualifier row without a safe number.
  IF EXISTS (
    SELECT 1
    FROM golf_rounds r
    JOIN golf_qualifiers q ON q.id = r.qualifier_id
    WHERE r.id = p_round_id
      AND q.status = 'completed'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This qualifier has already been completed. Rounds can no longer be submitted.'
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM golf_rounds r
    WHERE r.id = p_round_id
      AND r.qualifier_id IS NOT NULL
      AND r.qualifier_round_number IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM golf_qualifiers q
        JOIN golf_qualifier_entries qe
          ON qe.qualifier_id = q.id
         AND qe.player_id = v_player_id
        WHERE q.id = r.qualifier_id
          AND q.status IS DISTINCT FROM 'completed'
          AND p_round_data->>'qualifier_id' = r.qualifier_id::TEXT
          -- CASE guarantees malformed or oversized text is never cast to INT.
          AND CASE
            WHEN (p_round_data->>'qualifier_round_number') ~ '^[1-9][0-9]{0,8}$'
              THEN (p_round_data->>'qualifier_round_number')::INT <= q.num_rounds
            ELSE false
          END
      )
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This started qualifier round needs a valid qualifier round number.'
    );
  END IF;

  -- Serialize the only legacy compatibility mutation before checking for an
  -- existing result. The unique index below remains the durable backstop.
  IF EXISTS (
    SELECT 1
    FROM golf_rounds r
    WHERE r.id = p_round_id
      AND r.qualifier_id IS NOT NULL
      AND r.qualifier_round_number IS NULL
  ) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(
      (SELECT r.qualifier_id::TEXT FROM golf_rounds r WHERE r.id = p_round_id)
        || ':' || v_player_id::TEXT || ':' || (p_round_data->>'qualifier_round_number'),
      0
    ));

    IF EXISTS (
      SELECT 1
      FROM golf_rounds duplicate_round
      WHERE duplicate_round.qualifier_id = (
        SELECT r.qualifier_id FROM golf_rounds r WHERE r.id = p_round_id
      )
        AND duplicate_round.player_id = v_player_id
        AND duplicate_round.qualifier_round_number =
          (p_round_data->>'qualifier_round_number')::INT
        AND duplicate_round.status IS DISTINCT FROM 'abandoned'
        AND duplicate_round.id <> p_round_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'You have already submitted this qualifier round.'
      );
    END IF;
  END IF;

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.update_round', 'db.submit_round_atomic', 'before', 'started', jsonb_build_object('table', 'golf_rounds'));

  -- Validate before the round row, holes, or shots are changed. Returning a
  -- normal ActionResult keeps the prior durable graph available to Continue
  -- Round and avoids turning a stale browser payload into destructive work.
  IF p_shots IS NOT NULL AND jsonb_typeof(p_shots) <> 'array' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_snapshot',
      'error', 'Your round snapshot could not be verified. Your saved shots are safe; please retry.'
    );
  END IF;

  IF p_shots IS NOT NULL AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_shots) AS shot_group
    WHERE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(p_holes) = 'array' THEN p_holes
          ELSE '[]'::jsonb
        END
      ) AS hole_record
      WHERE hole_record->>'hole_number' = shot_group->>'hole_number'
    )
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_snapshot',
      'error', 'Your round snapshot could not be verified. Your saved shots are safe; please retry.'
    );
  END IF;


  UPDATE golf_rounds SET
    course_name = COALESCE(p_round_data->>'course_name', course_name),
    course_city = p_round_data->>'course_city',
    course_state = p_round_data->>'course_state',
    course_rating = CASE WHEN p_round_data->>'course_rating' IS NULL THEN NULL ELSE (p_round_data->>'course_rating')::NUMERIC END,
    course_slope = CASE WHEN p_round_data->>'course_slope' IS NULL THEN NULL ELSE (p_round_data->>'course_slope')::INT END,
    tees_played = p_round_data->>'tees_played',
    tee_id = CASE WHEN p_round_data->>'tee_id' IS NULL THEN NULL ELSE (p_round_data->>'tee_id')::uuid END,
    course_id = COALESCE((p_round_data->>'course_id')::uuid, course_id),
    round_type = CASE WHEN qualifier_id IS NOT NULL THEN 'qualifier' ELSE round_type END,
    round_date = COALESCE((p_round_data->>'round_date')::DATE, round_date),
    status = 'completed',
    holes_played = COALESCE((p_round_data->>'holes_played')::INT, holes_played),
    total_score = CASE WHEN p_round_data->>'total_score' IS NULL THEN NULL ELSE (p_round_data->>'total_score')::INT END,
    score_to_par = CASE WHEN p_round_data->>'score_to_par' IS NULL THEN NULL ELSE (p_round_data->>'score_to_par')::INT END,
    total_putts = CASE WHEN p_round_data->>'total_putts' IS NULL THEN NULL ELSE (p_round_data->>'total_putts')::INT END,
    total_fairways_hit = CASE WHEN p_round_data->>'total_fairways_hit' IS NULL THEN NULL ELSE (p_round_data->>'total_fairways_hit')::INT END,
    total_fairways = CASE WHEN p_round_data->>'total_fairways' IS NULL THEN NULL ELSE (p_round_data->>'total_fairways')::INT END,
    total_gir = CASE WHEN p_round_data->>'total_gir' IS NULL THEN NULL ELSE (p_round_data->>'total_gir')::INT END,
    total_gir_possible = CASE WHEN p_round_data->>'total_gir_possible' IS NULL THEN NULL ELSE (p_round_data->>'total_gir_possible')::INT END,
    total_penalties = CASE WHEN p_round_data->>'total_penalties' IS NULL THEN NULL ELSE (p_round_data->>'total_penalties')::INT END,
    front_nine = CASE WHEN p_round_data->>'front_nine' IS NULL THEN NULL ELSE (p_round_data->>'front_nine')::INT END,
    back_nine = CASE WHEN p_round_data->>'back_nine' IS NULL THEN NULL ELSE (p_round_data->>'back_nine')::INT END,
    qualifier_id = qualifier_id,
    qualifier_round_number = CASE WHEN qualifier_round_number IS NOT NULL THEN qualifier_round_number WHEN qualifier_id IS NOT NULL THEN CASE WHEN (p_round_data->>'qualifier_round_number') ~ '^[1-9][0-9]{0,8}$' THEN (p_round_data->>'qualifier_round_number')::INT END ELSE qualifier_round_number END,
    draft_data = NULL,
    updated_at = NOW()
  WHERE id = p_round_id AND player_id = v_player_id;

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.replace_snapshot', 'db.submit_round_atomic', 'before', 'started', jsonb_build_object('tables', jsonb_build_array('golf_shots', 'golf_holes')));
  -- One totals write after the hole rewrite, not one per hole row
  -- (20261023152000_round_save_one_totals_write.sql).
  PERFORM set_config('helm.defer_round_totals', 'on', true);
  DELETE FROM golf_shots WHERE round_id = p_round_id;
  DELETE FROM golf_holes WHERE round_id = p_round_id;

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.insert_holes', 'db.submit_round_atomic', 'before', 'started', jsonb_build_object('expected_holes', coalesce(jsonb_array_length(p_holes), 0)));
  IF p_holes IS NOT NULL AND jsonb_array_length(p_holes) > 0 THEN
    FOR v_hole_record IN SELECT * FROM jsonb_array_elements(p_holes)
    LOOP
      INSERT INTO golf_holes (
        round_id, hole_number, par, score, putts,
        fairway_hit, gir, penalty_strokes,
        up_and_down, sand_save, yardage
      ) VALUES (
        p_round_id,
        (v_hole_record->>'hole_number')::INT,
        (v_hole_record->>'par')::INT,
        CASE WHEN v_hole_record->>'score' IS NULL THEN NULL ELSE (v_hole_record->>'score')::INT END,
        CASE WHEN v_hole_record->>'putts' IS NULL THEN NULL ELSE (v_hole_record->>'putts')::INT END,
        CASE WHEN v_hole_record->>'fairway_hit' IS NULL THEN NULL ELSE (v_hole_record->>'fairway_hit')::BOOLEAN END,
        CASE WHEN v_hole_record->>'gir' IS NULL THEN NULL ELSE (v_hole_record->>'gir')::BOOLEAN END,
        CASE WHEN v_hole_record->>'penalty_strokes' IS NULL THEN NULL ELSE (v_hole_record->>'penalty_strokes')::INT END,
        CASE WHEN v_hole_record->>'up_and_down' IS NULL THEN NULL ELSE (v_hole_record->>'up_and_down')::BOOLEAN END,
        CASE WHEN v_hole_record->>'sand_save' IS NULL THEN NULL ELSE (v_hole_record->>'sand_save')::BOOLEAN END,
        CASE WHEN v_hole_record->>'yardage' IS NULL THEN NULL ELSE (v_hole_record->>'yardage')::INT END
      )
      RETURNING id, hole_number INTO v_hole_id, v_hole_number;

      v_inserted_holes := v_inserted_holes || jsonb_build_object('hole_id', v_hole_id, 'hole_number', v_hole_number);
    END LOOP;
  END IF;

  IF current_setting('helm.defer_round_totals', true) = 'dirty' THEN
    PERFORM set_config('helm.defer_round_totals', 'off', true);
    PERFORM public.recompute_golf_round_totals(p_round_id);
  ELSE
    PERFORM set_config('helm.defer_round_totals', 'off', true);
  END IF;

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.insert_shots', 'db.submit_round_atomic', 'before', 'started', jsonb_build_object('shot_groups', coalesce(jsonb_array_length(p_shots), 0)));
  IF p_shots IS NOT NULL AND jsonb_array_length(p_shots) > 0 THEN
    FOR v_shot_group IN SELECT * FROM jsonb_array_elements(p_shots)
    LOOP
      v_hole_number := (v_shot_group->>'hole_number')::INT;
      SELECT (elem->>'hole_id')::UUID INTO v_hole_id
      FROM jsonb_array_elements(v_inserted_holes) elem
      WHERE (elem->>'hole_number')::INT = v_hole_number
      LIMIT 1;


      IF v_hole_id IS NULL THEN
        RAISE EXCEPTION USING
          ERRCODE = '22023',
          MESSAGE = 'Round snapshot has a shot group without a persisted hole.',
          DETAIL = format('round_id=%s hole_number=%s', p_round_id, v_hole_number),
          HINT = 'Retry with a complete round snapshot.';
      END IF;


      FOR v_shot IN SELECT * FROM jsonb_array_elements(v_shot_group->'shots')
      LOOP
        INSERT INTO golf_shots (
          round_id, hole_id, hole_number, shot_number,
          shot_type, club_type, lie_before, lie_after,
          distance_to_hole_before, distance_unit_before,
          result, distance_to_hole_after, distance_unit_after,
          shot_distance, miss_direction,
          putt_break, putt_slope, putt_distance_feet, putt_made,
          is_penalty, penalty_type
        ) VALUES (
          p_round_id,
          v_hole_id,
          v_hole_number,
          (v_shot->>'shot_number')::INT,
          v_shot->>'shot_type',
          v_shot->>'club_type',
          v_shot->>'lie_before',
          v_shot->>'lie_after',
          (v_shot->>'distance_to_hole_before')::NUMERIC,
          v_shot->>'distance_unit_before',
          v_shot->>'result',
          CASE WHEN v_shot->>'distance_to_hole_after' IS NULL THEN NULL ELSE (v_shot->>'distance_to_hole_after')::NUMERIC END,
          v_shot->>'distance_unit_after',
          CASE WHEN v_shot->>'shot_distance' IS NULL THEN NULL ELSE (v_shot->>'shot_distance')::NUMERIC END,
          v_shot->>'miss_direction',
          v_shot->>'putt_break',
          v_shot->>'putt_slope',
          CASE WHEN v_shot->>'putt_distance_feet' IS NULL THEN NULL ELSE (v_shot->>'putt_distance_feet')::NUMERIC END,
          CASE WHEN v_shot->>'putt_made' IS NULL THEN NULL ELSE (v_shot->>'putt_made')::BOOLEAN END,
          COALESCE((v_shot->>'is_penalty')::BOOLEAN, false),
          v_shot->>'penalty_type'
        )
        RETURNING id, hole_number, shot_number INTO v_shot_id, v_hole_number, v_shot_number;

        v_inserted_shots := v_inserted_shots || jsonb_build_object('shot_id', v_shot_id, 'hole_number', v_hole_number, 'shot_number', v_shot_number);
      END LOOP;
    END LOOP;
  END IF;

  IF p_putt_details IS NOT NULL AND jsonb_array_length(p_putt_details) > 0 THEN
    FOR v_putt IN SELECT * FROM jsonb_array_elements(p_putt_details)
    LOOP
      SELECT (elem->>'shot_id')::UUID INTO v_target_shot_id
      FROM jsonb_array_elements(v_inserted_shots) elem
      WHERE (elem->>'hole_number')::INT = (v_putt->>'hole_number')::INT
        AND (elem->>'shot_number')::INT = (v_putt->>'shot_number')::INT
      LIMIT 1;

      IF v_target_shot_id IS NOT NULL THEN
        BEGIN
          v_distance_feet := (v_putt->>'distance_feet')::NUMERIC;
          IF v_distance_feet IS NOT NULL THEN
            v_distance_feet := GREATEST(0, LEAST(500, v_distance_feet));
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_distance_feet := NULL;
        END;

        v_break_direction := v_putt->>'break_direction';
        IF v_break_direction IS NOT NULL AND v_break_direction NOT IN ('left_to_right', 'right_to_left', 'straight', 'multiple') THEN
          v_break_direction := NULL;
        END IF;

        BEGIN
          v_estimated_break := (v_putt->>'estimated_break_inches')::INT;
          IF v_estimated_break IS NOT NULL THEN
            v_estimated_break := GREATEST(0, LEAST(120, v_estimated_break));
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_estimated_break := NULL;
        END;

        BEGIN
          INSERT INTO putt_details (shot_id, miss_tags, break_direction, estimated_break_inches, distance_feet, made)
          VALUES (
            v_target_shot_id,
            CASE WHEN v_putt->'miss_tags' IS NULL THEN '{}'::TEXT[] ELSE ARRAY(SELECT jsonb_array_elements_text(v_putt->'miss_tags')) END,
            v_break_direction,
            v_estimated_break,
            v_distance_feet,
            COALESCE((v_putt->>'made')::BOOLEAN, false)
          );
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_err_state = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
          v_warnings := v_warnings || jsonb_build_object(
            'step', 'insert_putt_details',
            'hole_number', (v_putt->>'hole_number')::INT,
            'shot_number', (v_putt->>'shot_number')::INT,
            'error_code', v_err_state,
            'error', v_err_msg
          );
        END;
      END IF;
    END LOOP;
  END IF;

  IF p_approach_details IS NOT NULL AND jsonb_array_length(p_approach_details) > 0 THEN
    FOR v_approach IN SELECT * FROM jsonb_array_elements(p_approach_details)
    LOOP
      SELECT (elem->>'shot_id')::UUID INTO v_target_shot_id
      FROM jsonb_array_elements(v_inserted_shots) elem
      WHERE (elem->>'hole_number')::INT = (v_approach->>'hole_number')::INT
        AND (elem->>'shot_number')::INT = (v_approach->>'shot_number')::INT
      LIMIT 1;

      IF v_target_shot_id IS NOT NULL THEN
        v_lie_type := v_approach->>'lie_type';
        IF v_lie_type IS NOT NULL AND v_lie_type NOT IN ('fairway','rough','sand','bunker','recovery','hazard','green','tee','other','penalty','deep_rough') THEN
          v_lie_type := NULL;
        END IF;

        v_miss_direction := v_approach->>'miss_direction';
        IF v_miss_direction IS NOT NULL AND v_miss_direction NOT IN ('short','long','left','right','short_left','short_right','long_left','long_right') THEN
          v_miss_direction := NULL;
        END IF;

        BEGIN
          v_distance_from_green := (v_approach->>'distance_from_green_yards')::NUMERIC;
          IF v_distance_from_green IS NOT NULL AND v_distance_from_green < 0 THEN
            v_distance_from_green := 0;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_distance_from_green := NULL;
        END;

        BEGIN
          INSERT INTO approach_miss_details (shot_id, miss_direction, lie_type, distance_from_green_yards)
          VALUES (v_target_shot_id, v_miss_direction, v_lie_type, v_distance_from_green);
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_err_state = RETURNED_SQLSTATE, v_err_msg = MESSAGE_TEXT;
          v_warnings := v_warnings || jsonb_build_object(
            'step', 'insert_approach_miss_details',
            'hole_number', (v_approach->>'hole_number')::INT,
            'shot_number', (v_approach->>'shot_number')::INT,
            'error_code', v_err_state,
            'error', v_err_msg
          );
        END;
      END IF;
    END LOOP;
  END IF;

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.recalculate_strokes_gained', 'db.submit_round_atomic', 'before', 'started', jsonb_build_object('round_id', p_round_id));
  PERFORM recalculate_round_strokes_gained(p_round_id);

  PERFORM helm_private.trace_checkpoint('db.submit_round_atomic.commit', 'db.submit_round_atomic', 'before_return', 'success', jsonb_build_object('round_id', p_round_id, 'holes', jsonb_array_length(v_inserted_holes), 'shots', jsonb_array_length(v_inserted_shots)));
  RETURN jsonb_build_object('success', true, 'round_id', p_round_id, 'warnings', v_warnings);
EXCEPTION WHEN OTHERS THEN
  BEGIN
    PERFORM helm_private.trace_exception_checkpoint(p_round_data, 'db.submit_round_atomic.exception', 'db.submit_round_atomic', SQLSTATE, SQLERRM);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RAISE;
END;
$_$;

ALTER FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."submit_round_atomic"("p_round_id" "uuid", "p_round_data" "jsonb", "p_holes" "jsonb", "p_shots" "jsonb", "p_putt_details" "jsonb", "p_approach_details" "jsonb") IS 'Terminal round submit. A started round retains its persisted qualifier link and type even if a stale client retry omits or changes identity fields. A legacy missing qualifier round number may be filled only for the same entered player, open configured qualifier, and an unused valid round number.';

CREATE OR REPLACE FUNCTION "public"."sync_coach_last_email_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_coach_id        uuid;
  v_normalized_type text;
BEGIN
  IF NEW.contact_log_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT coach_id INTO v_coach_id
    FROM crm_contact_log
   WHERE id = NEW.contact_log_id;

  IF v_coach_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Strip the 'email.' prefix for the denorm column so downstream
  -- consumers see a clean value like 'opened' instead of 'email.opened'.
  IF NEW.event_type LIKE 'email.%' THEN
    v_normalized_type := substring(NEW.event_type FROM 7);
  ELSE
    v_normalized_type := NEW.event_type;
  END IF;

  UPDATE crm_coaches
     SET last_email_event_type = v_normalized_type,
         last_email_event_at   = NEW.occurred_at,
         updated_at            = now()
   WHERE id = v_coach_id
     AND (last_email_event_at IS NULL OR NEW.occurred_at >= last_email_event_at);

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."sync_coach_last_email_event"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."sync_email_snapshot_from_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_from       text;
  v_to         text[];
  v_subject    text;
  v_tags       jsonb;
  v_source     text;
  v_recipient  text;
BEGIN
  -- Pull message fields from the raw payload (if present)
  v_from    := NEW.raw_payload #>> '{data,from}';
  v_subject := NEW.raw_payload #>> '{data,subject}';
  v_tags    := NEW.raw_payload -> 'data' -> 'tags';

  -- Resend sends `to` as a JSON array of strings. Fall back to recipient_email.
  IF NEW.raw_payload #> '{data,to}' IS NOT NULL THEN
    SELECT array_agg(value::text) INTO v_to
      FROM jsonb_array_elements_text(NEW.raw_payload #> '{data,to}');
  ELSIF NEW.recipient_email IS NOT NULL THEN
    v_to := ARRAY[NEW.recipient_email];
  ELSE
    v_to := '{}';
  END IF;

  -- Classify source by whether it links to a CRM contact log
  IF NEW.contact_log_id IS NOT NULL THEN
    v_source := 'crm';
  ELSE
    v_source := 'transactional';
  END IF;

  INSERT INTO emails AS e (
    resend_message_id,
    from_address,
    to_addresses,
    subject,
    tags,
    contact_log_id,
    source,
    sent_at,
    delivered_at,
    delivery_delayed_at,
    opened_at,
    clicked_at,
    bounced_at,
    complained_at,
    last_event_type,
    last_event_at,
    open_count,
    click_count,
    first_seen_at,
    updated_at
  ) VALUES (
    NEW.resend_message_id,
    v_from,
    v_to,
    v_subject,
    v_tags,
    NEW.contact_log_id,
    v_source,
    CASE WHEN NEW.event_type = 'email.sent'              THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.delivered'         THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.delivery_delayed'  THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.opened'            THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.clicked'           THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.bounced'           THEN NEW.occurred_at END,
    CASE WHEN NEW.event_type = 'email.complained'        THEN NEW.occurred_at END,
    NEW.event_type,
    NEW.occurred_at,
    CASE WHEN NEW.event_type = 'email.opened'  THEN 1 ELSE 0 END,
    CASE WHEN NEW.event_type = 'email.clicked' THEN 1 ELSE 0 END,
    NEW.occurred_at,
    now()
  )
  ON CONFLICT (resend_message_id) DO UPDATE SET
    -- Only fill content fields if currently null (email.sent usually arrives first)
    from_address       = COALESCE(e.from_address, EXCLUDED.from_address),
    to_addresses       = CASE WHEN e.to_addresses = '{}'::text[] THEN EXCLUDED.to_addresses ELSE e.to_addresses END,
    subject            = COALESCE(e.subject, EXCLUDED.subject),
    tags               = COALESCE(e.tags, EXCLUDED.tags),
    contact_log_id     = COALESCE(e.contact_log_id, EXCLUDED.contact_log_id),
    source             = CASE WHEN e.source = 'unknown' THEN EXCLUDED.source ELSE e.source END,

    -- Status timestamps: take earliest per event type
    sent_at             = LEAST(e.sent_at,             EXCLUDED.sent_at),
    delivered_at        = LEAST(e.delivered_at,        EXCLUDED.delivered_at),
    delivery_delayed_at = LEAST(e.delivery_delayed_at, EXCLUDED.delivery_delayed_at),
    opened_at           = LEAST(e.opened_at,           EXCLUDED.opened_at),
    clicked_at          = LEAST(e.clicked_at,          EXCLUDED.clicked_at),
    bounced_at          = LEAST(e.bounced_at,          EXCLUDED.bounced_at),
    complained_at       = LEAST(e.complained_at,       EXCLUDED.complained_at),

    -- Latest event wins for last_event_*
    last_event_type = CASE WHEN EXCLUDED.last_event_at > COALESCE(e.last_event_at, 'epoch'::timestamptz)
                           THEN EXCLUDED.last_event_type ELSE e.last_event_type END,
    last_event_at   = GREATEST(e.last_event_at, EXCLUDED.last_event_at),

    open_count  = e.open_count  + CASE WHEN NEW.event_type = 'email.opened'  THEN 1 ELSE 0 END,
    click_count = e.click_count + CASE WHEN NEW.event_type = 'email.clicked' THEN 1 ELSE 0 END,

    updated_at = now();

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."sync_email_snapshot_from_event"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."touch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

ALTER FUNCTION "public"."touch_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."try_redeem_baseball_team_invitation"("p_invitation_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  UPDATE public.baseball_team_invitations
  SET used_count = COALESCE(used_count, 0) + 1
  WHERE id = p_invitation_id
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > now())
    AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses)
  RETURNING id INTO v_id;

  RETURN v_id IS NOT NULL;
END;
$$;

ALTER FUNCTION "public"."try_redeem_baseball_team_invitation"("p_invitation_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.admin_events
  SET resolved = false,
      resolved_at = NULL,
      resolved_by = NULL
  WHERE id = ANY(p_event_ids)
    AND resolved = true;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."unresolve_admin_event"("p_event_ids" "uuid"[]) IS 'Reverses resolve_admin_event for the given ids. Super-admin gated via is_super_admin(); idempotent (only touches resolved = true rows); clears resolved_at/resolved_by so the regression lookback does not see a retracted resolution. Added 2026-07-29 so bulk auto-resolution is a reversible decision.';

CREATE OR REPLACE FUNCTION "public"."update_crm_automations_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

ALTER FUNCTION "public"."update_crm_automations_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_coaches_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_crm_coaches_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_events_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_crm_events_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_google_tokens_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_crm_google_tokens_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_notes_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

ALTER FUNCTION "public"."update_crm_notes_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_segments_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

ALTER FUNCTION "public"."update_crm_segments_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_sequences_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

ALTER FUNCTION "public"."update_crm_sequences_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_crm_tasks_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

ALTER FUNCTION "public"."update_crm_tasks_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_device_tokens_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_device_tokens_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_document_version_info"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Update the parent document with new version info
  UPDATE golf_documents
  SET
    current_version_id = NEW.id,
    version_count = (
      SELECT COUNT(*) FROM golf_document_versions WHERE document_id = NEW.document_id
    ),
    file_url = NEW.file_url,
    file_size = NEW.file_size,
    updated_at = NOW()
  WHERE id = NEW.document_id;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_document_version_info"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_golf_expenses_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_golf_expenses_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_golf_task_reminders_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_golf_task_reminders_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_golf_task_templates_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_golf_task_templates_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_golf_team_join_requests_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_golf_team_join_requests_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_message_has_attachments"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE golf_messages
    SET has_attachments = TRUE
    WHERE id = NEW.message_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    -- Check if any attachments remain
    IF NOT EXISTS (
      SELECT 1 FROM golf_message_attachments
      WHERE message_id = OLD.message_id
    ) THEN
      UPDATE golf_messages
      SET has_attachments = FALSE
      WHERE id = OLD.message_id;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."update_message_has_attachments"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_player_distance_proximity"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  WITH hole_shots AS (
    SELECT gs.shot_number, lower(gs.shot_type) AS shot_type, gs.result,
           gs.miss_direction, gs.distance_to_hole_after, gs.distance_unit_after,
           h.id AS h_id, h.par, h.gir, h.putts
    FROM golf_shots gs
    JOIN golf_holes h  ON h.round_id = gs.round_id AND h.hole_number = gs.hole_number
    JOIN golf_rounds r ON r.id = h.round_id
    WHERE r.player_id = p_player_id AND r.status = 'completed' AND r.total_score IS NOT NULL
  ),
  gf AS (
    SELECT DISTINCT ON (h_id) h_id, shot_number AS gf_num, result AS gf_result,
           miss_direction AS gf_md, distance_to_hole_after AS gf_da, distance_unit_after AS gf_ua
    FROM hole_shots WHERE result IN ('green','gir','hole') ORDER BY h_id, shot_number
  ),
  rs AS (
    SELECT DISTINCT ON (h_id) h_id, result AS reg_result, miss_direction AS reg_md,
           distance_to_hole_after AS reg_da, distance_unit_after AS reg_ua
    FROM hole_shots WHERE shot_number = GREATEST(par - 2, 1) ORDER BY h_id, shot_number
  ),
  putt_counts AS (
    SELECT h_id, COUNT(*) FILTER (WHERE shot_type = 'putting') AS pc FROM hole_shots GROUP BY h_id
  ),
  ho AS (SELECT DISTINCT h_id, par, gir, putts FROM hole_shots),
  perhole AS (
    SELECT
      COALESCE(ho.gir, (gf.gf_num IS NOT NULL AND gf.gf_num <= ho.par - 2)) AS gir_eff,
      COALESCE(ho.putts, pc.pc) AS putts,
      CASE WHEN gf.h_id IS NOT NULL AND gf.gf_num < GREATEST(ho.par - 2, 1) THEN gf.gf_result
           WHEN rs.h_id IS NOT NULL THEN rs.reg_result
           WHEN gf.h_id IS NOT NULL THEN gf.gf_result END AS a_result,
      CASE WHEN gf.h_id IS NOT NULL AND gf.gf_num < GREATEST(ho.par - 2, 1) THEN gf.gf_md
           WHEN rs.h_id IS NOT NULL THEN rs.reg_md
           WHEN gf.h_id IS NOT NULL THEN gf.gf_md END AS a_md,
      CASE WHEN gf.h_id IS NOT NULL AND gf.gf_num < GREATEST(ho.par - 2, 1) THEN gf.gf_da
           WHEN rs.h_id IS NOT NULL THEN rs.reg_da
           WHEN gf.h_id IS NOT NULL THEN gf.gf_da END AS a_da,
      CASE WHEN gf.h_id IS NOT NULL AND gf.gf_num < GREATEST(ho.par - 2, 1) THEN gf.gf_ua
           WHEN rs.h_id IS NOT NULL THEN rs.reg_ua
           WHEN gf.h_id IS NOT NULL THEN gf.gf_ua END AS a_ua
    FROM ho
    LEFT JOIN gf ON gf.h_id = ho.h_id
    LEFT JOIN rs ON rs.h_id = ho.h_id
    LEFT JOIN putt_counts pc ON pc.h_id = ho.h_id
  ),
  prox AS (
    SELECT CASE WHEN a_result IN ('green','gir','hole') THEN
             CASE WHEN a_result = 'hole' THEN 0
                  WHEN a_da IS NOT NULL THEN (CASE WHEN a_ua = 'yards' THEN a_da * 3 ELSE a_da END)
             END
           END AS p
    FROM perhole
  ),
  miss AS (
    SELECT lower(a_md) AS md FROM perhole
    WHERE gir_eff IS NOT TRUE AND a_result IS NOT NULL
      AND a_result NOT IN ('green','gir','hole') AND a_md IS NOT NULL
  ),
  miss_agg AS (
    SELECT
      ROUND(100.0 * COUNT(*) FILTER (WHERE md IN ('short','short_left','short_right')) / NULLIF(COUNT(*),0), 1) AS s,
      ROUND(100.0 * COUNT(*) FILTER (WHERE md IN ('long','long_left','long_right'))   / NULLIF(COUNT(*),0), 1) AS lo,
      ROUND(100.0 * COUNT(*) FILTER (WHERE md IN ('left','short_left','long_left'))    / NULLIF(COUNT(*),0), 1) AS le,
      ROUND(100.0 * COUNT(*) FILTER (WHERE md IN ('right','short_right','long_right'))  / NULLIF(COUNT(*),0), 1) AS ri
    FROM miss
  ),
  dd AS (
    SELECT ROUND(AVG(gs.shot_distance)::numeric, 2) AS v
    FROM golf_shots gs JOIN golf_rounds r ON r.id = gs.round_id
    WHERE r.player_id = p_player_id AND r.status = 'completed' AND r.total_score IS NOT NULL
      AND gs.shot_type = 'tee' AND gs.shot_distance IS NOT NULL AND gs.shot_distance > 0
  )
  UPDATE golf_player_stats_cache psc SET
    driving_distance_average   = (SELECT v FROM dd),
    approach_proximity_average = (SELECT ROUND(AVG(p)::numeric, 2) FROM prox WHERE p IS NOT NULL),
    putts_per_gir              = (SELECT ROUND(AVG(putts)::numeric, 2) FROM perhole WHERE gir_eff IS TRUE),
    approach_miss_short_pct    = (SELECT s  FROM miss_agg),
    approach_miss_long_pct     = (SELECT lo FROM miss_agg),
    approach_miss_left_pct     = (SELECT le FROM miss_agg),
    approach_miss_right_pct    = (SELECT ri FROM miss_agg),
    updated_at = now()
  WHERE psc.player_id = p_player_id;
END;
$$;

ALTER FUNCTION "public"."update_player_distance_proximity"("p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_player_putt_make_pct"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  WITH putts AS (
    SELECT LEAST(GREATEST(gs.distance_to_hole_before, 0), 120) AS feet,
           (gs.result = 'hole' OR gs.putt_made IS TRUE) AS made
    FROM golf_shots gs
    JOIN golf_rounds r ON r.id = gs.round_id
    WHERE r.player_id = p_player_id AND r.status = 'completed' AND r.total_score IS NOT NULL
      AND lower(gs.shot_type) = 'putting' AND gs.distance_to_hole_before IS NOT NULL
  ),
  agg AS (
    SELECT
      ROUND(100.0*COUNT(*) FILTER (WHERE feet<=3 AND made)              / NULLIF(COUNT(*) FILTER (WHERE feet<=3),0),1)               AS p0_3,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>3  AND feet<=5  AND made) / NULLIF(COUNT(*) FILTER (WHERE feet>3  AND feet<=5),0),1)   AS p3_5,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>5  AND feet<=10 AND made) / NULLIF(COUNT(*) FILTER (WHERE feet>5  AND feet<=10),0),1)  AS p5_10,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>10 AND feet<=15 AND made) / NULLIF(COUNT(*) FILTER (WHERE feet>10 AND feet<=15),0),1)  AS p10_15,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>15 AND feet<=20 AND made) / NULLIF(COUNT(*) FILTER (WHERE feet>15 AND feet<=20),0),1)  AS p15_20,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>20 AND made)             / NULLIF(COUNT(*) FILTER (WHERE feet>20),0),1)               AS p20_plus,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>15 AND feet<=25 AND made) / NULLIF(COUNT(*) FILTER (WHERE feet>15 AND feet<=25),0),1)  AS p15_25,
      ROUND(100.0*COUNT(*) FILTER (WHERE feet>25 AND made)             / NULLIF(COUNT(*) FILTER (WHERE feet>25),0),1)               AS p25_plus,
      COUNT(*) FILTER (WHERE feet>3  AND feet<=5)  AS n3_5,
      COUNT(*) FILTER (WHERE feet>5  AND feet<=10) AS n5_10,
      COUNT(*) FILTER (WHERE feet>10 AND feet<=15) AS n10_15,
      COUNT(*) FILTER (WHERE feet>15 AND feet<=25) AS n15_25,
      COUNT(*) FILTER (WHERE feet>25)              AS n25_plus
    FROM putts
  )
  UPDATE golf_player_stats_cache psc
  SET putt_make_pct_0_3ft         = agg.p0_3,
      putt_make_pct_3_5ft         = agg.p3_5,
      putt_make_pct_5_10ft        = agg.p5_10,
      putt_make_pct_10_15ft       = agg.p10_15,
      putt_make_pct_15_20ft       = agg.p15_20,
      putt_make_pct_20_plus_ft    = agg.p20_plus,
      putt_make_pct_15_25ft       = agg.p15_25,
      putt_make_pct_25_plus_ft    = agg.p25_plus,
      putt_attempts_3_5ft         = agg.n3_5,
      putt_attempts_5_10ft        = agg.n5_10,
      putt_attempts_10_15ft       = agg.n10_15,
      putt_attempts_15_25ft       = agg.n15_25,
      putt_attempts_25_plus_ft    = agg.n25_plus,
      first_round_date            = (SELECT MIN(round_date) FROM golf_rounds
                                     WHERE player_id = p_player_id
                                       AND status = 'completed' AND total_score IS NOT NULL),
      updated_at                  = now()
  FROM agg
  WHERE psc.player_id = p_player_id;
END;
$$;

ALTER FUNCTION "public"."update_player_putt_make_pct"("p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_player_stats_complete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_player_id UUID;
  v_rounds_played INTEGER; v_total_score NUMERIC; v_total_score_to_par NUMERIC;
  v_best_round INTEGER; v_worst_round INTEGER;
  v_total_eagles INTEGER; v_total_birdies INTEGER; v_total_pars INTEGER;
  v_total_bogeys INTEGER; v_total_double_bogeys INTEGER; v_total_triple_plus INTEGER;
  v_total_fairways_hit INTEGER; v_total_fairways INTEGER;
  v_total_greens_hit INTEGER; v_total_greens INTEGER;
  v_total_scrambles_converted INTEGER; v_total_scramble_attempts INTEGER;
  v_total_sand_saves INTEGER; v_total_sand_attempts INTEGER;
  v_total_putts INTEGER; v_total_one_putts INTEGER; v_total_three_putts INTEGER;
  v_total_penalties INTEGER;
  v_driving_accuracy NUMERIC(5,2); v_gir_percentage NUMERIC(5,2);
  v_scrambling_percentage NUMERIC(5,2); v_sand_save_percentage NUMERIC(5,2);
  v_putts_per_round NUMERIC(4,2); v_total_holes INTEGER;
  v_one_putt_percentage NUMERIC(5,2); v_three_putt_percentage NUMERIC(5,2);
  v_penalty_per_round NUMERIC(4,2);
  v_scoring_average NUMERIC(5,2); v_scoring_average_vs_par NUMERIC(5,2);
  v_best_round_normalized NUMERIC(5,2); v_worst_round_normalized NUMERIC(5,2);
  v_first_round_date DATE; v_last_round_date DATE;
  v_par3_average NUMERIC(4,2); v_par4_average NUMERIC(4,2); v_par5_average NUMERIC(4,2);
  v_up_down_made INTEGER; v_up_down_attempts INTEGER; v_up_and_down_pct NUMERIC(5,2);
  v_rounds_18 INTEGER; v_total_score_18 NUMERIC; v_score_to_par_18 NUMERIC;
  v_last_5_avg NUMERIC(5,2); v_last_10_avg NUMERIC(5,2); v_prev_5_avg NUMERIC(5,2);
  v_improvement NUMERIC(5,2); v_trend TEXT;
  v_round_ids UUID[]; v_season_start DATE; v_rounds_this_season INTEGER;
  v_sg_total_avg NUMERIC; v_sg_tee_avg NUMERIC; v_sg_approach_avg NUMERIC;
  v_sg_ag_avg NUMERIC; v_sg_putting_avg NUMERIC;
  v_sg_total_sum NUMERIC; v_sg_tee_sum NUMERIC; v_sg_approach_sum NUMERIC;
  v_sg_ag_sum NUMERIC; v_sg_putting_sum NUMERIC;
BEGIN
  IF TG_OP = 'DELETE' THEN v_player_id := OLD.player_id; ELSE v_player_id := NEW.player_id; END IF;

  -- W13 / OD-01: only COUNTABLE rounds feed the player cache (mirrors
  -- isCountableRound in src/lib/golf/round-countable.ts). Columns are
  -- rsc-qualified because golf_rounds shares several names.
  -- Q-128: the score figures below (18-hole scoring average and to par,
  -- best and worst round, last 5/10) read golf_round_is_score_countable
  -- instead: a round posted as a total only counts there and in no hole
  -- figure (src/lib/golf/round-score-countable.ts).
  SELECT COUNT(*), SUM(rsc.total_score), SUM(rsc.score_to_par), MIN(rsc.total_score), MAX(rsc.total_score),
    SUM(rsc.eagles), SUM(rsc.birdies), SUM(rsc.pars), SUM(rsc.bogeys), SUM(rsc.double_bogeys), SUM(rsc.triple_plus),
    SUM(rsc.fairways_hit), SUM(rsc.fairways_total), SUM(rsc.greens_hit), SUM(rsc.greens_total),
    SUM(rsc.scrambles_converted), SUM(rsc.scramble_attempts), SUM(rsc.sand_saves), SUM(rsc.sand_attempts),
    SUM(rsc.total_putts), SUM(rsc.one_putts), SUM(rsc.three_putts), SUM(rsc.penalty_strokes)
  INTO v_rounds_played, v_total_score, v_total_score_to_par, v_best_round, v_worst_round,
    v_total_eagles, v_total_birdies, v_total_pars, v_total_bogeys, v_total_double_bogeys, v_total_triple_plus,
    v_total_fairways_hit, v_total_fairways, v_total_greens_hit, v_total_greens,
    v_total_scrambles_converted, v_total_scramble_attempts, v_total_sand_saves, v_total_sand_attempts,
    v_total_putts, v_total_one_putts, v_total_three_putts, v_total_penalties
  FROM golf_round_stats_cache rsc JOIN golf_rounds r ON r.id = rsc.round_id
  WHERE rsc.player_id = v_player_id AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total);

  SELECT MIN(r.round_date), MAX(r.round_date) INTO v_first_round_date, v_last_round_date
  FROM golf_rounds r WHERE r.player_id = v_player_id AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total);

  SELECT AVG(CASE WHEN par=3 THEN score END), AVG(CASE WHEN par=4 THEN score END), AVG(CASE WHEN par=5 THEN score END),
         COUNT(*) FILTER (WHERE h.up_and_down IS TRUE), COUNT(*) FILTER (WHERE h.up_and_down IS NOT NULL)
  INTO v_par3_average, v_par4_average, v_par5_average, v_up_down_made, v_up_down_attempts
  FROM golf_holes h JOIN golf_rounds r ON r.id = h.round_id
  WHERE r.player_id = v_player_id AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total);

  IF v_up_down_attempts > 0 THEN
    v_up_and_down_pct := (v_up_down_made::NUMERIC / v_up_down_attempts) * 100;
  END IF;

  -- Putts/penalty denominator: holes of the SAME rounds the numerators sum
  -- (countable rounds that have a golf_round_stats_cache row).
  SELECT COALESCE(SUM(COALESCE(r.holes_played, 18)), 0) INTO v_total_holes
  FROM golf_rounds r WHERE r.player_id = v_player_id AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
    AND EXISTS (SELECT 1 FROM golf_round_stats_cache rsc WHERE rsc.round_id = r.id);

  -- Hole-summed totals (src/lib/golf/round-total.ts deriveRoundTotal /
  -- deriveScoreToPar), same as every TS surface.
  -- Q-128: a score figure, so a total-only round counts (score rule).
  SELECT COUNT(*), SUM(public.golf_round_canonical_total(r.total_score, r.front_nine, r.back_nine)), SUM(r.score_to_par + (public.golf_round_canonical_total(r.total_score, r.front_nine, r.back_nine) - r.total_score))
  INTO v_rounds_18, v_total_score_18, v_score_to_par_18
  FROM golf_rounds r WHERE r.player_id = v_player_id AND public.golf_round_is_score_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
    AND r.total_score IS NOT NULL AND COALESCE(r.holes_played, 18) = 18;

  IF v_total_fairways > 0 THEN v_driving_accuracy := (v_total_fairways_hit::NUMERIC / v_total_fairways) * 100; END IF;
  IF v_total_greens > 0 THEN v_gir_percentage := (v_total_greens_hit::NUMERIC / v_total_greens) * 100; END IF;
  IF v_total_scramble_attempts > 0 THEN v_scrambling_percentage := (v_total_scrambles_converted::NUMERIC / v_total_scramble_attempts) * 100; END IF;
  IF v_total_sand_attempts > 0 THEN v_sand_save_percentage := (v_total_sand_saves::NUMERIC / v_total_sand_attempts) * 100; END IF;
  IF v_rounds_18 > 0 THEN v_scoring_average := v_total_score_18::NUMERIC / v_rounds_18; v_scoring_average_vs_par := v_score_to_par_18::NUMERIC / v_rounds_18; END IF;
  IF v_total_holes > 0 THEN
    v_putts_per_round := (v_total_putts::NUMERIC / v_total_holes) * 18;
    v_penalty_per_round := (v_total_penalties::NUMERIC / v_total_holes) * 18;
    v_one_putt_percentage := (v_total_one_putts::NUMERIC / v_total_holes) * 100;
    v_three_putt_percentage := (v_total_three_putts::NUMERIC / v_total_holes) * 100;
  ELSIF v_rounds_played > 0 THEN
    v_putts_per_round := v_total_putts::NUMERIC / v_rounds_played;
    v_penalty_per_round := v_total_penalties::NUMERIC / v_rounds_played;
  END IF;

  -- Q-128: best and worst round are score figures (score rule).
  SELECT MIN(public.golf_round_canonical_total(r.total_score, r.front_nine, r.back_nine) * (18.0 / COALESCE(r.holes_played, 18))), MAX(public.golf_round_canonical_total(r.total_score, r.front_nine, r.back_nine) * (18.0 / COALESCE(r.holes_played, 18)))
  INTO v_best_round_normalized, v_worst_round_normalized
  FROM golf_rounds r WHERE r.player_id = v_player_id AND public.golf_round_is_score_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total) AND r.total_score IS NOT NULL;

  -- Q-128: a player whose only rounds are totals posted without holes has
  -- score figures but no hole rounds (v_rounds_played = 0); keep that row.
  IF COALESCE(v_rounds_played, 0) = 0 AND COALESCE(v_rounds_18, 0) = 0 THEN
    DELETE FROM golf_player_stats_cache WHERE player_id = v_player_id;
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Enhanced stats
  v_season_start := make_date(CASE WHEN EXTRACT(MONTH FROM CURRENT_DATE) >= 8 THEN EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER ELSE (EXTRACT(YEAR FROM CURRENT_DATE) - 1)::INTEGER END, 8, 1);
  SELECT COUNT(*), ARRAY_AGG(rsc.round_id ORDER BY r.round_date DESC) INTO v_rounds_this_season, v_round_ids
  FROM golf_round_stats_cache rsc JOIN golf_rounds r ON r.id = rsc.round_id WHERE rsc.player_id = v_player_id AND r.round_date >= v_season_start AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total);

  -- Q-128: last 5, last 10 and previous 5 are score figures (score rule).
  SELECT AVG(r.total_score) INTO v_last_5_avg FROM (SELECT public.golf_round_canonical_total(r2.total_score, r2.front_nine, r2.back_nine) AS total_score FROM golf_rounds r2 WHERE r2.player_id = v_player_id AND public.golf_round_is_score_countable(r2.status, r2.holes_played, r2.total_score, r2.front_nine, r2.back_nine, r2.total_putts, r2.strokes_gained_total) AND r2.total_score IS NOT NULL AND COALESCE(r2.holes_played, 18) = 18 ORDER BY r2.round_date DESC LIMIT 5) r;
  SELECT AVG(r.total_score) INTO v_last_10_avg FROM (SELECT public.golf_round_canonical_total(r2.total_score, r2.front_nine, r2.back_nine) AS total_score FROM golf_rounds r2 WHERE r2.player_id = v_player_id AND public.golf_round_is_score_countable(r2.status, r2.holes_played, r2.total_score, r2.front_nine, r2.back_nine, r2.total_putts, r2.strokes_gained_total) AND r2.total_score IS NOT NULL AND COALESCE(r2.holes_played, 18) = 18 ORDER BY r2.round_date DESC LIMIT 10) r;
  SELECT AVG(r.total_score) INTO v_prev_5_avg FROM (SELECT public.golf_round_canonical_total(r2.total_score, r2.front_nine, r2.back_nine) AS total_score FROM golf_rounds r2 WHERE r2.player_id = v_player_id AND public.golf_round_is_score_countable(r2.status, r2.holes_played, r2.total_score, r2.front_nine, r2.back_nine, r2.total_putts, r2.strokes_gained_total) AND r2.total_score IS NOT NULL AND COALESCE(r2.holes_played, 18) = 18 ORDER BY r2.round_date DESC LIMIT 5 OFFSET 5) r;

  IF v_last_5_avg IS NOT NULL AND v_prev_5_avg IS NOT NULL THEN
    v_improvement := v_prev_5_avg - v_last_5_avg;
    v_trend := CASE WHEN v_improvement > 1.0 THEN 'improving' WHEN v_improvement < -1.0 THEN 'declining' ELSE 'stable' END;
  ELSE v_improvement := NULL; v_trend := 'stable'; END IF;

  -- Strokes gained
  SELECT AVG(rsc.strokes_gained_total), AVG(rsc.strokes_gained_tee), AVG(rsc.strokes_gained_approach), AVG(rsc.strokes_gained_around_green), AVG(rsc.strokes_gained_putting),
    SUM(rsc.strokes_gained_total), SUM(rsc.strokes_gained_tee), SUM(rsc.strokes_gained_approach), SUM(rsc.strokes_gained_around_green), SUM(rsc.strokes_gained_putting)
  INTO v_sg_total_avg, v_sg_tee_avg, v_sg_approach_avg, v_sg_ag_avg, v_sg_putting_avg, v_sg_total_sum, v_sg_tee_sum, v_sg_approach_sum, v_sg_ag_sum, v_sg_putting_sum
  FROM golf_round_stats_cache rsc JOIN golf_rounds r ON r.id = rsc.round_id
  WHERE rsc.player_id = v_player_id AND rsc.strokes_gained_total IS NOT NULL AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total);

  INSERT INTO golf_player_stats_cache (player_id, scoring_average, scoring_average_vs_par, rounds_played, best_round, worst_round,
    par3_average, par4_average, par5_average, eagles, birdies, pars, bogeys, double_bogeys, triple_plus,
    driving_accuracy_percentage, fairways_hit, fairways_total, gir_percentage, greens_hit, greens_total,
    scrambling_percentage, scrambles_converted, scramble_attempts, sand_save_percentage, sand_saves, sand_attempts,
    putts_per_round, one_putt_percentage, three_putt_percentage, total_putts, penalty_strokes_per_round, total_penalties,
    up_and_down_percentage,
    last_round_date, rounds_in_calculation, calculation_period_start, calculation_period_end,
    last_5_average, last_10_average, improvement_trend, trend_direction, rounds_this_season, season_start_date, round_ids_included,
    strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting,
    sg_total_per_round, sg_tee_per_round, sg_approach_per_round, sg_around_green_per_round, sg_putting_per_round,
    is_stale, next_refresh_due, created_at, updated_at
  ) VALUES (
    v_player_id, v_scoring_average, v_scoring_average_vs_par, v_rounds_played,
    COALESCE(v_best_round_normalized::INTEGER, v_best_round), COALESCE(v_worst_round_normalized::INTEGER, v_worst_round),
    v_par3_average, v_par4_average, v_par5_average, v_total_eagles, v_total_birdies, v_total_pars, v_total_bogeys, v_total_double_bogeys, v_total_triple_plus,
    v_driving_accuracy, v_total_fairways_hit, v_total_fairways, v_gir_percentage, v_total_greens_hit, v_total_greens,
    v_scrambling_percentage, v_total_scrambles_converted, v_total_scramble_attempts, v_sand_save_percentage, v_total_sand_saves, v_total_sand_attempts,
    v_putts_per_round, v_one_putt_percentage, v_three_putt_percentage, v_total_putts, v_penalty_per_round, v_total_penalties,
    v_up_and_down_pct,
    v_last_round_date, v_rounds_played, v_first_round_date, v_last_round_date,
    v_last_5_avg, v_last_10_avg, v_improvement, v_trend, v_rounds_this_season, v_season_start, v_round_ids,
    v_sg_total_sum, v_sg_tee_sum, v_sg_approach_sum, v_sg_ag_sum, v_sg_putting_sum,
    ROUND(v_sg_total_avg, 2), ROUND(v_sg_tee_avg, 2), ROUND(v_sg_approach_avg, 2), ROUND(v_sg_ag_avg, 2), ROUND(v_sg_putting_avg, 2),
    FALSE, NOW() + INTERVAL '1 hour', NOW(), NOW()
  ) ON CONFLICT (player_id) DO UPDATE SET
    scoring_average=EXCLUDED.scoring_average, scoring_average_vs_par=EXCLUDED.scoring_average_vs_par,
    rounds_played=EXCLUDED.rounds_played, best_round=EXCLUDED.best_round, worst_round=EXCLUDED.worst_round,
    par3_average=EXCLUDED.par3_average, par4_average=EXCLUDED.par4_average, par5_average=EXCLUDED.par5_average,
    eagles=EXCLUDED.eagles, birdies=EXCLUDED.birdies, pars=EXCLUDED.pars, bogeys=EXCLUDED.bogeys, double_bogeys=EXCLUDED.double_bogeys, triple_plus=EXCLUDED.triple_plus,
    driving_accuracy_percentage=EXCLUDED.driving_accuracy_percentage, fairways_hit=EXCLUDED.fairways_hit, fairways_total=EXCLUDED.fairways_total,
    gir_percentage=EXCLUDED.gir_percentage, greens_hit=EXCLUDED.greens_hit, greens_total=EXCLUDED.greens_total,
    scrambling_percentage=EXCLUDED.scrambling_percentage, scrambles_converted=EXCLUDED.scrambles_converted, scramble_attempts=EXCLUDED.scramble_attempts,
    sand_save_percentage=EXCLUDED.sand_save_percentage, sand_saves=EXCLUDED.sand_saves, sand_attempts=EXCLUDED.sand_attempts,
    putts_per_round=EXCLUDED.putts_per_round, one_putt_percentage=EXCLUDED.one_putt_percentage, three_putt_percentage=EXCLUDED.three_putt_percentage,
    total_putts=EXCLUDED.total_putts, penalty_strokes_per_round=EXCLUDED.penalty_strokes_per_round, total_penalties=EXCLUDED.total_penalties,
    up_and_down_percentage=EXCLUDED.up_and_down_percentage,
    last_round_date=EXCLUDED.last_round_date, rounds_in_calculation=EXCLUDED.rounds_in_calculation,
    calculation_period_start=EXCLUDED.calculation_period_start, calculation_period_end=EXCLUDED.calculation_period_end,
    last_5_average=EXCLUDED.last_5_average, last_10_average=EXCLUDED.last_10_average, improvement_trend=EXCLUDED.improvement_trend, trend_direction=EXCLUDED.trend_direction,
    rounds_this_season=EXCLUDED.rounds_this_season, season_start_date=EXCLUDED.season_start_date, round_ids_included=EXCLUDED.round_ids_included,
    strokes_gained_total=EXCLUDED.strokes_gained_total, strokes_gained_tee=EXCLUDED.strokes_gained_tee, strokes_gained_approach=EXCLUDED.strokes_gained_approach,
    strokes_gained_around_green=EXCLUDED.strokes_gained_around_green, strokes_gained_putting=EXCLUDED.strokes_gained_putting,
    sg_total_per_round=EXCLUDED.sg_total_per_round, sg_tee_per_round=EXCLUDED.sg_tee_per_round, sg_approach_per_round=EXCLUDED.sg_approach_per_round,
    sg_around_green_per_round=EXCLUDED.sg_around_green_per_round, sg_putting_per_round=EXCLUDED.sg_putting_per_round,
    is_stale=FALSE, next_refresh_due=NOW()+INTERVAL '1 hour', updated_at=NOW();

  RETURN COALESCE(NEW, OLD);
END;
$$;

ALTER FUNCTION "public"."update_player_stats_complete"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_player_stats_strokes_gained"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count          INTEGER;
  v_sg_total       NUMERIC;
  v_sg_tee         NUMERIC;
  v_sg_approach    NUMERIC;
  v_sg_around      NUMERIC;
  v_sg_putting     NUMERIC;
BEGIN
  SELECT
    COUNT(*),
    SUM(rsc.strokes_gained_total),
    SUM(rsc.strokes_gained_tee),
    SUM(rsc.strokes_gained_approach),
    SUM(rsc.strokes_gained_around_green),
    SUM(rsc.strokes_gained_putting)
  INTO v_count, v_sg_total, v_sg_tee, v_sg_approach, v_sg_around, v_sg_putting
  FROM golf_round_stats_cache rsc
  JOIN golf_rounds r ON r.id = rsc.round_id
  WHERE rsc.player_id    = p_player_id
    AND public.golf_round_is_countable(r.status, r.holes_played, r.total_score, r.front_nine, r.back_nine, r.total_putts, r.strokes_gained_total)
    AND rsc.strokes_gained_total IS NOT NULL;

  IF v_count = 0 THEN RETURN; END IF;

  UPDATE golf_player_stats_cache
  SET
    strokes_gained_total        = ROUND(v_sg_total::NUMERIC,    3),
    strokes_gained_tee          = ROUND(v_sg_tee::NUMERIC,      3),
    strokes_gained_approach     = ROUND(v_sg_approach::NUMERIC, 3),
    strokes_gained_around_green = ROUND(v_sg_around::NUMERIC,   3),
    strokes_gained_putting      = ROUND(v_sg_putting::NUMERIC,  3),
    sg_total_per_round          = ROUND((v_sg_total    / v_count)::NUMERIC, 3),
    sg_tee_per_round            = ROUND((v_sg_tee      / v_count)::NUMERIC, 3),
    sg_approach_per_round       = ROUND((v_sg_approach / v_count)::NUMERIC, 3),
    sg_around_green_per_round   = ROUND((v_sg_around   / v_count)::NUMERIC, 3),
    sg_putting_per_round        = ROUND((v_sg_putting  / v_count)::NUMERIC, 3),
    updated_at                  = now()
  WHERE player_id = p_player_id;

  IF NOT FOUND THEN
    INSERT INTO golf_player_stats_cache (
      id, player_id,
      strokes_gained_total, strokes_gained_tee, strokes_gained_approach,
      strokes_gained_around_green, strokes_gained_putting,
      sg_total_per_round, sg_tee_per_round, sg_approach_per_round,
      sg_around_green_per_round, sg_putting_per_round,
      rounds_played, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), p_player_id,
      ROUND(v_sg_total::NUMERIC,    3),
      ROUND(v_sg_tee::NUMERIC,      3),
      ROUND(v_sg_approach::NUMERIC, 3),
      ROUND(v_sg_around::NUMERIC,   3),
      ROUND(v_sg_putting::NUMERIC,  3),
      ROUND((v_sg_total    / v_count)::NUMERIC, 3),
      ROUND((v_sg_tee      / v_count)::NUMERIC, 3),
      ROUND((v_sg_approach / v_count)::NUMERIC, 3),
      ROUND((v_sg_around   / v_count)::NUMERIC, 3),
      ROUND((v_sg_putting  / v_count)::NUMERIC, 3),
      v_count, now(), now()
    );
  END IF;
END;
$$;

ALTER FUNCTION "public"."update_player_stats_strokes_gained"("p_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_push_subscriptions_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_push_subscriptions_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_qualifier_leaderboard"("p_qualifier_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Update entry totals from rounds
  UPDATE golf_qualifier_entries qe
  SET
    total_score = sub.sum_score,
    total_to_par = sub.sum_to_par,
    rounds_completed = sub.round_count,
    score = sub.sum_score
  FROM (
    SELECT
      player_id,
      COALESCE(SUM(total_score), 0) AS sum_score,
      COALESCE(SUM(score_to_par), 0) AS sum_to_par,
      COUNT(*) FILTER (WHERE status = 'completed') AS round_count
    FROM golf_rounds
    WHERE qualifier_id = p_qualifier_id
    GROUP BY player_id
  ) sub
  WHERE qe.qualifier_id = p_qualifier_id
    AND qe.player_id = sub.player_id;

  -- Update positions based on total_to_par
  WITH ranked AS (
    SELECT
      id,
      RANK() OVER (ORDER BY total_to_par ASC) as pos,
      COUNT(*) OVER (PARTITION BY total_to_par) > 1 as tied
    FROM golf_qualifier_entries
    WHERE qualifier_id = p_qualifier_id
      AND rounds_completed > 0
  )
  UPDATE golf_qualifier_entries qe
  SET
    position = ranked.pos,
    is_tied = ranked.tied
  FROM ranked
  WHERE qe.id = ranked.id;
END;
$$;

ALTER FUNCTION "public"."update_qualifier_leaderboard"("p_qualifier_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_round_stats_cache"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_front_nine INTEGER; v_back_nine INTEGER;
  v_eagles INTEGER; v_birdies INTEGER; v_pars INTEGER;
  v_bogeys INTEGER; v_double_bogeys INTEGER; v_triple_plus INTEGER;
  v_one_putts INTEGER; v_three_putts INTEGER;
  v_scrambles_converted INTEGER; v_scramble_attempts INTEGER;
  v_sand_saves INTEGER; v_sand_attempts INTEGER;
  v_total_putts_from_holes INTEGER; v_total_penalties_from_holes INTEGER;
  v_hole_count INTEGER;
  v_driving_distance_avg NUMERIC;
BEGIN
  IF NEW.status != 'completed' THEN RETURN NEW; END IF;

  SELECT COUNT(*) INTO v_hole_count FROM golf_holes WHERE round_id = NEW.id AND score IS NOT NULL;

  -- Compute driving distance average from tee shot distances
  SELECT AVG(gs.shot_distance)
  INTO v_driving_distance_avg
  FROM golf_shots gs
  JOIN golf_holes gh ON gh.id = gs.hole_id
  WHERE gh.round_id = NEW.id
    AND gs.shot_type = 'tee'
    AND gs.shot_distance IS NOT NULL
    AND gs.shot_distance > 0;

  IF v_hole_count = 0 THEN
    INSERT INTO golf_round_stats_cache (
      round_id, player_id, total_score, score_to_par, front_nine, back_nine,
      fairways_hit, fairways_total, greens_hit, greens_total,
      total_putts, one_putts, three_putts, scrambles_converted, scramble_attempts,
      sand_saves, sand_attempts, eagles, birdies, pars, bogeys, double_bogeys, triple_plus,
      penalty_strokes, driving_distance_avg,
      strokes_gained_total, strokes_gained_tee,
      strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting,
      created_at, updated_at
    ) VALUES (
      NEW.id, NEW.player_id, NEW.total_score, NEW.score_to_par,
      NEW.front_nine, NEW.back_nine, NEW.total_fairways_hit, NEW.total_fairways,
      NEW.total_gir, NEW.total_gir_possible, NEW.total_putts, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, v_driving_distance_avg,
      NEW.strokes_gained_total, NEW.strokes_gained_tee,
      NEW.strokes_gained_approach, NEW.strokes_gained_around_green,
      NEW.strokes_gained_putting, NOW(), NOW()
    ) ON CONFLICT (round_id) DO UPDATE SET
      total_score = EXCLUDED.total_score, score_to_par = EXCLUDED.score_to_par,
      front_nine = EXCLUDED.front_nine, back_nine = EXCLUDED.back_nine,
      fairways_hit = EXCLUDED.fairways_hit, fairways_total = EXCLUDED.fairways_total,
      greens_hit = EXCLUDED.greens_hit, greens_total = EXCLUDED.greens_total,
      total_putts = EXCLUDED.total_putts,
      driving_distance_avg = EXCLUDED.driving_distance_avg,
      strokes_gained_total = EXCLUDED.strokes_gained_total,
      strokes_gained_tee = EXCLUDED.strokes_gained_tee,
      strokes_gained_approach = EXCLUDED.strokes_gained_approach,
      strokes_gained_around_green = EXCLUDED.strokes_gained_around_green,
      strokes_gained_putting = EXCLUDED.strokes_gained_putting, updated_at = NOW();
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(CASE WHEN hole_number <= 9 THEN score ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN hole_number > 9 THEN score ELSE 0 END), 0)
  INTO v_front_nine, v_back_nine FROM golf_holes WHERE round_id = NEW.id AND score IS NOT NULL;

  SELECT COALESCE(SUM(CASE WHEN (score-par)<=-2 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN (score-par)=-1 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN (score-par)=0 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN (score-par)=1 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN (score-par)=2 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN (score-par)>=3 THEN 1 ELSE 0 END),0)
  INTO v_eagles, v_birdies, v_pars, v_bogeys, v_double_bogeys, v_triple_plus
  FROM golf_holes WHERE round_id = NEW.id AND score IS NOT NULL;

  SELECT COALESCE(SUM(CASE WHEN putts=1 THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN putts>=3 THEN 1 ELSE 0 END),0), COALESCE(SUM(putts),0)
  INTO v_one_putts, v_three_putts, v_total_putts_from_holes
  FROM golf_holes WHERE round_id = NEW.id AND putts IS NOT NULL;

  -- Scrambling counts sand saves (20261116200000): a chance is a missed green
  -- or a greenside-bunker visit, one per hole; made is par or better after the
  -- miss, or a sand save (any score). Mirrors holeScramble in
  -- src/lib/golf/stat-formulas.ts.
  SELECT COALESCE(SUM(CASE WHEN (gir=false AND (score-par)<=0) OR sand_save=true THEN 1 ELSE 0 END),0),
    COALESCE(SUM(CASE WHEN gir=false OR sand_save IS NOT NULL THEN 1 ELSE 0 END),0)
  INTO v_scrambles_converted, v_scramble_attempts
  FROM golf_holes WHERE round_id = NEW.id AND score IS NOT NULL;

  SELECT COALESCE(SUM(CASE WHEN sand_save=true THEN 1 ELSE 0 END),0),
    COALESCE(COUNT(*) FILTER (WHERE sand_save IS NOT NULL),0)
  INTO v_sand_saves, v_sand_attempts FROM golf_holes WHERE round_id = NEW.id;

  SELECT COALESCE(SUM(COALESCE(penalty_strokes,0)),0) INTO v_total_penalties_from_holes
  FROM golf_holes WHERE round_id = NEW.id;

  INSERT INTO golf_round_stats_cache (
    round_id, player_id, total_score, score_to_par, front_nine, back_nine,
    fairways_hit, fairways_total, greens_hit, greens_total,
    total_putts, one_putts, three_putts, scrambles_converted, scramble_attempts,
    sand_saves, sand_attempts, eagles, birdies, pars, bogeys, double_bogeys, triple_plus,
    penalty_strokes, driving_distance_avg,
    strokes_gained_total, strokes_gained_tee,
    strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting,
    created_at, updated_at
  ) VALUES (
    NEW.id, NEW.player_id,
    COALESCE(NEW.total_score, v_front_nine + v_back_nine),
    COALESCE(NEW.score_to_par, (v_front_nine + v_back_nine) - (SELECT COALESCE(SUM(par),0) FROM golf_holes WHERE round_id = NEW.id)),
    v_front_nine, v_back_nine,
    -- SC-12 (20261115231000): the fallback counts par 4 and 5 fairways only, as its denominator below does.
    COALESCE(NEW.total_fairways_hit, (SELECT COUNT(*) FROM golf_holes WHERE round_id = NEW.id AND par >= 4 AND fairway_hit = true)),
    COALESCE(NEW.total_fairways, (SELECT COUNT(*) FROM golf_holes WHERE round_id = NEW.id AND par > 3 AND fairway_hit IS NOT NULL)),
    COALESCE(NEW.total_gir, (SELECT COUNT(*) FROM golf_holes WHERE round_id = NEW.id AND gir = true)),
    COALESCE(NEW.total_gir_possible, v_hole_count),
    COALESCE(NEW.total_putts, v_total_putts_from_holes),
    v_one_putts, v_three_putts, v_scrambles_converted, v_scramble_attempts,
    v_sand_saves, v_sand_attempts,
    v_eagles, v_birdies, v_pars, v_bogeys, v_double_bogeys, v_triple_plus,
    v_total_penalties_from_holes, v_driving_distance_avg,
    NEW.strokes_gained_total, NEW.strokes_gained_tee,
    NEW.strokes_gained_approach, NEW.strokes_gained_around_green,
    NEW.strokes_gained_putting, NOW(), NOW()
  ) ON CONFLICT (round_id) DO UPDATE SET
    total_score=EXCLUDED.total_score, score_to_par=EXCLUDED.score_to_par,
    front_nine=EXCLUDED.front_nine, back_nine=EXCLUDED.back_nine,
    fairways_hit=EXCLUDED.fairways_hit, fairways_total=EXCLUDED.fairways_total,
    greens_hit=EXCLUDED.greens_hit, greens_total=EXCLUDED.greens_total,
    total_putts=EXCLUDED.total_putts, one_putts=EXCLUDED.one_putts, three_putts=EXCLUDED.three_putts,
    scrambles_converted=EXCLUDED.scrambles_converted, scramble_attempts=EXCLUDED.scramble_attempts,
    sand_saves=EXCLUDED.sand_saves, sand_attempts=EXCLUDED.sand_attempts,
    eagles=EXCLUDED.eagles, birdies=EXCLUDED.birdies, pars=EXCLUDED.pars,
    bogeys=EXCLUDED.bogeys, double_bogeys=EXCLUDED.double_bogeys, triple_plus=EXCLUDED.triple_plus,
    penalty_strokes=EXCLUDED.penalty_strokes,
    driving_distance_avg=EXCLUDED.driving_distance_avg,
    strokes_gained_total=EXCLUDED.strokes_gained_total, strokes_gained_tee=EXCLUDED.strokes_gained_tee,
    strokes_gained_approach=EXCLUDED.strokes_gained_approach,
    strokes_gained_around_green=EXCLUDED.strokes_gained_around_green,
    strokes_gained_putting=EXCLUDED.strokes_gained_putting, updated_at=NOW();

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_round_stats_cache"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_updated_at"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_user_last_seen"("target_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF target_user_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE users
  SET last_seen = NOW()
  WHERE id = target_user_id
    AND (last_seen IS NULL OR last_seen < NOW() - INTERVAL '5 minutes');
END;
$$;

ALTER FUNCTION "public"."update_user_last_seen"("target_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."user_conversation_ids"("p_user_id" "uuid") RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT conversation_id
  FROM golf_conversation_participants
  WHERE user_id = (SELECT auth.uid());
$$;

ALTER FUNCTION "public"."user_conversation_ids"("p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM golf_team_join_requests jr
    JOIN golf_team_coach_staff gtcs ON gtcs.team_id = jr.team_id
    JOIN golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE jr.player_id = check_player_id
      AND jr.status = 'pending'
      AND gc.user_id = auth.uid()
  )
$$;

ALTER FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."user_has_pending_join_request_to_coach_team"("check_player_id" "uuid") IS 'True when the current user is STAFFED (golf_team_coach_staff) on a team the player has a pending join request to. Was organization-scoped, which let a coach read players requesting to a sibling team they do not staff (fixed 2026-08-08).';

CREATE OR REPLACE FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM golf_team_coach_staff gtcs
    JOIN golf_coaches gc ON gc.id = gtcs.coach_id
    JOIN golf_team_members gtm ON gtm.team_id = gtcs.team_id
    WHERE gc.user_id = auth.uid()
      AND gtm.player_id = check_player_id
      AND gtm.status = 'active'
  )
$$;

ALTER FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."user_is_coach_of_golf_player"("check_player_id" "uuid") IS 'True if the current user is staffed (golf_team_coach_staff) on a team the player is an active member of. Staff-scoped (was org-scoped) so the mens/womens wall holds within one program.';

CREATE OR REPLACE FUNCTION "public"."user_is_golf_team_member"("check_team_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM golf_team_members gtm
    WHERE gtm.team_id = check_team_id
    AND gtm.player_id = get_current_golf_player_id()
    AND gtm.status = 'active'
  )
$$;

ALTER FUNCTION "public"."user_is_golf_team_member"("check_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."user_is_teammate_of_golf_player"("check_player_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM golf_team_members my_tm
    JOIN golf_players my_gp ON my_gp.id = my_tm.player_id
    JOIN golf_team_members their_tm ON their_tm.team_id = my_tm.team_id
    WHERE my_gp.user_id = auth.uid()
      AND my_tm.status = 'active'
      AND their_tm.player_id = check_player_id
      AND their_tm.status = 'active'
  )
$$;

ALTER FUNCTION "public"."user_is_teammate_of_golf_player"("check_player_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."validate_notification_preferences"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Ensure notification_preferences is always a valid JSONB object
  IF NEW.notification_preferences IS NOT NULL THEN
    -- Validate required keys exist with defaults
    NEW.notification_preferences = jsonb_build_object(
      'email_messages', COALESCE((NEW.notification_preferences->>'email_messages')::boolean, true),
      'email_pipeline_updates', COALESCE((NEW.notification_preferences->>'email_pipeline_updates')::boolean, true),
      'email_event_reminders', COALESCE((NEW.notification_preferences->>'email_event_reminders')::boolean, true),
      'email_profile_views', COALESCE((NEW.notification_preferences->>'email_profile_views')::boolean, false),
      'email_announcements', COALESCE((NEW.notification_preferences->>'email_announcements')::boolean, true),
      'push_enabled', COALESCE((NEW.notification_preferences->>'push_enabled')::boolean, true),
      'push_messages', COALESCE((NEW.notification_preferences->>'push_messages')::boolean, true),
      'push_events', COALESCE((NEW.notification_preferences->>'push_events')::boolean, true),
      'digest_frequency', COALESCE(NEW.notification_preferences->>'digest_frequency', 'daily')
    );
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."validate_notification_preferences"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."validate_notification_preferences"() IS 'Validates and normalizes notification_preferences JSONB column on users table';

CREATE OR REPLACE FUNCTION "public"."verify_coach_owns_player"("p_player_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.golf_team_members gtm
    JOIN public.golf_team_coach_staff gtcs ON gtcs.team_id = gtm.team_id
    JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE gtm.player_id = p_player_id
      AND gtm.status IN ('active'::team_member_status, 'inactive'::team_member_status)
      AND gc.user_id = p_user_id
  );
END
$$;

ALTER FUNCTION "public"."verify_coach_owns_player"("p_player_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."verify_coach_owns_team"("p_team_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.golf_team_coach_staff gtcs
    JOIN public.golf_coaches gc ON gc.id = gtcs.coach_id
    WHERE gtcs.team_id = p_team_id
      AND gc.user_id = p_user_id
  );
END
$$;

ALTER FUNCTION "public"."verify_coach_owns_team"("p_team_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."write_suppression_on_unsubscribe"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.event_type = 'email.unsubscribed' AND NEW.recipient_email IS NOT NULL THEN
    INSERT INTO crm_email_suppressions (email, reason, source, metadata, suppressed_at)
    VALUES (
      NEW.recipient_email::extensions.citext,
      'unsubscribed',
      'resend_webhook',
      jsonb_build_object('email_id', NEW.resend_message_id, 'event_id', NEW.id),
      NEW.occurred_at
    )
    ON CONFLICT (email, reason) DO NOTHING;

    UPDATE crm_coaches c
       SET email_status = 'unsubscribed', updated_at = now()
      FROM crm_contact_log cl
     WHERE cl.id = NEW.contact_log_id AND cl.coach_id = c.id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."write_suppression_on_unsubscribe"() OWNER TO "postgres";


create or replace function public.golf_import_player_classes(
    p_player_id uuid,
    p_team_id uuid,
    p_term text,
    p_rows jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
    v_result jsonb;
begin
    if (select auth.uid()) is null then
        raise exception 'not signed in' using errcode = '28000';
    end if;
    if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
        raise exception 'p_rows must be a json array' using errcode = '22023';
    end if;

    -- One import per player at a time. Released at commit, so the waiting
    -- import's next statement reads the first one's rows.
    perform pg_advisory_xact_lock(
        hashtextextended('golf_import_player_classes:' || p_player_id::text, 0)
    );

    with incoming as (
        select
            o.n,
            rec.class_name,
            rec.instructor,
            rec.days,
            rec.start_time,
            rec.end_time,
            rec.building,
            rec.room,
            rec.credits,
            rec.color,
            rec.notes,
            coalesce(nullif(btrim(rec.semester), ''), p_term) as term
        from jsonb_array_elements(p_rows) with ordinality as o(elem, n)
        cross join lateral jsonb_populate_record(
            null::public.golf_player_classes, o.elem
        ) as rec
    ),

    keyed as (
        select
            i.*,
            row_number() over (
                partition by
                    i.class_name, i.term_key, i.day_key, i.start_key, i.end_key
                order by i.n
            ) as rn
        from (
            select
                r.*,
                lower(regexp_replace(btrim(r.term), '\s+', ' ', 'g'))
                    as term_key,
                array(
                    select distinct d
                    from unnest(r.days) as d
                    order by d
                ) as day_key,
                coalesce(to_char(r.start_time, 'HH24:MI'), '') as start_key,
                coalesce(to_char(r.end_time, 'HH24:MI'), '') as end_key
            from incoming as r
        ) as i
    ),

    stored as (
        select
            r.*,
            lower(regexp_replace(btrim(r.term), '\s+', ' ', 'g')) as term_key,
            array(
                select distinct d
                from unnest(r.days) as d
                order by d
            ) as day_key,
            coalesce(to_char(r.start_time, 'HH24:MI'), '') as start_key,
            coalesce(to_char(r.end_time, 'HH24:MI'), '') as end_key
        from (
            select
                c.*,
                coalesce(nullif(btrim(c.semester), ''), p_term) as term
            from public.golf_player_classes as c
            where c.player_id = p_player_id
        ) as r
    ),

    fresh as (
        select k.*
        from keyed as k
        where
            k.rn = 1
            and not exists (
                select 1 from stored as s
                where
                    s.class_name = k.class_name
                    and s.term_key = k.term_key
                    and s.day_key = k.day_key
                    and s.start_key = k.start_key
                    and s.end_key = k.end_key
            )
    ),

    ins as (
        insert into public.golf_player_classes (
            player_id, team_id, class_name, instructor, days, start_time,
            end_time, building, room, credits, color, notes, semester
        )
        select
            p_player_id, p_team_id, f.class_name, f.instructor, f.days,
            f.start_time, f.end_time, f.building, f.room, f.credits, f.color,
            f.notes, f.term
        from fresh as f
        order by f.n
        returning *
    )

    select jsonb_build_object(
        'inserted', coalesce((select jsonb_agg(to_jsonb(ins) order by ins.created_at, ins.id) from ins), '[]'::jsonb),
        'skipped', coalesce((
            select jsonb_agg(k.class_name order by k.n)
            from keyed as k
            where not exists (select 1 from fresh as f where f.n = k.n)
        ), '[]'::jsonb),
        'known', coalesce((
            select jsonb_agg(to_jsonb(s)
                - array['term', 'term_key', 'day_key', 'start_key', 'end_key']
                order by s.created_at, s.id)
            from stored as s
            where exists (
                select 1 from keyed as k
                where
                    s.class_name = k.class_name
                    and s.term_key = k.term_key
                    and s.day_key = k.day_key
                    and s.start_key = k.start_key
                    and s.end_key = k.end_key
            )
        ), '[]'::jsonb)
    )
    into v_result;

    return v_result;
end;
$$;

ALTER FUNCTION "public"."golf_import_player_classes"("p_player_id" "uuid", "p_team_id" "uuid", "p_term" "text", "p_rows" "jsonb") OWNER TO "postgres";

-- P-10 class awareness (held migrations 20261025070000 to 20261025070300), verbatim.

create or replace function public.golf_team_terms_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.time_zone) then
    raise exception 'unknown time zone %', new.time_zone using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('golf_team_terms:' || new.team_id::text));
  if exists (
    select 1 from public.golf_team_terms t
    where t.team_id = new.team_id
      and t.id <> new.id
      and daterange(t.classes_start, t.exams_end, '[]') && daterange(new.classes_start, new.exams_end, '[]')
  ) then
    raise exception 'term overlaps another term for this team' using errcode = '23P01';
  end if;
  new.label := btrim(new.label);
  new.updated_at := now();
  new.confirmed_at := now();
  new.confirmed_by := coalesce(auth.uid(), new.confirmed_by);
  return new;
end $$;

ALTER FUNCTION "public"."golf_team_terms_guard"() OWNER TO "postgres";

create or replace function public.golf_player_shares_class_status(p_team_id uuid, p_player_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_team_id is null or p_player_id is null then false
    -- coalesce: a caller with no player id makes the OR below NULL, and a NULL WHEN would fall through to the data branch.
    when not coalesce(
              (public.is_golf_team_coach(p_team_id)
               and exists (select 1 from public.golf_team_members m
                            where m.team_id = p_team_id and m.player_id = p_player_id and m.status = 'active'))
              or p_player_id = public.get_current_golf_player_id(), false) then false
    else coalesce(
      (select s.share_status from public.golf_player_class_settings s where s.player_id = p_player_id),
      true)
  end
$$;

ALTER FUNCTION "public"."golf_player_shares_class_status"(uuid, uuid) OWNER TO "postgres";

create or replace function public.golf_class_exceptions_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.class_id is not null and not exists (
    select 1 from public.golf_player_classes c
    where c.id = new.class_id and c.player_id = new.player_id
  ) then
    raise exception 'class does not belong to this player' using errcode = '23514';
  end if;
  if new.player_id is not null and not exists (
    select 1 from public.golf_team_members m
    where m.player_id = new.player_id and m.team_id = new.team_id and m.status = 'active'
  ) then
    raise exception 'player is not an active member of this team' using errcode = '23514';
  end if;
  return new;
end $$;

ALTER FUNCTION "public"."golf_class_exceptions_guard"() OWNER TO "postgres";

create or replace function public.golf_day_token_dow(p_token text)
returns integer
language sql
immutable
parallel safe
set search_path = public, pg_temp
as $$
  select case lower(btrim(p_token))
    when 'su' then 7
    when 'sun' then 7
    when 'sunday' then 7
    when 'm' then 1
    when 'mo' then 1
    when 'mon' then 1
    when 'monday' then 1
    when 't' then 2
    when 'tu' then 2
    when 'tue' then 2
    when 'tues' then 2
    when 'tuesday' then 2
    when 'w' then 3
    when 'we' then 3
    when 'wed' then 3
    when 'wednesday' then 3
    when 'th' then 4
    when 'thu' then 4
    when 'thur' then 4
    when 'thurs' then 4
    when 'r' then 4
    when 'thursday' then 4
    when 'f' then 5
    when 'fr' then 5
    when 'fri' then 5
    when 'friday' then 5
    when 'sa' then 6
    when 'sat' then 6
    when 'saturday' then 6
    else null
  end
$$;

ALTER FUNCTION "public"."golf_day_token_dow"(text) OWNER TO "postgres";

create or replace function public.golf_safe_time_zone(p_zone text)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (select n.name from pg_timezone_names n where n.name = btrim(p_zone) limit 1),
    'America/New_York')
$$;

ALTER FUNCTION "public"."golf_safe_time_zone"(text) OWNER TO "postgres";

create or replace function public.golf_class_in_term(
    p_semester text, p_created_at timestamptz, p_term public.golf_team_terms
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when p_term.id is null then false
    when nullif(btrim(p_semester), '') is null
      then p_created_at >= (
        (p_term.classes_start - 45)::timestamp at time zone p_term.time_zone)
    when lower(regexp_replace(btrim(p_semester), '\s+', ' ', 'g'))
       = lower(regexp_replace(btrim(p_term.label), '\s+', ' ', 'g')) then true
    -- Another of the team's terms has this name, so the class is in that one.
    when exists (
      select 1 from public.golf_team_terms t
      where t.team_id = p_term.team_id
        and lower(regexp_replace(btrim(t.label), '\s+', ' ', 'g'))
          = lower(regexp_replace(btrim(p_semester), '\s+', ' ', 'g'))
    ) then false
    -- No term has this name: the one "Fall 2026" mostly covers, or none.
    else coalesce((
      select best.id = p_term.id
      from (
        select t.id, t.classes_start, t.classes_end - t.classes_start as days,
               least(t.classes_end, w.ends) - greatest(t.classes_start, w.starts)
                 as shared
        from (
          select make_date(m.y, s.sm, s.sd) as starts,
                 make_date(m.y + s.ey, s.em, s.ed) as ends
          from (
            select lower(r[1]) as season, r[2]::int as y
            from regexp_match(
              p_semester, '(Fall|Spring|Summer|Winter)\s+([0-9]{4})', 'i') as r
          ) m
          join (values
            ('spring', 1, 15, 0, 5, 15),
            ('summer', 6, 1, 0, 8, 15),
            ('fall', 8, 20, 0, 12, 15),
            ('winter', 12, 15, 1, 1, 15)
          ) as s (season, sm, sd, ey, em, ed) on s.season = m.season
          where m.y between 2000 and 2100
        ) w
        join public.golf_team_terms t on t.team_id = p_term.team_id
      ) best
      where best.shared > 0 and best.shared * 2 >= best.days
      order by best.shared desc, best.classes_start desc, best.id
      limit 1
    ), false)
  end
$$;

ALTER FUNCTION "public"."golf_class_in_term"(text, timestamptz, public.golf_team_terms) OWNER TO "postgres";

create or replace function public.golf_class_usable(
    p_class public.golf_player_classes, p_term public.golf_team_terms
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_term.id is not null
    and p_class.status_enabled                                                 -- F1
    and public.golf_class_in_term(p_class.semester, p_class.created_at, p_term) -- F2
    and p_class.start_time is not null and p_class.end_time is not null        -- F4
    and p_class.end_time - p_class.start_time between interval '10 minutes' and interval '4 hours'
    and coalesce(cardinality(p_class.days), 0) > 0                             -- F5
    and not exists (select 1 from unnest(p_class.days) d where public.golf_day_token_dow(d) is null)
$$;

ALTER FUNCTION "public"."golf_class_usable"(public.golf_player_classes, public.golf_team_terms) OWNER TO "postgres";

create or replace function public.golf_class_term_at(p_team_id uuid, p_at timestamptz)
returns public.golf_team_terms
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select t.*
  from public.golf_team_terms t
  where t.team_id = p_team_id
    and (p_at at time zone t.time_zone)::date between t.classes_start and t.exams_end
  order by t.classes_start desc
  limit 1
$$;

ALTER FUNCTION "public"."golf_class_term_at"(uuid, timestamptz) OWNER TO "postgres";

create or replace function public.golf_class_player_team(p_player_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.team_id
  from public.golf_team_members m
  where m.player_id = p_player_id and m.status = 'active'
  order by m.joined_at desc nulls last
  limit 1
$$;

ALTER FUNCTION "public"."golf_class_player_team"(uuid) OWNER TO "postgres";

create or replace function public.golf_player_on_course(p_player_id uuid, p_at timestamptz default now())
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_found boolean;
begin
  if to_regclass('public.golf_round_live') is not null then
    execute 'select exists (select 1 from public.golf_round_live l'
         || ' where l.player_id = $1 and l.phase in (''on_course'', ''finished'')'
         || ' and l.heard_at > $2 - interval ''10 minutes'')'
      into v_found using p_player_id, p_at;
    return coalesce(v_found, false);
  end if;
  return exists (
    select 1 from public.golf_rounds r
    where r.player_id = p_player_id
      and r.status = 'in_progress'
      and r.updated_at > p_at - interval '10 minutes'
  );
end $$;

ALTER FUNCTION "public"."golf_player_on_course"(uuid, timestamptz) OWNER TO "postgres";

create or replace function public.golf_class_blocks_internal(
    p_team_id uuid,
    p_on date,
    p_player_id uuid default null
)
returns table (
    player_id  uuid,
    class_id   uuid,
    label      text,
    kind       text,      -- 'class' | 'exam'
    source     text,      -- 'pattern' | 'calendar' | 'exam'
    starts_at  timestamptz,
    ends_at    timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with term as (
    select t.*
    from public.golf_team_terms t
    where t.team_id = p_team_id
      and p_on between t.classes_start and t.exams_end
    order by t.classes_start desc
    limit 1
  ),
  bounds as (
    select
      t.time_zone                                           as tz,
      (p_on::timestamp at time zone t.time_zone)            as day_start,
      ((p_on + 1)::timestamp at time zone t.time_zone)      as day_end,
      (t.classes_start::timestamp at time zone t.time_zone) as term_start,
      ((t.classes_end + 1)::timestamp at time zone t.time_zone) as term_classes_end,
      p_on <= t.classes_end                                 as in_classes
    from term t
  ),
  members as (
    select m.player_id
    from public.golf_team_members m
    where m.team_id = p_team_id
      and m.status = 'active'
      and (p_player_id is null or m.player_id = p_player_id)
  ),
  eligible as (                                   -- F1..F6
    select c.id, c.player_id, c.class_name, c.start_time, c.end_time
    from public.golf_player_classes c
    join members m on m.player_id = c.player_id
    cross join term t
    cross join bounds b
    where b.in_classes                                                    -- F3
      and public.golf_class_usable(c, t)                                  -- F1, F2, F4, F5
      and exists (select 1 from unnest(c.days) d                          -- F6
                  where public.golf_day_token_dow(d) = extract(isodow from p_on)::int)
  ),
  class_events as (                               -- narrowed to eligible ids before the regex (Should 5)
    select
      e.start_time, e.end_time, e.status, e.cancelled_at,
      (substring(e.description from
        '\[class:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\]'))::uuid
        as class_id
    from public.golf_events e
    cross join bounds b
    where e.team_id = p_team_id
      and e.event_type = 'class'
      and e.start_time >= b.term_start
      and e.start_time <  b.term_classes_end
      and e.description ilike any (select '%[class:' || ec.id::text || ']%' from eligible ec)
  ),
  synced as (
    select distinct ce.class_id from class_events ce
  ),
  today_events as (
    select ce.* from class_events ce cross join bounds b
    where ce.start_time >= b.day_start and ce.start_time < b.day_end
  ),
  pattern as (
    select
      c.player_id, c.id as class_id, c.class_name,
      ((p_on + c.start_time) at time zone b.tz) as starts_at,
      ((p_on + c.end_time)   at time zone b.tz) as ends_at
    from eligible c cross join bounds b
  ),
  agreed as (                                      -- step 5: agreement with the calendar
    select p.*, case when s.class_id is null then 'pattern' else 'calendar' end as source
    from pattern p
    left join synced s on s.class_id = p.class_id
    where s.class_id is null
       or (
         exists (
           select 1 from today_events o
           where o.class_id = p.class_id
             and coalesce(o.status, 'scheduled') <> 'cancelled'
             and o.cancelled_at is null
             and abs(extract(epoch from (o.start_time - p.starts_at))) <= 60
             and abs(extract(epoch from (coalesce(o.end_time, o.start_time) - p.ends_at))) <= 60
         )
         and not exists (
           select 1 from today_events o
           where o.class_id = p.class_id
             and (o.status = 'cancelled' or o.cancelled_at is not null)
         )
       )
  ),
  unsuppressed as (                                -- S1, S2, S3
    select a.* from agreed a
    where not exists (
        select 1 from public.golf_class_exceptions x
        where x.team_id = p_team_id
          and x.kind = 'off'
          and p_on between x.starts_on and x.ends_on
          and (
            x.player_id is null
            or (x.player_id = a.player_id and (x.class_id is null or x.class_id = a.class_id))
          )
      )
      and not exists (
        select 1 from public.golf_academic_exclusions ae
        where ae.player_id = a.player_id
          and p_on between ae.start_date and coalesce(ae.end_date, ae.start_date)
      )
  ),
  exams as (                                       -- step 6
    select
      x.player_id, null::uuid as class_id, coalesce(nullif(btrim(x.label), ''), 'Exam') as class_name,
      ((p_on + x.start_time) at time zone b.tz) as starts_at,
      ((p_on + x.end_time)   at time zone b.tz) as ends_at
    from public.golf_class_exceptions x
    join members m on m.player_id = x.player_id
    cross join bounds b
    where x.team_id = p_team_id and x.kind = 'extra' and x.starts_on = p_on
  ),
  all_blocks as (
    select u.player_id, u.class_id, u.class_name as label, 'class'::text as kind, u.source,
           u.starts_at, u.ends_at
    from unsuppressed u
    union all
    select e.player_id, e.class_id, e.class_name, 'exam', 'exam', e.starts_at, e.ends_at
    from exams e
  )
  select bl.*
  from all_blocks bl
  cross join bounds b
  where not exists (                               -- S4 travelling
      select 1
      from public.golf_travel_itineraries i
      join public.golf_event_attendance a on a.event_id = i.event_id
      where i.team_id = p_team_id
        and i.event_id is not null
        and a.player_id = bl.player_id
        and p_on between i.departure_date and coalesce(i.return_date, i.departure_date)
        and coalesce(a.status, 'pending') not in ('declined', 'not_attending')
    )
    and not exists (                               -- S5 accepted events
      select 1
      from public.golf_events e
      join public.golf_event_attendance a on a.event_id = e.id
      where e.team_id = p_team_id
        and e.event_type is distinct from 'class'
        and coalesce(e.status, 'scheduled') <> 'cancelled'
        and e.cancelled_at is null
        and a.player_id = bl.player_id
        and a.status in ('accepted', 'attending')
        and e.start_time < b.day_end
        and coalesce(e.end_time, e.start_time) >= b.day_start
        and (
          (coalesce(e.all_day, false) = false
            and tstzrange(e.start_time, coalesce(e.end_time, e.start_time + interval '1 hour'), '[)')
                && tstzrange(bl.starts_at, bl.ends_at, '[)'))
          or (coalesce(e.all_day, false) and e.event_type in ('tournament', 'travel', 'qualifier'))
        )
    )
$$;

ALTER FUNCTION "public"."golf_class_blocks_internal"(uuid, date, uuid) OWNER TO "postgres";

create or replace function public.golf_class_holds_live(p_at timestamptz default now())
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.golf_push_hold_heartbeat hb
    where hb.id and hb.beat_at >= p_at - interval '3 minutes'
  )
$$;

ALTER FUNCTION "public"."golf_class_holds_live"(timestamptz) OWNER TO "postgres";

create or replace function public.golf_class_day_players_internal(
    p_team_id uuid,
    p_on date,
    p_player_id uuid default null,
    p_at timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_term    public.golf_team_terms;
  v_tz      text;
  v_today   boolean;
  v_players jsonb;
begin
  select * into v_term from public.golf_team_terms t
  where t.team_id = p_team_id and p_on between t.classes_start and t.exams_end
  order by t.classes_start desc limit 1;

  v_tz := coalesce(
    v_term.time_zone,
    (select public.golf_safe_time_zone(s.timezone) from public.golf_team_settings s
      where s.team_id = p_team_id limit 1),
    'America/New_York');
  v_today := p_on = (p_at at time zone v_tz)::date;

  with members as (
    select m.player_id, gp.first_name, gp.last_name, gp.avatar_url
    from public.golf_team_members m
    join public.golf_players gp on gp.id = m.player_id
    where m.team_id = p_team_id and m.status = 'active'
      and (p_player_id is null or m.player_id = p_player_id)
  ),
  settings as (
    select mb.player_id,
           coalesce(s.share_status, true) as shared,
           coalesce(s.share_status, true) and coalesce(s.hold_pushes, true) as holds
    from members mb
    left join public.golf_player_class_settings s on s.player_id = mb.player_id
  ),
  has_usable as (
    select mb.player_id,
      v_term.id is not null and (
        exists (
          select 1 from public.golf_player_classes c
          where c.player_id = mb.player_id and public.golf_class_usable(c, v_term)
        )
        or exists (
          select 1 from public.golf_class_exceptions x
          where x.player_id = mb.player_id and x.kind = 'extra'
            and x.starts_on between v_term.classes_start and v_term.exams_end
        )
      ) as has_usable
    from members mb
  ),
  blocks as (
    select * from public.golf_class_blocks_internal(p_team_id, p_on, p_player_id)
  ),
  away as (
    select distinct on (a.player_id)
      a.player_id, i.destination, i.return_date,
      a.status in ('accepted', 'attending') as confirmed
    from public.golf_travel_itineraries i
    join public.golf_event_attendance a on a.event_id = i.event_id
    where i.team_id = p_team_id and i.event_id is not null
      and p_on between i.departure_date and coalesce(i.return_date, i.departure_date)
      and coalesce(a.status, 'pending') not in ('declined', 'not_attending')
    order by a.player_id, (a.status in ('accepted', 'attending')) desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'player_id',  mb.player_id,
      'first_name', mb.first_name,
      'last_name',  mb.last_name,
      'avatar_url', mb.avatar_url,
      'tracked',    st.shared and hu.has_usable,
      'holds',      st.holds and hu.has_usable and public.golf_class_holds_live(p_at),
      'on_course',  v_today and public.golf_player_on_course(mb.player_id, p_at),
      'off_today',  st.shared and exists (
                      select 1 from public.golf_class_exceptions x
                      where x.team_id = p_team_id and x.kind = 'off'
                        and p_on between x.starts_on and x.ends_on
                        and (x.player_id is null or (x.player_id = mb.player_id and x.class_id is null))),
      'away',       case when aw.player_id is null then null else jsonb_build_object(
                      'destination', aw.destination, 'return_date', aw.return_date,
                      'confirmed', aw.confirmed) end,
      'blocks',     case when st.shared then coalesce((
                      select jsonb_agg(jsonb_build_object(
                          'class_id', bl.class_id, 'label', bl.label, 'kind', bl.kind,
                          'source', bl.source, 'starts_at', bl.starts_at, 'ends_at', bl.ends_at)
                        order by bl.starts_at)
                      from blocks bl where bl.player_id = mb.player_id), '[]'::jsonb)
                    else '[]'::jsonb end
    ) order by mb.last_name, mb.first_name), '[]'::jsonb)
  into v_players
  from members mb
  join settings st on st.player_id = mb.player_id
  join has_usable hu on hu.player_id = mb.player_id
  left join away aw on aw.player_id = mb.player_id;

  return v_players;
end $$;

ALTER FUNCTION "public"."golf_class_day_players_internal"(uuid, date, uuid, timestamptz) OWNER TO "postgres";

create or replace function public.golf_team_class_day(p_team_id uuid, p_on date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_team_tz text;
  v_now     public.golf_team_terms;
  v_zone    text;
  v_today   date;
  v_on      date;
  v_term    public.golf_team_terms;
  v_next    public.golf_team_terms;
begin
  if p_team_id is null or not public.is_golf_team_coach(p_team_id) then
    raise exception 'not a coach of this team' using errcode = '42501';
  end if;

  select public.golf_safe_time_zone(s.timezone) into v_team_tz
  from public.golf_team_settings s where s.team_id = p_team_id limit 1;
  v_team_tz := coalesce(v_team_tz, 'America/New_York');

  -- "Today" is taken in the zone of the term covering now; the team zone only
  -- when no term covers now (Must 8).
  v_now := public.golf_class_term_at(p_team_id, now());
  v_zone := coalesce(v_now.time_zone, v_team_tz);
  v_today := (now() at time zone v_zone)::date;
  v_on := coalesce(p_on, v_today);
  if v_on < v_today - 7 or v_on > v_today + 14 then
    raise exception 'date out of range' using errcode = '22023';
  end if;

  select * into v_term from public.golf_team_terms t
  where t.team_id = p_team_id and v_on between t.classes_start and t.exams_end
  order by t.classes_start desc limit 1;

  select * into v_next from public.golf_team_terms t
  where t.team_id = p_team_id and t.classes_start > v_on
  order by t.classes_start limit 1;

  return jsonb_build_object(
    'on', v_on,
    'team_time_zone', v_team_tz,
    'class_time_zone', v_zone,
    'term', case when v_term.id is null then null else jsonb_build_object(
      'id', v_term.id, 'label', v_term.label,
      'classes_start', v_term.classes_start, 'classes_end', v_term.classes_end,
      'exams_end', v_term.exams_end, 'time_zone', v_term.time_zone,
      'phase', case when v_on <= v_term.classes_end then 'classes' else 'exams' end) end,
    'next_term', case when v_next.id is null then null else jsonb_build_object(
      'id', v_next.id, 'label', v_next.label, 'classes_start', v_next.classes_start) end,
    'players', public.golf_class_day_players_internal(p_team_id, v_on, null, now())
  );
end $$;

ALTER FUNCTION "public"."golf_team_class_day"(uuid, date) OWNER TO "postgres";

create or replace function public.golf_my_class_day(p_on date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_player  uuid := public.get_current_golf_player_id();
  v_team    uuid;
  v_team_tz text;
  v_now     public.golf_team_terms;
  v_zone    text;
  v_today   date;
  v_on      date;
  v_term    public.golf_team_terms;
  v_share   boolean;
  v_hold    boolean;
begin
  if v_player is null then
    return jsonb_build_object('player', null);
  end if;

  v_team := public.golf_class_player_team(v_player);
  if v_team is null then
    return jsonb_build_object('player', null);
  end if;

  select public.golf_safe_time_zone(s.timezone) into v_team_tz
  from public.golf_team_settings s where s.team_id = v_team limit 1;
  v_team_tz := coalesce(v_team_tz, 'America/New_York');

  v_now := public.golf_class_term_at(v_team, now());
  v_zone := coalesce(v_now.time_zone, v_team_tz);
  v_today := (now() at time zone v_zone)::date;
  v_on := coalesce(p_on, v_today);
  if v_on < v_today - 7 or v_on > v_today + 14 then
    raise exception 'date out of range' using errcode = '22023';
  end if;

  select * into v_term from public.golf_team_terms t
  where t.team_id = v_team and v_on between t.classes_start and t.exams_end
  order by t.classes_start desc limit 1;

  select coalesce(s.share_status, true), coalesce(s.hold_pushes, true)
  into v_share, v_hold
  from (select 1) one
  left join public.golf_player_class_settings s on s.player_id = v_player;

  return jsonb_build_object(
    'on', v_on,
    'team_id', v_team,
    'team_time_zone', v_team_tz,
    'class_time_zone', v_zone,
    'term', case when v_term.id is null then null else jsonb_build_object(
      'id', v_term.id, 'label', v_term.label,
      'classes_start', v_term.classes_start, 'classes_end', v_term.classes_end,
      'exams_end', v_term.exams_end, 'time_zone', v_term.time_zone,
      'phase', case when v_on <= v_term.classes_end then 'classes' else 'exams' end) end,
    'settings', jsonb_build_object('share_status', v_share, 'hold_pushes', v_hold),
    'player', (public.golf_class_day_players_internal(v_team, v_on, v_player, now())) -> 0,
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
          'class_id', bl.class_id, 'label', bl.label, 'kind', bl.kind,
          'source', bl.source, 'starts_at', bl.starts_at, 'ends_at', bl.ends_at)
        order by bl.starts_at)
      from public.golf_class_blocks_internal(v_team, v_on, v_player) bl), '[]'::jsonb),
    'untagged_classes', (
      select count(*) from public.golf_player_classes c
      where v_term.id is not null and c.player_id = v_player
        and nullif(btrim(c.semester), '') is null
        and not public.golf_class_in_term(c.semester, c.created_at, v_term)),
    'unusable_classes', coalesce((
      select jsonb_agg(u.item order by u.sort_name) from (
        -- Should 11: why a class that is switched on and in this term does not count.
        select jsonb_build_object('class_id', c.id, 'reason',
                 case when c.start_time is null or c.end_time is null
                           or c.end_time - c.start_time not between interval '10 minutes' and interval '4 hours'
                      then 'times' else 'days' end) as item,
               c.class_name as sort_name
        from public.golf_player_classes c
        where v_term.id is not null and c.player_id = v_player and c.status_enabled
          and public.golf_class_in_term(c.semester, c.created_at, v_term)
          and not public.golf_class_usable(c, v_term)
        union all
        -- Usable on paper, but the synced calendar rows never match its times.
        select jsonb_build_object('class_id', c.id, 'reason', 'calendar_mismatch'), c.class_name
        from public.golf_player_classes c
        where v_term.id is not null and c.player_id = v_player
          and public.golf_class_usable(c, v_term)
          and exists (
            select 1 from public.golf_events e
            where e.team_id = v_team and e.event_type = 'class'
              and e.start_time >= (v_term.classes_start::timestamp at time zone v_term.time_zone)
              and e.start_time <  ((v_term.classes_end + 1)::timestamp at time zone v_term.time_zone)
              and e.description ilike '%[class:' || c.id::text || ']%')
          and not exists (
            select 1 from public.golf_events e
            where e.team_id = v_team and e.event_type = 'class'
              and e.start_time >= (v_term.classes_start::timestamp at time zone v_term.time_zone)
              and e.start_time <  ((v_term.classes_end + 1)::timestamp at time zone v_term.time_zone)
              and e.description ilike '%[class:' || c.id::text || ']%'
              and coalesce(e.status, 'scheduled') <> 'cancelled' and e.cancelled_at is null
              and abs(extract(epoch from ((e.start_time at time zone v_term.time_zone)::time - c.start_time))) <= 60
              and abs(extract(epoch from ((coalesce(e.end_time, e.start_time) at time zone v_term.time_zone)::time - c.end_time))) <= 60)
      ) u), '[]'::jsonb),
    'held', (
      select jsonb_build_object('count', count(*), 'release_at', min(h.release_at))
      from public.golf_push_holds h
      left join public.golf_messages gm on gm.id = h.message_id
      left join public.golf_conversation_participants cp
        on cp.conversation_id = gm.conversation_id and cp.user_id = h.user_id
      where h.user_id = auth.uid() and h.reason = 'class' and h.released_at is null
        and (
          h.message_id is null
          or (gm.id is not null and coalesce(gm.is_deleted, false) = false
              and (cp.last_read_at is null or cp.last_read_at < gm.created_at))
        ))
  );
end $$;

ALTER FUNCTION "public"."golf_my_class_day"(date) OWNER TO "postgres";

create or replace function public.golf_class_hold_until(
    p_user_id uuid,
    p_at timestamptz default now()
)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_player uuid;
  v_team   uuid;
  v_term   public.golf_team_terms;
  v_on     date;
  v_share  boolean;
  v_hold   boolean;
  v_end    timestamptz;
begin
  select gp.id into v_player from public.golf_players gp where gp.user_id = p_user_id limit 1;
  if v_player is null then return null; end if;

  select coalesce(s.share_status, true), coalesce(s.hold_pushes, true)
  into v_share, v_hold
  from (select 1) one
  left join public.golf_player_class_settings s on s.player_id = v_player;
  if not (v_share and v_hold) then return null; end if;

  v_team := public.golf_class_player_team(v_player);
  if v_team is null then return null; end if;

  if public.golf_player_on_course(v_player, p_at) then return null; end if;

  v_term := public.golf_class_term_at(v_team, p_at);
  if v_term.id is null then return null; end if;
  v_on := (p_at at time zone v_term.time_zone)::date;

  with b as (
    select starts_at, ends_at
    from public.golf_class_blocks_internal(v_team, v_on, v_player)
  ),
  flagged as (
    select starts_at, ends_at,
      case when starts_at <= max(ends_at) over (
             order by starts_at rows between unbounded preceding and 1 preceding
           ) + interval '15 minutes'
           then 0 else 1 end as is_new
    from b
  ),
  numbered as (
    select starts_at, ends_at, sum(is_new) over (order by starts_at) as island
    from flagged
  ),
  islands as (
    select min(starts_at) as island_start, max(ends_at) as island_end
    from numbered group by island
  )
  select least(i.island_end, p_at + interval '4 hours') into v_end
  from islands i
  where p_at >= i.island_start
    and p_at <  i.island_end
  order by i.island_start
  limit 1;

  return v_end;
end $$;

ALTER FUNCTION "public"."golf_class_hold_until"(uuid, timestamptz) OWNER TO "postgres";

create or replace function public.golf_class_hold_mark_dirty()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row    record;
  v_json   jsonb;
  v_team   uuid;
  v_player uuid;
begin
  begin
    if not exists (
      select 1 from public.golf_push_holds h where h.released_at is null and h.reason = 'class'
    ) then
      return null;
    end if;

    if tg_op = 'DELETE' then v_row := old; else v_row := new; end if;
    v_json := to_jsonb(v_row);

    if tg_table_name in ('golf_class_exceptions', 'golf_team_terms') then
      v_team := (v_json ->> 'team_id')::uuid;
    else
      v_player := (v_json ->> 'player_id')::uuid;
      -- golf_player_classes.team_id is nullable: fall back to the player's class team.
      if tg_table_name = 'golf_player_classes' then
        v_team := (v_json ->> 'team_id')::uuid;
      end if;
      if v_team is null and v_player is not null then
        v_team := public.golf_class_player_team(v_player);
      end if;
    end if;

    if v_team is not null then
      insert into public.golf_class_hold_dirty as d (team_id, marked_at)
      values (v_team, now())
      on conflict (team_id) do update set marked_at = excluded.marked_at
        where d.marked_at < excluded.marked_at - interval '20 seconds';
    end if;
  exception when others then
    null;
  end;
  return null;
end $$;

ALTER FUNCTION "public"."golf_class_hold_mark_dirty"() OWNER TO "postgres";

create or replace function public.golf_push_holds_beat(p_source text default null)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_at timestamptz := now();
begin
  insert into public.golf_push_hold_heartbeat as hb (id, beat_at, source)
  values (true, v_at, left(p_source, 60))
  on conflict (id) do update set beat_at = excluded.beat_at, source = excluded.source;
  return v_at;
end $$;

ALTER FUNCTION "public"."golf_push_holds_beat"(text) OWNER TO "postgres";

create or replace function public.golf_push_hold_put(
    p_user_id uuid,
    p_hold_id uuid,
    p_notification_type text,
    p_group_key text,
    p_dedupe_key text,
    p_title text,
    p_body text,
    p_data jsonb,
    p_conversation_id uuid,
    p_message_id uuid,
    p_expires_at timestamptz,
    p_reason text default 'class'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_due       integer;
  v_beat      timestamptz;
  v_release   timestamptz;
  v_conv_team uuid;
  v_conv_seen boolean;
  v_player    uuid;
  v_n         integer;
  v_id        uuid := coalesce(p_hold_id, gen_random_uuid());
  v_outcome   text;
begin
  select count(*) into v_due
  from public.golf_push_holds h
  where h.user_id = p_user_id and h.reason = 'class'
    and h.released_at is null and h.release_at <= now();

  if p_reason is distinct from 'class' then
    -- D-89 adds its own decision for 'playing'.
    return jsonb_build_object('held', false, 'why', 'reason', 'due_waiting', v_due);
  end if;

  select hb.beat_at into v_beat from public.golf_push_hold_heartbeat hb where hb.id;
  if v_beat is null or v_beat < now() - interval '3 minutes' then
    return jsonb_build_object('held', false, 'why', 'job_stale', 'due_waiting', v_due);
  end if;

  v_release := public.golf_class_hold_until(p_user_id, now());
  if v_release is null then
    return jsonb_build_object('held', false, 'why', 'not_in_class', 'due_waiting', v_due);
  end if;

  if p_conversation_id is not null then
    select c.team_id, true into v_conv_team, v_conv_seen
    from public.golf_conversations c where c.id = p_conversation_id;
    if v_conv_seen is distinct from true then
      return jsonb_build_object('held', false, 'why', 'no_conversation', 'due_waiting', v_due);
    end if;
    if v_conv_team is null then
      return jsonb_build_object('held', false, 'why', 'no_team', 'due_waiting', v_due);
    end if;
    select gp.id into v_player from public.golf_players gp where gp.user_id = p_user_id limit 1;
    if public.golf_class_player_team(v_player) is distinct from v_conv_team then
      return jsonb_build_object('held', false, 'why', 'other_team', 'due_waiting', v_due);
    end if;
  end if;

  if p_expires_at is not null and p_expires_at <= v_release then
    return jsonb_build_object('held', false, 'why', 'expires_first', 'due_waiting', v_due);
  end if;

  insert into public.golf_push_holds (
    id, user_id, reason, notification_type, group_key, dedupe_key, title, body, data,
    conversation_id, message_id, expires_at, release_at)
  values (
    v_id, p_user_id, 'class', p_notification_type, p_group_key, p_dedupe_key,
    left(p_title, 200), left(p_body, 1000), coalesce(p_data, '{}'::jsonb),
    p_conversation_id, p_message_id, p_expires_at, v_release)
  on conflict do nothing;
  get diagnostics v_n = row_count;

  if v_n = 0 then
    select h.outcome into v_outcome from public.golf_push_holds h where h.id = v_id;
    if v_outcome = 'cancelled' then
      return jsonb_build_object('held', false, 'why', 'cancelled', 'due_waiting', v_due);
    end if;
    -- Otherwise the open dedupe row for this key already holds the push: same hold.
  end if;
  return jsonb_build_object('held', true, 'release_at', v_release, 'due_waiting', v_due);
end $$;

ALTER FUNCTION "public"."golf_push_hold_put"(uuid, uuid, text, text, text, text, text, jsonb, uuid, uuid, timestamptz, text) OWNER TO "postgres";

create or replace function public.golf_push_holds_cancel(p_hold_id uuid, p_user_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  insert into public.golf_push_holds as h (
    id, user_id, reason, notification_type, group_key, title, body,
    held_at, release_at, released_at, outcome)
  values (
    p_hold_id, p_user_id, 'class', 'cancelled', 'other', '', '',
    now(), now() + interval '1 second', now(), 'cancelled')
  on conflict (id) do update
    set released_at = now(), outcome = 'cancelled'
    where h.released_at is null and h.claim_token is null and h.user_id = excluded.user_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

ALTER FUNCTION "public"."golf_push_holds_cancel"(uuid, uuid) OWNER TO "postgres";

create or replace function public.golf_push_holds_claim(
    p_token uuid,
    p_max_users integer default 200,
    p_now timestamptz default now(),
    p_reason text default 'class'
)
returns setof public.golf_push_holds
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with due_users as (
    select h.user_id
    from public.golf_push_holds h
    where h.released_at is null
      and h.reason = p_reason
      and h.release_at <= p_now
      and h.attempts < 3
      and (h.claimed_at is null or h.claimed_at < p_now - interval '5 minutes')
    group by h.user_id
    order by min(h.release_at)
    limit greatest(1, least(p_max_users, 1000))
  ),
  picked as (
    select h.id
    from public.golf_push_holds h
    join due_users u on u.user_id = h.user_id
    where h.released_at is null
      and h.reason = p_reason
      and h.release_at <= p_now + interval '1 minute'
      and h.attempts < 3
      and (h.claimed_at is null or h.claimed_at < p_now - interval '5 minutes')
    order by h.user_id, h.release_at
    for update of h skip locked
  )
  update public.golf_push_holds h
     set claimed_at = p_now, claim_token = p_token, attempts = h.attempts + 1
    from picked
   where h.id = picked.id
  returning h.*;
$$;

ALTER FUNCTION "public"."golf_push_holds_claim"(uuid, integer, timestamptz, text) OWNER TO "postgres";

create or replace function public.golf_push_holds_claim_failed(
    p_token uuid,
    p_limit integer default 100,
    p_now timestamptz default now()
)
returns setof public.golf_push_holds
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with picked as (
    select h.id
    from public.golf_push_holds h
    where h.released_at is null
      and h.attempts >= 3
      and (h.claimed_at is null or h.claimed_at < p_now - interval '5 minutes')
    order by h.release_at
    limit greatest(1, least(p_limit, 500))
    for update of h skip locked
  )
  update public.golf_push_holds h
     set claimed_at = p_now, claim_token = p_token
    from picked
   where h.id = picked.id
  returning h.*;
$$;

ALTER FUNCTION "public"."golf_push_holds_claim_failed"(uuid, integer, timestamptz) OWNER TO "postgres";

create or replace function public.golf_push_holds_claim_user(
    p_user_id uuid,
    p_token uuid,
    p_reason text default 'class',
    p_due_only boolean default false
)
returns setof public.golf_push_holds
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with picked as (
    select h.id from public.golf_push_holds h
    where h.user_id = p_user_id
      and h.reason = p_reason
      and h.released_at is null
      and (not p_due_only or h.release_at <= now())
      and (h.claimed_at is null or h.claimed_at < now() - interval '5 minutes')
    for update of h skip locked
  )
  update public.golf_push_holds h
     set claimed_at = now(), claim_token = p_token, attempts = h.attempts + 1
    from picked
   where h.id = picked.id
  returning h.*;
$$;

ALTER FUNCTION "public"."golf_push_holds_claim_user"(uuid, uuid, text, boolean) OWNER TO "postgres";

create or replace function public.golf_push_holds_mark(
    p_token uuid,
    p_ids uuid[],
    p_outcome text
)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  if p_outcome not in ('summarized', 'sent_alone', 'read_in_app', 'expired', 'failed', 'cancelled', 'no_device') then
    raise exception 'unknown outcome %', p_outcome using errcode = '22023';
  end if;
  update public.golf_push_holds
     set released_at = now(), outcome = p_outcome
   where claim_token = p_token and id = any(p_ids) and released_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

ALTER FUNCTION "public"."golf_push_holds_mark"(uuid, uuid[], text) OWNER TO "postgres";

create or replace function public.golf_push_holds_unclaim(p_token uuid, p_ids uuid[])
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  update public.golf_push_holds
     set claimed_at = null, claim_token = null
   where claim_token = p_token and id = any(p_ids) and released_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

ALTER FUNCTION "public"."golf_push_holds_unclaim"(uuid, uuid[]) OWNER TO "postgres";

create or replace function public.golf_push_holds_reconcile(
    p_now timestamptz default now(),
    p_full boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  r          record;
  v_until    timestamptz;
  v_n        integer;
  v_moved    integer := 0;
  v_expired  integer := 0;
  v_overdue  integer := 0;
  v_checked  integer := 0;
  v_teams    uuid[];
begin
  update public.golf_push_holds
     set released_at = p_now, outcome = 'expired'
   where released_at is null and expires_at is not null and expires_at <= p_now
     and (claimed_at is null or claimed_at < p_now - interval '5 minutes');
  get diagnostics v_expired = row_count;

  select coalesce(array_agg(d.team_id), '{}'::uuid[]) into v_teams
  from public.golf_class_hold_dirty d
  where d.marked_at >= p_now - interval '3 minutes';

  for r in
    select distinct h.user_id
    from public.golf_push_holds h
    where h.released_at is null and h.reason = 'class' and h.release_at > p_now
  loop
    if not p_full then
      continue when not (
        public.golf_class_player_team(
          (select gp.id from public.golf_players gp where gp.user_id = r.user_id limit 1)
        ) = any(v_teams));
    end if;
    v_checked := v_checked + 1;
    v_until := public.golf_class_hold_until(r.user_id, p_now);
    update public.golf_push_holds h
       set release_at = greatest(coalesce(v_until, p_now), h.held_at + interval '1 second')
     where h.user_id = r.user_id and h.reason = 'class' and h.released_at is null
       and h.release_at > coalesce(v_until, p_now);              -- earlier only, never later
    get diagnostics v_n = row_count;
    v_moved := v_moved + v_n;
  end loop;

  select count(*) into v_overdue from public.golf_push_holds
  where released_at is null and release_at < p_now - interval '10 minutes';

  return jsonb_build_object('moved', v_moved, 'expired', v_expired, 'overdue', v_overdue,
                            'checked', v_checked, 'full', p_full);
end $$;

ALTER FUNCTION "public"."golf_push_holds_reconcile"(timestamptz, boolean) OWNER TO "postgres";

create or replace function public.golf_push_holds_cleanup(p_keep interval default interval '14 days')
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  delete from public.golf_push_holds
  where released_at is not null and released_at < now() - greatest(p_keep, interval '1 day');
  get diagnostics v_n = row_count;
  delete from public.golf_class_hold_dirty where marked_at < now() - interval '1 day';
  return v_n;
end $$;

ALTER FUNCTION "public"."golf_push_holds_cleanup"(interval) OWNER TO "postgres";

create or replace function public.golf_push_holds_release_mine()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.golf_push_holds h
     set release_at = greatest(now(), h.held_at + interval '1 second')
   where h.user_id = auth.uid() and h.reason = 'class' and h.released_at is null
     and h.release_at > now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

ALTER FUNCTION "public"."golf_push_holds_release_mine"() OWNER TO "postgres";

create or replace function public.golf_messages_notify_anyway_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if tg_op = 'INSERT' then
    if new.notify_anyway and not (
      auth.uid() is not null
      and new.sender_id = auth.uid()
      and exists (
        select 1 from public.golf_conversations c
        where c.id = new.conversation_id
          and c.team_id is not null
          and public.is_golf_team_coach(c.team_id)
      )
    ) then
      new.notify_anyway := false;
    end if;
    -- The delivery stamp is the fan-out's alone, and means nothing without the flag.
    if new.notify_anyway_pushed_at is not null and not (v_service and new.notify_anyway) then
      new.notify_anyway_pushed_at := null;
    end if;
  else
    new.notify_anyway := old.notify_anyway;
    if old.notify_anyway_pushed_at is not null          -- set once
       or not old.notify_anyway                         -- only a flagged message gets a stamp
       or not v_service then                            -- only the service role stamps
      new.notify_anyway_pushed_at := old.notify_anyway_pushed_at;
    end if;
  end if;
  return new;
end $$;

ALTER FUNCTION "public"."golf_messages_notify_anyway_guard"() OWNER TO "postgres";
CREATE OR REPLACE FUNCTION "public"."golf_forget_read_marks"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  DELETE FROM public.golf_conversation_read_marks r
  WHERE r.conversation_id = OLD.conversation_id
    AND r.user_id = OLD.user_id;
  RETURN OLD;
END;
$$;

ALTER FUNCTION "public"."golf_forget_read_marks"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") RETURNS TABLE("user_id" "uuid", "seen_at" timestamp with time zone, "exact" boolean)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT ON (r.user_id)
    r.user_id, r.read_at AS seen_at, NOT r.is_baseline AS exact
  FROM public.golf_messages m
  JOIN public.golf_conversation_read_marks r
    ON r.conversation_id = m.conversation_id
   AND r.read_at >= m.created_at
  WHERE m.id = p_message_id
    AND r.user_id <> m.sender_id
    AND m.created_at >= now() - interval '30 days'
  ORDER BY r.user_id, r.read_at;
$$;

ALTER FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_message_seen_times"("p_message_id" "uuid") IS 'When each member first saw this message (the first read mark at or after its created_at), for messages up to 30 days old. Invoker rights: golf_conversation_read_marks RLS decides whose rows return. exact = false: seen before the log began, time unknown. Clubhouse Seen by (P-1).';

CREATE OR REPLACE FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    p_user_id = (SELECT auth.uid())
    OR (
      EXISTS (
        SELECT 1 FROM public.golf_conversation_participants me
        WHERE me.conversation_id = p_conversation_id
          AND me.user_id = (SELECT auth.uid())
      )
      AND (
        (SELECT count(*) FROM public.golf_conversation_participants p
          WHERE p.conversation_id = p_conversation_id) = 2
        OR EXISTS (
          SELECT 1
          FROM public.golf_conversations c
          JOIN public.golf_team_coach_staff s ON s.team_id = c.team_id
          JOIN public.golf_coaches gc ON gc.id = s.coach_id
          WHERE c.id = p_conversation_id
            AND c.team_id IS NOT NULL
            AND gc.user_id = (SELECT auth.uid())
        )
      )
    );
$$;

ALTER FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_read_marks_visible"("p_conversation_id" "uuid", "p_user_id" "uuid") IS 'May the CALLER read p_user_id''s read marks in this conversation? Own marks; the other person''s in a two-person thread; everyone''s in a team conversation the caller belongs to and coaches. Reads auth.uid() itself, so it answers only for the caller. Policy helper for golf_conversation_read_marks.';

CREATE OR REPLACE FUNCTION "public"."golf_record_read_mark"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  -- A member can write any last_read_at on their own row (golf_participants_update is own-row only), so a forged
  -- future time is clamped to the database clock before it is stored or compared (changelog P-01).
  v_at timestamptz := LEAST(NEW.last_read_at, now());
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.golf_messages m
    WHERE m.conversation_id = NEW.conversation_id
      AND m.sender_id <> NEW.user_id
      AND NOT COALESCE(m.is_deleted, false)
      AND m.created_at <= v_at
      AND (OLD.last_read_at IS NULL OR m.created_at > OLD.last_read_at)
  ) THEN
    INSERT INTO public.golf_conversation_read_marks (conversation_id, user_id, read_at)
    VALUES (NEW.conversation_id, NEW.user_id, v_at);
  END IF;

  -- Retention, kept small and index-backed: only this person's marks here.
  DELETE FROM public.golf_conversation_read_marks r
  WHERE r.conversation_id = NEW.conversation_id
    AND r.user_id = NEW.user_id
    AND r.read_at < now() - interval '120 days';

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_record_read_mark"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."golf_events_change_mark"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_prev       jsonb;
  v_prior      jsonb;
  v_base       jsonb;
  v_old        jsonb;
  v_new        jsonb;
  v_sib        jsonb;
  v_names      jsonb;
  v_fields     text[];
  v_uid        uuid := auth.uid();
  v_coach      uuid;
  v_name       text;
  v_id         uuid;
  v_root       uuid;
  v_first      text;
  v_open       boolean;
  v_quiet      boolean;
  v_now        text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_cutoff     text := to_char((now() - interval '30 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_sib_cutoff text := to_char((now() - interval '10 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF NEW.metadata IS NULL THEN
    NEW.metadata := '{}'::jsonb;
  END IF;
  -- Marks live only in an object; any other shape is left exactly as written.
  IF jsonb_typeof(NEW.metadata) <> 'object' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.metadata := NEW.metadata - 'change';
    RETURN NEW;
  END IF;

  -- A delivery writer records that players were told; it is not a change.
  IF current_setting('helm.change_mark_writer', true) = 'on' THEN
    RETURN NEW;
  END IF;

  -- The stored mark wins over anything a client sent under "change".
  v_prev := CASE WHEN jsonb_typeof(OLD.metadata) = 'object' THEN OLD.metadata -> 'change' END;
  IF jsonb_typeof(v_prev) IS DISTINCT FROM 'object' THEN
    v_prev := NULL;
  END IF;
  NEW.metadata := NEW.metadata - 'change';
  IF v_prev IS NOT NULL THEN
    NEW.metadata := NEW.metadata || jsonb_build_object('change', v_prev);
  END IF;

  IF NEW.event_type = 'class' OR OLD.event_type = 'class' THEN
    RETURN NEW;
  END IF;

  v_quiet := pg_trigger_depth() > 1 OR COALESCE(current_setting('helm.tournament_write', true), '') = 'rounds';

  v_old := jsonb_build_object(
    'start_time', to_char(OLD.start_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end_time',   to_char(OLD.end_time   AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'all_day',    COALESCE(OLD.all_day, false),
    'location',   NULLIF(btrim(COALESCE(OLD.location, '')), ''),
    'title',      OLD.title,
    'event_type', OLD.event_type,
    'cancelled',  COALESCE(OLD.status, '') = 'cancelled'
  );
  v_new := jsonb_build_object(
    'start_time', to_char(NEW.start_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end_time',   to_char(NEW.end_time   AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'all_day',    COALESCE(NEW.all_day, false),
    'location',   NULLIF(btrim(COALESCE(NEW.location, '')), ''),
    'title',      NEW.title,
    'event_type', NEW.event_type,
    'cancelled',  COALESCE(NEW.status, '') = 'cancelled'
  );
  -- A quiet key's baseline follows the new value.
  IF v_quiet THEN
    v_old := v_old || jsonb_build_object('title', NEW.title, 'event_type', NEW.event_type);
  END IF;

  v_open := v_prev IS NOT NULL
        AND (v_prev ->> 'v') = '1'
        AND (v_prev ->> 'settled_at') IS NULL
        AND (v_prev ->> 'first_at') > v_cutoff;

  v_prior := CASE WHEN v_prev IS NOT NULL AND (v_prev ->> 'v') = '1' THEN v_prev - 'prior' END;

  IF v_old = v_new THEN
    -- Nothing tracked changed (a notes, reply or course_id edit): the mark is left as it is, except that a quiet write
    -- rebases an open session's baseline so a title or type it already moved cannot read as a change later.
    IF v_quiet AND v_open THEN
      v_base := (v_prev -> 'from') || jsonb_build_object('title', NEW.title, 'event_type', NEW.event_type);
      IF v_base IS DISTINCT FROM (v_prev -> 'from') THEN
        SELECT array_agg(t.k ORDER BY t.k) INTO v_fields
        FROM jsonb_object_keys(v_new) AS t(k)
        WHERE (v_base -> t.k) IS DISTINCT FROM (v_new -> t.k);
        IF v_fields IS NULL THEN
          NEW.metadata := NEW.metadata - 'change';
          IF v_prev -> 'prior' IS NOT NULL THEN
            NEW.metadata := NEW.metadata || jsonb_build_object('change', v_prev -> 'prior');
          END IF;
        ELSE
          NEW.metadata := NEW.metadata || jsonb_build_object('change', v_prev || jsonb_build_object('from', v_base, 'fields', to_jsonb(v_fields)));
        END IF;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  NEW.updated_at := now();

  IF v_uid IS NOT NULL THEN
    SELECT c.id, NULLIF(btrim(c.full_name), '') INTO v_coach, v_name
    FROM public.golf_coaches c
    WHERE c.user_id = v_uid
    ORDER BY c.created_at
    LIMIT 1;
  END IF;

  IF v_open THEN
    -- Open session: keep its baseline, id, first edit, names and prior.
    v_base  := v_prev -> 'from';
    v_id    := (v_prev ->> 'id')::uuid;
    v_first := v_prev ->> 'first_at';
    v_names := COALESCE(v_prev -> 'by_names', '[]'::jsonb);
    v_prior := v_prev -> 'prior';
  ELSE
    -- New session from what invitees last saw.
    v_base  := v_old;
    v_first := v_now;
    v_names := '[]'::jsonb;
    -- A series occurrence joins the session a sibling's edit by the same coach opened in the last 10 minutes.
    IF NEW.parent_event_id IS NOT NULL OR NEW.recurrence_rule IS NOT NULL THEN
      v_root := COALESCE(NEW.parent_event_id, NEW.id);
      SELECT e.metadata -> 'change' INTO v_sib
      FROM public.golf_events e
      WHERE e.id <> NEW.id
        AND e.team_id = NEW.team_id
        AND (e.parent_event_id = v_root OR e.id = v_root)
        AND jsonb_typeof(e.metadata) = 'object'
        AND (e.metadata -> 'change' ->> 'at') > v_sib_cutoff
        AND (e.metadata -> 'change' ->> 'settled_at') IS NULL
        AND (e.metadata -> 'change' ->> 'v') = '1'
        AND (e.metadata -> 'change' ->> 'by') IS NOT DISTINCT FROM v_coach::text
      ORDER BY e.metadata -> 'change' ->> 'at' DESC
      LIMIT 1;
      IF v_sib IS NOT NULL THEN
        v_id    := (v_sib ->> 'id')::uuid;
        v_first := v_sib ->> 'first_at';
      END IF;
    END IF;
    v_id := COALESCE(v_id, gen_random_uuid());
  END IF;

  IF v_quiet THEN
    v_base := v_base || jsonb_build_object('title', NEW.title, 'event_type', NEW.event_type);
  END IF;

  SELECT array_agg(t.k ORDER BY t.k) INTO v_fields
  FROM jsonb_object_keys(v_new) AS t(k)
  WHERE (v_base -> t.k) IS DISTINCT FROM (v_new -> t.k);

  IF v_fields IS NULL THEN
    -- Back where invitees last saw it: no mark.
    NEW.metadata := NEW.metadata - 'change';
    IF v_prior IS NOT NULL THEN
      NEW.metadata := NEW.metadata || jsonb_build_object('change', v_prior);
    END IF;
    RETURN NEW;
  END IF;

  IF v_name IS NOT NULL AND NOT (v_names @> jsonb_build_array(v_name)) THEN
    v_names := v_names || jsonb_build_array(v_name);
    IF jsonb_array_length(v_names) > 3 THEN
      v_names := v_names - 0;
    END IF;
  END IF;

  NEW.metadata := NEW.metadata || jsonb_build_object(
    'change',
    jsonb_build_object(
      'v',        1,
      'id',       v_id,
      'first_at', v_first,
      'at',       v_now,
      'by',       v_coach,
      'by_names', v_names,
      'from',     v_base,
      'fields',   to_jsonb(v_fields)
    ) || CASE WHEN v_prior IS NOT NULL THEN jsonb_build_object('prior', v_prior) ELSE '{}'::jsonb END
  );
  RETURN NEW;
END;
$fn$;

ALTER FUNCTION "public"."golf_events_change_mark"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_events_change_mark"() IS 'P-14 change marks: owns golf_events.metadata.change (what changed, from what, by whom, when). See build-plans/P-14-change-marks.md.';

CREATE OR REPLACE FUNCTION "public"."golf_coachhelm_adjust_budget"("p_coach_id" "uuid", "p_date" "date", "p_delta" numeric, "p_task" "text", "p_task_usd" numeric, "p_budget_if_new" numeric DEFAULT NULL::numeric) RETURNS boolean
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    update public.golf_coachhelm_llm_budget as b
    set
        spent_usd = greatest(0, b.spent_usd + p_delta),
        task_class_usage = jsonb_set(
            b.task_class_usage,
            array[p_task],
            to_jsonb(coalesce((b.task_class_usage ->> p_task)::numeric, 0) + p_task_usd),
            true
        ),
        updated_at = now()
    where b.coach_id = p_coach_id and b.date = p_date;

    if found then
        return true;
    end if;

    -- No row for the day and nothing to seed it with: the caller resolves the budget and calls again.
    if p_budget_if_new is null then
        return false;
    end if;

    insert into public.golf_coachhelm_llm_budget as b (coach_id, date, spent_usd, budget_usd, task_class_usage)
    values (p_coach_id, p_date, greatest(0, p_delta), p_budget_if_new, jsonb_build_object(p_task, p_task_usd))
    on conflict (coach_id, date) do update
    set
        spent_usd = greatest(0, b.spent_usd + p_delta),
        task_class_usage = jsonb_set(
            b.task_class_usage,
            array[p_task],
            to_jsonb(coalesce((b.task_class_usage ->> p_task)::numeric, 0) + p_task_usd),
            true
        ),
        updated_at = now();
    return true;
end;
$$;

ALTER FUNCTION "public"."golf_coachhelm_adjust_budget"("p_coach_id" "uuid", "p_date" "date", "p_delta" numeric, "p_task" "text", "p_task_usd" numeric, "p_budget_if_new" numeric) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_coachhelm_reserve_budget"("p_coach_id" "uuid", "p_date" "date", "p_estimate" numeric, "p_budget_if_new" numeric DEFAULT NULL::numeric) RETURNS TABLE("outcome" "text", "spent" numeric, "budget" numeric)
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
    v_spent numeric;
    v_budget numeric;
begin
    if p_estimate is null or p_estimate < 0 then
        raise exception 'golf_coachhelm_reserve_budget: estimate must be zero or more'
            using errcode = '22023';
    end if;

    -- The first claim of a day seeds its row, when the caller says what budget to seed it with. A concurrent
    -- first claim loses this insert and goes on to the update below.
    if p_budget_if_new is not null then
        insert into public.golf_coachhelm_llm_budget (coach_id, date, spent_usd, budget_usd)
        values (p_coach_id, p_date, 0, p_budget_if_new)
        on conflict (coach_id, date) do nothing;
    end if;

    update public.golf_coachhelm_llm_budget as b
    set
        spent_usd = b.spent_usd + p_estimate,
        updated_at = now()
    where
        b.coach_id = p_coach_id
        and b.date = p_date
        and b.budget_usd > 0
        and b.spent_usd + p_estimate <= b.budget_usd
    returning b.spent_usd, b.budget_usd into v_spent, v_budget;

    if found then
        return query select 'claimed'::text, v_spent, v_budget;
        return;
    end if;

    select b.spent_usd, b.budget_usd
    into v_spent, v_budget
    from public.golf_coachhelm_llm_budget as b
    where b.coach_id = p_coach_id and b.date = p_date;

    if not found then
        return query select 'missing'::text, 0::numeric, 0::numeric;
        return;
    end if;

    return query select 'exhausted'::text, v_spent, v_budget;
end;
$$;

ALTER FUNCTION "public"."golf_coachhelm_reserve_budget"("p_coach_id" "uuid", "p_date" "date", "p_estimate" numeric, "p_budget_if_new" numeric) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_change_marks_capability"()
RETURNS TABLE (marks boolean, pushes boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
  SELECT
    EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger t
      WHERE t.tgrelid = 'public.golf_events'::regclass
        AND t.tgname = 'golf_events_change_mark'
        AND NOT t.tgisinternal
        AND t.tgenabled <> 'D'
    ),
    pg_catalog.to_regclass('public.golf_event_change_outbox') IS NOT NULL;
$fn$;

ALTER FUNCTION "public"."golf_change_marks_capability"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_change_marks_capability"() IS 'P-14: whether the change-mark trigger is installed (marks) and an outbox sender exists (pushes). Service role only.';

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

CREATE OR REPLACE FUNCTION "public"."golf_tournament_create"(p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  v_team uuid := nullif(p_payload->>'team_id', '')::uuid;
  v_coach uuid;
  v_tz text;
  v_team_name text;
  v_id uuid;
  v_rounds jsonb := coalesce(p_payload->'rounds', '[]'::jsonb);
  v_n integer;
  v_from uuid := nullif(p_payload->>'from_event_id', '')::uuid;
  v_round jsonb;
  v_i integer := 0;
  v_event uuid;
  v_date date;
  v_tee timestamptz;
  v_name text := btrim(coalesce(p_payload->>'name', ''));
BEGIN
  IF v_team IS NULL OR NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  SELECT c.id INTO v_coach
  FROM public.golf_team_coach_staff s
  JOIN public.golf_coaches c ON c.id = s.coach_id
  WHERE s.team_id = v_team AND c.user_id = (SELECT auth.uid())
  LIMIT 1;
  IF v_coach IS NULL THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  v_n := CASE WHEN jsonb_typeof(v_rounds) = 'array' THEN jsonb_array_length(v_rounds) ELSE 0 END;
  IF v_n < 1 OR v_n > 6 OR v_name = '' THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'a name and one to six rounds are required';
  END IF;
  SELECT t.name INTO v_team_name FROM public.golf_teams t WHERE t.id = v_team;
  v_tz := public.golf_team_timezone(v_team);

  INSERT INTO public.golf_tournaments (
    team_id, name, start_date, end_date, course_id, format, players_per_team,
    counting, holes_per_round, rounds_count, event_kind, tiebreak, field_size,
    line_kind, line_value, substitutions, lock_minutes, results_url, host,
    created_by)
  VALUES (
    v_team, v_name,
    (p_payload->>'start_date')::date, (p_payload->>'end_date')::date,
    nullif(p_payload->>'course_id', '')::uuid,
    coalesce(p_payload->>'format', '5c4'),
    coalesce((p_payload->>'players_per_team')::smallint, 5),
    coalesce((p_payload->>'counting')::smallint, 4),
    coalesce((p_payload->>'holes_per_round')::smallint, 18),
    v_n,
    coalesce(p_payload->>'event_kind', 'regular'),
    coalesce(p_payload->>'tiebreak', 'ties_stand'),
    (p_payload->>'field_size')::smallint,
    nullif(p_payload->>'line_kind', ''),
    (p_payload->>'line_value')::smallint,
    coalesce((p_payload->>'substitutions')::boolean, true),
    coalesce((p_payload->>'lock_minutes')::smallint, 10),
    nullif(p_payload->>'results_url', ''),
    nullif(p_payload->>'host', ''),
    (SELECT auth.uid()))
  RETURNING id INTO v_id;

  FOR v_round IN SELECT value FROM jsonb_array_elements(v_rounds) LOOP
    v_i := v_i + 1;
    v_date := (v_round->>'date')::date;
    v_tee := nullif(v_round->>'first_tee_at', '')::timestamptz;
    IF v_i = 1 AND v_from IS NOT NULL THEN
      -- Adopt a calendar event of this team as round 1; never one that is
      -- already a tournament round.
      IF NOT EXISTS (
        SELECT 1 FROM public.golf_events e WHERE e.id = v_from AND e.team_id = v_team) THEN
        RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001', DETAIL = 'from_event_id is not an event of this team';
      END IF;
      IF EXISTS (SELECT 1 FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_from) THEN
        RAISE EXCEPTION 'event_taken' USING ERRCODE = 'P0001';
      END IF;
      v_event := v_from;
    ELSE
      INSERT INTO public.golf_events (
        team_id, title, event_type, start_time, all_day, course_id, created_by)
      VALUES (
        v_team,
        v_name || ' · R' || v_i,
        'tournament',
        coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York')),
        v_tee IS NULL,
        coalesce(nullif(v_round->>'course_id', '')::uuid, nullif(p_payload->>'course_id', '')::uuid),
        v_coach)
      RETURNING id INTO v_event;
    END IF;
    INSERT INTO public.golf_tournament_rounds (
      round_event_id, tournament_id, team_id, round_number, course_id, tee_id,
      start_type, first_tee_at, event_adopted)
    VALUES (
      v_event, v_id, v_team, v_i,
      coalesce(nullif(v_round->>'course_id', '')::uuid, nullif(p_payload->>'course_id', '')::uuid),
      nullif(v_round->>'tee_id', '')::uuid,
      coalesce(nullif(v_round->>'start_type', ''), 'tee_times'),
      v_tee,
      v_i = 1 AND v_from IS NOT NULL);
  END LOOP;

  INSERT INTO public.golf_tournament_field_teams (tournament_id, team_id, name, is_us)
  VALUES (v_id, v_team, left(coalesce(v_team_name, 'Us'), 80), true);
  INSERT INTO public.golf_tournament_field_teams (
    tournament_id, team_id, name, is_b_team, same_division, seed)
  SELECT v_id, v_team, left(btrim(f->>'name'), 80),
    coalesce((f->>'is_b_team')::boolean, false),
    coalesce((f->>'same_division')::boolean, true),
    (f->>'seed')::smallint
  FROM jsonb_array_elements(coalesce(p_payload->'field_teams', '[]'::jsonb)) f
  WHERE btrim(coalesce(f->>'name', '')) <> '';

  INSERT INTO public.golf_tournament_advice_givers (tournament_id, team_id, user_id)
  SELECT DISTINCT v_id, v_team, a::uuid
  FROM jsonb_array_elements_text(coalesce(p_payload->'advice_givers', '[]'::jsonb)) a;

  RETURN v_id;
END $function$;


ALTER FUNCTION "public"."golf_tournament_create"("p_payload" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_delete"("p_id" "uuid", "p_unlink" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_team uuid;
  v_owned uuid[];
BEGIN
  SELECT t.team_id INTO v_team FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF NOT coalesce(p_unlink, false) AND EXISTS (
    SELECT 1 FROM public.golf_tournament_player_rounds pr
    JOIN public.golf_tournament_rounds r ON r.round_event_id = pr.round_event_id
    WHERE r.tournament_id = p_id AND pr.round_id IS NOT NULL) THEN
    RAISE EXCEPTION 'rounds_linked' USING ERRCODE = 'P0001';
  END IF;
  SELECT coalesce(array_agg(r.round_event_id), '{}') INTO v_owned
  FROM public.golf_tournament_rounds r
  WHERE r.tournament_id = p_id AND NOT r.event_adopted;
  DELETE FROM public.golf_tournaments t WHERE t.id = p_id;
  DELETE FROM public.golf_events e
  WHERE e.id = ANY (v_owned) AND e.team_id = v_team AND e.event_type = 'tournament';
END $$;


ALTER FUNCTION "public"."golf_tournament_delete"("p_id" "uuid", "p_unlink" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_link_candidates"("p_team_id" "uuid") RETURNS TABLE("round_id" "uuid", "player_id" "uuid", "round_date" "date", "course_id" "uuid", "course_name" "text", "total_score" integer, "holes_played" integer, "score_to_par" integer, "round_type" "text")
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_team_id IS NULL OR NOT public.is_golf_team_coach(p_team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
  SELECT r.id, r.player_id, r.round_date::date, r.course_id, r.course_name::text,
    r.total_score::integer, r.holes_played::integer, r.score_to_par::integer,
    r.round_type::text
  FROM public.golf_rounds r
  JOIN public.golf_team_members m ON m.player_id = r.player_id AND m.team_id = p_team_id
  WHERE r.status = 'completed' AND NOT r.is_test AND r.round_type = 'tournament'
    AND r.round_date >= current_date - 400
    AND NOT EXISTS (
      SELECT 1 FROM public.golf_tournament_player_rounds pr WHERE pr.round_id = r.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.golf_tournament_link_dismissals d
      WHERE d.team_id = p_team_id AND d.round_id = r.id)
  ORDER BY r.round_date DESC, r.id
  LIMIT 500;
END $$;


ALTER FUNCTION "public"."golf_tournament_link_candidates"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_lock_lineup"("p_id" "uuid") RETURNS timestamp with time zone
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
  v_at timestamptz := now();
BEGIN
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF v_t.lineup_locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'locked' USING ERRCODE = 'P0001';
  END IF;
  IF v_t.format <> 'individual' AND NOT EXISTS (
    SELECT 1 FROM public.golf_tournament_entries en
    WHERE en.tournament_id = p_id AND en.role = 'lineup') THEN
    RAISE EXCEPTION 'lineup_empty' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.golf_tournament_round_lineups (round_event_id, team_id, player_id, role, slot)
  SELECT r.round_event_id, v_t.team_id, en.player_id, en.role, en.slot
  FROM public.golf_tournament_rounds r
  CROSS JOIN public.golf_tournament_entries en
  WHERE r.tournament_id = p_id AND en.tournament_id = p_id
  ON CONFLICT (round_event_id, player_id) DO NOTHING;
  UPDATE public.golf_tournaments t SET lineup_locked_at = v_at WHERE t.id = p_id;
  RETURN v_at;
END $$;


ALTER FUNCTION "public"."golf_tournament_lock_lineup"("p_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_mark"(
    p_id uuid, p_state text, p_reason text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF p_state = 'official' THEN
    -- Every round that counts is final: a cancelled round (this state, or a
    -- round day cancelled on the calendar) does not count; one final at least.
    IF EXISTS (
      SELECT 1 FROM public.golf_tournament_rounds r
      JOIN public.golf_events e ON e.id = r.round_event_id
      WHERE r.tournament_id = p_id
        AND r.status NOT IN ('final', 'cancelled')
        AND e.status IS DISTINCT FROM 'cancelled')
    OR NOT EXISTS (
      SELECT 1 FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.status = 'final') THEN
      RAISE EXCEPTION 'not_final' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.golf_tournaments t SET official_at = now() WHERE t.id = p_id;
    INSERT INTO public.golf_tournament_result_marks (
      tournament_id, team_id, state, reason, snapshot, created_by)
    SELECT p_id, v_t.team_id, 'official', nullif(btrim(coalesce(p_reason, '')), ''),
      coalesce(jsonb_agg(jsonb_build_object(
        'round_event_id', pr.round_event_id, 'player_id', pr.player_id,
        'round_id', pr.round_id, 'entered_total', pr.entered_total,
        'status', pr.status) ORDER BY pr.round_event_id, pr.player_id), '[]'::jsonb),
      (SELECT auth.uid())
    FROM public.golf_tournament_player_rounds pr
    JOIN public.golf_tournament_rounds r ON r.round_event_id = pr.round_event_id
    WHERE r.tournament_id = p_id;
  ELSIF p_state = 'reopened' THEN
    IF btrim(coalesce(p_reason, '')) = '' THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.golf_tournaments t SET official_at = NULL WHERE t.id = p_id;
    INSERT INTO public.golf_tournament_result_marks (
      tournament_id, team_id, state, reason, created_by)
    VALUES (p_id, v_t.team_id, 'reopened', left(btrim(p_reason), 280), (SELECT auth.uid()));
  ELSE
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001';
  END IF;
END $$;


ALTER FUNCTION "public"."golf_tournament_mark"("p_id" "uuid", "p_state" "text", "p_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_publish"(
    p_id uuid, p_at timestamptz default null
)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
DECLARE
  v_team uuid;
  v_at timestamptz := greatest(coalesce(p_at, now()), now());
  v_entries jsonb;
BEGIN
  SELECT t.team_id INTO v_team FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('player_id', en.player_id, 'role', en.role, 'slot', en.slot) ORDER BY en.player_id)
  INTO v_entries
  FROM public.golf_tournament_entries en WHERE en.tournament_id = p_id;
  IF v_entries IS NULL THEN
    RAISE EXCEPTION 'lineup_empty' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.golf_tournaments t
  SET lineup_published_at = v_at, lineup_published_entries = v_entries
  WHERE t.id = p_id;
  RETURN v_at;
END $$;


ALTER FUNCTION "public"."golf_tournament_publish"("p_id" "uuid", "p_at" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_round_is_final"("p_round_event_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_tournament_rounds r
    WHERE r.round_event_id = p_round_event_id AND r.status = 'final'
  );
$$;


ALTER FUNCTION "public"."golf_tournament_round_is_final"("p_round_event_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_set_entries"("p_id" "uuid", "p_entries" "jsonb", "p_version" integer DEFAULT NULL::integer) RETURNS integer
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
  v_lineup integer;
BEGIN
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF p_version IS NOT NULL AND v_t.version <> p_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001';
  END IF;
  IF v_t.lineup_locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'locked' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(coalesce(p_entries, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001';
  END IF;
  SELECT count(*) INTO v_lineup
  FROM jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) e
  WHERE e->>'role' = 'lineup';
  IF v_lineup > v_t.players_per_team THEN
    RAISE EXCEPTION 'too_many' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.golf_tournament_entries en WHERE en.tournament_id = p_id;
  INSERT INTO public.golf_tournament_entries (tournament_id, team_id, player_id, role, slot)
  SELECT p_id, v_t.team_id, (e->>'player_id')::uuid, e->>'role',
    CASE WHEN e->>'role' = 'lineup' THEN (e->>'slot')::smallint END
  FROM jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) e;

  INSERT INTO public.golf_tournament_entry_notes (tournament_id, team_id, player_id, reasoning)
  SELECT p_id, v_t.team_id, (e->>'player_id')::uuid, left(e->>'reasoning', 500)
  FROM jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) e
  WHERE e ? 'reasoning'
  ON CONFLICT (tournament_id, player_id) DO UPDATE SET reasoning = excluded.reasoning;

  -- Touch the tournament so its version moves with the lineup.
  UPDATE public.golf_tournaments t SET updated_at = now() WHERE t.id = p_id;
  RETURN (SELECT t.version FROM public.golf_tournaments t WHERE t.id = p_id);
END $$;


ALTER FUNCTION "public"."golf_tournament_set_entries"("p_id" "uuid", "p_entries" "jsonb", "p_version" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_set_round_status"(
    p_round_event_id uuid, p_status text, p_reason text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
DECLARE
  v_round public.golf_tournament_rounds%ROWTYPE;
  v_t public.golf_tournaments%ROWTYPE;
  v_from text;
  v_ok boolean;
BEGIN
  SELECT * INTO v_round FROM public.golf_tournament_rounds r WHERE r.round_event_id = p_round_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = v_round.tournament_id;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  v_from := v_round.status;
  v_ok := CASE
    WHEN v_from = 'upcoming' THEN p_status IN ('live', 'final', 'cancelled')
    WHEN v_from = 'live' THEN p_status IN ('suspended_weather', 'suspended_other', 'final', 'cancelled')
    WHEN v_from IN ('suspended_weather', 'suspended_other') THEN p_status IN ('live', 'final', 'cancelled')
    WHEN v_from IN ('final', 'cancelled') THEN p_status = 'live'
    ELSE false
  END;
  IF NOT coalesce(v_ok, false) THEN
    RAISE EXCEPTION 'bad_transition' USING ERRCODE = 'P0001',
      DETAIL = format('%s -> %s', v_from, p_status);
  END IF;
  IF (v_from IN ('final', 'cancelled') OR p_status = 'cancelled')
     AND btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = 'P0001';
  END IF;
  IF v_from = 'upcoming' AND p_status IN ('live', 'final') AND EXISTS (
    SELECT 1 FROM public.golf_tournament_rounds r
    WHERE r.tournament_id = v_round.tournament_id
      AND r.round_number < v_round.round_number AND r.status = 'upcoming') THEN
    RAISE EXCEPTION 'round_order' USING ERRCODE = 'P0001';
  END IF;
  IF v_from = 'upcoming' AND p_status IN ('live', 'final') AND v_t.lineup_locked_at IS NULL THEN
    PERFORM public.golf_tournament_lock_lineup(v_t.id);
  END IF;

  UPDATE public.golf_tournament_rounds r
  SET status = p_status, status_changed_at = now()
  WHERE r.round_event_id = p_round_event_id;

  IF p_status IN ('final', 'cancelled') THEN
    INSERT INTO public.golf_tournament_result_marks (
      tournament_id, team_id, round_event_id, state, reason, snapshot, created_by)
    SELECT v_t.id, v_t.team_id, p_round_event_id, p_status, left(nullif(btrim(coalesce(p_reason, '')), ''), 280),
      coalesce(jsonb_agg(jsonb_build_object(
        'player_id', pr.player_id, 'round_id', pr.round_id,
        'entered_total', pr.entered_total, 'status', pr.status)
        ORDER BY pr.player_id), '[]'::jsonb),
      (SELECT auth.uid())
    FROM public.golf_tournament_player_rounds pr
    WHERE pr.round_event_id = p_round_event_id;
  ELSIF v_from IN ('final', 'cancelled') THEN
    INSERT INTO public.golf_tournament_result_marks (
      tournament_id, team_id, round_event_id, state, reason, created_by)
    VALUES (v_t.id, v_t.team_id, p_round_event_id, 'reopened', left(btrim(p_reason), 280), (SELECT auth.uid()));
    UPDATE public.golf_tournaments t SET official_at = NULL
    WHERE t.id = v_t.id AND t.official_at IS NOT NULL;
  END IF;
END $$;


ALTER FUNCTION "public"."golf_tournament_set_round_status"("p_round_event_id" "uuid", "p_status" "text", "p_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_substitute"("p_round_event_id" "uuid", "p_out" "uuid", "p_in" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_round public.golf_tournament_rounds%ROWTYPE;
  v_t public.golf_tournaments%ROWTYPE;
  v_later record;
  v_slot smallint;
  v_role text;
BEGIN
  SELECT * INTO v_round FROM public.golf_tournament_rounds r WHERE r.round_event_id = p_round_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = v_round.tournament_id FOR UPDATE;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF NOT v_t.substitutions THEN
    RAISE EXCEPTION 'no_substitutions' USING ERRCODE = 'P0001';
  END IF;
  IF v_round.status <> 'upcoming' THEN
    RAISE EXCEPTION 'round_started' USING ERRCODE = 'P0001';
  END IF;
  IF p_out IS NULL OR p_in IS NULL OR p_out = p_in THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('helm.tournament_write', 'substitute', true);
  FOR v_later IN
    SELECT r.round_event_id FROM public.golf_tournament_rounds r
    WHERE r.tournament_id = v_round.tournament_id
      AND r.round_number >= v_round.round_number AND r.status = 'upcoming'
    ORDER BY r.round_number
  LOOP
    SELECT rl.slot INTO v_slot FROM public.golf_tournament_round_lineups rl
    WHERE rl.round_event_id = v_later.round_event_id AND rl.player_id = p_out AND rl.role = 'lineup';
    IF NOT FOUND THEN
      IF v_later.round_event_id = p_round_event_id THEN
        RAISE EXCEPTION 'not_in_lineup' USING ERRCODE = 'P0001';
      END IF;
      CONTINUE;
    END IF;
    SELECT rl.role INTO v_role FROM public.golf_tournament_round_lineups rl
    WHERE rl.round_event_id = v_later.round_event_id AND rl.player_id = p_in;
    IF v_role = 'lineup' THEN
      RAISE EXCEPTION 'already_in' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.golf_tournament_round_lineups rl
    SET role = 'alternate', slot = NULL
    WHERE rl.round_event_id = v_later.round_event_id AND rl.player_id = p_out;
    INSERT INTO public.golf_tournament_round_lineups (
      round_event_id, team_id, player_id, role, slot, substituted_for, substituted_at)
    VALUES (v_later.round_event_id, v_t.team_id, p_in, 'lineup', v_slot, p_out, now())
    ON CONFLICT (round_event_id, player_id) DO UPDATE SET
      role = 'lineup', slot = excluded.slot,
      substituted_for = excluded.substituted_for, substituted_at = excluded.substituted_at;
  END LOOP;
  PERFORM set_config('helm.tournament_write', '', true);
END $$;


ALTER FUNCTION "public"."golf_tournament_substitute"("p_round_event_id" "uuid", "p_out" "uuid", "p_in" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_update"(p_id uuid, p_payload jsonb, p_version integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path = ''
AS $function$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
  v_coach uuid;
  v_tz text;
  v_rounds jsonb := p_payload->'rounds';
  v_n integer;
  v_round jsonb;
  v_i integer := 0;
  v_event uuid;
  v_date date;
  v_tee timestamptz;
  v_course uuid;
  v_gone record;
  v_name text;
BEGIN
  SELECT * INTO v_t FROM public.golf_tournaments t WHERE t.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = 'P0001';
  END IF;
  IF p_version IS NULL OR v_t.version <> p_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001',
      DETAIL = format('version is %s, the edit was made on %s', v_t.version, p_version);
  END IF;
  v_name := CASE WHEN p_payload ? 'name' THEN btrim(p_payload->>'name') ELSE v_t.name END;
  IF coalesce(v_name, '') = '' THEN
    RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'a name is required';
  END IF;

  IF v_rounds IS NOT NULL THEN
    v_n := CASE WHEN jsonb_typeof(v_rounds) = 'array' THEN jsonb_array_length(v_rounds) ELSE 0 END;
    IF v_n < 1 OR v_n > 6 THEN
      RAISE EXCEPTION 'invalid' USING ERRCODE = 'P0001', DETAIL = 'one to six rounds are required';
    END IF;
    -- Rounds past the new count go only when nothing was played or scored.
    FOR v_gone IN
      SELECT r.round_event_id, r.status, r.event_adopted
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.round_number > v_n
    LOOP
      IF v_gone.status <> 'upcoming' OR EXISTS (
        SELECT 1 FROM public.golf_tournament_player_rounds pr
        WHERE pr.round_event_id = v_gone.round_event_id
          AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL)) THEN
        RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
      END IF;
      DELETE FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_gone.round_event_id;
      IF NOT v_gone.event_adopted THEN
        DELETE FROM public.golf_events e WHERE e.id = v_gone.round_event_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.golf_tournaments t SET
    name = v_name,
    start_date = coalesce((p_payload->>'start_date')::date, t.start_date),
    end_date = coalesce((p_payload->>'end_date')::date, t.end_date),
    course_id = CASE WHEN p_payload ? 'course_id' THEN nullif(p_payload->>'course_id', '')::uuid ELSE t.course_id END,
    format = coalesce(p_payload->>'format', t.format),
    players_per_team = coalesce((p_payload->>'players_per_team')::smallint, t.players_per_team),
    counting = coalesce((p_payload->>'counting')::smallint, t.counting),
    holes_per_round = coalesce((p_payload->>'holes_per_round')::smallint, t.holes_per_round),
    rounds_count = coalesce(v_n, t.rounds_count),
    event_kind = coalesce(p_payload->>'event_kind', t.event_kind),
    tiebreak = coalesce(p_payload->>'tiebreak', t.tiebreak),
    field_size = CASE WHEN p_payload ? 'field_size' THEN (p_payload->>'field_size')::smallint ELSE t.field_size END,
    line_kind = CASE WHEN p_payload ? 'line_kind' THEN nullif(p_payload->>'line_kind', '') ELSE t.line_kind END,
    line_value = CASE WHEN p_payload ? 'line_value' THEN (p_payload->>'line_value')::smallint ELSE t.line_value END,
    substitutions = coalesce((p_payload->>'substitutions')::boolean, t.substitutions),
    lock_minutes = coalesce((p_payload->>'lock_minutes')::smallint, t.lock_minutes),
    results_url = CASE WHEN p_payload ? 'results_url' THEN nullif(p_payload->>'results_url', '') ELSE t.results_url END,
    host = CASE WHEN p_payload ? 'host' THEN nullif(p_payload->>'host', '') ELSE t.host END
  WHERE t.id = p_id;

  IF v_rounds IS NOT NULL THEN
    -- P-5's guard (040000) locks a round event's title, place and course
    -- unless the transaction marks itself as a tournament write. 040100's
    -- sync triggers have already moved the title and course by the time the
    -- UPDATE below runs; marking the write lets it through and keeps P-14's
    -- change marks from calling it a rename. Cleared after the loop.
    PERFORM set_config('helm.tournament_write', 'rounds', true);
    v_tz := public.golf_team_timezone(v_t.team_id);
    SELECT c.id INTO v_coach
    FROM public.golf_team_coach_staff s
    JOIN public.golf_coaches c ON c.id = s.coach_id
    WHERE s.team_id = v_t.team_id AND c.user_id = (SELECT auth.uid())
    LIMIT 1;
    FOR v_round IN SELECT value FROM jsonb_array_elements(v_rounds) LOOP
      v_i := v_i + 1;
      v_date := (v_round->>'date')::date;
      v_tee := nullif(v_round->>'first_tee_at', '')::timestamptz;
      v_course := coalesce(
        nullif(v_round->>'course_id', '')::uuid,
        nullif(p_payload->>'course_id', '')::uuid,
        v_t.course_id
      );
      SELECT r.round_event_id INTO v_event
      FROM public.golf_tournament_rounds r
      WHERE r.tournament_id = p_id AND r.round_number = v_i;
      IF FOUND THEN
        UPDATE public.golf_tournament_rounds r SET
          course_id = v_course,
          tee_id = nullif(v_round->>'tee_id', '')::uuid,
          start_type = coalesce(nullif(v_round->>'start_type', ''), r.start_type),
          first_tee_at = v_tee
        WHERE r.round_event_id = v_event;
        -- end_time moves with start_time and keeps the event's own length, so a calendar-made all-day
        -- round (end = start at T00:00Z) never ends before its new noon start (golf_events_end_after_start).
        UPDATE public.golf_events e SET
          start_time = coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York')),
          end_time = CASE WHEN e.end_time IS NULL THEN NULL
                          ELSE coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York'))
                               + greatest(e.end_time - e.start_time, interval '0') END,
          all_day = v_tee IS NULL,
          course_id = v_course,
          title = CASE WHEN e.event_type = 'tournament' THEN v_name || ' · R' || v_i ELSE e.title END
        WHERE e.id = v_event;
      ELSE
        INSERT INTO public.golf_events (
          team_id, title, event_type, start_time, all_day, course_id, created_by)
        VALUES (
          v_t.team_id, v_name || ' · R' || v_i, 'tournament',
          coalesce(v_tee, (v_date + time '12:00') AT TIME ZONE coalesce(v_tz, 'America/New_York')),
          v_tee IS NULL, v_course, v_coach)
        RETURNING id INTO v_event;
        INSERT INTO public.golf_tournament_rounds (
          round_event_id, tournament_id, team_id, round_number, course_id,
          tee_id, start_type, first_tee_at)
        VALUES (
          v_event, p_id, v_t.team_id, v_i, v_course,
          nullif(v_round->>'tee_id', '')::uuid,
          coalesce(nullif(v_round->>'start_type', ''), 'tee_times'), v_tee);
      END IF;
    END LOOP;
    PERFORM set_config('helm.tournament_write', '', true);
  END IF;

  RETURN (SELECT t.version FROM public.golf_tournaments t WHERE t.id = p_id);
END $function$;


ALTER FUNCTION "public"."golf_tournament_update"("p_id" "uuid", "p_payload" "jsonb", "p_version" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_tournament_update"("p_id" "uuid", "p_payload" "jsonb", "p_version" integer) IS 'P016 Tournaments: compare-and-set edit of a tournament (P0001 stale when version moved). HELD 20261024100200.';

-- P-5 Tournaments from the calendar: HELD 20261025040000 / 20261025040100 (not applied; see supabase/migrations/HELD.md).
-- The columns, index and triggers on 4.33's golf_tournaments and golf_tournament_rounds are mirrored with 4.33's
-- tables when those are mirrored (4.33 has not mirrored them yet).

CREATE OR REPLACE FUNCTION "public"."golf_team_timezone"("p_team_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
DECLARE
  v_tz text;
BEGIN
  SELECT btrim(s.timezone) INTO v_tz FROM public.golf_team_settings s WHERE s.team_id = p_team_id LIMIT 1;
  IF v_tz IS NULL OR v_tz = '' THEN
    RETURN 'America/New_York';
  END IF;
  BEGIN
    PERFORM now() AT TIME ZONE v_tz;
  EXCEPTION WHEN invalid_parameter_value THEN
    RETURN 'America/New_York';
  END;
  RETURN v_tz;
END
$$;


ALTER FUNCTION "public"."golf_team_timezone"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_create_from_calendar"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_uid         uuid := (SELECT auth.uid());
  v_team        uuid := NULLIF(p->>'team_id', '')::uuid;
  v_request     uuid := NULLIF(p->>'request_id', '')::uuid;
  v_from        uuid := NULLIF(p->>'from_event_id', '')::uuid;
  v_name        text := btrim(COALESCE(p->>'name', ''));
  v_rounds      jsonb := p->'rounds';
  v_holes       smallint := COALESCE(NULLIF(p->>'holes_per_round', '')::smallint, 18);
  v_format      text := COALESCE(NULLIF(p->>'format', ''), '5c4');
  v_entries_fn  regprocedure := to_regprocedure('public.golf_tournament_set_entries(uuid, jsonb, integer)');
  v_has_entries boolean := jsonb_typeof(p->'entries') = 'array' AND jsonb_array_length(p->'entries') > 0;
  v_qualifier   uuid := NULLIF(p->>'qualifier_id', '')::uuid;
  v_itinerary   uuid := NULLIF(p->>'itinerary_id', '')::uuid;
  v_q_target    uuid;
  v_t_event     uuid;
  v_n           int;
  v_tz          text;
  v_coach       uuid;
  v_tid         uuid;
  v_version     int;
  v_existing    public.golf_tournaments%ROWTYPE;
  v_from_row    public.golf_events%ROWTYPE;
  v_r           jsonb;
  v_i           int;
  v_start       timestamptz;
  v_end         timestamptz;
  v_all_day     boolean;
  v_key         timestamp;
  v_prev_key    timestamp;
  v_prev_allday boolean;
  v_day         date;
  v_min_date    date;
  v_max_date    date;
  v_adopt       uuid;
  v_event       uuid;
  v_r1          uuid;
  v_course      uuid;
  v_label       text;
  v_loc         text;
  v_desc        text;
  v_rsvp        boolean;
  v_deadline    timestamptz;
  v_attendees   uuid[];
  v_ppt         smallint;
  v_count       smallint;
  v_out         jsonb := '[]'::jsonb;
BEGIN
  IF v_team IS NULL OR v_request IS NULL THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_team) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = '42501';
  END IF;

  -- 4a. Replay: the same request returns what it made the first time, and writes nothing.
  --     Invoker rights hide another team's row, so a replay of another team's id finds nothing here and loses on the
  --     unique index instead (23505).
  SELECT * INTO v_existing FROM public.golf_tournaments WHERE request_id = v_request;
  IF FOUND THEN
    IF v_existing.team_id <> v_team OR v_existing.created_by IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'request_conflict' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object(
      'tournament_id', v_existing.id,
      'version', v_existing.version,
      'replayed', true,
      'rounds', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('round_number', r.round_number, 'event_id', r.round_event_id)
                         ORDER BY r.round_number)
        FROM public.golf_tournament_rounds r
        WHERE r.tournament_id = v_existing.id), '[]'::jsonb));
  END IF;

  -- 4b. Shape.
  IF char_length(v_name) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'bad_name' USING ERRCODE = 'P0001';
  END IF;
  IF v_rounds IS NULL OR jsonb_typeof(v_rounds) <> 'array' THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
  END IF;
  v_n := jsonb_array_length(v_rounds);
  IF v_n < 1 OR v_n > 6 THEN
    RAISE EXCEPTION 'round_count' USING ERRCODE = 'P0001';
  END IF;
  -- Entries go through 4.33's own function (100200). Until it exists the create refuses them instead of dropping them.
  IF v_has_entries AND v_entries_fn IS NULL THEN
    RAISE EXCEPTION 'entries_unavailable' USING ERRCODE = 'P0001';
  END IF;

  v_tz := public.golf_team_timezone(v_team);

  -- Counting: the named formats fix players and counting; custom and the match formats take them from p.
  v_ppt := CASE v_format WHEN '5c4' THEN 5 WHEN '6c5' THEN 6 WHEN '6c4' THEN 6
           ELSE COALESCE(NULLIF(p->>'players_per_team', '')::smallint, 5) END;
  v_count := CASE v_format WHEN '5c4' THEN 4 WHEN '6c5' THEN 5 WHEN '6c4' THEN 4
             ELSE COALESCE(NULLIF(p->>'counting', '')::smallint, LEAST(4, v_ppt)::smallint) END;

  -- 4c. The event to adopt as R1.
  IF v_from IS NOT NULL THEN
    SELECT * INTO v_from_row FROM public.golf_events WHERE id = v_from FOR UPDATE;
    IF NOT FOUND OR v_from_row.team_id <> v_team THEN
      RAISE EXCEPTION 'event_not_found' USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(v_from_row.recurring, false) OR v_from_row.recurrence_rule IS NOT NULL
       OR v_from_row.parent_event_id IS NOT NULL THEN
      RAISE EXCEPTION 'event_is_series' USING ERRCODE = 'P0001';
    END IF;
    IF v_from_row.status = 'cancelled' THEN
      RAISE EXCEPTION 'event_cancelled' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_from) THEN
      RAISE EXCEPTION 'already_tracked' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 4d. Validate every round before writing anything: order, dates, events to adopt.
  FOR v_r, v_i IN
    SELECT e.value, e.ord::int FROM jsonb_array_elements(v_rounds) WITH ORDINALITY AS e(value, ord) ORDER BY e.ord
  LOOP
    v_start   := NULLIF(v_r->>'start_at', '')::timestamptz;
    v_all_day := COALESCE((v_r->>'all_day')::boolean, false);
    IF v_start IS NULL THEN
      RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
    END IF;
    v_key := CASE WHEN v_all_day THEN ((v_start AT TIME ZONE 'UTC')::date + 1)::timestamp - interval '1 microsecond'
                  ELSE v_start AT TIME ZONE v_tz END;
    IF v_prev_key IS NOT NULL
       AND (v_key < v_prev_key OR (v_key = v_prev_key AND NOT (v_all_day AND v_prev_allday))) THEN
      RAISE EXCEPTION 'round_order' USING ERRCODE = 'P0001';
    END IF;
    v_prev_key := v_key;
    v_prev_allday := v_all_day;
    v_day := v_key::date;
    v_min_date := LEAST(COALESCE(v_min_date, v_day), v_day);
    v_max_date := GREATEST(COALESCE(v_max_date, v_day), v_day);

    v_adopt := NULLIF(v_r->>'event_id', '')::uuid;
    IF v_adopt IS NOT NULL AND v_adopt IS DISTINCT FROM v_from THEN
      IF v_i = 1 AND v_from IS NOT NULL THEN
        RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
      END IF;
      PERFORM 1 FROM public.golf_events e
       WHERE e.id = v_adopt AND e.team_id = v_team
         AND e.status IS DISTINCT FROM 'cancelled'
         AND NOT COALESCE(e.recurring, false) AND e.recurrence_rule IS NULL AND e.parent_event_id IS NULL
       FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'event_not_found' USING ERRCODE = 'P0001';
      END IF;
      IF EXISTS (SELECT 1 FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_adopt) THEN
        RAISE EXCEPTION 'already_tracked' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END LOOP;

  -- 4e. Links, checked and locked before any write. A qualifier already pointing at another event is not stolen
  --     (qualifier_linked); one pointing at the event being converted stays allowed. A trip linked elsewhere is refused.
  IF v_qualifier IS NOT NULL THEN
    SELECT q.target_tournament_id INTO v_q_target
      FROM public.golf_qualifiers q
     WHERE q.id = v_qualifier AND q.team_id = v_team
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'qualifier_not_found' USING ERRCODE = 'P0001';
    END IF;
    IF v_q_target IS NOT NULL AND v_q_target IS DISTINCT FROM v_from THEN
      RAISE EXCEPTION 'qualifier_linked' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF v_itinerary IS NOT NULL THEN
    SELECT ti.event_id INTO v_t_event
      FROM public.golf_travel_itineraries ti
     WHERE ti.id = v_itinerary AND ti.team_id = v_team
       FOR UPDATE;
    IF NOT FOUND OR (v_t_event IS NOT NULL AND v_t_event IS DISTINCT FROM v_from) THEN
      RAISE EXCEPTION 'trip_not_found' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 4f. The tournament row. golf_events.created_by is golf_coaches.id (FK), not auth.uid().
  SELECT c.id INTO v_coach
    FROM public.golf_coaches c
    JOIN public.golf_team_coach_staff s ON s.coach_id = c.id
   WHERE c.user_id = v_uid AND s.team_id = v_team
   LIMIT 1;

  INSERT INTO public.golf_tournaments (
    team_id, name, start_date, end_date, course_id, format, players_per_team, counting,
    holes_per_round, rounds_count, event_kind, field_size, host, results_url, created_by, request_id)
  VALUES (
    v_team, v_name, v_min_date, v_max_date, NULLIF(p->>'course_id', '')::uuid, v_format, v_ppt, v_count,
    v_holes, v_n, COALESCE(NULLIF(p->>'event_kind', ''), 'regular'),
    NULLIF(p->>'field_size', '')::smallint, NULLIF(btrim(p->>'host'), ''), NULLIF(btrim(p->>'results_url'), ''),
    v_uid, v_request)
  RETURNING id, version INTO v_tid, v_version;

  -- 4g. Who is on every round: the editor's list (active members only), else R1's own list, else the whole team.
  v_desc     := NULLIF(btrim(p->'event'->>'description'), '');
  v_rsvp     := COALESCE((p->'event'->>'requires_rsvp')::boolean, v_from_row.requires_rsvp, false);
  v_deadline := NULLIF(p->'event'->>'rsvp_deadline', '')::timestamptz;

  IF jsonb_typeof(p->'event'->'attendee_ids') = 'array' THEN
    SELECT COALESCE(array_agg(m.player_id), '{}') INTO v_attendees
      FROM public.golf_team_members m
     WHERE m.team_id = v_team AND m.status = 'active'
       AND m.player_id IN (SELECT x.id::uuid FROM jsonb_array_elements_text(p->'event'->'attendee_ids') AS x(id));
  ELSIF v_from IS NOT NULL AND EXISTS (SELECT 1 FROM public.golf_event_attendance a WHERE a.event_id = v_from) THEN
    SELECT COALESCE(array_agg(a.player_id), '{}') INTO v_attendees
      FROM public.golf_event_attendance a
      JOIN public.golf_team_members m ON m.player_id = a.player_id AND m.team_id = v_team AND m.status = 'active'
     WHERE a.event_id = v_from;
  ELSE
    SELECT COALESCE(array_agg(m.player_id), '{}') INTO v_attendees
      FROM public.golf_team_members m
     WHERE m.team_id = v_team AND m.status = 'active';
  END IF;

  -- 4h. The adopt below rewrites an existing event's title, type and course. Marked for this transaction (is_local),
  --     and deliberately not cleared, so the adopt UPDATE carries it: P-5's guard lets it through and P-14's change
  --     marks skip a convert's title-only "rename" (P-14 12.6, owner call 12.10).
  PERFORM set_config('helm.tournament_write', 'rounds', true);

  -- 4i. One golf_events row per round (adopted or new), its golf_tournament_rounds link, and its attendance.
  FOR v_r, v_i IN
    SELECT e.value, e.ord::int FROM jsonb_array_elements(v_rounds) WITH ORDINALITY AS e(value, ord) ORDER BY e.ord
  LOOP
    v_start   := (v_r->>'start_at')::timestamptz;
    v_all_day := COALESCE((v_r->>'all_day')::boolean, false);
    v_end     := NULLIF(v_r->>'end_at', '')::timestamptz;
    IF v_all_day THEN
      v_end := COALESCE(v_end, v_start);  -- the calendar's all-day convention: date T00:00Z, end = start for one day
    ELSIF v_end IS NULL THEN
      v_end := v_start + CASE WHEN v_holes = 9 THEN interval '2 hours 30 minutes' ELSE interval '5 hours' END;
    END IF;

    v_course := COALESCE(NULLIF(v_r->>'course_id', '')::uuid, NULLIF(p->>'course_id', '')::uuid);
    v_label  := NULLIF(btrim(COALESCE(v_r->>'course_label', p->>'course_label', '')), '');
    v_loc    := NULL;
    SELECT gc.name INTO v_loc FROM public.golf_courses gc WHERE gc.id = v_course;
    v_loc := COALESCE(v_loc, v_label);

    v_adopt := CASE WHEN v_i = 1 AND v_from IS NOT NULL THEN v_from
                    ELSE NULLIF(v_r->>'event_id', '')::uuid END;

    IF v_adopt IS NOT NULL THEN
      UPDATE public.golf_events SET
        title         = v_name || ' · R' || v_i,
        event_type    = 'tournament',
        start_time    = v_start,
        end_time      = v_end,
        all_day       = v_all_day,
        course_id     = v_course,
        location      = COALESCE(v_loc, location),
        description   = COALESCE(v_desc, description),
        requires_rsvp = v_rsvp,
        rsvp_deadline = COALESCE(v_deadline, rsvp_deadline),
        updated_at    = now()
      WHERE id = v_adopt;
      v_event := v_adopt;
    ELSE
      INSERT INTO public.golf_events (
        team_id, created_by, title, description, event_type, location, course_id,
        start_time, end_time, all_day, status, requires_rsvp, rsvp_deadline)
      VALUES (
        v_team, v_coach, v_name || ' · R' || v_i, v_desc, 'tournament', v_loc, v_course,
        v_start, v_end, v_all_day, 'confirmed', v_rsvp, v_deadline)
      RETURNING id INTO v_event;
    END IF;
    IF v_i = 1 THEN
      v_r1 := v_event;
    END IF;

    -- event_adopted: an adopted event is the coach's own entry, so 4.33's golf_tournament_delete keeps it.
    INSERT INTO public.golf_tournament_rounds (
      round_event_id, tournament_id, team_id, round_number, course_id, tee_id, start_type, first_tee_at,
      course_label, event_adopted)
    VALUES (
      v_event, v_tid, v_team, v_i, v_course, NULLIF(v_r->>'tee_id', '')::uuid,
      COALESCE(NULLIF(v_r->>'start_type', ''), 'tee_times'),
      CASE WHEN v_all_day THEN NULL ELSE v_start END,
      CASE WHEN v_course IS NULL THEN v_label END,
      v_adopt IS NOT NULL);

    -- Add who is missing; drop only invitations nobody answered for players taken off the list. Replies stay.
    INSERT INTO public.golf_event_attendance (event_id, player_id, status, notified_at)
    SELECT v_event, a.id, 'pending', now() FROM unnest(v_attendees) AS a(id)
    ON CONFLICT (event_id, player_id) DO NOTHING;
    DELETE FROM public.golf_event_attendance x
     WHERE x.event_id = v_event AND x.status = 'pending' AND x.rsvp_at IS NULL
       AND NOT (x.player_id = ANY (v_attendees));

    v_out := v_out || jsonb_build_array(jsonb_build_object('round_number', v_i, 'event_id', v_event));
  END LOOP;

  -- 4j. Links (checked in 4e). R1 keeps the original id on a convert, so an existing link already points at it.
  IF v_qualifier IS NOT NULL THEN
    UPDATE public.golf_qualifiers q SET target_tournament_id = v_r1 WHERE q.id = v_qualifier AND q.team_id = v_team;
  END IF;
  IF v_itinerary IS NOT NULL THEN
    UPDATE public.golf_travel_itineraries ti SET event_id = v_r1 WHERE ti.id = v_itinerary AND ti.team_id = v_team;
  END IF;

  -- 4k. Draft entries through 4.33's own function (its validation and guard apply), when it exists (checked in 4b).
  IF v_has_entries THEN
    EXECUTE 'SELECT public.golf_tournament_set_entries($1, $2, $3)' USING v_tid, p->'entries', v_version;
  END IF;

  SELECT t.version INTO v_version FROM public.golf_tournaments t WHERE t.id = v_tid;
  RETURN jsonb_build_object('tournament_id', v_tid, 'version', v_version, 'replayed', false, 'rounds', v_out);
END
$_$;


ALTER FUNCTION "public"."golf_tournament_create_from_calendar"("p" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_update_round"("p_round_event_id" "uuid", "p" "jsonb", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_round     public.golf_tournament_rounds%ROWTYPE;
  v_t         public.golf_tournaments%ROWTYPE;
  v_ev        public.golf_events%ROWTYPE;
  v_tz        text;
  v_start     timestamptz;
  v_end       timestamptz;
  v_all_day   boolean;
  v_key       timestamp;
  v_delta     interval;
  v_min       date;
  v_max       date;
  v_new       int;
  v_shifted   int := 0;
  v_attendees uuid[];
  v_added     uuid[] := '{}';
BEGIN
  IF p_expected_version IS NULL OR p_round_event_id IS NULL THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_round FROM public.golf_tournament_rounds WHERE round_event_id = p_round_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_round.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_t FROM public.golf_tournaments WHERE id = v_round.tournament_id FOR UPDATE;
  IF v_t.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001';
  END IF;
  IF v_round.status <> 'upcoming' THEN
    RAISE EXCEPTION 'round_started' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_ev FROM public.golf_events WHERE id = p_round_event_id FOR UPDATE;
  v_tz := public.golf_team_timezone(v_round.team_id);

  v_start   := COALESCE(NULLIF(p->>'start_at', '')::timestamptz, v_ev.start_time);
  v_all_day := COALESCE((p->>'all_day')::boolean, v_ev.all_day, false);
  v_end     := CASE
                 WHEN p ? 'end_at' AND NULLIF(p->>'end_at', '') IS NOT NULL THEN (p->>'end_at')::timestamptz
                 WHEN v_all_day THEN v_start
                 WHEN COALESCE(v_ev.all_day, false) OR v_ev.end_time IS NULL THEN v_start + interval '5 hours'
                 ELSE v_ev.end_time + (v_start - v_ev.start_time)
               END;
  v_key := CASE WHEN v_all_day THEN ((v_start AT TIME ZONE 'UTC')::date + 1)::timestamp - interval '1 microsecond'
                ELSE v_start AT TIME ZONE v_tz END;

  -- Order against the tournament's other rounds that are not cancelled.
  IF EXISTS (
    SELECT 1
      FROM public.golf_tournament_rounds r
      JOIN public.golf_events e ON e.id = r.round_event_id
      CROSS JOIN LATERAL (
        SELECT CASE WHEN COALESCE(e.all_day, false)
                    THEN ((e.start_time AT TIME ZONE 'UTC')::date + 1)::timestamp - interval '1 microsecond'
                    ELSE e.start_time AT TIME ZONE v_tz END AS k) o
     WHERE r.tournament_id = v_round.tournament_id
       AND r.round_event_id <> p_round_event_id
       AND e.status IS DISTINCT FROM 'cancelled'
       AND ((r.round_number < v_round.round_number
             AND (o.k > v_key OR (o.k = v_key AND NOT (COALESCE(e.all_day, false) AND v_all_day))))
         OR (r.round_number > v_round.round_number
             AND (o.k < v_key OR (o.k = v_key AND NOT (COALESCE(e.all_day, false) AND v_all_day)))))
  ) THEN
    RAISE EXCEPTION 'round_order' USING ERRCODE = 'P0001';
  END IF;

  v_delta := v_start - v_ev.start_time;

  UPDATE public.golf_events SET
    start_time    = v_start,
    end_time      = v_end,
    all_day       = v_all_day,
    description   = CASE WHEN p ? 'description' THEN NULLIF(btrim(p->>'description'), '') ELSE description END,
    requires_rsvp = COALESCE((p->>'requires_rsvp')::boolean, requires_rsvp),
    rsvp_deadline = CASE WHEN p ? 'rsvp_deadline' THEN NULLIF(p->>'rsvp_deadline', '')::timestamptz ELSE rsvp_deadline END,
    updated_at    = now()
  WHERE id = p_round_event_id;

  UPDATE public.golf_tournament_rounds SET
    first_tee_at = CASE WHEN v_all_day THEN NULL ELSE v_start END,
    start_type   = COALESCE(NULLIF(p->>'start_type', ''), start_type)
  WHERE round_event_id = p_round_event_id;

  -- Invitees, under the same version check: active members of the team only. Missing ones get a pending row; a
  -- pending row nobody answered goes when its player is taken off. Replies stay.
  IF jsonb_typeof(p->'attendee_ids') = 'array' THEN
    SELECT COALESCE(array_agg(m.player_id), '{}') INTO v_attendees
      FROM public.golf_team_members m
     WHERE m.team_id = v_round.team_id AND m.status = 'active'
       AND m.player_id IN (SELECT x.id::uuid FROM jsonb_array_elements_text(p->'attendee_ids') AS x(id));
    WITH ins AS (
      INSERT INTO public.golf_event_attendance (event_id, player_id, status, notified_at)
      SELECT p_round_event_id, a.id, 'pending', now() FROM unnest(v_attendees) AS a(id)
      ON CONFLICT (event_id, player_id) DO NOTHING
      RETURNING player_id)
    SELECT COALESCE(array_agg(ins.player_id), '{}') INTO v_added FROM ins;
    DELETE FROM public.golf_event_attendance x
     WHERE x.event_id = p_round_event_id AND x.status = 'pending' AND x.rsvp_at IS NULL
       AND NOT (x.player_id = ANY (v_attendees));
  END IF;

  -- Owner call 2: move each player's tee time by the same amount, only between two timed starts, and only when 4.33's
  -- tee sheet (100300) exists.
  IF COALESCE((p->>'shift_tee_sheet')::boolean, false)
     AND NOT COALESCE(v_ev.all_day, false) AND NOT v_all_day AND v_delta <> interval '0'
     AND to_regclass('public.golf_tournament_tee_sheet') IS NOT NULL THEN
    EXECUTE 'UPDATE public.golf_tournament_tee_sheet SET tee_at = tee_at + $1, updated_by = $2, updated_at = now()'
         || ' WHERE round_event_id = $3'
      USING v_delta, (SELECT auth.uid()), p_round_event_id;
    GET DIAGNOSTICS v_shifted = ROW_COUNT;
  END IF;

  -- The tournament's local dates follow its rounds; the UPDATE always bumps version (4.33's touch trigger).
  SELECT min(CASE WHEN COALESCE(e.all_day, false) THEN (e.start_time AT TIME ZONE 'UTC')::date ELSE (e.start_time AT TIME ZONE v_tz)::date END),
         max(CASE WHEN COALESCE(e.all_day, false) THEN (e.start_time AT TIME ZONE 'UTC')::date ELSE (e.start_time AT TIME ZONE v_tz)::date END)
    INTO v_min, v_max
    FROM public.golf_tournament_rounds r JOIN public.golf_events e ON e.id = r.round_event_id
   WHERE r.tournament_id = v_round.tournament_id;

  UPDATE public.golf_tournaments SET start_date = v_min, end_date = v_max
   WHERE id = v_round.tournament_id
  RETURNING version INTO v_new;
  RETURN jsonb_build_object('version', v_new, 'tee_times_shifted', v_shifted, 'added_player_ids', to_jsonb(v_added));
END
$_$;


ALTER FUNCTION "public"."golf_tournament_update_round"("p_round_event_id" "uuid", "p" "jsonb", "p_expected_version" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_set_cancelled"("p_tournament_id" "uuid", "p_round_event_id" "uuid", "p_cancelled" boolean, "p_reason" "text", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_t       public.golf_tournaments%ROWTYPE;
  v_tz      text;
  v_new     int;
  v_changed uuid[];
  v_bad     boolean;
BEGIN
  IF p_expected_version IS NULL OR p_tournament_id IS NULL OR p_cancelled IS NULL THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_t FROM public.golf_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = '42501';
  END IF;
  IF v_t.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001';
  END IF;
  IF p_round_event_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.golf_tournament_rounds r
        WHERE r.round_event_id = p_round_event_id AND r.tournament_id = p_tournament_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;

  IF p_cancelled THEN
    IF EXISTS (
      SELECT 1 FROM public.golf_tournament_rounds r
       WHERE r.tournament_id = p_tournament_id
         AND (p_round_event_id IS NULL OR r.round_event_id = p_round_event_id)
         AND r.status <> 'upcoming') THEN
      RAISE EXCEPTION 'round_started' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.golf_tournament_player_rounds pr
        JOIN public.golf_tournament_rounds r ON r.round_event_id = pr.round_event_id
       WHERE r.tournament_id = p_tournament_id
         AND (p_round_event_id IS NULL OR r.round_event_id = p_round_event_id)
         AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL)) THEN
      RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  WITH changed AS (
    UPDATE public.golf_events e SET
      status              = CASE WHEN p_cancelled THEN 'cancelled' ELSE 'confirmed' END,
      cancelled_at        = CASE WHEN p_cancelled THEN now() ELSE NULL END,
      cancellation_reason = CASE WHEN p_cancelled THEN NULLIF(btrim(COALESCE(p_reason, '')), '') ELSE NULL END,
      updated_at          = now()
    FROM public.golf_tournament_rounds r
    WHERE r.round_event_id = e.id
      AND r.tournament_id = p_tournament_id
      AND (p_round_event_id IS NULL OR r.round_event_id = p_round_event_id)
      AND (e.status = 'cancelled') IS DISTINCT FROM p_cancelled
    RETURNING e.id)
  SELECT COALESCE(array_agg(changed.id), '{}') INTO v_changed FROM changed;

  -- A restore puts rounds back where they were; if another round moved there meanwhile, the order breaks.
  IF NOT p_cancelled THEN
    v_tz := public.golf_team_timezone(v_t.team_id);
    WITH k AS (
      SELECT r.round_number, COALESCE(e.all_day, false) AS all_day,
             CASE WHEN COALESCE(e.all_day, false)
                  THEN ((e.start_time AT TIME ZONE 'UTC')::date + 1)::timestamp - interval '1 microsecond'
                  ELSE e.start_time AT TIME ZONE v_tz END AS key
        FROM public.golf_tournament_rounds r
        JOIN public.golf_events e ON e.id = r.round_event_id
       WHERE r.tournament_id = p_tournament_id
         AND e.status IS DISTINCT FROM 'cancelled'
    )
    SELECT EXISTS (
      SELECT 1 FROM k a JOIN k b ON b.round_number > a.round_number
       WHERE b.key < a.key OR (b.key = a.key AND NOT (a.all_day AND b.all_day))
    ) INTO v_bad;
    IF v_bad THEN
      RAISE EXCEPTION 'round_order' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Touch the tournament so other editors see a new version.
  UPDATE public.golf_tournaments SET updated_at = now()
   WHERE id = p_tournament_id
  RETURNING version INTO v_new;
  RETURN jsonb_build_object('version', v_new, 'changed_event_ids', to_jsonb(v_changed));
END
$$;


ALTER FUNCTION "public"."golf_tournament_set_cancelled"("p_tournament_id" "uuid", "p_round_event_id" "uuid", "p_cancelled" boolean, "p_reason" "text", "p_expected_version" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_tournament_untrack"("p_tournament_id" "uuid", "p_expected_version" integer) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_t public.golf_tournaments%ROWTYPE;
BEGIN
  IF p_expected_version IS NULL OR p_tournament_id IS NULL THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_t FROM public.golf_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_golf_team_coach(v_t.team_id) THEN
    RAISE EXCEPTION 'not_coach' USING ERRCODE = '42501';
  END IF;
  IF v_t.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = 'P0001';
  END IF;
  IF v_t.official_at IS NOT NULL THEN
    RAISE EXCEPTION 'tournament_official' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.golf_tournament_player_rounds pr
      JOIN public.golf_tournament_rounds r ON r.round_event_id = pr.round_event_id
     WHERE r.tournament_id = p_tournament_id
       AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL)) THEN
    RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
  END IF;
  -- golf_tournament_rounds cascades from golf_tournaments; the events it pointed at stay (plain tournament events).
  DELETE FROM public.golf_tournaments WHERE id = p_tournament_id;
END
$$;


ALTER FUNCTION "public"."golf_tournament_untrack"("p_tournament_id" "uuid", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."golf_tournament_my_lineup"(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid       uuid := (SELECT auth.uid());
  v_team      uuid;
  v_published timestamptz;
  v_locked    timestamptz;
  v_player    uuid;
  v_role      text;
  v_slot      integer;
  v_rounds    jsonb;
  v_pub       jsonb;
BEGIN
  IF v_uid IS NULL OR p_tournament_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT t.team_id, t.lineup_published_at, t.lineup_locked_at, t.lineup_published_entries
    INTO v_team, v_published, v_locked, v_pub
    FROM public.golf_tournaments t
   WHERE t.id = p_tournament_id;

  -- Unknown tournament, or the coach has not published (or scheduled it for
  -- later): nothing to reveal.
  IF v_team IS NULL OR v_published IS NULL OR v_published > pg_catalog.now() THEN
    RETURN NULL;
  END IF;

  -- The caller's own player row, active on this team. A coach, an outsider or
  -- another team's player gets NULL.
  SELECT gp.id
    INTO v_player
    FROM public.golf_players gp
    JOIN public.golf_team_members m ON m.player_id = gp.id
   WHERE gp.user_id = v_uid
     AND m.team_id = v_team
     AND m.status = 'active'
   LIMIT 1;
  IF v_player IS NULL THEN
    RETURN NULL;
  END IF;

  -- What the coach PUBLISHED, not the live draft (a draft saved after
  -- publishing reaches nobody until the next publish). An event with no
  -- snapshot (published before 20261202130000 and not backfilled) falls back
  -- to the live entries, as before.
  IF v_pub IS NULL THEN
    SELECT jsonb_agg(jsonb_build_object('player_id', en.player_id, 'role', en.role, 'slot', en.slot))
      INTO v_pub
      FROM public.golf_tournament_entries en
     WHERE en.tournament_id = p_tournament_id;
  END IF;
  v_pub := coalesce(v_pub, '[]'::jsonb);

  SELECT e.role, e.slot
    INTO v_role, v_slot
    FROM jsonb_to_recordset(v_pub) AS e(player_id uuid, role text, slot integer)
   WHERE e.player_id = v_player;
  IF v_role IS NULL THEN
    v_role := 'not_travelling';
  END IF;

  WITH field AS (
    SELECT r.round_event_id, l.player_id, l.role, l.slot
      FROM public.golf_tournament_rounds r
      JOIN public.golf_tournament_round_lineups l
        ON l.round_event_id = r.round_event_id
     WHERE r.tournament_id = p_tournament_id
    UNION ALL
    SELECT r.round_event_id, e.player_id, e.role, e.slot
      FROM public.golf_tournament_rounds r
      CROSS JOIN jsonb_to_recordset(v_pub) AS e(player_id uuid, role text, slot integer)
     WHERE r.tournament_id = p_tournament_id
       AND NOT EXISTS (
         SELECT 1
           FROM public.golf_tournament_round_lineups l2
          WHERE l2.round_event_id = r.round_event_id
       )
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'round_event_id', r.round_event_id,
           'round_number', r.round_number,
           'my_role', (
             SELECT f.role
               FROM field f
              WHERE f.round_event_id = r.round_event_id
                AND f.player_id = v_player
           ),
           'my_slot', (
             SELECT f.slot
               FROM field f
              WHERE f.round_event_id = r.round_event_id
                AND f.player_id = v_player
           ),
           -- Gated on the caller's role IN THIS ROUND (the locked snapshot
           -- after a substitution, else the entries), never on the
           -- tournament-level role: a player substituted out must not keep
           -- the round's lineup, and one substituted in gets it.
           'players', CASE
             WHEN (
               SELECT f.role
                 FROM field f
                WHERE f.round_event_id = r.round_event_id
                  AND f.player_id = v_player
             ) = 'lineup' THEN
               (SELECT coalesce(
                         jsonb_agg(
                           jsonb_build_object(
                             'player_id', f.player_id, 'slot', f.slot
                           )
                           ORDER BY f.slot
                         ),
                         '[]'::jsonb
                       )
                  FROM field f
                 WHERE f.round_event_id = r.round_event_id
                   AND f.role = 'lineup')
             ELSE '[]'::jsonb
           END
         ) ORDER BY r.round_number), '[]'::jsonb)
    INTO v_rounds
    FROM public.golf_tournament_rounds r
   WHERE r.tournament_id = p_tournament_id;

  RETURN jsonb_build_object(
    'published_at', v_published,
    'locked_at', v_locked,
    'role', v_role,
    'slot', v_slot,
    'rounds', v_rounds
  );
END;
$function$;

ALTER FUNCTION "public"."golf_tournament_my_lineup"("p_tournament_id" "uuid") OWNER TO "postgres";


-- Messages v2 package M (HELD 20261107090300): typing on a private topic
CREATE OR REPLACE FUNCTION "public"."golf_typing_topic_allowed"("p_topic" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  m text[];
BEGIN
  IF p_topic IS NULL THEN
    RETURN false;
  END IF;
  m := regexp_match(p_topic,
    '^golf-typing:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$');
  IF m IS NULL THEN
    RETURN false;
  END IF;
  RETURN public.golf_conversation_has_me(m[1]::uuid);
END $$;

ALTER FUNCTION "public"."golf_typing_topic_allowed"("p_topic" "text") OWNER TO "postgres";

-- Messages v2 package M, M5 (HELD 20261031150000)
CREATE OR REPLACE FUNCTION "public"."golf_pin_conversation"("p_conversation_id" "uuid", "p_pinned" boolean) RETURNS jsonb
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := auth.uid();
  v_team uuid;
  v_count integer;
  v_changed boolean := false;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = 'P0001';
  END IF;
  IF p_conversation_id IS NULL OR p_pinned IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT c.team_id INTO v_team
  FROM public.golf_conversations c
  JOIN public.golf_conversation_participants p
    ON p.conversation_id = c.id AND p.user_id = v_user
  WHERE c.id = p_conversation_id AND p.hidden_at IS NULL;
  IF NOT FOUND THEN
    -- Unpinning something you can no longer see still clears it.
    IF NOT p_pinned THEN
      DELETE FROM public.golf_conversation_pins
      WHERE user_id = v_user AND conversation_id = p_conversation_id
      RETURNING team_id INTO v_team;
      IF FOUND THEN
        PERFORM helm_private.golf_pins_lock(v_user, v_team);
        PERFORM helm_private.golf_pins_compact(v_user, v_team);
        PERFORM helm_private.golf_pins_broadcast(v_user, v_team);
      END IF;
      RETURN jsonb_build_object('team_id', v_team, 'pins',
          to_jsonb(helm_private.golf_pins_list(v_user, v_team)));
    END IF;
    RAISE EXCEPTION 'not_a_member' USING ERRCODE = 'P0001';
  END IF;

  PERFORM helm_private.golf_pins_lock(v_user, v_team);

  IF p_pinned THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.golf_conversation_pins
      WHERE user_id = v_user AND conversation_id = p_conversation_id
    ) THEN
      SELECT count(*) INTO v_count FROM public.golf_conversation_pins
      WHERE user_id = v_user AND team_id IS NOT DISTINCT FROM v_team;
      IF v_count >= helm_private.golf_pin_limit() THEN
        RAISE EXCEPTION 'pin_limit' USING ERRCODE = 'P0001',
          DETAIL = to_jsonb(helm_private.golf_pins_list(v_user, v_team))::text;
      END IF;
      INSERT INTO public.golf_conversation_pins (user_id, conversation_id,
          team_id, position)
      VALUES (v_user, p_conversation_id, v_team, v_count);
      v_changed := true;
    END IF;
  ELSE
    DELETE FROM public.golf_conversation_pins
    WHERE user_id = v_user AND conversation_id = p_conversation_id;
    IF FOUND THEN
      PERFORM helm_private.golf_pins_compact(v_user, v_team);
      v_changed := true;
    END IF;
  END IF;

  IF v_changed THEN
    PERFORM helm_private.golf_pins_broadcast(v_user, v_team);
  END IF;
  RETURN jsonb_build_object('team_id', v_team, 'pins',
      to_jsonb(helm_private.golf_pins_list(v_user, v_team)));
END $$;

ALTER FUNCTION "public"."golf_pin_conversation"("p_conversation_id" "uuid", "p_pinned" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_reorder_conversation_pins"("p_team_id" "uuid", "p_order" "uuid"[]) RETURNS jsonb
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := auth.uid();
  v_current uuid[];
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = 'P0001';
  END IF;
  IF p_order IS NULL
      OR cardinality(p_order) <> (SELECT count(DISTINCT x)
          FROM unnest(p_order) x) THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  PERFORM helm_private.golf_pins_lock(v_user, p_team_id);
  v_current := helm_private.golf_pins_list(v_user, p_team_id);

  IF cardinality(v_current) <> cardinality(p_order)
     OR EXISTS (SELECT 1 FROM unnest(p_order) x
         WHERE NOT x = ANY (v_current)) THEN
    RAISE EXCEPTION 'pins_changed'
        USING ERRCODE = 'P0001', DETAIL = to_jsonb(v_current)::text;
  END IF;

  IF v_current IS DISTINCT FROM p_order THEN
    UPDATE public.golf_conversation_pins p
    SET position = o.ord - 1
    FROM unnest(p_order) WITH ORDINALITY AS o(conversation_id, ord)
    WHERE p.user_id = v_user AND p.conversation_id = o.conversation_id;
    PERFORM helm_private.golf_pins_broadcast(v_user, p_team_id);
  END IF;
  RETURN jsonb_build_object('team_id', p_team_id, 'pins',
      to_jsonb(helm_private.golf_pins_list(v_user, p_team_id)));
END $$;

ALTER FUNCTION "public"."golf_reorder_conversation_pins"("p_team_id" "uuid", "p_order" "uuid"[]) OWNER TO "postgres";


-- Messages v2 package M (HELD 20261107090400 / 20261107090500)
CREATE OR REPLACE FUNCTION "public"."golf_player_next_class"("p_team_id" "uuid", "p_player_id" "uuid", "p_from" timestamp with time zone DEFAULT "now"()) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_from    timestamptz := coalesce(p_from, now());
  v_team_tz text;
  v_term    public.golf_team_terms;
  v_zone    text;
  v_start   date;
  v_block   record;
  i         integer;
BEGIN
  IF p_team_id IS NULL OR p_player_id IS NULL
     OR NOT public.is_golf_team_coach(p_team_id) THEN
    RAISE EXCEPTION 'not a coach of this team' USING ERRCODE = '42501';
  END IF;

  IF v_from < now() - interval '7 days'
     OR v_from > now() + interval '14 days' THEN
    RAISE EXCEPTION 'time out of range' USING ERRCODE = '22023';
  END IF;

  -- Not shared, not an active member of this team, or not a player at all:
  -- nothing to say.
  IF NOT public.golf_player_shares_class_status(p_team_id, p_player_id) THEN
    RETURN NULL;
  END IF;

  SELECT public.golf_safe_time_zone(s.timezone) INTO v_team_tz
  FROM public.golf_team_settings s WHERE s.team_id = p_team_id LIMIT 1;
  v_team_tz := coalesce(v_team_tz, 'America/New_York');

  -- The date rule of golf_team_class_day: the zone of the term covering the
  -- instant, else the team zone.
  v_term := public.golf_class_term_at(p_team_id, v_from);
  v_zone := coalesce(v_term.time_zone, v_team_tz);
  v_start := (v_from AT TIME ZONE v_zone)::date;

  FOR i IN 0..14 LOOP
    SELECT bl.starts_at, bl.ends_at, bl.label, bl.kind
    INTO v_block
    FROM public.golf_class_blocks_internal(
      p_team_id, v_start + i, p_player_id
    ) bl
    WHERE bl.starts_at > v_from
    ORDER BY bl.starts_at
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'starts_at', v_block.starts_at,
        'ends_at', v_block.ends_at,
        'label', v_block.label,
        'kind', v_block.kind,
        'time_zone', v_zone
      );
    END IF;
  END LOOP;

  RETURN NULL;
END $$;

ALTER FUNCTION "public"."golf_player_next_class"("p_team_id" "uuid", "p_player_id" "uuid", "p_from" timestamp with time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_search_messages"("p_query" "text", "p_conversation_id" "uuid" DEFAULT NULL::"uuid", "p_limit" integer DEFAULT 50) RETURNS TABLE("message_id" "uuid", "conversation_id" "uuid", "sender_id" "uuid", "content" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_q       text := btrim(coalesce(p_query, ''));
  v_pattern text;
  v_limit   integer := least(greatest(coalesce(p_limit, 50), 1), 100);
BEGIN
  IF char_length(v_q) < 2 THEN
    RETURN;
  END IF;
  v_pattern := '%'
    || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_')
    || '%';

  RETURN QUERY
  SELECT m.id, m.conversation_id, m.sender_id, m.content, m.created_at
  FROM public.golf_messages m
  JOIN public.golf_conversation_participants cp
    ON cp.conversation_id = m.conversation_id
   AND cp.user_id = (SELECT auth.uid())
  WHERE NOT COALESCE(m.is_deleted, FALSE)
    AND (p_conversation_id IS NULL OR m.conversation_id = p_conversation_id)
    AND m.content ILIKE v_pattern ESCAPE '\'
    AND (
      cp.hidden_at IS NULL
      OR EXISTS (
        SELECT 1 FROM public.golf_messages hm
        WHERE hm.conversation_id = m.conversation_id
          AND NOT COALESCE(hm.is_deleted, FALSE)
          AND hm.created_at > cp.hidden_at
      )
    )
  ORDER BY m.created_at DESC
  LIMIT v_limit;
END $$;

ALTER FUNCTION "public"."golf_search_messages"("p_query" "text", "p_conversation_id" "uuid", "p_limit" integer) OWNER TO "postgres";

-- Ask level comparison (HELD 20261108100000): the division cohort
CREATE OR REPLACE FUNCTION "public"."college_level_of"("p_division" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    SET "search_path" TO 'public'
    AS $_$
  SELECT CASE
    WHEN p_division IS NULL THEN NULL
    -- Another association's divisions (NAIA, junior college) have no
    -- published college level.
    WHEN lower(p_division) ~ '(naia|njcaa|juco|junior|ccca|cccaa|nccaa)'
      THEN NULL
    ELSE (
      SELECT CASE m[1]
        WHEN '1' THEN 'd1'
        WHEN 'i' THEN 'd1'
        WHEN '2' THEN 'd2'
        WHEN 'ii' THEN 'd2'
        WHEN '3' THEN 'd3'
        WHEN 'iii' THEN 'd3'
      END
      FROM (
        SELECT COALESCE(
          -- "d1", "NCAA D1", "NCAA Division III", "div 2", "D-II"
          regexp_match(
            lower(p_division),
            '(?:division|div|d)[\s._-]*(iii|ii|i|1|2|3)(?![a-z0-9])'
          ),
          -- a bare "1" / "iii"
          regexp_match(btrim(lower(p_division)), '^(iii|ii|i|1|2|3)$')
        ) AS m
      ) x
    )
  END
$_$;

ALTER FUNCTION "public"."college_level_of"("p_division" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."college_level_of"("p_division" "text") IS 'The college level of a division string: d1, d2, d3, or NULL (NAIA, junior college, unset). SQL twin of levelFromDivision() in src/lib/coachhelm/v3/chat/benchmark-reads.ts.';

CREATE OR REPLACE FUNCTION "public"."refresh_division_cohort"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  -- One instant for the whole run. Every row this run writes carries it, so
  -- any row that carries another instant was left by an earlier run. It is
  -- the wall clock, not now(): now() is the transaction's start, which is
  -- earlier than any clock reading taken inside the transaction, and a row
  -- stamped with it would look older than the run that wrote it.
  v_run timestamptz := clock_timestamp();
  v_rows integer;
BEGIN
  WITH team_level AS (
    SELECT t.id AS team_id,
           COALESCE(t.gender, 'mens') AS gender,
           -- The newest season row's division; failing that, the program's
           -- division (as Ask reads it).
           COALESCE(
             public.college_level_of((
               SELECT ts.division
               FROM public.golf_team_seasons ts
               WHERE ts.team_id = t.id
               ORDER BY ts.season DESC
               LIMIT 1
             )),
             public.college_level_of(o.division)
           ) AS level
    FROM public.golf_teams t
    LEFT JOIN public.organizations o ON o.id = t.organization_id
  ),
  members AS (
    SELECT DISTINCT tm.player_id, tl.gender, tl.level
    FROM public.golf_team_members tm
    JOIN team_level tl ON tl.team_id = tm.team_id
    WHERE tm.status = 'active'::team_member_status
      AND tl.level IS NOT NULL
      AND tl.gender IN ('mens', 'womens')
  ),
  agg AS (
    SELECT m.gender,
           m.level,
           s.metric_id,
           AVG(s.player_value) AS cohort_avg,
           COUNT(DISTINCT s.player_id) AS cohort_n
    FROM members m
    JOIN public.golf_player_standing s ON s.player_id = m.player_id
    GROUP BY m.gender, m.level, s.metric_id
    HAVING COUNT(DISTINCT s.player_id) >= 8
  )
  INSERT INTO public.golf_division_cohort AS c
    (gender, level, metric_id, cohort_avg, cohort_n, computed_at)
  SELECT gender, level, metric_id, cohort_avg, cohort_n, v_run FROM agg
  ON CONFLICT (gender, level, metric_id) DO UPDATE
  SET cohort_avg = EXCLUDED.cohort_avg,
      cohort_n = EXCLUDED.cohort_n,
      computed_at = EXCLUDED.computed_at;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- A cohort that fell under the floor (or lost its level) was not written by
  -- this run, so its row still carries an earlier run's instant: remove it.
  DELETE FROM public.golf_division_cohort WHERE computed_at <> v_run;
  RETURN v_rows;
END;
$$;

ALTER FUNCTION "public"."refresh_division_cohort"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."refresh_division_cohort"() IS 'Rebuilds golf_division_cohort from golf_player_standing: writes this run''s cohorts and removes every row an earlier run left. Runs with its owner''s rights (search_path pinned); service role only. Call after the standing refresh.';

-- Messages privacy fixes (HELD 20261107090000 / 20261107090100)
CREATE OR REPLACE FUNCTION "public"."golf_participants_identity_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Only client sessions are held to this. service_role, the table owner and
  -- SECURITY DEFINER functions run as other roles and pass.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
    RAISE EXCEPTION 'A participant row cannot be moved' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."golf_participants_identity_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_participants_insert_guard"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  -- Only client sessions are held to this. service_role, the table owner and
  -- SECURITY DEFINER functions run as other roles and insert the row as written.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  -- A new member starts from the defaults, whoever inserts the row. The state
  -- columns belong to the member, who sets them afterwards by UPDATE.
  NEW.joined_at := now();
  NEW.last_read_at := NULL;
  NEW.hidden_at := NULL;
  NEW.muted_until := NULL;
  NEW.notification_level := 'all';
  NEW.marked_unread_at := NULL;
  RETURN NEW;
END $function$;

ALTER FUNCTION "public"."golf_participants_insert_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_conversations_identity_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Client sessions only. service_role, the table owner and definer functions pass,
  -- and so does Postgres's own ON DELETE SET NULL on team_id (it runs as the owner).
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.is_team_chat IS DISTINCT FROM OLD.is_team_chat
     OR NEW.is_team_channel IS DISTINCT FROM OLD.is_team_channel
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'A conversation''s owner, team and kind cannot be changed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."golf_conversations_identity_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_messages_identity_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Client sessions only. Postgres's ON DELETE SET NULL on reply_to_id runs as the
  -- table owner, so deleting a message that has replies still works.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id THEN
    RAISE EXCEPTION 'A message cannot be moved, re-attributed, back-dated or re-typed'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."golf_messages_identity_guard"() OWNER TO "postgres";


-- Applied to production 2026-10-21 by 20261017003000 and missing from this mirror until 2026-11-10
-- (golf_participants_insert_v2, branch 2).
CREATE OR REPLACE FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
      from public.golf_conversations c
     where c.id = p_conversation_id
       and c.team_id is not null
       and (
         exists (
           select 1
             from public.golf_team_members gtm
             join public.golf_players gp on gp.id = gtm.player_id
            where gtm.team_id = c.team_id
              and gtm.status = 'active'
              and gp.user_id = p_user_id
         )
         or exists (
           select 1
             from public.golf_team_coach_staff gtcs
             join public.golf_coaches gc on gc.id = gtcs.coach_id
            where gtcs.team_id = c.team_id
              and gc.user_id = p_user_id
         )
       )
  );
$$;

ALTER FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_user_in_conversation_team_audience"("p_conversation_id" "uuid", "p_user_id" "uuid") IS 'True when p_user_id is on the conversation''s team roster (active rows) or a coach staffed on that team. Bounds who a conversation''s creator may add while it is formed (golf_participants_insert_v2, branch 2). Definer rights avoid re-entering RLS on golf_conversation_participants.';


-- Team link on participant INSERT (HELD 20261110090600): false only for a team's channel or team chat when the
-- caller is not on that team
CREATE OR REPLACE FUNCTION "public"."golf_conversation_team_link_ok"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.golf_conversations AS c
    WHERE c.id = p_conversation_id
      AND c.team_id IS NOT NULL
      AND (c.is_team_channel OR c.is_team_chat)
      AND NOT (
        public.is_golf_team_coach(c.team_id)
        OR public.is_golf_team_player(c.team_id)
      )
  );$$;

ALTER FUNCTION "public"."golf_conversation_team_link_ok"("p_conversation_id" "uuid") OWNER TO "postgres";

-- Coach roster writes (HELD 20261110090700): a join request and a roster row keep their team and player
CREATE OR REPLACE FUNCTION "public"."golf_team_join_requests_identity_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Only client sessions are held to this. service_role, the table owner and
  -- SECURITY DEFINER functions run as other roles and pass.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.player_id IS DISTINCT FROM OLD.player_id THEN
    RAISE EXCEPTION 'A join request cannot be moved to another team or player'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'A decided join request cannot be reopened'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."golf_team_join_requests_identity_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_team_members_identity_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  -- Only client sessions are held to this. service_role, the table owner and
  -- SECURITY DEFINER functions run as other roles and pass.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.player_id IS DISTINCT FROM OLD.player_id THEN
    RAISE EXCEPTION 'A roster row cannot be moved to another team or player'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "public"."golf_team_members_identity_guard"() OWNER TO "postgres";

-- Demo team generator (HELD 20261115211000): service role only, the demo team only; src/lib/golf/demo/writer.ts
CREATE OR REPLACE FUNCTION "public"."golf_demo_apply"("p_team" "uuid", "p_table" "text", "p_items" "jsonb", "p_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_rel regclass;
  v_cols text[];
  v_pk text[];
  v_keyed jsonb;
  v_parent record;
  v_bad bigint;
  v_skipped text[];
  v_written text[];
  v_rows jsonb;
  v_update text;
  v_join text;
BEGIN
  PERFORM helm_private.golf_demo_check(p_team, p_table);
  IF p_version IS NULL OR p_version < 1 THEN
    RAISE EXCEPTION 'golf_demo_apply: a generator version is required';
  END IF;
  IF pg_catalog.jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'golf_demo_apply: items must be a JSON array';
  END IF;
  IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
    RETURN pg_catalog.jsonb_build_object('written', 0, 'skipped', '[]'::jsonb);
  END IF;
  IF pg_catalog.jsonb_array_length(p_items) > 2000 THEN
    RAISE EXCEPTION 'golf_demo_apply: at most 2000 rows per call';
  END IF;
  v_rel := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table));

  -- Every item is {hash, row}; every row in one call carries the same columns,
  -- and each is a real, writable column of the table.
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_items) AS e
     WHERE pg_catalog.jsonb_typeof(e->'row') IS DISTINCT FROM 'object'
        OR coalesce(e->>'hash', '') = ''
  ) THEN
    RAISE EXCEPTION 'golf_demo_apply: every item needs a hash and a row object';
  END IF;
  SELECT pg_catalog.array_agg(k ORDER BY k) INTO v_cols
    FROM pg_catalog.jsonb_object_keys(p_items->0->'row') AS k;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_items) AS e
     WHERE (SELECT pg_catalog.array_agg(k ORDER BY k) FROM pg_catalog.jsonb_object_keys(e->'row') AS k)
           IS DISTINCT FROM v_cols
  ) THEN
    RAISE EXCEPTION 'golf_demo_apply: every row in one call must carry the same columns';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.unnest(v_cols) AS c
     WHERE NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_attribute AS a
        WHERE a.attrelid = v_rel AND a.attname = c AND a.attnum > 0
          AND NOT a.attisdropped AND a.attgenerated = '')
  ) THEN
    RAISE EXCEPTION 'golf_demo_apply: a row names a column % does not have', p_table;
  END IF;
  SELECT pg_catalog.array_agg(pk.col ORDER BY pk.ord) INTO v_pk FROM helm_private.golf_demo_pk(p_table) AS pk;
  IF v_pk IS NULL OR NOT (v_pk <@ v_cols) THEN
    RAISE EXCEPTION 'golf_demo_apply: every % row must carry its primary key', p_table;
  END IF;

  -- The demo team only: by the row's own team_id, or through its parent.
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS a
     WHERE a.attrelid = v_rel AND a.attname = 'team_id' AND a.attnum > 0 AND NOT a.attisdropped
  ) THEN
    IF NOT ('team_id' = ANY (v_cols)) OR EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements(p_items) AS e
       WHERE e->'row'->>'team_id' IS DISTINCT FROM p_team::text
    ) THEN
      RAISE EXCEPTION 'golf_demo_apply: every % row must belong to the demo team', p_table
        USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT * INTO v_parent FROM helm_private.golf_demo_parent(p_table);
    IF v_parent.parent_table IS NOT NULL THEN
      IF NOT (v_parent.fk_column = ANY (v_cols)) THEN
        RAISE EXCEPTION 'golf_demo_apply: every % row must carry %', p_table, v_parent.fk_column;
      END IF;
      EXECUTE pg_catalog.format(
        'SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_array_elements($1) AS e
          WHERE NOT EXISTS (
            SELECT 1 FROM public.%I AS p
             WHERE p.id = (e->''row''->>%L)::uuid AND p.team_id = $2)',
        v_parent.parent_table, v_parent.fk_column)
        INTO v_bad USING p_items, p_team;
      IF v_bad > 0 THEN
        RAISE EXCEPTION 'golf_demo_apply: % % rows hang off a % row that is not the demo team''s',
          v_bad, p_table, v_parent.parent_table
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  -- Key every item once.
  EXECUTE pg_catalog.format(
    'SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(''k'', %s, ''h'', e->>''hash'', ''row'', e->''row''))
       FROM pg_catalog.jsonb_array_elements($1) AS e',
    helm_private.golf_demo_key_sql(p_table, '(e->''row''->>%L)'))
    INTO v_keyed USING p_items;
  IF (SELECT pg_catalog.count(DISTINCT x->>'k') FROM pg_catalog.jsonb_array_elements(v_keyed) AS x)
     <> pg_catalog.jsonb_array_length(v_keyed) THEN
    RAISE EXCEPTION 'golf_demo_apply: the same % key appears twice in one call', p_table;
  END IF;

  -- A key that exists but is not in the ledger is someone else's row: skip it.
  SELECT pg_catalog.string_agg(pg_catalog.format('t.%1$I = r.%1$I', c), ' AND ') INTO v_join
    FROM pg_catalog.unnest(v_pk) AS c;
  EXECUTE pg_catalog.format(
    'SELECT coalesce(pg_catalog.array_agg(x->>''k''), ''{}''::text[])
       FROM pg_catalog.jsonb_array_elements($1) AS x
      WHERE EXISTS (
              SELECT 1 FROM pg_catalog.jsonb_populate_record(NULL::public.%1$I, x->''row'') AS r
              JOIN public.%1$I AS t ON %2$s)
        AND NOT EXISTS (
              SELECT 1 FROM helm_private.golf_demo_ledger AS l
               WHERE l.team_id = $2 AND l.table_name = $3 AND l.row_key = x->>''k'')',
    p_table, v_join)
    INTO v_skipped USING v_keyed, p_team, p_table;

  SELECT coalesce(pg_catalog.jsonb_agg(x->'row'), '[]'::jsonb) INTO v_rows
    FROM pg_catalog.jsonb_array_elements(v_keyed) AS x
   WHERE NOT ((x->>'k') = ANY (v_skipped));
  IF pg_catalog.jsonb_array_length(v_rows) = 0 THEN
    RETURN pg_catalog.jsonb_build_object('written', 0, 'skipped', pg_catalog.to_jsonb(v_skipped));
  END IF;

  PERFORM helm_private.golf_demo_marks(p_table);

  SELECT pg_catalog.string_agg(pg_catalog.format('%1$I = EXCLUDED.%1$I', c), ', ') INTO v_update
    FROM pg_catalog.unnest(v_cols) AS c
   WHERE NOT (c = ANY (v_pk));
  EXECUTE pg_catalog.format(
    'WITH w AS (
       INSERT INTO public.%1$I AS t (%2$s)
       SELECT %2$s FROM pg_catalog.jsonb_populate_recordset(NULL::public.%1$I, $1)
       ON CONFLICT (%3$s) DO %4$s
       RETURNING %5$s AS k
     )
     SELECT coalesce(pg_catalog.array_agg(w.k), ''{}''::text[]) FROM w',
    p_table,
    (SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c), ', ') FROM pg_catalog.unnest(v_cols) AS c),
    (SELECT pg_catalog.string_agg(pg_catalog.quote_ident(c), ', ') FROM pg_catalog.unnest(v_pk) AS c),
    CASE WHEN v_update IS NULL THEN 'NOTHING' ELSE 'UPDATE SET ' || v_update END,
    helm_private.golf_demo_key_sql(p_table, 't.%I::text'))
    INTO v_written USING v_rows;

  INSERT INTO helm_private.golf_demo_ledger AS l (team_id, table_name, row_key, row_hash, generator_version, written_at)
  SELECT p_team, p_table, x->>'k', x->>'h', p_version, pg_catalog.now()
    FROM pg_catalog.jsonb_array_elements(v_keyed) AS x
   WHERE (x->>'k') = ANY (v_written)
  ON CONFLICT (team_id, table_name, row_key) DO UPDATE
    SET row_hash = EXCLUDED.row_hash,
        generator_version = EXCLUDED.generator_version,
        written_at = EXCLUDED.written_at;

  RETURN pg_catalog.jsonb_build_object(
    'written', pg_catalog.cardinality(v_written),
    'skipped', pg_catalog.to_jsonb(v_skipped));
END
$_$;


ALTER FUNCTION "public"."golf_demo_apply"("p_team" "uuid", "p_table" "text", "p_items" "jsonb", "p_version" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_demo_begin"("p_team" "uuid", "p_prune" boolean DEFAULT true) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_table text;
  v_match text;
  v_n integer;
  v_pruned integer := 0;
  v_tables jsonb;
BEGIN
  PERFORM helm_private.golf_demo_check(p_team, NULL);

  FOREACH v_table IN ARRAY CASE WHEN p_prune THEN helm_private.golf_demo_tables() ELSE '{}'::text[] END LOOP
    SELECT pg_catalog.string_agg(
             pg_catalog.format('t.%I = pg_catalog.split_part(l.row_key, ''|'', %s)::%s', pk.col, pk.ord, pk.typ),
             ' AND ' ORDER BY pk.ord)
      INTO v_match
      FROM helm_private.golf_demo_pk(v_table) AS pk;
    EXECUTE pg_catalog.format(
      'DELETE FROM helm_private.golf_demo_ledger AS l
        WHERE l.team_id = $1 AND l.table_name = $2
          AND NOT EXISTS (SELECT 1 FROM public.%I AS t WHERE %s)',
      v_table, v_match)
      USING p_team, v_table;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_pruned := v_pruned + v_n;
  END LOOP;

  IF p_prune THEN
    DELETE FROM helm_private.golf_demo_ledger AS l
     WHERE l.team_id = p_team AND l.table_name = 'golf_rounds#finished'
       AND NOT EXISTS (SELECT 1 FROM public.golf_rounds AS r WHERE r.id = l.row_key::uuid);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_pruned := v_pruned + v_n;
  END IF;

  SELECT coalesce(pg_catalog.jsonb_object_agg(s.table_name, s.keys), '{}'::jsonb)
    INTO v_tables
    FROM (
      SELECT l.table_name, pg_catalog.jsonb_object_agg(l.row_key, l.row_hash) AS keys
        FROM helm_private.golf_demo_ledger AS l
       WHERE l.team_id = p_team
       GROUP BY l.table_name
    ) AS s;

  RETURN pg_catalog.jsonb_build_object('pruned', v_pruned, 'tables', v_tables);
END
$_$;


ALTER FUNCTION "public"."golf_demo_begin"("p_team" "uuid", "p_prune" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_demo_finish_rounds"("p_team" "uuid", "p_rounds" "jsonb", "p_version" integer) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_round record;
  v_player uuid;
  v_players uuid[] := '{}';
  v_done integer := 0;
BEGIN
  PERFORM helm_private.golf_demo_check(p_team, NULL);
  IF pg_catalog.jsonb_typeof(p_rounds) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'golf_demo_finish_rounds: rounds must be a JSON array of {id, hash}';
  END IF;
  IF pg_catalog.jsonb_array_length(p_rounds) > 50 THEN
    RAISE EXCEPTION 'golf_demo_finish_rounds: at most 50 rounds per call';
  END IF;

  FOR v_round IN
    SELECT r.id, r.player_id, x->>'hash' AS hash
      FROM pg_catalog.jsonb_array_elements(p_rounds) AS x
      JOIN public.golf_rounds AS r ON r.id = (x->>'id')::uuid
     WHERE r.team_id = p_team
       AND coalesce(x->>'hash', '') <> ''
       AND EXISTS (
         SELECT 1 FROM helm_private.golf_demo_ledger AS l
          WHERE l.team_id = p_team AND l.table_name = 'golf_rounds' AND l.row_key = r.id::text)
     ORDER BY r.round_date, r.id
  LOOP
    -- Each stats function may set its own mark; set ours again before each.
    PERFORM helm_private.golf_demo_marks('golf_rounds');
    PERFORM public.recompute_golf_round_totals(v_round.id);
    UPDATE public.golf_rounds SET status = status WHERE id = v_round.id AND status = 'completed';
    PERFORM helm_private.golf_demo_marks('golf_rounds');
    PERFORM public.recalculate_round_strokes_gained(v_round.id);
    INSERT INTO helm_private.golf_demo_ledger AS l (team_id, table_name, row_key, row_hash, generator_version, written_at)
    VALUES (p_team, 'golf_rounds#finished', v_round.id::text, v_round.hash, p_version, pg_catalog.now())
    ON CONFLICT (team_id, table_name, row_key) DO UPDATE
      SET row_hash = EXCLUDED.row_hash,
          generator_version = EXCLUDED.generator_version,
          written_at = EXCLUDED.written_at;
    v_players := pg_catalog.array_append(v_players, v_round.player_id);
    v_done := v_done + 1;
  END LOOP;

  FOR v_player IN SELECT DISTINCT p FROM pg_catalog.unnest(v_players) AS p LOOP
    PERFORM helm_private.golf_demo_marks('golf_rounds');
    PERFORM public.update_player_stats_strokes_gained(v_player);
    PERFORM helm_private.golf_demo_marks('golf_rounds');
    PERFORM public.refresh_player_stats_cache(v_player);
  END LOOP;

  RETURN v_done;
END
$$;


ALTER FUNCTION "public"."golf_demo_finish_rounds"("p_team" "uuid", "p_rounds" "jsonb", "p_version" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_demo_remove"("p_team" "uuid", "p_table" "text", "p_keys" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_owned jsonb;
  v_join text;
  v_team text := '';
  v_removed integer;
  v_match text;
  v_players uuid[] := '{}';
  v_player uuid;
BEGIN
  PERFORM helm_private.golf_demo_check(p_team, p_table);
  IF pg_catalog.jsonb_typeof(p_keys) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'golf_demo_remove: keys must be a JSON array of primary-key objects';
  END IF;
  IF pg_catalog.jsonb_array_length(p_keys) = 0 THEN
    RETURN 0;
  END IF;
  IF pg_catalog.jsonb_array_length(p_keys) > 5000 THEN
    RAISE EXCEPTION 'golf_demo_remove: at most 5000 keys per call';
  END IF;

  -- Only rows the generator wrote for the demo team.
  EXECUTE pg_catalog.format(
    'SELECT coalesce(pg_catalog.jsonb_agg(e), ''[]''::jsonb)
       FROM pg_catalog.jsonb_array_elements($1) AS e
      WHERE EXISTS (
        SELECT 1 FROM helm_private.golf_demo_ledger AS l
         WHERE l.team_id = $2 AND l.table_name = $3 AND l.row_key = %s)',
    helm_private.golf_demo_key_sql(p_table, '(e->>%L)'))
    INTO v_owned USING p_keys, p_team, p_table;
  IF pg_catalog.jsonb_array_length(v_owned) = 0 THEN
    RETURN 0;
  END IF;

  SELECT pg_catalog.string_agg(pg_catalog.format('t.%1$I = r.%1$I', pk.col), ' AND ' ORDER BY pk.ord) INTO v_join
    FROM helm_private.golf_demo_pk(p_table) AS pk;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS a
     WHERE a.attrelid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table))
       AND a.attname = 'team_id' AND a.attnum > 0 AND NOT a.attisdropped
  ) THEN
    v_team := ' AND t.team_id = $2';
  END IF;

  PERFORM helm_private.golf_demo_marks(p_table);
  IF p_table = 'golf_rounds' THEN
    -- The round lifecycle guard keeps completed rounds as permanent history,
    -- and under the owner-write mark it skips a DELETE without an error (it
    -- returns NEW, which a delete does not have). So a generator round is set
    -- aside first (status 'abandoned', which the mark allows), then deleted
    -- without the mark: the guard lets a round that is neither completed nor
    -- in progress go, and no discard tombstone or live broadcast fires.
    WITH gone AS (
      UPDATE public.golf_rounds AS t
         SET status = 'abandoned'
        FROM pg_catalog.jsonb_populate_recordset(NULL::public.golf_rounds, v_owned) AS r
       WHERE t.id = r.id AND t.team_id = p_team
      RETURNING t.player_id
    )
    SELECT coalesce(pg_catalog.array_agg(DISTINCT gone.player_id), '{}') INTO v_players FROM gone;
    PERFORM pg_catalog.set_config('helm.golf_lifecycle_write', '', true);
  END IF;
  EXECUTE pg_catalog.format(
    'DELETE FROM public.%1$I AS t
      USING pg_catalog.jsonb_populate_recordset(NULL::public.%1$I, $1) AS r
      WHERE %2$s%3$s',
    p_table, v_join, v_team)
    USING v_owned, p_team;
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  -- Forget only the rows that are gone: a row a trigger kept stays in the
  -- ledger, so the next run tries again instead of losing track of it.
  SELECT pg_catalog.string_agg(
           pg_catalog.format('t.%I = pg_catalog.split_part(l.row_key, ''|'', %s)::%s', pk.col, pk.ord, pk.typ),
           ' AND ' ORDER BY pk.ord)
    INTO v_match
    FROM helm_private.golf_demo_pk(p_table) AS pk;
  EXECUTE pg_catalog.format(
    'DELETE FROM helm_private.golf_demo_ledger AS l
      USING pg_catalog.jsonb_array_elements($1) AS e
      WHERE l.team_id = $2 AND l.table_name = $3 AND l.row_key = %s
        AND NOT EXISTS (SELECT 1 FROM public.%I AS t WHERE %s)',
    helm_private.golf_demo_key_sql(p_table, '(e->>%L)'), p_table, v_match)
    USING v_owned, p_team, p_table;

  IF p_table = 'golf_rounds' THEN
    DELETE FROM helm_private.golf_demo_ledger AS l
     WHERE l.team_id = p_team AND l.table_name = 'golf_rounds#finished'
       AND NOT EXISTS (SELECT 1 FROM public.golf_rounds AS r WHERE r.id = l.row_key::uuid);
    -- The season figures of the players whose rounds went.
    FOREACH v_player IN ARRAY v_players LOOP
      PERFORM helm_private.golf_demo_marks('golf_rounds');
      PERFORM public.update_player_stats_strokes_gained(v_player);
      PERFORM helm_private.golf_demo_marks('golf_rounds');
      PERFORM public.refresh_player_stats_cache(v_player);
    END LOOP;
  END IF;

  RETURN v_removed;
END
$_$;


ALTER FUNCTION "public"."golf_demo_remove"("p_team" "uuid", "p_table" "text", "p_keys" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_demo_apply"("p_team" "uuid", "p_table" "text", "p_items" "jsonb", "p_version" integer) IS 'Demo generator only (service_role): upsert rows of one generator table for the demo team, never overwriting a row the generator did not write. See src/lib/golf/demo/writer.ts.';
COMMENT ON FUNCTION "public"."golf_demo_begin"("p_team" "uuid", "p_prune" boolean) IS 'Demo generator only (service_role): drop ledger rows whose table row is gone (unless p_prune is false), then return the ledger.';
COMMENT ON FUNCTION "public"."golf_demo_finish_rounds"("p_team" "uuid", "p_rounds" "jsonb", "p_version" integer) IS 'Demo generator only (service_role): recompute totals, stats cache and strokes gained for generator rounds.';
COMMENT ON FUNCTION "public"."golf_demo_remove"("p_team" "uuid", "p_table" "text", "p_keys" "jsonb") IS 'Demo generator only (service_role): delete rows the generator wrote for the demo team.';

-- Clubhouse Bridge signals: held migration 20261124090000
-- (clubhouse_bridge_signals.sql), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-11-25 by pg_dump of the file applied to a scratch Postgres 16
-- with stub tables (PR #2611, branch bridge/pr1-spine).

CREATE OR REPLACE FUNCTION "public"."clubhouse_bucket_quantile"("p_buckets" integer[], "p_q" numeric) RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    with b as (
        select
            t.n,
            t.i,
            sum(t.n) over (order by t.i) as cum,
            sum(t.n) over () as total
        from unnest(p_buckets) with ordinality as t (n, i)
    )
    select (array[
        50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500,
        10000, 20000, 30000, 60000, 600000
    ])[b.i]
    from b
    where b.total > 0 and b.cum >= ceil(b.total * p_q)
    order by b.i
    limit 1;
$$;

ALTER FUNCTION "public"."clubhouse_bucket_quantile"("p_buckets" integer[], "p_q" numeric) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clubhouse_forget_user"("p_user" "uuid") RETURNS integer
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    with changed as (
        update public.clubhouse_signal_hourly
        set user_ids = array_remove(user_ids, p_user)
        where p_user = any(user_ids)
        returning 1
    )
    select count(*)::integer from changed;
$$;

ALTER FUNCTION "public"."clubhouse_forget_user"("p_user" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clubhouse_ingest_signals"("p_batch" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    select public.clubhouse_ingest_signals_v2(p_batch);
$$;

ALTER FUNCTION "public"."clubhouse_ingest_signals"("p_batch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clubhouse_ingest_signals_v2"("p_batch" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare
    v_uuid constant text :=
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
    v_session jsonb := p_batch -> 'session';
    v_session_id text := v_session ->> 'session_id';
    v_user_id uuid;
    v_team_id uuid;
    v_session_ok boolean := true;
    v_failures integer := 0;
    v_hourly integer := 0;
    v_events integer := 0;
    v_drift integer := 0;
begin
    if v_session_id is not null then
        -- A user or team that is gone (or an id the client made up, or one
        -- that is not a uuid) is dropped, not raised: one bad id must not
        -- lose the batch.
        select u.id into v_user_id
        from public.users as u
        where
            (v_session ->> 'user_id') ~ v_uuid
            and u.id = (v_session ->> 'user_id')::uuid;

        -- is_golf_team_coach / is_golf_team_player read auth.uid(), which is
        -- null for the service role, so the same membership test is written
        -- out here against the verified user.
        select t.id into v_team_id
        from public.golf_teams as t
        where
            v_user_id is not null
            and (v_session ->> 'team_id') ~ v_uuid
            and t.id = (v_session ->> 'team_id')::uuid
            and (
                exists (
                    select 1
                    from public.golf_team_coach_staff as gtcs
                    inner join public.golf_coaches as gc
                        on gtcs.coach_id = gc.id
                    where gtcs.team_id = t.id and gc.user_id = v_user_id
                )
                or exists (
                    select 1
                    from public.golf_team_members as gtm
                    inner join public.golf_players as gp
                        on gtm.player_id = gp.id
                    where
                        gtm.team_id = t.id
                        and gp.user_id = v_user_id
                        and gtm.status = 'active'
                )
            );

        insert into public.clubhouse_sessions as s (
            session_id, user_id, role, team_id, platform, release,
            started_at, last_at, ended_at, pages, signal_count,
            failure_count, replay_id
        )
        values (
            v_session_id,
            v_user_id,
            v_session ->> 'role',
            v_team_id,
            v_session ->> 'platform',
            v_session ->> 'release',
            (v_session ->> 'first_at')::timestamptz,
            (v_session ->> 'last_at')::timestamptz,
            case
                when (v_session ->> 'ended')::boolean
                    then (v_session ->> 'last_at')::timestamptz
            end,
            coalesce(
                array(
                    select jsonb_array_elements_text(v_session -> 'pages')
                ),
                '{}'
            ),
            (v_session ->> 'count')::integer,
            (v_session ->> 'failures')::integer,
            v_session ->> 'replay_id'
        )
        on conflict (session_id) do update set
            user_id = coalesce(s.user_id, excluded.user_id),
            team_id = coalesce(excluded.team_id, s.team_id),
            role = excluded.role,
            release = excluded.release,
            started_at = least(s.started_at, excluded.started_at),
            last_at = greatest(s.last_at, excluded.last_at),
            ended_at = coalesce(excluded.ended_at, s.ended_at),
            pages = (
                select coalesce(array_agg(distinct p order by p), '{}')
                from unnest(s.pages || excluded.pages) as p
            ),
            signal_count = s.signal_count + excluded.signal_count,
            failure_count = s.failure_count + excluded.failure_count,
            replay_id = coalesce(excluded.replay_id, s.replay_id)
        -- A session already owned by another user is left as it is.
        where s.user_id is null or s.user_id is not distinct from excluded.user_id
        returning s.failure_count into v_failures;

        -- No row back: the WHERE above refused the update. v_failures is
        -- left null by RETURNING INTO, so it is reset here.
        v_session_ok := found;
        v_failures := coalesce(v_failures, 0);

        -- The timeline is kept only where something went wrong.
        if v_session_ok and v_failures > 0 then
            insert into public.clubhouse_session_events (
                session_id, seq, sent_at, kind, outcome, code, bridge_id,
                page_id, act, action_id, control_id, duration_ms,
                server_code, message, trail, drift
            )
            select
                v_session_id,
                (e ->> 'seq')::integer,
                (e ->> 'at')::timestamptz,
                e ->> 'kind',
                e ->> 'outcome',
                e ->> 'code',
                (e ->> 'bridge_id')::integer,
                e ->> 'page_id',
                e ->> 'act',
                e ->> 'action_id',
                e ->> 'control_id',
                (e ->> 'duration_ms')::integer,
                e ->> 'server_code',
                left(e ->> 'message', 2000),
                -- The route sends trail: null for an envelope without one,
                -- and `?` is true for a key whose value is JSON null.
                case
                    when jsonb_typeof(e -> 'trail') = 'array'
                        then array(
                            select jsonb_array_elements_text(e -> 'trail')
                        )
                end,
                coalesce(
                    array(select jsonb_array_elements_text(e -> 'drift')),
                    '{}'
                )
            from jsonb_array_elements(coalesce(p_batch -> 'events', '[]')) as e
            on conflict (session_id, seq) do nothing;
            get diagnostics v_events = row_count;
        end if;
    end if;

    insert into public.clubhouse_signal_hourly as h (
        bucket_hour, code, kind, outcome, act, role, platform, release,
        bridge_id, page_id, route, signal_count, user_ids, duration_buckets,
        p50_ms, p95_ms, p99_ms, first_at, last_at
    )
    select
        (r ->> 'hour')::timestamptz,
        coalesce(r ->> 'code', ''),
        r ->> 'kind',
        coalesce(r ->> 'outcome', ''),
        coalesce(r ->> 'act', ''),
        r ->> 'role',
        r ->> 'platform',
        r ->> 'release',
        (r ->> 'bridge_id')::integer,
        coalesce(r ->> 'page_id', ''),
        -- The screen, as the route kept it: '' when the client sent none or
        -- one the graph does not list on its page.
        left(coalesce(r ->> 'route', ''), 160),
        (r ->> 'count')::bigint,
        -- A refused session's sender is not attributed.
        case
            when v_session_ok then coalesce(
                array(
                    select distinct u::uuid
                    from jsonb_array_elements_text(r -> 'user_ids') as u
                    limit 500
                ),
                '{}'
            )
            else '{}'::uuid[]
        end,
        coalesce(
            array(
                select n::integer
                from jsonb_array_elements_text(r -> 'buckets')
                    with ordinality as x (n, i)
                order by x.i
            ),
            '{}'
        ),
        null,
        null,
        null,
        (r ->> 'first_at')::timestamptz,
        (r ->> 'last_at')::timestamptz
    from jsonb_array_elements(coalesce(p_batch -> 'hourly', '[]')) as r
    on conflict (
        bucket_hour, code, kind, outcome, act, page_id, route, role, platform,
        release
    )
    do update set
        signal_count = h.signal_count + excluded.signal_count,
        bridge_id = coalesce(excluded.bridge_id, h.bridge_id),
        user_ids = (
            select coalesce(array_agg(distinct u), '{}')
            from (
                select u
                from unnest(h.user_ids || excluded.user_ids) as u
                limit 500
            ) as capped
        ),
        duration_buckets = case
            when cardinality(h.duration_buckets) = 0
                then excluded.duration_buckets
            when cardinality(excluded.duration_buckets) = 0
                then h.duration_buckets
            else (
                select array_agg(
                    coalesce(z.a, 0) + coalesce(z.b, 0) order by z.i
                )
                from unnest(h.duration_buckets, excluded.duration_buckets)
                    with ordinality as z (a, b, i)
            )
        end,
        first_at = least(h.first_at, excluded.first_at),
        last_at = greatest(h.last_at, excluded.last_at);
    get diagnostics v_hourly = row_count;

    -- Percentiles follow the merged histogram of every row this batch touched.
    update public.clubhouse_signal_hourly as h
    set
        p50_ms = public.clubhouse_bucket_quantile(h.duration_buckets, 0.50),
        p95_ms = public.clubhouse_bucket_quantile(h.duration_buckets, 0.95),
        p99_ms = public.clubhouse_bucket_quantile(h.duration_buckets, 0.99)
    from jsonb_array_elements(coalesce(p_batch -> 'hourly', '[]')) as r
    where
        h.bucket_hour = (r ->> 'hour')::timestamptz
        and h.code = coalesce(r ->> 'code', '')
        and h.kind = r ->> 'kind'
        and h.outcome = coalesce(r ->> 'outcome', '')
        and h.act = coalesce(r ->> 'act', '')
        and h.page_id = coalesce(r ->> 'page_id', '')
        and h.route = left(coalesce(r ->> 'route', ''), 160)
        and h.role = r ->> 'role'
        and h.platform = r ->> 'platform'
        and h.release = r ->> 'release'
        and cardinality(h.duration_buckets) > 0;

    insert into public.clubhouse_drift as d (
        kind, code, release, drift_count, first_seen, last_seen
    )
    select
        r ->> 'kind',
        r ->> 'code',
        r ->> 'release',
        (r ->> 'count')::bigint,
        (r ->> 'first_seen')::timestamptz,
        (r ->> 'last_seen')::timestamptz
    from jsonb_array_elements(coalesce(p_batch -> 'drift', '[]')) as r
    on conflict (kind, code, release) do update set
        drift_count = d.drift_count + excluded.drift_count,
        first_seen = least(d.first_seen, excluded.first_seen),
        last_seen = greatest(d.last_seen, excluded.last_seen);
    get diagnostics v_drift = row_count;

    return jsonb_build_object(
        'hourly', v_hourly,
        'events', v_events,
        'drift', v_drift,
        'failures', v_failures,
        'session_refused', not v_session_ok
    );
end;
$_$;

ALTER FUNCTION "public"."clubhouse_ingest_signals_v2"("p_batch" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."clubhouse_signals_prune"() RETURNS "void"
    LANGUAGE "sql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
    delete from public.clubhouse_signal_hourly
    where bucket_hour < now() - interval '180 days';
    delete from public.clubhouse_drift
    where last_seen < now() - interval '180 days';
    delete from public.clubhouse_session_events
    where received_at < now() - interval '14 days';
    delete from public.clubhouse_sessions
    where last_at < now() - interval '30 days';
$$;

ALTER FUNCTION "public"."clubhouse_signals_prune"() OWNER TO "postgres";

-- The daily pg_cron job clubhouse-signals-prune (25 4 * * *) is scheduled by
-- the migration and is not declarative.

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_player_body"(
    p_body jsonb,
    p_player uuid
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_me text := p_player::text;
  v_gid text;
  v_groups jsonb;
  v_blocks jsonb := '[]'::jsonb;
  b jsonb;
  v_stations jsonb;
  v_ids jsonb;
  v_grid jsonb;
  v_row jsonb;
  v_cols int[];
  v_n int;
  v_turns int;
  v_t int;
  v_i int;
  v_cell text;
  v_keep jsonb;
BEGIN
  IF p_body IS NULL OR pg_catalog.jsonb_typeof(p_body) <> 'object' THEN
    RETURN NULL;
  END IF;

  -- The caller's group: the first that lists them (as model.ts finds it).
  SELECT g.value ->> 'id' INTO v_gid
    FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(p_body -> 'groups') = 'array'
             THEN p_body -> 'groups' ELSE '[]'::jsonb END)
        WITH ORDINALITY AS g(value, ord)
   WHERE pg_catalog.jsonb_typeof(g.value -> 'players') = 'array'
     AND (g.value -> 'players') ? v_me
   ORDER BY g.ord
   LIMIT 1;

  -- Groups in their order; any group but the caller's is an empty stub.
  SELECT COALESCE(pg_catalog.jsonb_agg(
      CASE WHEN v_gid IS NOT NULL AND g.value ->> 'id' = v_gid THEN g.value
           ELSE pg_catalog.jsonb_build_object('id', '_' || g.ord, 'name', '',
               'players', '[]'::jsonb, 'savedGroupId', NULL)
      END ORDER BY g.ord), '[]'::jsonb)
    INTO v_groups
    FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(p_body -> 'groups') = 'array'
             THEN p_body -> 'groups' ELSE '[]'::jsonb END)
        WITH ORDINALITY AS g(value, ord);

  FOR b IN
    SELECT x.value
      FROM pg_catalog.jsonb_array_elements(
          CASE WHEN pg_catalog.jsonb_typeof(p_body -> 'blocks') = 'array'
               THEN p_body -> 'blocks' ELSE '[]'::jsonb END)
          WITH ORDINALITY AS x(value, ord)
     ORDER BY x.ord
  LOOP
    IF pg_catalog.jsonb_typeof(b) <> 'object' THEN
      CONTINUE;
    END IF;
    b := b - 'why' - 'coach_why';

    IF b ->> 'kind' = 'own' THEN
      b := pg_catalog.jsonb_set(b, '{lines}', '{}'::jsonb);

    ELSIF b ->> 'kind' = 'stations' THEN
      v_stations := CASE WHEN pg_catalog.jsonb_typeof(b -> 'stations') = 'array'
          THEN b -> 'stations' ELSE '[]'::jsonb END;
      v_ids := CASE WHEN pg_catalog.jsonb_typeof(b -> 'groupIds') = 'array'
          THEN b -> 'groupIds' ELSE '[]'::jsonb END;
      v_n := pg_catalog.jsonb_array_length(v_stations);

      IF pg_catalog.jsonb_typeof(b -> 'grid') = 'array' THEN
        v_grid := b -> 'grid';
      ELSE
        -- autoGrid (model.ts): [turn][station]; group i starts at station i and
        --   moves one station a turn; a later group overwrites an earlier one.
        v_turns := CASE WHEN pg_catalog.jsonb_typeof(b -> 'turns') = 'number'
            THEN GREATEST(0, (b ->> 'turns')::numeric::int) ELSE 0 END;
        v_grid := '[]'::jsonb;
        FOR v_t IN 0 .. v_turns - 1 LOOP
          SELECT COALESCE(pg_catalog.jsonb_agg(
              COALESCE((
                SELECT gi.value #>> '{}'
                  FROM pg_catalog.jsonb_array_elements(v_ids)
                      WITH ORDINALITY AS gi(value, ord)
                 WHERE v_n > 0 AND ((gi.ord - 1 + v_t) % v_n) = s.i
                 ORDER BY gi.ord DESC
                 LIMIT 1), '') ORDER BY s.i), '[]'::jsonb)
            INTO v_row
            FROM pg_catalog.generate_series(0, v_n - 1) AS s(i);
          v_grid := v_grid || pg_catalog.jsonb_build_array(v_row);
        END LOOP;
      END IF;

      -- The station columns the caller's group is at in any turn.
      SELECT COALESCE(pg_catalog.array_agg(DISTINCT c.ord::int - 1), '{}')
        INTO v_cols
        FROM pg_catalog.jsonb_array_elements(v_grid) AS r(value)
        CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
            CASE WHEN pg_catalog.jsonb_typeof(r.value) = 'array'
                 THEN r.value ELSE '[]'::jsonb END)
            WITH ORDINALITY AS c(value, ord)
       WHERE v_gid IS NOT NULL AND c.value #>> '{}' = v_gid
         AND c.ord <= v_n;

      -- Those columns only, in order, with every other group's cell blanked.
      SELECT COALESCE(pg_catalog.jsonb_agg((
          SELECT COALESCE(pg_catalog.jsonb_agg(
              CASE WHEN c.value #>> '{}' = v_gid THEN c.value
                   ELSE '""'::jsonb END
              ORDER BY c.ord), '[]'::jsonb)
            FROM pg_catalog.jsonb_array_elements(
                CASE WHEN pg_catalog.jsonb_typeof(r.value) = 'array'
                     THEN r.value ELSE '[]'::jsonb END)
                WITH ORDINALITY AS c(value, ord)
           WHERE (c.ord::int - 1) = ANY (v_cols)
        ) ORDER BY r.ord), '[]'::jsonb)
        INTO v_grid
        FROM pg_catalog.jsonb_array_elements(v_grid)
            WITH ORDINALITY AS r(value, ord);

      SELECT COALESCE(pg_catalog.jsonb_agg(s.value ORDER BY s.ord), '[]'::jsonb)
        INTO v_keep
        FROM pg_catalog.jsonb_array_elements(v_stations)
            WITH ORDINALITY AS s(value, ord)
       WHERE (s.ord::int - 1) = ANY (v_cols);

      b := b || pg_catalog.jsonb_build_object(
          'stations', v_keep,
          'grid', v_grid,
          'groupIds', CASE WHEN v_gid IS NOT NULL AND v_ids ? v_gid
              THEN pg_catalog.jsonb_build_array(v_gid) ELSE '[]'::jsonb END);

    ELSIF b ->> 'kind' = 'course'
        AND pg_catalog.jsonb_typeof(b -> 'pairings') = 'array' THEN
      SELECT COALESCE(pg_catalog.jsonb_agg(
          CASE WHEN pg_catalog.jsonb_typeof(p.value -> 'players') = 'array'
                    AND (p.value -> 'players') ? v_me
               THEN p.value
               ELSE pg_catalog.jsonb_build_object('teeMin', p.value -> 'teeMin',
                   'players', '[]'::jsonb)
          END ORDER BY p.ord), '[]'::jsonb)
        INTO v_keep
        FROM pg_catalog.jsonb_array_elements(b -> 'pairings')
            WITH ORDINALITY AS p(value, ord);
      b := pg_catalog.jsonb_set(b, '{pairings}', v_keep);
    END IF;

    v_blocks := v_blocks || pg_catalog.jsonb_build_array(b);
  END LOOP;

  RETURN (p_body - 'why' - 'coach_why' - 'variants' - 'lines')
    || pg_catalog.jsonb_build_object(
      'players', CASE
          WHEN pg_catalog.jsonb_typeof(p_body -> 'players') = 'array'
              AND (p_body -> 'players') ? v_me
          THEN pg_catalog.jsonb_build_array(v_me)
          ELSE '[]'::jsonb
      END,
      'groups', v_groups,
      'blocks', v_blocks);
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_player_body"(jsonb, uuid) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_player_rows"(
    p_team uuid,
    p_plan uuid,
    p_from timestamptz,
    p_to timestamptz
)
RETURNS TABLE (
    plan_id uuid,
    version integer,
    title text,
    kind text,
    event_id uuid,
    team_id uuid,
    body jsonb,
    published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT v.plan_id, v.version, v.title, v.kind, v.event_id, v.team_id,
         public.golf_practice_plan_player_body(v.body, me.player_id),
         v.published_at
    FROM public.golf_practice_plan_versions v
    CROSS JOIN LATERAL (
      SELECT gp.id AS player_id
        FROM public.golf_team_members m
        JOIN public.golf_players gp ON gp.id = m.player_id
       WHERE m.team_id = v.team_id
         AND m.status = 'active'::public.team_member_status
         AND gp.user_id = (SELECT auth.uid())
       ORDER BY (gp.id = v.for_player_id) DESC NULLS LAST, gp.id
       LIMIT 1
    ) me
   WHERE v.is_live
     AND (p_team IS NULL OR v.team_id = p_team)
     -- Unscoped (NULL team): only the caller's own active teams are scanned;
     --   the membership join below decides who reads either way.
     AND (p_team IS NOT NULL OR p_plan IS NOT NULL
          OR v.team_id IN (SELECT public.get_current_player_team_ids()))
     AND (p_plan IS NULL OR v.plan_id = p_plan)
     AND (
       -- R20: an event plan whose practice was called off is no plan to a
       --   player (the coach's live version stays until taken down). The
       --   window is applied here, before the cap below.
       (v.kind = 'event' AND EXISTS (
         SELECT 1 FROM public.golf_events e
          WHERE e.id = v.event_id
            AND e.status IS DISTINCT FROM 'cancelled'
            AND e.cancelled_at IS NULL
            AND (p_to IS NULL OR e.start_time < p_to)
            AND (p_from IS NULL OR e.end_time >= p_from
                 OR e.start_time >= p_from)
       ))
       OR (v.kind = 'makeup' AND p_from IS NULL AND p_to IS NULL AND EXISTS (
         SELECT 1 FROM public.golf_players gp
          WHERE gp.id = v.for_player_id AND gp.user_id = (SELECT auth.uid())
       ))
     )
   ORDER BY v.published_at DESC, v.plan_id
   LIMIT 200;
$$;

ALTER FUNCTION "public"."golf_practice_plan_player_rows"(uuid, uuid, timestamptz, timestamptz) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_player_live"(
    p_team_id uuid DEFAULT NULL,
    p_from timestamptz DEFAULT NULL,
    p_to timestamptz DEFAULT NULL
)
RETURNS TABLE (
    plan_id uuid,
    version integer,
    title text,
    kind text,
    event_id uuid,
    team_id uuid,
    body jsonb,
    published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM public.golf_practice_plan_player_rows(p_team_id, NULL, p_from,
      p_to);
$$;

ALTER FUNCTION "public"."golf_practice_plan_player_live"(uuid, timestamptz, timestamptz) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_player_view"(
    p_plan_id uuid
)
RETURNS TABLE (
    plan_id uuid,
    version integer,
    title text,
    kind text,
    event_id uuid,
    team_id uuid,
    body jsonb,
    published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM public.golf_practice_plan_player_rows(NULL, p_plan_id, NULL,
      NULL)
   WHERE p_plan_id IS NOT NULL;
$$;

ALTER FUNCTION "public"."golf_practice_plan_player_view"(uuid) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_version_is_live"(
    p_plan_id uuid,
    p_version integer
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_practice_plan_versions v
     WHERE v.plan_id = p_plan_id AND v.version = p_version AND v.is_live
  );
$$;

ALTER FUNCTION "public"."golf_practice_plan_version_is_live"(uuid, integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plans_publish_at_clear"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.published_version IS DISTINCT FROM OLD.published_version
      OR NEW.taken_down_at IS DISTINCT FROM OLD.taken_down_at THEN
    NEW.publish_at := NULL;
    NEW.publish_at_set_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_practice_plans_publish_at_clear"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_set_publish_at"(
    p_plan_id uuid,
    p_publish_at timestamptz
)
RETURNS timestamptz
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_plan public.golf_practice_plans%ROWTYPE;
  v_event public.golf_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_plan
      FROM public.golf_practice_plans p WHERE p.id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_golf_team_coach(v_plan.team_id) THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_publish_at IS NULL THEN
    UPDATE public.golf_practice_plans p
       SET publish_at = NULL, publish_at_set_by = NULL
     WHERE p.id = v_plan.id;
    RETURN NULL;
  END IF;

  IF v_plan.kind <> 'event' THEN
    RAISE EXCEPTION 'practice_plan_schedule_kind';
  END IF;
  IF v_plan.status = 'published' AND NOT v_plan.edited_after_publish THEN
    RAISE EXCEPTION 'practice_plan_schedule_nothing';
  END IF;
  SELECT * INTO v_event FROM public.golf_events e WHERE e.id = v_plan.event_id;
  IF v_event.status = 'cancelled' OR v_event.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'practice_plan_event_cancelled';
  END IF;
  IF COALESCE(v_event.all_day, false) THEN
    RAISE EXCEPTION 'practice_plan_all_day';
  END IF;
  IF p_publish_at <= pg_catalog.now() THEN
    RAISE EXCEPTION 'practice_plan_schedule_past';
  END IF;
  IF p_publish_at >= v_event.start_time THEN
    RAISE EXCEPTION 'practice_plan_schedule_late';
  END IF;

  UPDATE public.golf_practice_plans p
     SET publish_at = p_publish_at, publish_at_set_by = v_uid
   WHERE p.id = v_plan.id;
  RETURN p_publish_at;
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_set_publish_at"(uuid, timestamptz) OWNER TO "postgres";

-- Practice (HELD 20261217200000): a plan's own time (O-2). golf_practice_plan_cards reads the plan's own time first.
CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_set_time"(
    p_plan_id uuid,
    p_starts_at timestamptz,
    p_ends_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_plan public.golf_practice_plans%ROWTYPE;
  v_event public.golf_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_plan
      FROM public.golf_practice_plans p WHERE p.id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_golf_team_coach(v_plan.team_id) THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_starts_at IS NULL THEN
    IF p_ends_at IS NOT NULL THEN
      RAISE EXCEPTION 'practice_plan_time_shape';
    END IF;
    UPDATE public.golf_practice_plans p
       SET starts_at = NULL, ends_at = NULL,
           updated_by = v_uid, updated_at = pg_catalog.now()
     WHERE p.id = v_plan.id;
    RETURN;
  END IF;

  IF v_plan.kind <> 'event' OR v_plan.event_id IS NULL THEN
    RAISE EXCEPTION 'practice_plan_time_kind';
  END IF;
  IF p_ends_at IS NOT NULL AND p_ends_at <= p_starts_at THEN
    RAISE EXCEPTION 'practice_plan_time_shape';
  END IF;
  SELECT * INTO v_event FROM public.golf_events e WHERE e.id = v_plan.event_id;
  IF NOT FOUND OR v_event.status = 'cancelled'
      OR v_event.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'practice_plan_event_cancelled';
  END IF;
  IF COALESCE(v_event.all_day, false) THEN
    RAISE EXCEPTION 'practice_plan_all_day';
  END IF;

  UPDATE public.golf_practice_plans p
     SET starts_at = p_starts_at, ends_at = p_ends_at,
         updated_by = v_uid, updated_at = pg_catalog.now()
   WHERE p.id = v_plan.id;
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_set_time"(uuid, timestamptz, timestamptz) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_windows"(
    p_event_ids uuid[]
)
RETURNS TABLE (event_id uuid, starts_at timestamptz, ends_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.event_id, p.starts_at, p.ends_at
    FROM public.golf_practice_plans p
   WHERE p.event_id = ANY (p_event_ids[1:200])
     AND p.kind = 'event'
     AND p.starts_at IS NOT NULL
     AND (public.is_golf_team_coach(p.team_id)
         OR (p.status = 'published'
             AND public.is_golf_team_player(p.team_id)));
$$;

ALTER FUNCTION "public"."golf_practice_plan_windows"(uuid[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_events_shift_practice_plan_time"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.start_time IS NOT NULL AND OLD.start_time IS NOT NULL
      AND NEW.start_time IS DISTINCT FROM OLD.start_time THEN
    UPDATE public.golf_practice_plans p
       SET starts_at = p.starts_at + (NEW.start_time - OLD.start_time),
           ends_at = p.ends_at + (NEW.start_time - OLD.start_time)
     WHERE p.event_id = NEW.id
       AND p.starts_at IS NOT NULL;
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."golf_events_shift_practice_plan_time"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_versions_own_time"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_starts timestamptz;
  v_ends timestamptz;
BEGIN
  IF NEW.kind = 'event' AND pg_catalog.jsonb_typeof(NEW.body) = 'object' THEN
    SELECT p.starts_at, p.ends_at INTO v_starts, v_ends
      FROM public.golf_practice_plans p WHERE p.id = NEW.plan_id;
    IF v_starts IS NOT NULL THEN
      NEW.body := NEW.body || pg_catalog.jsonb_build_object(
          'eventStart', v_starts, 'eventEnd', v_ends);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_versions_own_time"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_versions_score_format"()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_drill record;
BEGIN
  IF pg_catalog.jsonb_typeof(NEW.body) = 'object'
     AND pg_catalog.jsonb_typeof(NEW.body -> 'drills') = 'object' THEN
    FOR v_drill IN
      SELECT c.key, d.score_format
        FROM pg_catalog.jsonb_each(NEW.body -> 'drills') AS c(key, value)
        JOIN public.golf_team_drills d
          ON d.team_id = NEW.team_id
         AND c.key = 'team:' || d.id::text
       WHERE pg_catalog.jsonb_typeof(c.value) = 'object'
    LOOP
      NEW.body := pg_catalog.jsonb_set(
          NEW.body, ARRAY['drills', v_drill.key, 'scoreFormat'],
          COALESCE(v_drill.score_format, 'null'::jsonb), true);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_versions_score_format"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_cards"(p_plan_ids uuid[])
RETURNS TABLE (
    plan_id uuid, state text, title text, live_version integer,
    published_at timestamptz,
    event_start timestamptz, event_end timestamptz, event_location text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id,
         CASE WHEN e.status = 'cancelled' THEN 'cancelled'
              WHEN p.status = 'published'
                  AND p.published_version > 1 THEN 'updated'
              WHEN p.status = 'published' THEN 'published'
              ELSE 'taken_down' END,
         p.title,
         CASE WHEN p.status = 'published' THEN p.published_version END,
         p.published_at,
         COALESCE(p.starts_at, e.start_time),
         CASE WHEN p.starts_at IS NOT NULL THEN p.ends_at ELSE e.end_time END,
         e.location
    FROM public.golf_practice_plans p
    JOIN public.golf_events e ON e.id = p.event_id
   WHERE p.id = ANY (p_plan_ids[1:50])
     AND p.kind = 'event'
     AND p.first_published_at IS NOT NULL
     AND (public.is_golf_team_coach(p.team_id)
         OR public.is_golf_team_player(p.team_id));
$$;

ALTER FUNCTION "public"."golf_practice_plan_cards"(uuid[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_publish_scheduled"(
    p_plan_id uuid,
    p_expected_version integer,
    p_changes jsonb,
    p_notified boolean
)
RETURNS TABLE (
    published_version integer, published_at timestamptz,
    document_id uuid, first_publish boolean, recipients jsonb
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan public.golf_practice_plans%ROWTYPE;
  v_event public.golf_events%ROWTYPE;
BEGIN
  SELECT * INTO v_plan
      FROM public.golf_practice_plans p
     WHERE p.id = p_plan_id
       AND p.publish_at IS NOT NULL
       AND p.publish_at <= pg_catalog.now()
       FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'practice_plan_not_due';
  END IF;
  IF p_expected_version IS DISTINCT FROM v_plan.version THEN
    RAISE EXCEPTION 'practice_plan_stale';
  END IF;
  -- A practice called off (either flag) or already started since the time
  --   was set is never published: the refusal has a reason, so the cron
  --   clears the schedule and tells the coach once.
  SELECT * INTO v_event FROM public.golf_events e WHERE e.id = v_plan.event_id;
  IF NOT FOUND OR v_event.status = 'cancelled'
      OR v_event.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'practice_plan_event_cancelled';
  END IF;
  IF v_event.start_time <= pg_catalog.now() THEN
    RAISE EXCEPTION 'practice_plan_schedule_late';
  END IF;
  -- The publish below reads auth.uid(): for this transaction only, the
  --   request is the coach who set the time (both the claims object and the
  --   older single-claim setting, whichever auth.uid() reads).
  PERFORM pg_catalog.set_config('request.jwt.claims',
      pg_catalog.jsonb_build_object('sub', v_plan.publish_at_set_by,
          'role', 'authenticated')::text, true);
  PERFORM pg_catalog.set_config('request.jwt.claim.sub',
      v_plan.publish_at_set_by::text, true);
  RETURN QUERY
    SELECT * FROM public.golf_practice_plan_publish(p_plan_id,
        p_expected_version, p_changes, p_notified);
END;
$$;

ALTER FUNCTION "public"."golf_practice_plan_publish_scheduled"(uuid, integer, jsonb, boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_clear_publish_at"(
    p_plan_id uuid,
    p_publish_at timestamptz
)
RETURNS uuid
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH cleared AS (
    SELECT p.id, p.publish_at_set_by
      FROM public.golf_practice_plans p
     WHERE p.id = p_plan_id AND p.publish_at = p_publish_at
       FOR UPDATE
  ), done AS (
    UPDATE public.golf_practice_plans p
       SET publish_at = NULL, publish_at_set_by = NULL
      FROM cleared c
     WHERE p.id = c.id
    RETURNING c.publish_at_set_by
  )
  SELECT publish_at_set_by FROM done;
$$;

ALTER FUNCTION "public"."golf_practice_plan_clear_publish_at"(uuid, timestamptz) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_line_done_set"(
    p_plan_id uuid, p_block_id text, p_done boolean
)
RETURNS timestamptz
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_team uuid;
  v_player uuid;
  v_version integer;
  v_at timestamptz;
BEGIN
  IF v_uid IS NULL OR p_plan_id IS NULL OR p_block_id IS NULL
      OR p_done IS NULL THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;
  -- The caller's own line, in the live version, of a practice not called off
  --   (a make-up has no event and is never cancelled).
  SELECT l.team_id, l.player_id, l.version
    INTO v_team, v_player, v_version
    FROM public.golf_practice_plan_lines l
    JOIN public.golf_practice_plan_versions v
      ON v.plan_id = l.plan_id AND v.version = l.version AND v.is_live
    JOIN public.golf_players gp
      ON gp.id = l.player_id AND gp.user_id = v_uid
    LEFT JOIN public.golf_events e ON e.id = v.event_id
   WHERE l.plan_id = p_plan_id
     AND l.block_id = p_block_id
     AND (v.event_id IS NULL OR (e.id IS NOT NULL
         AND e.status IS DISTINCT FROM 'cancelled'
         AND e.cancelled_at IS NULL))
   LIMIT 1;
  IF v_player IS NULL OR NOT public.is_golf_team_player(v_team) THEN
    RAISE EXCEPTION 'practice_plan_forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_done THEN
    -- Marking twice keeps the first time it was done.
    INSERT INTO public.golf_practice_plan_line_done AS d
        (plan_id, player_id, team_id, block_id, version)
    VALUES (p_plan_id, v_player, v_team, p_block_id, v_version)
    ON CONFLICT (plan_id, player_id, block_id)
    DO UPDATE SET version = EXCLUDED.version
    RETURNING d.done_at INTO v_at;
    RETURN v_at;
  END IF;
  DELETE FROM public.golf_practice_plan_line_done d
   WHERE d.plan_id = p_plan_id AND d.player_id = v_player
     AND d.block_id = p_block_id;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."golf_practice_line_done_set"(uuid, text, boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_plan_scored_drills"(
    p_plan uuid
)
RETURNS TABLE (
    team_id uuid,
    block_id text,
    drill_id uuid,
    name text,
    score_format jsonb,
    scoring jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT ON (b.ord, d.id)
         v.team_id, b.value ->> 'id', d.id,
         CASE WHEN f.frozen THEN COALESCE(f.card ->> 'name', d.name)
              ELSE d.name END,
         f.score_format,
         CASE WHEN f.frozen THEN NULLIF(f.card -> 'scoring', 'null'::jsonb)
              ELSE d.scoring END
    FROM public.golf_practice_plan_versions v
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(v.body -> 'blocks') = 'array'
             THEN v.body -> 'blocks' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS b(value, ord)
    CROSS JOIN LATERAL (
      SELECT b.value -> 'drill' AS ref
       WHERE b.value ->> 'kind' = 'team'
      UNION ALL
      SELECT s.value -> 'drill'
        FROM pg_catalog.jsonb_array_elements(
            CASE WHEN b.value ->> 'kind' = 'stations'
                     AND pg_catalog.jsonb_typeof(b.value -> 'stations') = 'array'
                 THEN b.value -> 'stations' ELSE '[]'::jsonb END
        ) AS s(value)
    ) r
    JOIN public.golf_team_drills d
      ON d.team_id = v.team_id
     AND r.ref ->> 'src' = 'team'
     AND d.id::text = r.ref ->> 'id'
    CROSS JOIN LATERAL (
      SELECT c.card,
             COALESCE(c.card ? 'scoreFormat', false) AS frozen,
             CASE WHEN COALESCE(c.card ? 'scoreFormat', false)
                  THEN NULLIF(c.card -> 'scoreFormat', 'null'::jsonb)
                  ELSE d.score_format END AS score_format
        FROM (SELECT v.body -> 'drills' -> ('team:' || d.id::text) AS card) c
    ) f
   WHERE v.plan_id = p_plan
     AND v.is_live
     AND f.score_format IS NOT NULL
     AND (SELECT auth.uid()) IS NOT NULL
     AND (
       public.is_golf_team_coach(v.team_id)
       OR (
         public.is_golf_team_player(v.team_id)
         AND (
           (v.kind = 'event' AND EXISTS (
              SELECT 1 FROM public.golf_events e
               WHERE e.id = v.event_id
                 AND COALESCE(e.status, '') <> 'cancelled'
                 AND e.cancelled_at IS NULL))
           OR (v.kind = 'makeup' AND EXISTS (
              SELECT 1 FROM public.golf_players gp
               WHERE gp.id = v.for_player_id
                 AND gp.user_id = (SELECT auth.uid())))
         )
       )
     )
   ORDER BY b.ord, d.id;
$$;

ALTER FUNCTION "public"."golf_practice_plan_scored_drills"(uuid) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_drill_result_record"(
    p_plan uuid,
    p_block text,
    p_drill uuid,
    p_player uuid,
    p_value integer
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_team uuid;
  v_format jsonb;
  v_coach boolean;
  v_version integer;
  v_attempts integer;
  v_opens timestamptz;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'practice_score_forbidden' USING ERRCODE = '42501';
  END IF;
  -- The access rules live in one place: the read players and coaches share.
  SELECT s.team_id, s.score_format INTO v_team, v_format
    FROM public.golf_practice_plan_scored_drills(p_plan) s
   WHERE s.block_id = p_block AND s.drill_id = p_drill
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'practice_score_unavailable';
  END IF;
  v_coach := public.is_golf_team_coach(v_team);
  IF NOT v_coach AND NOT EXISTS (
    SELECT 1 FROM public.golf_players gp
     WHERE gp.id = p_player AND gp.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'practice_score_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.golf_team_members m
     WHERE m.team_id = v_team AND m.player_id = p_player
       AND m.status = 'active'::public.team_member_status
  ) THEN
    RAISE EXCEPTION 'practice_score_player_not_on_team';
  END IF;
  -- A player's score waits for the practice to start: the plan's own start,
  --   or its calendar event's. A coach may enter one early; a make-up has no
  --   start, and a player does it when they can.
  IF NOT v_coach THEN
    SELECT COALESCE(p.starts_at, e.start_time) INTO v_opens
      FROM public.golf_practice_plans p
      JOIN public.golf_events e ON e.id = p.event_id
     WHERE p.id = p_plan AND p.kind = 'event';
    IF v_opens > pg_catalog.now() THEN
      RAISE EXCEPTION 'practice_score_early';
    END IF;
  END IF;
  SELECT v.version INTO v_version
    FROM public.golf_practice_plan_versions v
   WHERE v.plan_id = p_plan AND v.is_live;
  IF v_format ->> 'type' = 'makes' THEN
    v_attempts := (v_format ->> 'attempts')::integer;
    IF p_value IS NULL OR p_value < 0 OR p_value > v_attempts THEN
      RAISE EXCEPTION 'practice_score_value';
    END IF;
  ELSE
    v_attempts := NULL;
    IF p_value IS NULL OR p_value < -1000 OR p_value > 1000 THEN
      RAISE EXCEPTION 'practice_score_value';
    END IF;
  END IF;
  -- A player never replaces a score their coach entered. The check is the
  --   conflict update's own WHERE, read against the row it locked, so it
  --   holds when a coach's first score lands while the player's is on its
  --   way (a read before the insert finds no row then, and locks nothing).
  --   A refused update returns no row.
  INSERT INTO public.golf_practice_drill_results AS r
      (team_id, plan_id, version, block_id, drill_id, player_id, format,
       value, attempts, entered_by)
  VALUES
      (v_team, p_plan, v_version, p_block, p_drill, p_player,
       v_format ->> 'type', p_value, v_attempts, v_uid)
  ON CONFLICT (plan_id, block_id, drill_id, player_id) DO UPDATE
     SET version = excluded.version,
         format = excluded.format,
         value = excluded.value,
         attempts = excluded.attempts,
         entered_by = excluded.entered_by,
         entered_at = pg_catalog.now()
   WHERE v_coach OR r.entered_by = v_uid
  RETURNING r.id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'practice_score_coach_entered';
  END IF;
  RETURN v_id;
END;
$$;

ALTER FUNCTION "public"."golf_practice_drill_result_record"(uuid, text, uuid, uuid, integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_practice_drill_result_dates"(
    p_plans uuid[]
)
RETURNS TABLE (plan_id uuid, practice_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, COALESCE(p.starts_at, e.start_time)
    FROM public.golf_practice_plans p
    JOIN public.golf_events e ON e.id = p.event_id
   WHERE p.id = ANY (p_plans)
     AND p.kind = 'event'
     AND (SELECT auth.uid()) IS NOT NULL
     AND (
       public.is_golf_team_coach(p.team_id)
       OR EXISTS (
         SELECT 1
           FROM public.golf_practice_drill_results r
           JOIN public.golf_players gp ON gp.id = r.player_id
          WHERE r.plan_id = p.id
            AND gp.user_id = (SELECT auth.uid()))
     );
$$;

ALTER FUNCTION "public"."golf_practice_drill_result_dates"(uuid[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_events_plan_same_team"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  plan_team uuid;
BEGIN
  IF NEW.plan_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT p.team_id INTO plan_team
  FROM public.golf_practice_plans AS p
  WHERE p.id = NEW.plan_id;
  IF plan_team IS DISTINCT FROM NEW.team_id THEN
    RAISE EXCEPTION 'golf_events.plan_id must name a plan of the same team'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."golf_coachhelm_shown_reads"("p_team_id" "uuid", "p_since" timestamp with time zone) RETURNS TABLE("insight_id" "uuid", "last_shown_at" timestamp with time zone, "shown_ladder" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with latest as (
    select e.insight_id, max(e.shown_at) as last_shown_at
    from public.golf_insight_exposure as e
    join public.golf_team_members as gtm
      on gtm.player_id = e.player_id
     and gtm.team_id = p_team_id
     and gtm.status = 'active'::public.team_member_status
    where public.is_golf_team_coach(p_team_id)
      and e.shown_at >= p_since
      and e.insight_id is not null
      and (e.surface is null or e.surface not in ('hub_signal'))
    group by e.insight_id
  )
  select
    l.insight_id,
    l.last_shown_at,
    (
      select x.rank_factors ->> 'ladder'
      from public.golf_insight_exposure as x
      join public.golf_team_members as g
        on g.player_id = x.player_id
       and g.team_id = p_team_id
       and g.status = 'active'::public.team_member_status
      where x.insight_id = l.insight_id
        and x.shown_at = l.last_shown_at
        and (x.surface is null or x.surface not in ('hub_signal'))
      limit 1
    ) as shown_ladder
  from latest as l;
$$;

ALTER FUNCTION "public"."golf_coachhelm_shown_reads"("p_team_id" "uuid", "p_since" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_coachhelm_shown_reads"("p_team_id" "uuid", "p_since" timestamp with time zone) IS 'CoachHelm Track record (Slice 6b, flag coachhelm_track_record_v1): one row per read shown to the team since p_since, with its newest exposure time and the ladder that exposure recorded. Leaves out hub_signal exposures, which no screen drew (DF-P-04). Coaches of the team only; no rows for anyone else.';

CREATE OR REPLACE FUNCTION "public"."admin_auto_resolve_error_fingerprints"("p_items" "jsonb") RETURNS TABLE("ord" integer, "recorded" boolean, "error_message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
declare
  v_item jsonb;
  v_ord bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a json array' using errcode = '22023';
  end if;

  for v_item, v_ord in
    select e.value, e.idx
    from jsonb_array_elements(p_items) with ordinality as e(value, idx)
    order by e.idx
  loop
    ord := (v_ord - 1)::integer;
    recorded := null;
    error_message := null;
    begin
      recorded := public.admin_auto_resolve_error_fingerprint(
        v_item ->> 'fingerprint',
        (v_item ->> 'last_seen_at')::timestamptz,
        v_item ->> 'fixed_in_sha',
        v_item ->> 'note'
      );
    exception when others then
      recorded := null;
      error_message := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

ALTER FUNCTION "public"."admin_auto_resolve_error_fingerprints"("p_items" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."admin_auto_resolve_error_fingerprints"("p_items" "jsonb") IS 'Bulk admin_auto_resolve_error_fingerprint: one call for a whole triage close. Calls the single function per item, in order, each in its own subtransaction; returns (ord, recorded, error_message) per item. service_role only.';

CREATE OR REPLACE FUNCTION "public"."golf_round_tracked_holes"("p_round_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('round_id', t.round_id, 'first', t.first_holes, 'any', t.any_holes)
      order by t.round_id
    ),
    '[]'::jsonb
  )
  from (
    select
      s.round_id,
      count(distinct s.hole_number) filter (where s.shot_number = 1)::integer as first_holes,
      count(distinct s.hole_number)::integer as any_holes
    from public.golf_shots s
    where s.round_id = any(p_round_ids)
      and s.shot_type is not null
      and s.lie_before is not null
      and s.distance_to_hole_before > 0
      and (
        s.distance_to_hole_after is not null
        or s.putt_made = true
        or s.result in ('holed', 'hole')
      )
    group by s.round_id
  ) t;
$$;

ALTER FUNCTION "public"."golf_round_tracked_holes"("p_round_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_round_tracked_holes"("p_round_ids" "uuid"[]) IS 'Per round: distinct holes with a usable first shot and with any usable shot (the Clubhouse measured-rounds read). SECURITY INVOKER: golf_shots RLS applies.';

CREATE OR REPLACE FUNCTION "public"."golf_round_putts"("p_round_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(s.round_id, s.putt_distance_feet, s.putt_made)
      order by s.id
    ),
    '[]'::jsonb
  )
  from public.golf_shots s
  where s.round_id = any(p_round_ids)
    and s.putt_made is not null
    and s.putt_distance_feet >= 0
    and s.putt_distance_feet <= 120;
$$;

ALTER FUNCTION "public"."golf_round_putts"("p_round_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_round_putts"("p_round_ids" "uuid"[]) IS 'Every putt with a 0-120 ft distance and a result on the given rounds, as [round_id, feet, made] ordered by shot id (the Clubhouse putt-band read). SECURITY INVOKER: golf_shots RLS applies.';

-- App Store 1.2 reports and blocks (HELD 20261216120000).
CREATE OR REPLACE FUNCTION "public"."golf_blocked_between"("p_a" "uuid", "p_b" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
      from public.golf_user_blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b)
        or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

ALTER FUNCTION "public"."golf_blocked_between"("p_a" "uuid", "p_b" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_blocked_between"("p_a" "uuid", "p_b" "uuid") IS 'True when p_a and p_b have blocked each other in either direction. service_role only: the server refuses a new one-to-one thread with it.';

CREATE OR REPLACE FUNCTION "public"."golf_block_user"("p_blocked" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_blocked is null or p_blocked = v_uid then
    raise exception 'You can''t block yourself' using errcode = '22023';
  end if;
  if not exists (
    select 1
      from public.golf_conversation_participants mine
      join public.golf_conversation_participants theirs
        on theirs.conversation_id = mine.conversation_id
     where mine.user_id = v_uid
       and theirs.user_id = p_blocked
  ) then
    raise exception 'You can only block someone you share a conversation with'
      using errcode = 'P0002';
  end if;
  insert into public.golf_user_blocks (blocker_id, blocked_id)
  values (v_uid, p_blocked)
  on conflict (blocker_id, blocked_id) do nothing;
  return true;
end
$$;

ALTER FUNCTION "public"."golf_block_user"("p_blocked" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_block_user"("p_blocked" "uuid") IS 'The caller blocks someone they share a golf conversation with. Idempotent.';

CREATE OR REPLACE FUNCTION "public"."golf_blocked_people"() RETURNS TABLE("blocked_id" "uuid", "created_at" timestamp with time zone, "shares_conversation" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select b.blocked_id,
         b.created_at,
         exists (
           select 1
             from public.golf_conversation_participants mine
             join public.golf_conversation_participants theirs
               on theirs.conversation_id = mine.conversation_id
            where mine.user_id = b.blocker_id
              and theirs.user_id = b.blocked_id
         )
    from public.golf_user_blocks b
   where b.blocker_id = (select auth.uid())
   order by b.created_at desc;
$$;

ALTER FUNCTION "public"."golf_blocked_people"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_blocked_people"() IS 'The caller''s blocks, newest first, each with whether the two still share a golf conversation (the server names only those who do).';

CREATE OR REPLACE FUNCTION "public"."golf_report_message"("p_message_id" "uuid", "p_reason" "text", "p_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_msg record;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_reason is null
     or p_reason not in ('harassment', 'hate', 'sexual', 'violence', 'spam', 'other') then
    raise exception 'Choose a reason for the report' using errcode = '22023';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'The note is too long (500 characters at most)' using errcode = '22023';
  end if;

  select m.id, m.sender_id, m.content, m.is_deleted, m.has_attachments,
         m.created_at, m.conversation_id, c.team_id
    into v_msg
    from public.golf_messages m
    join public.golf_conversations c on c.id = m.conversation_id
   where m.id = p_message_id
     and exists (
       select 1
         from public.golf_conversation_participants p
        where p.conversation_id = m.conversation_id
          and p.user_id = v_uid
     );

  if not found then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  if v_msg.sender_id = v_uid then
    raise exception 'You can''t report your own message' using errcode = '22023';
  end if;
  if coalesce(v_msg.is_deleted, false) then
    raise exception 'This message was already removed' using errcode = '22023';
  end if;
  if v_msg.team_id is null then
    raise exception 'This conversation has no team' using errcode = '22023';
  end if;

  -- A second report of the same message returns the first (and does not count).
  select r.id into v_id
    from public.golf_content_reports r
   where r.reporter_id = v_uid and r.message_id = v_msg.id;
  if v_id is not null then
    return v_id;
  end if;

  -- At most 20 reports per reporter per hour: each one emails the ops inbox.
  if (
    select pg_catalog.count(*)
      from public.golf_content_reports r
     where r.reporter_id = v_uid
       and r.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 20 then
    raise exception 'Too many reports in the last hour'
      using errcode = '54000', hint = 'golf_report_rate_limit';
  end if;

  insert into public.golf_content_reports (
    reporter_id, team_id, content_type, message_id, conversation_id,
    reported_user_id, reason, note, content_snapshot,
    snapshot_has_attachments, message_created_at
  ) values (
    v_uid, v_msg.team_id, 'message', v_msg.id, v_msg.conversation_id,
    v_msg.sender_id, p_reason, v_note,
    pg_catalog.left(coalesce(v_msg.content, ''), 6000),
    coalesce(v_msg.has_attachments, false), v_msg.created_at
  )
  on conflict (reporter_id, message_id) do nothing
  returning id into v_id;

  if v_id is null then
    select r.id into v_id
      from public.golf_content_reports r
     where r.reporter_id = v_uid and r.message_id = v_msg.id;
  end if;
  return v_id;
end
$$;

ALTER FUNCTION "public"."golf_report_message"("p_message_id" "uuid", "p_reason" "text", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_report_message"("p_message_id" "uuid", "p_reason" "text", "p_note" "text") IS 'Report a team message the caller can see and did not send. Copies the text into the report. Idempotent per reporter and message.';

CREATE OR REPLACE FUNCTION "public"."golf_moderate_delete_message"("p_message_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_uid uuid := (select auth.uid());
  v_msg record;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select m.id, m.sender_id, m.content, m.kind, m.is_deleted,
         m.conversation_id, c.team_id
    into v_msg
    from public.golf_messages m
    join public.golf_conversations c on c.id = m.conversation_id
   where m.id = p_message_id
     and exists (
       select 1
         from public.golf_conversation_participants p
        where p.conversation_id = m.conversation_id
          and p.user_id = v_uid
     );

  if not found then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  if v_msg.team_id is null or not public.is_golf_team_coach(v_msg.team_id) then
    raise exception 'Only a coach of this team can remove messages'
      using errcode = '42501';
  end if;
  if coalesce(v_msg.is_deleted, false) then
    -- Already removed (by its sender or another coach): still close its reports.
    update public.golf_content_reports r
       set status = 'actioned', resolved_at = pg_catalog.now(), resolved_by = v_uid
     where r.message_id = v_msg.id and r.status = 'open';
    return true;
  end if;

  update public.golf_messages m
     set is_deleted = true,
         content = '',
         payload = case when m.kind = 'poll' then null else m.payload end
   where m.id = v_msg.id;

  update public.golf_content_reports r
     set status = 'actioned', resolved_at = pg_catalog.now(), resolved_by = v_uid
   where r.message_id = v_msg.id and r.status = 'open';

  insert into public.audit_log (user_id, action, table_name, record_id, old_data, new_data)
  values (
    v_uid, 'golf_message_removed_by_coach', 'golf_messages', v_msg.id,
    pg_catalog.jsonb_build_object(
      'content', v_msg.content,
      'sender_id', v_msg.sender_id,
      'conversation_id', v_msg.conversation_id,
      'team_id', v_msg.team_id
    ),
    pg_catalog.jsonb_build_object('is_deleted', true)
  );
  return true;
end
$$;

ALTER FUNCTION "public"."golf_moderate_delete_message"("p_message_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_moderate_delete_message"("p_message_id" "uuid") IS 'A coach of the conversation''s team, in the conversation, removes a message (soft delete, as the sender''s own). Closes open reports of it; logs to audit_log.';

CREATE OR REPLACE FUNCTION "public"."golf_messages_removed_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.is_deleted is distinct from old.is_deleted
     or new.content is distinct from old.content
     or new.payload is distinct from old.payload then
    raise exception 'This message was removed and can''t be changed'
      using errcode = '42501', hint = 'golf_message_removed';
  end if;
  return new;
end
$$;

ALTER FUNCTION "public"."golf_messages_removed_guard"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_messages_removed_guard"() IS 'Client sessions cannot un-delete or rewrite a removed golf message (App Store 1.2: a coach''s removal sticks).';

CREATE OR REPLACE FUNCTION "public"."set_golf_trip_travelers"("p_trip_id" "uuid", "p_whole_team" boolean, "p_player_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  -- Whole team keeps no list: one kept beside it would go stale.
  v_ids uuid[] := CASE WHEN p_whole_team THEN '{}'::uuid[] ELSE coalesce(p_player_ids, '{}'::uuid[]) END;
BEGIN
  IF p_whole_team IS NULL THEN
    RAISE EXCEPTION 'whole team or a list of players is required' USING ERRCODE = '22004';
  END IF;

  UPDATE public.golf_travel_itineraries SET whole_team = p_whole_team WHERE id = p_trip_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a trip you can change' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.golf_trip_travelers WHERE trip_id = p_trip_id AND NOT (player_id = ANY (v_ids));
  INSERT INTO public.golf_trip_travelers (trip_id, player_id)
  SELECT p_trip_id, x FROM unnest(v_ids) AS x
  ON CONFLICT DO NOTHING;
END;
$$;

ALTER FUNCTION "public"."set_golf_trip_travelers"("p_trip_id" "uuid", "p_whole_team" boolean, "p_player_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_task_assigned_to_me"("p_task_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_task_assignments a
    JOIN public.golf_players p ON p.id = a.player_id
    WHERE a.task_id = p_task_id AND p.user_id = (SELECT auth.uid())
  );
$$;

ALTER FUNCTION "public"."golf_task_assigned_to_me"("p_task_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_trip_has_me"("p_trip_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.golf_travel_itineraries t
    JOIN public.golf_team_members m ON m.team_id = t.team_id
    JOIN public.golf_players p ON p.id = m.player_id
    WHERE t.id = p_trip_id
      AND p.user_id = (SELECT auth.uid())
      AND CASE
        WHEN t.whole_team THEN true
        WHEN t.whole_team IS FALSE THEN EXISTS (
          SELECT 1 FROM public.golf_trip_travelers x
          WHERE x.trip_id = t.id AND x.player_id = p.id
        )
        WHEN t.event_id IS NULL THEN true
        ELSE EXISTS (
          SELECT 1 FROM public.golf_event_attendance e
          WHERE e.event_id = t.event_id AND e.player_id = p.id
        )
      END
  );
$$;

ALTER FUNCTION "public"."golf_trip_has_me"("p_trip_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."golf_team_trips_in_brief"("p_team_id" "uuid") RETURNS TABLE("id" "uuid", "event_id" "uuid", "event_name" "text", "destination" "text", "departure_date" "date", "return_date" "date")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT t.id, t.event_id, t.event_name::text, t.destination::text, t.departure_date, t.return_date
  FROM public.golf_travel_itineraries t
  WHERE t.team_id = p_team_id
    AND t.is_test IS NOT TRUE
    AND public.is_golf_team_player(p_team_id)
    AND NOT public.golf_trip_has_me(t.id)
  ORDER BY t.departure_date, t.id;
$$;

ALTER FUNCTION "public"."golf_team_trips_in_brief"("p_team_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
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

ALTER FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."hidden_from_me"("p_message" "public"."golf_messages") IS 'Whether the signed-in caller hid this message: they reported it, or blocked its sender. A coach''s post in their own Team Channel stays (the app covers it). Read as a column of golf_messages.';

CREATE OR REPLACE FUNCTION "public"."golf_participants_seat_start"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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

ALTER FUNCTION "public"."golf_participants_seat_start"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_participants_seat_start"() IS 'Before insert on golf_conversation_participants: a seat in a conversation that already has messages starts now, or at the start the person adding chose, never earlier than their own.';

CREATE OR REPLACE FUNCTION "public"."golf_my_seat_starts"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT COALESCE(jsonb_object_agg(p.conversation_id, p.sees_from), '{}'::jsonb)
  FROM public.golf_conversation_participants p
  WHERE p.user_id = auth.uid() AND p.sees_from IS NOT NULL;
$$;

ALTER FUNCTION "public"."golf_my_seat_starts"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_my_seat_starts"() IS 'The signed-in person''s own seat starts by conversation, for the golf_messages read rule. Conversations they read in full are left out.';

CREATE OR REPLACE FUNCTION "public"."golf_deleted_message_files"("p_message_id" "uuid") RETURNS TABLE("storage_path" "text", "verdict" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT DISTINCT
    a.storage_path,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM public.golf_content_reports r
        WHERE r.message_id = m.id
      ) THEN 'reported'
      WHEN a.storage_path !~ (
        '^conversations/' || m.conversation_id::text || '/' || m.id::text
        || '/[0-9]{10,16}_[A-Za-z0-9._-]+$'
      ) THEN 'other_place'
      WHEN EXISTS (
        SELECT 1 FROM public.golf_message_attachments x
        WHERE x.storage_path = a.storage_path AND x.message_id <> m.id
      ) THEN 'shared'
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = 'golf-attachments' AND o.name = a.storage_path
      ) THEN 'gone'
      WHEN NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = 'golf-attachments'
          AND o.name = a.storage_path
          AND o.owner = m.sender_id
      ) THEN 'other_owner'
      ELSE 'remove'
    END
  FROM public.golf_messages m
  JOIN public.golf_message_attachments a ON a.message_id = m.id
  WHERE m.id = p_message_id AND m.is_deleted IS TRUE
  ORDER BY 1;
$$;

ALTER FUNCTION "public"."golf_deleted_message_files"("p_message_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_deleted_message_files"("p_message_id" "uuid") IS 'For the server only: the files a deleted golf message names, each with whether it may be removed. Only a file its sender uploaded, in that message''s own folder, that no other message names and nobody reported, says remove.';

CREATE OR REPLACE FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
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

ALTER FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."golf_message_file_readable"("p_name" "text", "p_owner" "uuid") IS 'Whether the signed-in person may open a file in golf-attachments: they uploaded it, or they can read a message, not deleted, that carries it and was sent by its uploader.';

-- From 20261223090000_golf_account_suspensions.sql (HELD)
CREATE OR REPLACE FUNCTION "public"."golf_is_suspended"()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_account_suspensions AS s
    WHERE s.user_id = (SELECT auth.uid())
  );
$$;

-- From 20261223090300_golf_group_rename_and_hand_over.sql (HELD)
CREATE OR REPLACE FUNCTION "public"."golf_rename_group"(p_conversation_id uuid, p_title text)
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

CREATE OR REPLACE FUNCTION "public"."golf_hand_over_group"(p_conversation_id uuid, p_new_owner uuid)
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

CREATE OR REPLACE FUNCTION "public"."golf_group_admin_ready"()
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$ SELECT true $$;

-- From 20261223090400_golf_message_edit_window.sql (HELD)
-- Runs as the caller, so current_user says whether a client is editing.
CREATE OR REPLACE FUNCTION "public"."golf_messages_edit_window"()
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

CREATE OR REPLACE FUNCTION "public"."golf_messages_keep_history"()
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

-- From 20261223090500_golf_group_departures.sql (HELD)
CREATE OR REPLACE FUNCTION "public"."golf_participants_clear_departure"()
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

-- From 20261223090700_golf_message_rules.sql (HELD)
CREATE OR REPLACE FUNCTION "public"."golf_messages_rules"()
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

CREATE OR REPLACE FUNCTION "public"."golf_conversation_can_leave"(p_conversation_id uuid)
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

CREATE OR REPLACE FUNCTION "public"."request_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb", "p_seen_shots" "uuid"[], "p_seen_corrections" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_round public.golf_rounds%ROWTYPE;
  v_before jsonb;
  v_team uuid;
  v_waits boolean;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;

  PERFORM set_config('lock_timeout', '3s', true);
  BEGIN
    SELECT r.* INTO v_round
    FROM public.golf_rounds AS r
    WHERE r.id = p_round_id
    FOR UPDATE;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'busy');
  END;

  -- Someone else's round answers as a missing one does.
  IF v_round.id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.golf_players AS p
    WHERE p.id = v_round.player_id AND p.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;
  IF v_round.status IS DISTINCT FROM 'completed' THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_finished');
  END IF;

  v_before := helm_private.golf_hole_snapshot(p_round_id, p_hole_number);
  IF v_before IS NULL OR v_before #>> '{hole,score}' IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'no_shots');
  END IF;
  -- The player answers for the hole they were shown. A correction gives every
  -- shot a new row, and one that waits is a new correction, so a screen opened
  -- before either would put an older hole over the newer one.
  IF (
    SELECT array_agg(s.id ORDER BY s.id) FROM public.golf_shots AS s
    WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number
  ) IS DISTINCT FROM (
    SELECT array_agg(x.id ORDER BY x.id) FROM unnest(p_seen_shots) AS x (id)
  ) OR (
    SELECT count(*) FROM public.golf_round_corrections AS c
    WHERE c.round_id = p_round_id AND c.hole_number = p_hole_number
  ) IS DISTINCT FROM p_seen_corrections::bigint THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'hole_changed');
  END IF;
  -- recompute_golf_round_totals leaves the score alone on a card that is not
  -- whole, and a hole that moves under a score that does not is worse than none.
  IF (
    SELECT count(*) FILTER (WHERE h.score IS NOT NULL)
    FROM public.golf_holes AS h WHERE h.round_id = p_round_id
  ) IS DISTINCT FROM v_round.holes_played::bigint
  OR EXISTS (
    SELECT 1 FROM public.golf_holes AS h
    WHERE h.round_id = p_round_id AND h.score IS NULL
  ) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'card_not_whole');
  END IF;
  IF NOT helm_private.golf_correction_is_whole(p_hole_number, p_after) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_whole');
  END IF;
  -- Posted with fewer shots than strokes: the score is counted from the shots
  -- from here on, so a stroke whose shot was never saved must not drop out.
  -- A shot that ended in a penalty with no penalty of its own counts as two.
  IF jsonb_array_length(p_after -> 'shots')
      < (v_before #>> '{hole,score}')::integer
    AND (
      SELECT count(*) + greatest(0,
        count(*) FILTER (WHERE s.shot ->> 'result' = 'penalty'
          AND (s.shot ->> 'is_penalty')::boolean IS NOT TRUE)
        - count(*) FILTER (WHERE (s.shot ->> 'is_penalty')::boolean))
      FROM jsonb_array_elements(v_before -> 'shots') AS s (shot)
    ) < (v_before #>> '{hole,score}')::integer THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'shots_missing');
  END IF;

  -- With no team anywhere there is nobody to ask and no result to protect.
  v_team := helm_private.golf_round_counting_team(p_round_id);
  v_waits := v_team IS NOT NULL AND (
    v_round.round_type IN ('qualifier', 'qualifying', 'tournament')
    OR v_round.qualifier_id IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM public.golf_tournament_player_rounds AS pr
      WHERE pr.round_id = p_round_id
    )
  );

  UPDATE public.golf_round_corrections AS c
  SET status = 'withdrawn', decided_at = now(), decided_by = v_uid
  WHERE c.round_id = p_round_id
    AND c.hole_number = p_hole_number
    AND c.status = 'waiting';

  INSERT INTO public.golf_round_corrections (
    round_id, player_id, team_id, hole_number, status, before, after,
    score_before, score_after, needs_coach, requested_by, decided_at
  ) VALUES (
    p_round_id, v_round.player_id, v_team, p_hole_number,
    CASE WHEN v_waits THEN 'waiting' ELSE 'applied' END,
    v_before, p_after,
    (v_before #>> '{hole,score}')::integer,
    jsonb_array_length(p_after -> 'shots'),
    v_waits,
    v_uid,
    CASE WHEN v_waits THEN NULL ELSE now() END
  )
  RETURNING id INTO v_id;

  IF NOT v_waits THEN
    PERFORM helm_private.apply_golf_round_correction(
      p_round_id, p_hole_number, p_after
    );
  END IF;

  RETURN jsonb_build_object(
    'result', CASE WHEN v_waits THEN 'waiting' ELSE 'applied' END,
    'correction_id', v_id,
    'score_before', (v_before #>> '{hole,score}')::integer,
    'score_after', jsonb_array_length(p_after -> 'shots')
  );
END;
$$;

ALTER FUNCTION "public"."request_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb", "p_seen_shots" "uuid"[], "p_seen_corrections" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."decide_golf_round_correction"("p_correction_id" "uuid", "p_approve" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.golf_round_corrections%ROWTYPE;
  v_round public.golf_rounds%ROWTYPE;
  v_team uuid;
  v_is_coach boolean;
  v_is_owner boolean;
  v_status text;
BEGIN
  SELECT c.* INTO v_row
  FROM public.golf_round_corrections AS c
  WHERE c.id = p_correction_id;
  IF v_uid IS NULL OR v_row.id IS NULL THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;

  PERFORM set_config('lock_timeout', '3s', true);
  BEGIN
    SELECT r.* INTO v_round
    FROM public.golf_rounds AS r
    WHERE r.id = v_row.round_id
    FOR UPDATE;
    -- Read again under the lock: another coach may have answered.
    SELECT c.* INTO v_row
    FROM public.golf_round_corrections AS c
    WHERE c.id = p_correction_id
    FOR UPDATE;
  EXCEPTION WHEN lock_not_available THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'busy');
  END;

  -- The coaches of the team that was asked. A yes also needs a coach of the
  -- team the round counts for now, should that have changed since.
  v_team := coalesce(
    helm_private.golf_round_counting_team(v_row.round_id), v_row.team_id
  );
  v_is_coach := v_row.team_id IS NOT NULL
    AND coalesce(public.is_golf_team_coach(v_row.team_id), false)
    AND (p_approve IS NOT TRUE OR v_team = v_row.team_id
      OR coalesce(public.is_golf_team_coach(v_team), false));
  v_is_owner := EXISTS (
    SELECT 1 FROM public.golf_players AS p
    WHERE p.id = v_row.player_id AND p.user_id = v_uid
  );
  -- A player never answers their own request, a coach's hat included.
  IF p_approve IS NULL
    OR NOT (v_is_coach OR v_is_owner)
    OR (p_approve AND (v_is_owner OR NOT v_is_coach)) THEN
    RETURN jsonb_build_object('result', 'refused', 'reason', 'not_yours');
  END IF;
  IF v_row.status IS DISTINCT FROM 'waiting' THEN
    RETURN jsonb_build_object(
      'result', 'refused', 'reason', 'already_decided', 'status', v_row.status
    );
  END IF;

  IF NOT p_approve THEN
    v_status := CASE WHEN v_is_owner THEN 'withdrawn' ELSE 'declined' END;
  ELSIF v_round.status IS DISTINCT FROM 'completed'
    OR helm_private.golf_hole_snapshot(v_row.round_id, v_row.hole_number)
      IS DISTINCT FROM v_row.before THEN
    -- The coach would be saying yes to a hole that is no longer there.
    UPDATE public.golf_round_corrections AS c
    SET status = 'withdrawn', decided_at = now(), decided_by = v_uid
    WHERE c.id = p_correction_id;
    RETURN jsonb_build_object('result', 'refused', 'reason', 'hole_changed');
  ELSE
    v_status := 'applied';
    PERFORM helm_private.apply_golf_round_correction(
      v_row.round_id, v_row.hole_number, v_row.after
    );
  END IF;

  UPDATE public.golf_round_corrections AS c
  SET status = v_status, decided_at = now(), decided_by = v_uid
  WHERE c.id = p_correction_id;

  RETURN jsonb_build_object(
    'result', v_status,
    'correction_id', p_correction_id,
    'round_id', v_row.round_id,
    'player_id', v_row.player_id,
    'qualifier_id', v_round.qualifier_id,
    'score_before', v_row.score_before,
    'score_after', v_row.score_after
  );
END;
$$;

ALTER FUNCTION "public"."decide_golf_round_correction"("p_correction_id" "uuid", "p_approve" boolean) OWNER TO "postgres";
