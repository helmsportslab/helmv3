SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION "helm_private"."configure_trace_context"("p_round_data" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'helm_private'
    AS $_$
declare
  v_trace_id text := p_round_data #>> '{_helm_trace,trace_id}';
  v_level integer := coalesce(nullif(p_round_data #>> '{_helm_trace,level}', '')::integer, 1);
begin
  if coalesce(p_round_data #>> '{_helm_trace,enabled}', 'false') <> 'true'
    or v_trace_id is null
    or v_trace_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return;
  end if;

  perform set_config('helm.trace_id', v_trace_id, true);
  perform set_config('helm.trace_enabled', 'on', true);
  perform set_config('helm.trace_level', greatest(1, least(v_level, 3))::text, true);
end;
$_$;

ALTER FUNCTION "helm_private"."configure_trace_context"("p_round_data" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."email_pattern"("p_email" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
  select replace(replace(
    regexp_replace(p_email, '([.\\+*?()\[\]{}|^$])', '\\\1', 'g'),
    '\+', '(\+|%2B)'), '@', '(@|%40)');
$_$;

ALTER FUNCTION "helm_private"."email_pattern"("p_email" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_holes_round_live"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM helm_private.golf_round_live_touch(OLD.round_id);
  ELSE
    PERFORM helm_private.golf_round_live_touch(NEW.round_id);
  END IF;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_holes_round_live"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_live_broadcast"("p_topic" "text", "p_event" "text", "p_payload" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM realtime.send(p_payload, p_event, p_topic, true);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'golf live broadcast failed on %: % (%)', p_topic, SQLERRM, SQLSTATE;
END $$;

ALTER FUNCTION "helm_private"."golf_live_broadcast"("p_topic" "text", "p_event" "text", "p_payload" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_player_forget"("p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
declare
    v_rule record;
    v_write text := pg_catalog.current_setting(
        'helm.golf_lifecycle_write', true
    );
begin
    -- A finished round refuses every edit. This one takes away words, never a
    -- score, so it uses the same key as the protected submit.
    perform pg_catalog.set_config('helm.golf_lifecycle_write', 'atomic', true);

    update public.golf_rounds
    set
        notes = null,
        ai_recap = null,
        ai_recap_generated_at = null,
        coachhelm_failure_reason = null
    where
        player_id = p_player_id
        and (
            notes is not null
            or ai_recap is not null
            or ai_recap_generated_at is not null
            or coachhelm_failure_reason is not null
        );

    update public.golf_holes as h
    set notes = null
    from public.golf_rounds as r
    where
        r.id = h.round_id
        and r.player_id = p_player_id
        and h.notes is not null;

    update public.golf_shots as s
    set notes = null
    from public.golf_rounds as r
    where
        r.id = s.round_id
        and r.player_id = p_player_id
        and s.notes is not null;

    perform pg_catalog.set_config(
        'helm.golf_lifecycle_write', coalesce(v_write, ''), true
    );

    update public.golf_qualifier_entries
    set notes = null
    where player_id = p_player_id and notes is not null;

    update public.golf_tournament_player_rounds
    set note = null
    where player_id = p_player_id and note is not null;

    update public.golf_qualifier_selections
    set coach_reasoning = null
    where player_id = p_player_id and coach_reasoning is not null;

    update public.golf_qualifier_score_corrections
    set note = 'Removed with the account'
    where player_id = p_player_id;

    -- A practice group is a list of players in one row, not a link.
    update public.golf_practice_groups
    set player_ids = pg_catalog.array_remove(player_ids, p_player_id)
    where p_player_id = any (player_ids);

    -- The copy kept of a discarded round: its scores stay, its words go.
    update public.golf_round_discards
    set
        round_before = round_before - array[
            'notes', 'ai_recap', 'coachhelm_failure_reason'
        ],
        holes_before = helm_private.golf_without_notes(holes_before),
        shots_before = helm_private.golf_without_notes(shots_before)
    where player_id = p_player_id;

    for v_rule in
        select r.table_name, r.column_name, r.action
        from helm_private.golf_player_unlink_rules() as r
        where r.action <> 'keep'
    loop
        if v_rule.action = 'detach' then
            execute pg_catalog.format(
                'update public.%I set %I = null where %I = $1',
                v_rule.table_name, v_rule.column_name, v_rule.column_name
            ) using p_player_id;
        else
            execute pg_catalog.format(
                'delete from public.%I where %I = $1',
                v_rule.table_name, v_rule.column_name
            ) using p_player_id;
        end if;
    end loop;
end;
$_$;

ALTER FUNCTION "helm_private"."golf_player_forget"("p_player_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_player_forget"("p_player_id" "uuid") IS 'Deletes everything about one player except their rounds and their nameless line in results. Called when their sign-in is deleted.';

CREATE OR REPLACE FUNCTION "helm_private"."golf_player_forget_on_unlink"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
    perform helm_private.golf_player_forget(new.id);
    return null;
end;
$$;

ALTER FUNCTION "helm_private"."golf_player_forget_on_unlink"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_player_unlink_rules"() RETURNS TABLE("table_name" "text", "column_name" "text", "action" "text")
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
    values
        ('golf_qualifier_entries', 'player_id', 'keep'),
        ('golf_qualifier_score_corrections', 'player_id', 'keep'),
        ('golf_qualifier_selections', 'player_id', 'keep'),
        ('golf_round_stats_cache', 'player_id', 'keep'),
        ('golf_rounds', 'player_id', 'keep'),
        ('golf_tournament_entries', 'player_id', 'keep'),
        ('golf_tournament_player_rounds', 'player_id', 'keep'),
        ('golf_tournament_round_lineups', 'player_id', 'keep'),
        ('golf_coachhelm_llm_calls', 'player_id', 'detach'),
        ('golf_tournament_coach_presence', 'with_player_id', 'detach'),
        ('golf_tournament_round_lineups', 'substituted_for', 'keep'),
        ('ask_credit_requests', 'player_id', 'delete'),
        ('ask_usage_weekly', 'player_id', 'delete'),
        ('golf_academic_exclusions', 'player_id', 'delete'),
        ('golf_announcement_acknowledgements', 'player_id', 'delete'),
        ('golf_announcement_recipients', 'player_id', 'delete'),
        ('golf_attendance_summary', 'player_id', 'delete'),
        ('golf_calendar_feeds', 'player_id', 'delete'),
        ('golf_causal_relationships', 'player_id', 'delete'),
        ('golf_class_exceptions', 'player_id', 'delete'),
        ('golf_coach_insights', 'player_id', 'delete'),
        ('golf_coach_player_intent', 'player_id', 'delete'),
        ('golf_coach_read_feedback', 'player_id', 'delete'),
        ('golf_coach_read_focus', 'player_id', 'delete'),
        ('golf_coach_reads', 'player_id', 'delete'),
        ('golf_coachhelm_action_runs', 'player_id', 'delete'),
        ('golf_coachhelm_chat_conversations', 'player_id', 'delete'),
        ('golf_coachhelm_chat_feedback', 'player_id', 'delete'),
        ('golf_coachhelm_corrections', 'player_id', 'delete'),
        ('golf_coachhelm_player_state', 'player_id', 'delete'),
        ('golf_coachhelm_run_log', 'player_id', 'delete'),
        ('golf_event_attendance', 'player_id', 'delete'),
        ('golf_focus_area_criteria', 'player_id', 'delete'),
        ('golf_focus_area_practice_sessions', 'player_id', 'delete'),
        ('golf_goal_suggestions', 'player_id', 'delete'),
        ('golf_goals', 'player_id', 'delete'),
        ('golf_ingest_connections', 'player_id', 'delete'),
        ('golf_ingest_sync_log', 'player_id', 'delete'),
        ('golf_insight_action', 'player_id', 'delete'),
        ('golf_insight_exposure', 'player_id', 'delete'),
        ('golf_insight_generation_log', 'player_id', 'delete'),
        ('golf_insight_outcome', 'player_id', 'delete'),
        ('golf_insight_player_feedback', 'player_id', 'delete'),
        ('golf_patterns_v2', 'player_id', 'delete'),
        ('golf_player_availability_coach_notes', 'player_id', 'delete'),
        ('golf_player_class_settings', 'player_id', 'delete'),
        ('golf_player_classes', 'player_id', 'delete'),
        ('golf_player_courses', 'player_id', 'delete'),
        ('golf_player_focus_areas', 'player_id', 'delete'),
        ('golf_player_genome', 'player_id', 'delete'),
        ('golf_player_notification_state', 'player_id', 'delete'),
        ('golf_player_standing', 'player_id', 'delete'),
        ('golf_player_standing_season', 'player_id', 'delete'),
        ('golf_player_stats_cache', 'player_id', 'delete'),
        ('golf_practice_drill_results', 'player_id', 'delete'),
        ('golf_practice_plan_line_done', 'player_id', 'delete'),
        ('golf_practice_plan_lines', 'player_id', 'delete'),
        ('golf_practice_plan_opens', 'player_id', 'delete'),
        ('golf_practice_plan_versions', 'for_player_id', 'delete'),
        ('golf_practice_plans', 'for_player_id', 'delete'),
        ('golf_practice_sessions', 'player_id', 'delete'),
        ('golf_prediction_validations', 'player_id', 'delete'),
        ('golf_predictions', 'player_id', 'delete'),
        ('golf_qualifier_entry_reasons', 'player_id', 'delete'),
        ('golf_qualifier_exemptions', 'player_id', 'delete'),
        ('golf_review_events', 'player_id', 'delete'),
        ('golf_roster_exemptions', 'player_id', 'delete'),
        ('golf_round_corrections', 'player_id', 'delete'),
        ('golf_round_live', 'player_id', 'delete'),
        ('golf_round_live_prefs', 'player_id', 'delete'),
        ('golf_round_recap_provenance', 'player_id', 'delete'),
        ('golf_round_reviews', 'player_id', 'delete'),
        ('golf_task_assignments', 'player_id', 'delete'),
        ('golf_tasks', 'assigned_to', 'delete'),
        ('golf_team_join_requests', 'player_id', 'delete'),
        ('golf_team_members', 'player_id', 'delete'),
        ('golf_tournament_entry_notes', 'player_id', 'delete'),
        ('golf_tournament_player_notes', 'player_id', 'delete'),
        ('golf_tournament_reflections', 'player_id', 'delete'),
        ('golf_tournament_score_notes', 'player_id', 'delete'),
        ('golf_trip_travelers', 'player_id', 'delete')
$$;

ALTER FUNCTION "helm_private"."golf_player_unlink_rules"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_player_unlink_rules"() IS 'What happens to each table that points at a player when that player deletes their account: keep, detach or delete. Add a row here with every new table that references golf_players.';

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_live_emit"("p_new" "public"."golf_round_live", "p_old_team" "uuid", "p_old_share" "text", "p_changed" "jsonb", "p_late" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_coach_now boolean := p_new.share IN ('coaches', 'team');
  v_team_now  boolean := p_new.share = 'team' AND p_new.round_type = 'practice';
  v_coach_was boolean := p_old_team IS NOT NULL AND p_old_share IN ('coaches', 'team');
  v_team_was  boolean := p_old_team IS NOT NULL AND p_old_share = 'team';
  v_moved     boolean := p_old_team IS NOT NULL AND p_old_team IS DISTINCT FROM p_new.team_id;
  v_hide      jsonb   := jsonb_build_object('v', 1, 'k', 'hide', 'r', p_new.round_id, 'seq', p_new.seq);
  v_base      jsonb;
BEGIN
  IF p_new.is_test THEN
    RETURN;
  END IF;

  -- 'cur' is the hole NUMBER the player is on (1 to 18), the same value as golf_rounds.current_hole.
  v_base := jsonb_build_object(
    'v', 1, 'k', 'lane', 'r', p_new.round_id, 'p', p_new.player_id, 'seq', p_new.seq,
    'rt', p_new.round_type, 'q', p_new.qualifier_id, 'qr', p_new.qualifier_round, 'd', p_new.round_date,
    'c', p_new.course_id, 'cn', p_new.course_name, 'hp', p_new.holes_planned, 'sp', p_new.start_position,
    'cur', p_new.current_hole, 'ph', p_new.phase, 't', p_new.thru, 'tp', p_new.to_par, 'st', p_new.strokes,
    'la', p_new.last_hole_at, 'hd', p_new.heard_at, 'sh', p_new.share, 'e', p_new.ended_at, 'late', p_late
  );

  -- Hide where the lane was visible and no longer is (share lowered, or the round moved team).
  IF v_coach_was AND (v_moved OR NOT v_coach_now) THEN
    PERFORM helm_private.golf_live_broadcast('golf-live:coach:' || p_old_team, 'hide', v_hide);
  END IF;
  IF v_team_was AND (v_moved OR NOT v_team_now) THEN
    PERFORM helm_private.golf_live_broadcast('golf-live:team:' || p_old_team, 'hide', v_hide);
  END IF;

  -- Lane where it is visible now. A topic that did not have the lane before gets the full hole list.
  IF v_coach_now THEN
    PERFORM helm_private.golf_live_broadcast(
      'golf-live:coach:' || p_new.team_id, 'lane',
      v_base || CASE WHEN v_coach_was AND NOT v_moved
                     THEN jsonb_build_object('full', false, 'h', p_changed)
                     ELSE jsonb_build_object('full', true, 'h', p_new.holes) END);
  END IF;
  IF v_team_now THEN
    PERFORM helm_private.golf_live_broadcast(
      'golf-live:team:' || p_new.team_id, 'lane',
      v_base || CASE WHEN v_team_was AND NOT v_moved
                     THEN jsonb_build_object('full', false, 'h', p_changed)
                     ELSE jsonb_build_object('full', true, 'h', p_new.holes) END);
  END IF;
END $$;

ALTER FUNCTION "helm_private"."golf_round_live_emit"("p_new" "public"."golf_round_live", "p_old_team" "uuid", "p_old_share" "text", "p_changed" "jsonb", "p_late" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_live_floor"("p_type" "text", "p_share" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'pg_catalog'
    AS $$
  SELECT CASE
    WHEN p_type = 'practice' THEN CASE WHEN p_share IN ('off', 'coaches', 'team') THEN p_share ELSE 'off' END
    ELSE 'coaches'
  END;
$$;

ALTER FUNCTION "helm_private"."golf_round_live_floor"("p_type" "text", "p_share" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_live_refresh"("p_round_id" "uuid", "p_quiet" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    SET "lock_timeout" TO '200ms'
    AS $$
DECLARE
  r          public.golf_rounds%ROWTYPE;
  v_prev     public.golf_round_live%ROWTYPE;
  v_has_prev boolean;
  v_new      public.golf_round_live%ROWTYPE;
  v_now      timestamptz := clock_timestamp();
  v_type     text;
  v_tracked  boolean := false;
  v_share    text;
  v_pref     text;
  v_next     text;
  v_rows     int;
  v_holes    jsonb;
  v_changed  jsonb;
  v_late     boolean;
  v_thru     int;
  v_to_par   int;
  v_strokes  int;
  v_last     timestamptz;
  v_planned  int;
  v_start    int;
  v_phase    text;
  v_visible  boolean;
  v_emit     boolean;
  v_window   timestamptz;
  v_count    int;
BEGIN
  SELECT * INTO r FROM public.golf_rounds WHERE id = p_round_id;
  IF NOT FOUND THEN
    RETURN; -- deleted; the live row cascaded and golf_rounds_round_live_gone already sent 'gone'
  END IF;

  -- NOWAIT: if another transaction holds the live row (a set_share, or another refresh), give up at once. The next save heals it.
  SELECT * INTO v_prev FROM public.golf_round_live WHERE round_id = p_round_id FOR UPDATE NOWAIT;
  v_has_prev := FOUND;

  v_type := helm_private.golf_round_live_type(r.round_type);

  -- A tournament round that a tournament already tracks is shown by the tournament's own live view (open call b, version 2:
  -- exclude). Dynamic SQL, so this compiles before the tournaments migration exists; without the table nothing is tracked.
  IF v_type = 'tournament' AND to_regclass('public.golf_tournament_player_rounds') IS NOT NULL THEN
    EXECUTE 'select exists (select 1 from public.golf_tournament_player_rounds where round_id = $1)' INTO v_tracked USING p_round_id;
  END IF;

  -- No team, or tracked by a tournament: nothing to show. If it had a lane, hide it and drop the row.
  -- (Moving a round to another team or taking the player off the team cannot happen while it is in progress:
  -- guard_golf_round_lifecycle refuses identity changes and the stranding guards refuse the deletes.)
  IF r.team_id IS NULL OR v_tracked THEN
    IF v_has_prev THEN
      v_new := v_prev;
      v_new.seq := nextval('public.golf_round_live_seq');
      v_new.share := 'off';               -- visible nowhere now, so emit sends only 'hide'
      IF NOT p_quiet THEN
        PERFORM helm_private.golf_round_live_emit(v_new, v_prev.team_id, v_prev.share, '[]'::jsonb, false);
      END IF;
      DELETE FROM public.golf_round_live WHERE round_id = p_round_id;
    END IF;
    RETURN;
  END IF;

  -- Only rounds that are in progress, recent (today or yesterday in the team's zone) and not test data get a new row.
  -- An ended round keeps its row until swept.
  IF NOT v_has_prev AND (r.status IS DISTINCT FROM 'in_progress' OR r.round_date < helm_private.golf_team_today(r.team_id) - 1) THEN
    RETURN;
  END IF;

  -- The non-atomic submit path (golf-action-shared) deletes the hole rows and inserts them in separate requests, so a
  -- refresh can see a round with no hole rows between the two. Keep what the row had; only record that the phone was heard.
  SELECT count(*) INTO v_rows FROM public.golf_holes WHERE round_id = p_round_id;
  IF v_has_prev AND v_rows = 0 AND v_prev.thru > 0 AND r.status = 'in_progress' THEN
    IF v_prev.heard_at < v_now - interval '60 seconds' THEN
      UPDATE public.golf_round_live SET heard_at = v_now WHERE round_id = p_round_id;
    END IF;
    RETURN;
  END IF;

  v_planned := CASE WHEN r.holes_played = 9 THEN 9 ELSE 18 END;
  v_start := CASE WHEN (r.draft_data->>'startHole') ~ '^[0-9]{1,2}$'
                  THEN least(greatest((r.draft_data->>'startHole')::int, 1), v_planned) ELSE 1 END;

  -- Sharing: the row's own level once it exists (floored if the type changed). At creation: the choice made in round
  -- setup (prefs.next_share, if it was set within 30 minutes before the round was created), else the player's practice
  -- default, else off. A qualifier or tournament round gets the floor, coaches.
  IF v_has_prev THEN
    v_share := helm_private.golf_round_live_floor(v_type, v_prev.share);
  ELSE
    SELECT p.practice_share,
           CASE WHEN p.next_share IS NOT NULL AND p.next_share_at >= coalesce(r.created_at, v_now) - interval '30 minutes'
                THEN p.next_share END
      INTO v_pref, v_next
      FROM public.golf_round_live_prefs p
     WHERE p.player_id = r.player_id;
    v_share := helm_private.golf_round_live_floor(v_type, coalesce(v_next, v_pref, 'off'));
  END IF;

  -- Merge the hole plan (draft_data.holes) with scored holes; keep each hole's time while its score is unchanged.
  -- A hole's time is the server's receive time, stamped when it first gains a score or its score changes.
  WITH plan AS (
    SELECT (e->>'number')::int AS n,
           CASE WHEN (e->>'par') ~ '^[0-9]$' THEN (e->>'par')::int END AS p,
           CASE WHEN (e->>'yardage') ~ '^[0-9]{1,4}$' AND (e->>'yardage')::int > 0 THEN (e->>'yardage')::int END AS y
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.draft_data->'holes') = 'array'
                                     THEN r.draft_data->'holes' ELSE '[]'::jsonb END) e
     WHERE (e->>'number') ~ '^[0-9]{1,2}$'
  ), scored AS (
    SELECT h.hole_number AS n, h.par AS p, nullif(h.yardage, 0) AS y, CASE WHEN h.score > 0 THEN h.score END AS s
      FROM public.golf_holes h
     WHERE h.round_id = p_round_id
  ), merged AS (
    SELECT coalesce(s.n, pl.n) AS n, coalesce(s.p, pl.p) AS p, coalesce(s.y, pl.y) AS y, s.s
      FROM plan pl FULL JOIN scored s ON s.n = pl.n
     WHERE coalesce(s.n, pl.n) BETWEEN 1 AND 18
  ), prev AS (
    SELECT (e->>'n')::int AS n, (e->>'s')::int AS s, (e->>'at')::timestamptz AS at
      FROM jsonb_array_elements(CASE WHEN v_has_prev THEN v_prev.holes ELSE '[]'::jsonb END) e
  ), stamped AS (
    SELECT m.n, m.p, m.y, m.s,
           CASE
             WHEN m.s IS NULL THEN NULL
             WHEN pv.s IS NOT DISTINCT FROM m.s AND pv.at IS NOT NULL THEN pv.at
             ELSE v_now
           END AS at,
           (m.s IS NOT NULL AND pv.s IS DISTINCT FROM m.s) OR (m.s IS NULL AND pv.s IS NOT NULL) AS changed,
           (m.s IS NOT NULL AND pv.s IS NULL) AS gained
      FROM merged m
      LEFT JOIN prev pv ON pv.n = m.n
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('n', n, 'p', p, 'y', y, 's', s, 'at', at) ORDER BY n), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('n', n, 'p', p, 'y', y, 's', s, 'at', at) ORDER BY n) FILTER (WHERE changed), '[]'::jsonb),
         -- Late: two or more holes gained a score in this one commit (a phone that came back online).
         coalesce(count(*) FILTER (WHERE gained) >= 2, false),
         count(*) FILTER (WHERE s IS NOT NULL),
         sum(s - p) FILTER (WHERE s IS NOT NULL AND p IS NOT NULL),
         sum(s) FILTER (WHERE s IS NOT NULL),
         max(at)
    INTO v_holes, v_changed, v_late, v_thru, v_to_par, v_strokes, v_last
    FROM stamped;

  v_phase := CASE
    WHEN r.status = 'completed' THEN 'posted'
    WHEN r.status = 'abandoned' THEN 'stopped'
    WHEN v_thru >= v_planned THEN 'finished'
    ELSE 'on_course'
  END;

  v_visible := NOT v_has_prev
    OR v_prev.holes IS DISTINCT FROM v_holes
    OR v_prev.phase IS DISTINCT FROM v_phase
    OR v_prev.share IS DISTINCT FROM v_share
    OR v_prev.team_id IS DISTINCT FROM r.team_id
    OR v_prev.round_type IS DISTINCT FROM v_type
    OR v_prev.qualifier_id IS DISTINCT FROM r.qualifier_id
    OR v_prev.qualifier_round IS DISTINCT FROM r.qualifier_round_number
    OR v_prev.current_hole IS DISTINCT FROM (CASE WHEN r.current_hole BETWEEN 1 AND 18 THEN r.current_hole END)
    OR v_prev.holes_planned IS DISTINCT FROM v_planned
    OR v_prev.start_position IS DISTINCT FROM v_start
    OR v_prev.course_name IS DISTINCT FROM r.course_name;

  IF NOT v_visible THEN
    -- Heartbeat only: record that the phone was heard, at most once a minute, and send nothing.
    IF v_prev.heard_at < v_now - interval '60 seconds' THEN
      UPDATE public.golf_round_live SET heard_at = v_now WHERE round_id = p_round_id;
    END IF;
    RETURN;
  END IF;

  -- Rate limit: at most 120 broadcasts per round per 10 minutes. The row still updates; clients catch up on refetch.
  v_window := CASE WHEN v_has_prev AND v_prev.emit_window_at > v_now - interval '10 minutes' THEN v_prev.emit_window_at ELSE v_now END;
  v_count  := CASE WHEN v_window = v_now THEN 1 ELSE v_prev.emit_count + 1 END;
  v_emit   := NOT p_quiet AND v_count <= 120;

  INSERT INTO public.golf_round_live AS l (
    round_id, team_id, player_id, round_type, qualifier_id, qualifier_round, round_date, course_id, course_name,
    holes_planned, start_position, current_hole, share, phase, thru, to_par, strokes, holes, last_hole_at,
    heard_at, is_test, seq, emit_window_at, emit_count, started_at, ended_at, updated_at)
  VALUES (
    r.id, r.team_id, r.player_id, v_type, r.qualifier_id, r.qualifier_round_number, r.round_date, r.course_id, r.course_name,
    v_planned, v_start, CASE WHEN r.current_hole BETWEEN 1 AND 18 THEN r.current_hole END, v_share, v_phase, v_thru, v_to_par, v_strokes, v_holes, v_last,
    v_now, coalesce(r.is_test, false), nextval('public.golf_round_live_seq'), v_window, v_count,
    coalesce(r.created_at, v_now), CASE WHEN v_phase IN ('posted', 'stopped') THEN v_now END, v_now)
  ON CONFLICT (round_id) DO UPDATE SET
    team_id = excluded.team_id, player_id = excluded.player_id, round_type = excluded.round_type,
    qualifier_id = excluded.qualifier_id, qualifier_round = excluded.qualifier_round, round_date = excluded.round_date,
    course_id = excluded.course_id, course_name = excluded.course_name, holes_planned = excluded.holes_planned,
    start_position = excluded.start_position, current_hole = excluded.current_hole, share = excluded.share,
    phase = excluded.phase, thru = excluded.thru, to_par = excluded.to_par, strokes = excluded.strokes,
    holes = excluded.holes, last_hole_at = excluded.last_hole_at, heard_at = excluded.heard_at,
    is_test = excluded.is_test, seq = excluded.seq, emit_window_at = excluded.emit_window_at,
    emit_count = excluded.emit_count,
    ended_at = CASE WHEN excluded.phase IN ('posted', 'stopped') THEN coalesce(l.ended_at, excluded.ended_at) END,
    updated_at = excluded.updated_at
  RETURNING * INTO v_new;

  -- A setup choice applies to ONE round: once this round's row exists with it, clear it. This runs in the same
  -- subtransaction as the insert (the touch handler's block), so a refresh that fails and is caught rolls both back.
  IF NOT v_has_prev AND v_next IS NOT NULL THEN
    UPDATE public.golf_round_live_prefs SET next_share = NULL, next_share_at = NULL, updated_at = v_now
     WHERE player_id = r.player_id;
  END IF;

  IF v_emit THEN
    PERFORM helm_private.golf_round_live_emit(
      v_new,
      CASE WHEN v_has_prev THEN v_prev.team_id END,
      CASE WHEN v_has_prev THEN v_prev.share END,
      v_changed, v_late);
  END IF;
END $$;

ALTER FUNCTION "helm_private"."golf_round_live_refresh"("p_round_id" "uuid", "p_quiet" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_live_touch"("p_round_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_key  text;
  v_done text;
BEGIN
  IF p_round_id IS NULL OR current_setting('helm.round_live_off', true) = 'on' THEN
    RETURN;
  END IF;
  -- Deferred events of one commit share the COMMIT statement's timestamp, so this runs once per round per commit.
  v_key := p_round_id::text || '@' || extract(epoch FROM statement_timestamp())::text;
  v_done := coalesce(current_setting('helm.round_live_done', true), '');
  IF strpos(v_done, v_key) > 0 THEN
    RETURN;
  END IF;
  PERFORM set_config('helm.round_live_done', right(v_done, 4000) || ',' || v_key, true);
  BEGIN
    PERFORM helm_private.golf_round_live_refresh(p_round_id, false);
  EXCEPTION
    WHEN lock_not_available THEN
      -- The live row (or another lock) was busy. The save goes on; the next save heals the row.
      RAISE WARNING 'golf_round_live refresh skipped for round % (lock busy): % (%)', p_round_id, SQLERRM, SQLSTATE;
    WHEN OTHERS THEN
      RAISE WARNING 'golf_round_live refresh failed for round %: % (%)', p_round_id, SQLERRM, SQLSTATE;
  END;
END $$;

ALTER FUNCTION "helm_private"."golf_round_live_touch"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_live_type"("p_round_type" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'pg_catalog'
    AS $$
  SELECT CASE
    WHEN p_round_type IN ('qualifier', 'qualifying') THEN 'qualifier'
    WHEN p_round_type = 'tournament' THEN 'tournament'
    ELSE 'practice'
  END;
$$;

ALTER FUNCTION "helm_private"."golf_round_live_type"("p_round_type" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_rounds_round_live"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM helm_private.golf_round_live_touch(NEW.id);
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_rounds_round_live"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_rounds_round_live_gone"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  l public.golf_round_live%ROWTYPE;
  v_msg jsonb;
BEGIN
  BEGIN
    SELECT * INTO l FROM public.golf_round_live WHERE round_id = OLD.id;
    IF FOUND AND NOT l.is_test THEN
      v_msg := jsonb_build_object('v', 1, 'k', 'gone', 'r', l.round_id, 'seq', nextval('public.golf_round_live_seq'));
      IF l.share IN ('coaches', 'team') THEN
        PERFORM helm_private.golf_live_broadcast('golf-live:coach:' || l.team_id, 'gone', v_msg);
      END IF;
      IF l.share = 'team' THEN
        PERFORM helm_private.golf_live_broadcast('golf-live:team:' || l.team_id, 'gone', v_msg);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'golf_round_live gone failed for round %: %', OLD.id, SQLERRM;
  END;
  RETURN OLD;
END $$;

ALTER FUNCTION "helm_private"."golf_rounds_round_live_gone"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_team_today"("p_team" "uuid") RETURNS "date"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_zone text;
BEGIN
  SELECT s.timezone INTO v_zone FROM public.golf_team_settings s WHERE s.team_id = p_team LIMIT 1;
  BEGIN
    RETURN (now() AT TIME ZONE coalesce(nullif(btrim(v_zone), ''), 'America/New_York'))::date;
  EXCEPTION WHEN invalid_parameter_value THEN
    RETURN (now() AT TIME ZONE 'America/New_York')::date;
  END;
END $$;

ALTER FUNCTION "helm_private"."golf_team_today"("p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_without_notes"("p_items" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
    select case
        when pg_catalog.jsonb_typeof(p_items) = 'array' then coalesce(
            (
                select pg_catalog.jsonb_agg(i.item - 'notes' order by i.place)
                from pg_catalog.jsonb_array_elements(p_items)
                    with ordinality as i (item, place)
            ),
            p_items
        )
        else p_items
    end;
$$;

ALTER FUNCTION "helm_private"."golf_without_notes"("p_items" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."guard_golf_round_lifecycle"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF current_user = 'postgres'
    AND current_setting('helm.golf_lifecycle_write', true) = 'atomic' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status = 'completed'
    AND current_user IN ('postgres', 'service_role')
    AND current_setting('helm.golf_lifecycle_write', true) = 'stats_cache'
    AND (to_jsonb(NEW) - ARRAY[
      'strokes_gained_total', 'strokes_gained_tee', 'strokes_gained_approach',
      'strokes_gained_around_green', 'strokes_gained_putting'
    ]) = (to_jsonb(OLD) - ARRAY[
      'strokes_gained_total', 'strokes_gained_tee', 'strokes_gained_approach',
      'strokes_gained_around_green', 'strokes_gained_putting'
    ]) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status = 'completed'
    AND current_user = 'postgres'
    AND current_setting('helm.golf_lifecycle_write', true) = 'round_recap'
    AND (to_jsonb(NEW) - ARRAY['ai_recap', 'ai_recap_generated_at'])
      = (to_jsonb(OLD) - ARRAY['ai_recap', 'ai_recap_generated_at']) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND OLD.status = 'completed'
    AND current_user = 'postgres'
    AND current_setting('helm.golf_lifecycle_write', true) = 'coachhelm_terminal'
    AND (to_jsonb(NEW) - ARRAY[
      'coachhelm_analyzed_at', 'coachhelm_failed_at', 'coachhelm_failure_reason'
    ]) = (to_jsonb(OLD) - ARRAY[
      'coachhelm_analyzed_at', 'coachhelm_failed_at', 'coachhelm_failure_reason'
    ]) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
    AND current_user = 'postgres'
    AND current_setting('helm.golf_lifecycle_write', true) = 'reclassify'
    AND (to_jsonb(NEW) - ARRAY[
      'round_type', 'qualifier_id', 'qualifier_round_number'
    ]) = (to_jsonb(OLD) - ARRAY[
      'round_type', 'qualifier_id', 'qualifier_round_number'
    ]) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status = 'completed' THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'Completed rounds must be submitted through the protected round-submit flow.';
  END IF;

  IF TG_OP = 'DELETE' AND OLD.status = 'completed' THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'Completed rounds are permanent history and cannot be deleted.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'completed' THEN
      RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = 'Completed rounds are permanent history and cannot be changed.';
    END IF;
    IF NEW.status = 'completed' THEN
      RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = 'Completed rounds must be submitted through the protected round-submit flow.';
    END IF;
    IF NEW.player_id IS DISTINCT FROM OLD.player_id
      OR NEW.team_id IS DISTINCT FROM OLD.team_id
      OR NEW.round_type IS DISTINCT FROM OLD.round_type
      OR NEW.qualifier_id IS DISTINCT FROM OLD.qualifier_id
      OR NEW.qualifier_round_number IS DISTINCT FROM OLD.qualifier_round_number THEN
      RAISE EXCEPTION USING
        ERRCODE = '55000',
        MESSAGE = 'A started round keeps its original qualifier identity. Resume or discard it instead of changing it.';
    END IF;
  END IF;

  RETURN coalesce(NEW, OLD);
END;
$$;

ALTER FUNCTION "helm_private"."guard_golf_round_lifecycle"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."guard_golf_round_lifecycle"() IS 'Blocks direct completed-round mutation and started-round identity changes. The protected atomic submit RPC is the sole terminal-write bypass and enforces its own player authorization and durable qualifier identity.';

CREATE OR REPLACE FUNCTION "helm_private"."log_details_hold"("p_details" "jsonb", "p_key" "text", "p_value" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(p_value = any (array[
    lower(p_details ->> p_key),
    lower(p_details -> 'metadata' ->> p_key),
    lower(p_details -> 'extra' ->> p_key)
  ]), false);
$$;

ALTER FUNCTION "helm_private"."log_details_hold"("p_details" "jsonb", "p_key" "text", "p_value" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."log_details_without_person"("p_details" "jsonb", "p_pattern" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_gone constant text[] := array[
    'ip', 'userAgent', 'browser', 'userEmail', 'email', 'userId'
  ];
  v_details jsonb := p_details;
  v_part text;
begin
  if jsonb_typeof(v_details) = 'object' then
    v_details := v_details - v_gone;
    foreach v_part in array array['metadata', 'extra'] loop
      if jsonb_typeof(v_details -> v_part) = 'object' then
        v_details := jsonb_set(
          v_details, array[v_part], (v_details -> v_part) - v_gone
        );
      end if;
    end loop;
  end if;
  return helm_private.without_email(v_details::text, p_pattern)::jsonb;
end;
$$;

ALTER FUNCTION "helm_private"."log_details_without_person"("p_details" "jsonb", "p_pattern" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."prevent_active_team_member_deactivation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status IS DISTINCT FROM 'active' AND EXISTS (
    SELECT 1 FROM public.golf_rounds
    WHERE team_id = OLD.team_id AND player_id = OLD.player_id AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'This player has a saved in-progress round. Have them finish or explicitly discard it before removing them from the team.';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."prevent_active_team_member_deactivation"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."prevent_qualifier_active_round_stranding"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.golf_rounds
    WHERE qualifier_id = OLD.id
      AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'This qualifier has saved rounds. Have players finish or explicitly discard them before deleting the qualifier.';
  END IF;
  RETURN OLD;
END;
$$;

ALTER FUNCTION "helm_private"."prevent_qualifier_active_round_stranding"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."prevent_qualifier_entry_active_round_stranding"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Runs as its owner so a round the caller's RLS can't see still counts,
  -- and any unfinished round (in progress, draft, or anything not completed)
  -- keeps its entry.
  IF EXISTS (
    SELECT 1
    FROM public.golf_rounds
    WHERE player_id = OLD.player_id
      AND qualifier_id = OLD.qualifier_id
      AND status IS DISTINCT FROM 'completed'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'This player has a saved qualifier round. Have them finish or explicitly discard it before removing their qualifier entry.';
  END IF;
  RETURN OLD;
END;
$$;

ALTER FUNCTION "helm_private"."prevent_qualifier_entry_active_round_stranding"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."prevent_team_active_round_stranding"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.golf_rounds
    WHERE team_id = OLD.id
      AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'This team has saved rounds. Have players finish or explicitly discard them before deleting the team.';
  END IF;
  RETURN OLD;
END;
$$;

ALTER FUNCTION "helm_private"."prevent_team_active_round_stranding"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."prevent_team_member_active_round_stranding"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
    -- An account that is gone has nobody left to finish its round.
    if exists (
        select 1 from public.golf_players
        where id = old.player_id and anonymized_at is not null
    ) then
        return old;
    end if;

    if exists (
        select 1
        from public.golf_rounds
        where
            team_id = old.team_id
            and player_id = old.player_id
            and status = 'in_progress'
    ) then
        raise exception using
            errcode = '55000',
            message
            = 'This player has a saved round. Have them finish or explicitly '
            || 'discard it before removing them from the team.';
    end if;

    return old;
end;
$$;

ALTER FUNCTION "helm_private"."prevent_team_member_active_round_stranding"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."reject_completed_round_child_mutation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  target_round_id uuid;
BEGIN
  IF current_user = 'postgres' AND current_setting('helm.golf_lifecycle_write', true) = 'atomic' THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  target_round_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.round_id ELSE OLD.round_id END;
  IF EXISTS (
    SELECT 1 FROM public.golf_rounds
    WHERE status = 'completed'
      AND id IN (target_round_id, CASE WHEN TG_OP = 'UPDATE' THEN NEW.round_id END)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'This round is already completed and its saved shots cannot be changed.';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

ALTER FUNCTION "helm_private"."reject_completed_round_child_mutation"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."reject_completed_round_detail_mutation"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
DECLARE
  old_shot_id uuid;
  new_shot_id uuid;
BEGIN
  IF current_user = 'postgres' AND current_setting('helm.golf_lifecycle_write', true) = 'atomic' THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  old_shot_id := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.shot_id END;
  new_shot_id := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.shot_id END;
  IF EXISTS (
    SELECT 1 FROM public.golf_shots s
    JOIN public.golf_rounds r ON r.id = s.round_id
    WHERE r.status = 'completed' AND s.id IN (old_shot_id, new_shot_id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000',
      MESSAGE = 'This round is already completed and its saved shot details cannot be changed.';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

ALTER FUNCTION "helm_private"."reject_completed_round_detail_mutation"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text", "p_actor_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_player_id uuid;
  v_recap text;
  v_persisted boolean;
BEGIN
  IF p_actor_user_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'Sign in to save a round recap.';
  END IF;
  v_recap := btrim(coalesce(p_recap, ''));
  IF char_length(v_recap) < 30 OR char_length(v_recap) > 400 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'Round recap must be between 30 and 400 characters.';
  END IF;

  SELECT player_id
  INTO v_player_id
  FROM public.golf_rounds
  WHERE id = p_round_id
    AND status = 'completed'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = 'P0002', message = 'Completed round not found.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.golf_players
    WHERE id = v_player_id
      AND user_id = p_actor_user_id
  ) AND NOT coalesce(public.verify_coach_owns_player(v_player_id, p_actor_user_id), false) THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'You do not have access to this round.';
  END IF;

  PERFORM set_config('helm.golf_lifecycle_write', 'round_recap', true);

  -- Package 8, repair plan §14.10 (2026-09-23): single-flight, cheap half.
  -- A concurrent call that already won the race already set ai_recap, so
  -- this call's UPDATE now touches zero rows instead of overwriting the
  -- winner's text. `persisted` (below) tells the caller which happened.
  UPDATE public.golf_rounds
  SET ai_recap = v_recap,
      ai_recap_generated_at = now()
  WHERE id = p_round_id
    AND ai_recap IS NULL;

  v_persisted := FOUND;

  RETURN jsonb_build_object('success', true, 'persisted', v_persisted);
END;
$$;

ALTER FUNCTION "helm_private"."save_round_ai_recap"("p_round_id" "uuid", "p_recap" "text", "p_actor_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."trace_checkpoint"("p_step_key" "text", "p_parent_step_key" "text" DEFAULT NULL::"text", "p_phase" "text" DEFAULT 'checkpoint'::"text", "p_status" "text" DEFAULT 'success'::"text", "p_metadata" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'helm_private'
    AS $$
declare
  v_trace_id text := current_setting('helm.trace_id', true);
  v_enabled text := current_setting('helm.trace_enabled', true);
  v_level integer := coalesce(nullif(current_setting('helm.trace_level', true), '')::integer, 0);
  v_safe_metadata jsonb;
  v_parts text[];
  v_parent text;
  v_function_name text;
  v_table_name text;
  v_last text;
  v_row_status text;
  v_prev_finished_at timestamptz;
  v_now timestamptz;
begin
  if v_trace_id is null or v_enabled is distinct from 'on' or v_level < 1 then
    return;
  end if;

  perform set_config('helm.trace_step', p_step_key, true);

  raise log 'HELM_TRACE %', jsonb_build_object(
    'trace_id', v_trace_id,
    'step_key', p_step_key,
    'parent_step_key', p_parent_step_key,
    'phase', p_phase,
    'status', p_status,
    'txid', txid_current_if_assigned(),
    'pid', pg_backend_pid(),
    'metadata', helm_private.trace_safe_metadata(p_metadata)
  )::text;

  -- Best-effort persistence into helm_debug.trace_steps so the Bridge can
  -- render this checkpoint. Never allowed to fail or slow the caller
  -- beyond this block: any error here is caught, logged, and swallowed.
  begin
    v_now := clock_timestamp();
    v_safe_metadata := helm_private.trace_safe_metadata(p_metadata);
    v_parts := string_to_array(p_step_key, '.');

    if p_parent_step_key is not null then
      v_parent := p_parent_step_key;
    elsif array_length(v_parts, 1) >= 3 then
      v_parent := v_parts[1] || '.' || v_parts[2];
    else
      v_parent := null;
    end if;

    v_function_name := coalesce(
      nullif(v_safe_metadata ->> 'function', ''),
      case when array_length(v_parts, 1) >= 2 then v_parts[2] else null end
    );

    v_last := v_parts[array_length(v_parts, 1)];
    v_table_name := coalesce(
      nullif(v_safe_metadata ->> 'table', ''),
      case v_last
        when 'update_round' then 'golf_rounds'
        when 'insert_holes' then 'golf_holes'
        when 'insert_shots' then 'golf_shots'
        when 'recalculate_strokes_gained' then 'golf_rounds'
        else null
      end
    );

    -- The entry checkpoint fires before any work has happened; recording
    -- it as 'success' would let a later fail-open JS write leave a failed
    -- round permanently marked successful. Every other plain checkpoint
    -- reports 'success': reaching it with no exception is the observation.
    v_row_status := case when p_phase = 'enter' then 'started' else 'success' end;

    select finished_at into v_prev_finished_at
    from helm_debug.trace_steps
    where trace_id = v_trace_id::uuid
    order by created_at desc, id desc
    limit 1;

    insert into helm_debug.trace_steps (
      trace_id, step_key, parent_step_key, layer, status, requiredness,
      started_at, finished_at, function_name, table_name, metadata
    ) values (
      v_trace_id::uuid,
      p_step_key,
      v_parent,
      'postgres',
      v_row_status,
      'best_effort',
      coalesce(v_prev_finished_at, v_now),
      v_now,
      v_function_name,
      v_table_name,
      v_safe_metadata
    )
    on conflict (trace_id, step_key) do update set
      parent_step_key = coalesce(helm_debug.trace_steps.parent_step_key, excluded.parent_step_key),
      status = excluded.status,
      started_at = coalesce(helm_debug.trace_steps.started_at, excluded.started_at),
      finished_at = excluded.finished_at,
      function_name = coalesce(helm_debug.trace_steps.function_name, excluded.function_name),
      table_name = coalesce(helm_debug.trace_steps.table_name, excluded.table_name),
      metadata = helm_debug.trace_steps.metadata || excluded.metadata,
      updated_at = clock_timestamp();
    -- layer and requiredness are deliberately NOT in the SET list above:
    -- this writer only ever proposes them on first insert (they are
    -- constant for every row it writes) and must never override a value
    -- the JS application layer already recorded for the same key.
  exception when others then
    raise log 'HELM_TRACE_STEP_WRITE_FAILED %', jsonb_build_object(
      'trace_id', v_trace_id,
      'step_key', p_step_key,
      'sqlstate', SQLSTATE,
      'message', left(SQLERRM, 500)
    )::text;
  end;
end;
$$;

ALTER FUNCTION "helm_private"."trace_checkpoint"("p_step_key" "text", "p_parent_step_key" "text", "p_phase" "text", "p_status" "text", "p_metadata" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."trace_exception_checkpoint"("p_round_data" "jsonb", "p_step_key" "text", "p_parent_step_key" "text", "p_sqlstate" "text", "p_message" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog', 'helm_private'
    AS $_$
declare
  v_trace_id text := p_round_data #>> '{_helm_trace,trace_id}';
  v_parts text[];
  v_parent text;
  v_function_name text;
  v_metadata jsonb;
  v_prev_finished_at timestamptz;
  v_now timestamptz;
begin
  if coalesce(p_round_data #>> '{_helm_trace,enabled}', 'false') <> 'true'
    or v_trace_id is null
    or v_trace_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return;
  end if;

  raise log 'HELM_TRACE %', jsonb_build_object(
    'trace_id', v_trace_id,
    'step_key', p_step_key,
    'parent_step_key', p_parent_step_key,
    'phase', 'exception',
    'status', 'failure',
    'txid', txid_current_if_assigned(),
    'pid', pg_backend_pid(),
    'metadata', jsonb_build_object('sqlstate', p_sqlstate, 'message', left(p_message, 1000))
  )::text;

  -- Best-effort, same fail-open contract as trace_checkpoint above. See
  -- this file's header for why this specific row does not, today, survive
  -- the outer RPC's own rollback-and-reraise on any current call site.
  begin
    v_now := clock_timestamp();
    v_metadata := jsonb_build_object('sqlstate', p_sqlstate, 'message', left(p_message, 1000));
    v_parts := string_to_array(p_step_key, '.');

    if p_parent_step_key is not null then
      v_parent := p_parent_step_key;
    elsif array_length(v_parts, 1) >= 3 then
      v_parent := v_parts[1] || '.' || v_parts[2];
    else
      v_parent := null;
    end if;

    v_function_name := case when array_length(v_parts, 1) >= 2 then v_parts[2] else null end;

    select finished_at into v_prev_finished_at
    from helm_debug.trace_steps
    where trace_id = v_trace_id::uuid
    order by created_at desc, id desc
    limit 1;

    insert into helm_debug.trace_steps (
      trace_id, step_key, parent_step_key, layer, status, requiredness,
      started_at, finished_at, function_name, error_code, error_summary,
      metadata
    ) values (
      v_trace_id::uuid,
      p_step_key,
      v_parent,
      'postgres',
      'failure',
      'best_effort',
      coalesce(v_prev_finished_at, v_now),
      v_now,
      v_function_name,
      p_sqlstate,
      left(p_message, 1000),
      v_metadata
    )
    on conflict (trace_id, step_key) do update set
      parent_step_key = coalesce(helm_debug.trace_steps.parent_step_key, excluded.parent_step_key),
      status = excluded.status,
      started_at = coalesce(helm_debug.trace_steps.started_at, excluded.started_at),
      finished_at = excluded.finished_at,
      function_name = coalesce(helm_debug.trace_steps.function_name, excluded.function_name),
      error_code = excluded.error_code,
      error_summary = excluded.error_summary,
      metadata = helm_debug.trace_steps.metadata || excluded.metadata,
      updated_at = clock_timestamp();
  exception when others then
    raise log 'HELM_TRACE_STEP_WRITE_FAILED %', jsonb_build_object(
      'trace_id', v_trace_id,
      'step_key', p_step_key,
      'sqlstate', SQLSTATE,
      'message', left(SQLERRM, 500)
    )::text;
  end;
end;
$_$;

ALTER FUNCTION "helm_private"."trace_exception_checkpoint"("p_round_data" "jsonb", "p_step_key" "text", "p_parent_step_key" "text", "p_sqlstate" "text", "p_message" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."trace_safe_metadata"("p_metadata" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'pg_catalog'
    AS $$
  select coalesce(p_metadata, '{}'::jsonb) - array[
    'authorization', 'cookie', 'cookies', 'token', 'access_token',
    'refresh_token', 'service_role', 'service_role_key', 'password',
    'payload', 'round_payload', 'headers'
  ]
$$;

ALTER FUNCTION "helm_private"."trace_safe_metadata"("p_metadata" "jsonb") OWNER TO "postgres";

-- P016 Tournaments: held migrations 20261024100000 (tables), 100100 (RLS)
-- and 100200 (RPCs, lineup guard), WRITTEN — HOLD — NOT APPLIED in production.
-- Generated 2026-10-25 by pg_dump of the three files applied in order to a
-- scratch Postgres 16 (docs/clubhouse/held/data/tournaments.md).

CREATE OR REPLACE FUNCTION "helm_private"."guard_tournament_lineup"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_tournament uuid;
  v_round uuid;
  v_locked timestamptz;
BEGIN
  IF coalesce(current_setting('helm.tournament_write', true), '') = 'substitute' THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_TABLE_NAME = 'golf_tournament_entries' THEN
    IF TG_OP = 'DELETE' THEN v_tournament := OLD.tournament_id; ELSE v_tournament := NEW.tournament_id; END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN v_round := OLD.round_event_id; ELSE v_round := NEW.round_event_id; END IF;
    SELECT r.tournament_id INTO v_tournament
    FROM public.golf_tournament_rounds r WHERE r.round_event_id = v_round;
  END IF;
  SELECT t.lineup_locked_at INTO v_locked
  FROM public.golf_tournaments t WHERE t.id = v_tournament;
  -- Not locked, or the tournament (or its round) is already gone: the
  -- cascade of a delete, which must not be blocked by its own lock.
  IF v_locked IS NULL THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'locked' USING ERRCODE = 'P0001',
    DETAIL = format('the lineup of tournament %s locked at %s; substitute instead', v_tournament, v_locked);
END $$;


ALTER FUNCTION "helm_private"."guard_tournament_lineup"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."guard_tournament_lineup"() IS 'P016 Tournaments: refuses entry and round-lineup changes after the lineup locks, unless helm.tournament_write = substitute (golf_tournament_substitute). HELD 20261024100200.';

CREATE OR REPLACE FUNCTION "helm_private"."guard_tournament_team"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_ins boolean := TG_OP = 'INSERT';
  v_team_changed boolean := TG_OP = 'INSERT' OR NEW.team_id IS DISTINCT FROM OLD.team_id;
BEGIN
  -- Field access on NEW is only evaluated inside the branch for a table that
  -- has the field (plpgsql resolves record fields per expression).
  CASE TG_TABLE_NAME
  WHEN 'golf_tournament_rounds' THEN
    IF v_team_changed OR NEW.round_event_id IS DISTINCT FROM OLD.round_event_id THEN
      PERFORM helm_private.tournament_assert(EXISTS (
        SELECT 1 FROM public.golf_events e
        WHERE e.id = NEW.round_event_id AND e.team_id = NEW.team_id),
        format('tournament round %s is not an event of team %s',
          NEW.round_event_id, NEW.team_id));
    END IF;

  WHEN 'golf_tournament_advice_givers' THEN
    IF v_team_changed OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      PERFORM helm_private.tournament_assert(EXISTS (
        SELECT 1 FROM public.golf_team_coach_staff s
        JOIN public.golf_coaches c ON c.id = s.coach_id
        WHERE s.team_id = NEW.team_id AND c.user_id = NEW.user_id),
        format('user %s is not a coach of team %s', NEW.user_id, NEW.team_id));
    END IF;

  WHEN 'golf_tournament_coach_presence' THEN
    IF v_team_changed OR NEW.coach_user_id IS DISTINCT FROM OLD.coach_user_id THEN
      PERFORM helm_private.tournament_assert(EXISTS (
        SELECT 1 FROM public.golf_team_coach_staff s
        JOIN public.golf_coaches c ON c.id = s.coach_id
        WHERE s.team_id = NEW.team_id AND c.user_id = NEW.coach_user_id),
        format('user %s is not a coach of team %s', NEW.coach_user_id,
          NEW.team_id));
    END IF;
    IF NEW.with_player_id IS NOT NULL AND (v_team_changed
        OR NEW.with_player_id IS DISTINCT FROM OLD.with_player_id) THEN
      PERFORM helm_private.tournament_assert_member(NEW.team_id,
        NEW.with_player_id);
    END IF;

  WHEN 'golf_tournament_link_dismissals' THEN
    IF v_team_changed OR NEW.round_id IS DISTINCT FROM OLD.round_id THEN
      PERFORM helm_private.tournament_assert(EXISTS (
        SELECT 1 FROM public.golf_rounds r
        JOIN public.golf_team_members m ON m.player_id = r.player_id
        WHERE r.id = NEW.round_id AND m.team_id = NEW.team_id),
        format('round %s is not a round of a team %s player', NEW.round_id,
          NEW.team_id));
    END IF;

  WHEN 'golf_tournament_result_marks' THEN
    IF NEW.round_event_id IS NOT NULL THEN
      PERFORM helm_private.tournament_assert(EXISTS (
        SELECT 1 FROM public.golf_tournament_rounds r
        WHERE r.round_event_id = NEW.round_event_id
          AND r.tournament_id = NEW.tournament_id),
        format('round %s is not in tournament %s', NEW.round_event_id,
          NEW.tournament_id));
    END IF;

  ELSE
    -- entries, round lineups, player rounds, entry notes, player notes,
    -- reflections: player_id is on the team.
    IF v_team_changed OR NEW.player_id IS DISTINCT FROM OLD.player_id THEN
      PERFORM helm_private.tournament_assert_member(NEW.team_id,
        NEW.player_id);
    END IF;
    IF TG_TABLE_NAME = 'golf_tournament_round_lineups' THEN
      IF NEW.substituted_for IS NOT NULL AND (v_team_changed
          OR NEW.substituted_for IS DISTINCT FROM OLD.substituted_for) THEN
        PERFORM helm_private.tournament_assert_member(NEW.team_id,
          NEW.substituted_for);
      END IF;
    ELSIF TG_TABLE_NAME = 'golf_tournament_player_rounds' THEN
      IF NEW.round_id IS NOT NULL AND (v_ins
          OR NEW.round_id IS DISTINCT FROM OLD.round_id
          OR NEW.player_id IS DISTINCT FROM OLD.player_id) THEN
        PERFORM helm_private.tournament_assert(EXISTS (
          SELECT 1 FROM public.golf_rounds r
          WHERE r.id = NEW.round_id AND r.player_id = NEW.player_id),
          format('round %s is not player %s''s', NEW.round_id,
            NEW.player_id));
      END IF;
    END IF;
  END CASE;
  RETURN NEW;
END $$;


ALTER FUNCTION "helm_private"."guard_tournament_team"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."touch_tournament_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.updated_at := now();
  NEW.version := OLD.version + 1;
  RETURN NEW;
END $$;


ALTER FUNCTION "helm_private"."touch_tournament_version"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."tournament_assert"("p_ok" boolean, "p_message" "text") RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT coalesce(p_ok, false) THEN
    RAISE EXCEPTION '%', p_message USING ERRCODE = '23514';
  END IF;
END $$;


ALTER FUNCTION "helm_private"."tournament_assert"("p_ok" boolean, "p_message" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."tournament_assert_member"("p_team_id" "uuid", "p_player_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.golf_team_members m
    WHERE m.team_id = p_team_id AND m.player_id = p_player_id) THEN
    RAISE EXCEPTION 'player % is not on team %', p_player_id, p_team_id
      USING ERRCODE = '23514';
  END IF;
END $$;


ALTER FUNCTION "helm_private"."tournament_assert_member"("p_team_id" "uuid", "p_player_id" "uuid") OWNER TO "postgres";

-- P-5 Tournaments from the calendar: HELD 20261025040000 / 20261025040100 (not applied; see supabase/migrations/HELD.md).
-- The columns, index and triggers on 4.33's golf_tournaments and golf_tournament_rounds are mirrored with 4.33's
-- tables when those are mirrored (4.33 has not mirrored them yet).

CREATE OR REPLACE FUNCTION "helm_private"."guard_tournament_round_event"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_status text;
BEGIN
  SELECT r.status INTO v_status FROM public.golf_tournament_rounds r WHERE r.round_event_id = OLD.id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF NEW.event_type IS DISTINCT FROM 'tournament' THEN
    RAISE EXCEPTION 'round_type_locked' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'round_team_locked' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(NEW.recurring, false) OR NEW.recurrence_rule IS NOT NULL OR NEW.parent_event_id IS NOT NULL THEN
    RAISE EXCEPTION 'round_series_locked' USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.title IS DISTINCT FROM OLD.title OR NEW.location IS DISTINCT FROM OLD.location
      OR NEW.course_id IS DISTINCT FROM OLD.course_id)
     AND pg_trigger_depth() < 2
     AND current_setting('helm.tournament_write', true) IS DISTINCT FROM 'rounds' THEN
    RAISE EXCEPTION 'round_fields_locked' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    IF v_status <> 'upcoming' THEN
      RAISE EXCEPTION 'round_started' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.golf_tournament_player_rounds pr
       WHERE pr.round_event_id = OLD.id
         AND (pr.round_id IS NOT NULL OR pr.entered_total IS NOT NULL)) THEN
      RAISE EXCEPTION 'round_has_scores' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION "helm_private"."guard_tournament_round_event"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."sync_tournament_round_from_event"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_round public.golf_tournament_rounds%ROWTYPE;
  v_ev    public.golf_events%ROWTYPE;
  v_tz    text;
  v_first timestamptz;
  v_bad   boolean;
  v_min   date;
  v_max   date;
BEGIN
  SELECT * INTO v_round FROM public.golf_tournament_rounds r WHERE r.round_event_id = NEW.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_ev FROM public.golf_events e WHERE e.id = NEW.id;  -- the row as it stands at commit
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_tz := public.golf_team_timezone(v_round.team_id);

  WITH k AS (
    SELECT r.round_number, COALESCE(e.all_day, false) AS all_day,
           CASE WHEN COALESCE(e.all_day, false)
                THEN ((e.start_time AT TIME ZONE 'UTC')::date + 1)::timestamp - interval '1 microsecond'
                ELSE e.start_time AT TIME ZONE v_tz END AS key
      FROM public.golf_tournament_rounds r
      JOIN public.golf_events e ON e.id = r.round_event_id
     WHERE r.tournament_id = v_round.tournament_id
       AND e.status IS DISTINCT FROM 'cancelled'
  )
  SELECT EXISTS (
    SELECT 1 FROM k a JOIN k b ON b.round_number > a.round_number
     WHERE b.key < a.key OR (b.key = a.key AND NOT (a.all_day AND b.all_day))
  ) INTO v_bad;
  IF v_bad THEN
    RAISE EXCEPTION 'round_order' USING ERRCODE = 'P0001';
  END IF;

  v_first := CASE WHEN COALESCE(v_ev.all_day, false) THEN NULL ELSE v_ev.start_time END;
  IF v_round.first_tee_at IS DISTINCT FROM v_first THEN
    UPDATE public.golf_tournament_rounds SET first_tee_at = v_first WHERE round_event_id = NEW.id;
  END IF;

  SELECT min(d), max(d) INTO v_min, v_max FROM (
    SELECT CASE WHEN COALESCE(e.all_day, false) THEN (e.start_time AT TIME ZONE 'UTC')::date
                ELSE (e.start_time AT TIME ZONE v_tz)::date END AS d
      FROM public.golf_tournament_rounds r
      JOIN public.golf_events e ON e.id = r.round_event_id
     WHERE r.tournament_id = v_round.tournament_id
  ) s;

  -- Bump the version only when something the tournament shows actually changed.
  UPDATE public.golf_tournaments t SET start_date = v_min, end_date = v_max
   WHERE t.id = v_round.tournament_id
     AND (t.start_date IS DISTINCT FROM v_min OR t.end_date IS DISTINCT FROM v_max
          OR v_round.first_tee_at IS DISTINCT FROM v_first);
  RETURN NULL;
END
$$;


ALTER FUNCTION "helm_private"."sync_tournament_round_from_event"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."sync_tournament_round_titles"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.golf_events e
     SET title = NEW.name || ' · R' || r.round_number, updated_at = now()
    FROM public.golf_tournament_rounds r
   WHERE r.tournament_id = NEW.id
     AND e.id = r.round_event_id
     AND e.title IS DISTINCT FROM NEW.name || ' · R' || r.round_number;
  RETURN NULL;
END
$$;


ALTER FUNCTION "helm_private"."sync_tournament_round_titles"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."sync_round_event_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  v_name text;
  v_loc  text;
BEGIN
  SELECT t.name INTO v_name FROM public.golf_tournaments t WHERE t.id = NEW.tournament_id;
  SELECT c.name INTO v_loc FROM public.golf_courses c WHERE c.id = NEW.course_id;
  v_loc := COALESCE(v_loc, NEW.course_label);
  UPDATE public.golf_events e SET
    title      = v_name || ' · R' || NEW.round_number,
    course_id  = NEW.course_id,
    location   = COALESCE(v_loc, e.location),
    updated_at = now()
  WHERE e.id = NEW.round_event_id
    AND (e.title IS DISTINCT FROM v_name || ' · R' || NEW.round_number
         OR e.course_id IS DISTINCT FROM NEW.course_id
         OR (v_loc IS NOT NULL AND e.location IS DISTINCT FROM v_loc));
  RETURN NULL;
END
$$;


ALTER FUNCTION "helm_private"."sync_round_event_fields"() OWNER TO "postgres";

-- Messages v2 package M, M5 (HELD 20261031150000)
CREATE OR REPLACE FUNCTION "helm_private"."golf_pin_limit"() RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$ SELECT 3 $$;

ALTER FUNCTION "helm_private"."golf_pin_limit"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_pins_lock"("p_user" "uuid", "p_team" "uuid") RETURNS void
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  SELECT pg_advisory_xact_lock(
    hashtextextended('golf-pins:' || p_user::text || ':'
        || coalesce(p_team::text, 'none'), 0)
  );
$$;

ALTER FUNCTION "helm_private"."golf_pins_lock"("p_user" "uuid", "p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_pins_compact"("p_user" "uuid", "p_team" "uuid") RETURNS void
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public'
    AS $$
  UPDATE public.golf_conversation_pins p
  SET position = r.rn - 1
  FROM (
    SELECT conversation_id,
           row_number() OVER (ORDER BY position, pinned_at,
               conversation_id) AS rn
    FROM public.golf_conversation_pins
    WHERE user_id = p_user AND team_id IS NOT DISTINCT FROM p_team
  ) r
  WHERE p.user_id = p_user
    AND p.conversation_id = r.conversation_id
    AND p.position <> r.rn - 1;
$$;

ALTER FUNCTION "helm_private"."golf_pins_compact"("p_user" "uuid", "p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_pins_broadcast"("p_user" "uuid", "p_team" "uuid") RETURNS void
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object('team_id', p_team), 'pins', 'golf-pins:'
        || p_user::text, true
  );
EXCEPTION WHEN OTHERS THEN
  -- A failed nudge must never undo the pin; the app also refetches on focus.
  RAISE WARNING 'golf pins broadcast failed for %: % (%)', p_user, SQLERRM,
      SQLSTATE;
END $$;

ALTER FUNCTION "helm_private"."golf_pins_broadcast"("p_user" "uuid", "p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_pins_list"("p_user" "uuid", "p_team" "uuid") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce(array_agg(conversation_id ORDER BY position), '{}')
  FROM public.golf_conversation_pins
  WHERE user_id = p_user AND team_id IS NOT DISTINCT FROM p_team;
$$;

ALTER FUNCTION "helm_private"."golf_pins_list"("p_user" "uuid", "p_team" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_unpin_on_participant_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_team uuid;
BEGIN
  DELETE FROM public.golf_conversation_pins
  WHERE user_id = old.user_id AND conversation_id = old.conversation_id
  RETURNING team_id INTO v_team;
  IF FOUND THEN
    PERFORM helm_private.golf_pins_lock(old.user_id, v_team);
    PERFORM helm_private.golf_pins_compact(old.user_id, v_team);
    PERFORM helm_private.golf_pins_broadcast(old.user_id, v_team);
  END IF;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_unpin_on_participant_change"() OWNER TO "postgres";

-- Team channel auto-join (HELD 20261110090200, bodies as of HELD 20261110090300): a roster or staff row
-- ensures the team's channel and puts its user in it
CREATE OR REPLACE FUNCTION "helm_private"."golf_team_channel_join_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_channel uuid;
BEGIN
  -- Active now, and not active before this statement.
  IF NEW.status IS DISTINCT FROM 'active'::public.team_member_status THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;
  -- Never fail the roster write: joining the team matters more than the channel.
  BEGIN
    v_channel := helm_private.golf_ensure_team_channel(NEW.team_id);
    IF v_channel IS NOT NULL THEN
      INSERT INTO public.golf_conversation_participants (conversation_id, user_id)
      SELECT
        v_channel,
        gp.user_id
      FROM public.golf_players AS gp
      WHERE gp.id = NEW.player_id
        AND gp.user_id IS NOT NULL
      ON CONFLICT (conversation_id, user_id) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING
      'golf team channel auto-join failed for team % player %: % (%)',
      NEW.team_id, NEW.player_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_team_channel_join_member"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_team_channel_join_staff"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_channel uuid;
BEGIN
  -- Never fail the staff write.
  BEGIN
    v_channel := helm_private.golf_ensure_team_channel(NEW.team_id);
    IF v_channel IS NOT NULL THEN
      INSERT INTO public.golf_conversation_participants (conversation_id, user_id)
      SELECT
        v_channel,
        gc.user_id
      FROM public.golf_coaches AS gc
      WHERE gc.id = NEW.coach_id
        AND gc.user_id IS NOT NULL
      ON CONFLICT (conversation_id, user_id) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING
      'golf team channel auto-join failed for team % coach %: % (%)',
      NEW.team_id, NEW.coach_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_team_channel_join_staff"() OWNER TO "postgres";

-- Team channel for every team (HELD 20261110090300): the team's channel, created and filled when there is none
CREATE OR REPLACE FUNCTION "helm_private"."golf_ensure_team_channel"("p_team_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_channel uuid;
  v_creator uuid;
  v_team_name text;
BEGIN
  IF p_team_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT c.id INTO v_channel
  FROM public.golf_conversations AS c
  WHERE c.team_id = p_team_id AND c.is_team_channel
  LIMIT 1;
  IF v_channel IS NOT NULL THEN
    RETURN v_channel;
  END IF;

  -- The owner: the primary coach, else the coach staffed first. No coach with
  -- an account, no channel.
  SELECT gc.user_id INTO v_creator
  FROM public.golf_team_coach_staff AS s
  INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
  WHERE s.team_id = p_team_id AND gc.user_id IS NOT NULL
  ORDER BY coalesce(s.is_primary, false) DESC, s.created_at ASC, s.id ASC
  LIMIT 1;
  IF v_creator IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT t.name INTO v_team_name
  FROM public.golf_teams AS t
  WHERE t.id = p_team_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.golf_conversations (
    team_id, created_by, is_team_channel, is_team_chat, title
  )
  VALUES (
    p_team_id, v_creator, true, true,
    coalesce(nullif(btrim(v_team_name), '') || ' — ', '') || 'Team Channel'
  )
  ON CONFLICT (team_id) WHERE is_team_channel DO NOTHING
  RETURNING id INTO v_channel;

  IF v_channel IS NULL THEN
    -- Another transaction created it while this one waited. Its own call
    -- fills the channel; this caller adds its own user afterwards.
    SELECT c.id INTO v_channel
    FROM public.golf_conversations AS c
    WHERE c.team_id = p_team_id AND c.is_team_channel
    LIMIT 1;
    RETURN v_channel;
  END IF;

  -- Fill it from the roster: active players and staffed coaches with an account.
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id)
  SELECT
    v_channel,
    people.user_id
  FROM (
    SELECT gp.user_id
    FROM public.golf_team_members AS m
    INNER JOIN public.golf_players AS gp ON m.player_id = gp.id
    WHERE m.team_id = p_team_id
      AND m.status = 'active'::public.team_member_status
      AND gp.user_id IS NOT NULL
    UNION
    SELECT gc.user_id
    FROM public.golf_team_coach_staff AS s
    INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
    WHERE s.team_id = p_team_id AND gc.user_id IS NOT NULL
  ) AS people
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_channel;
END $$;

ALTER FUNCTION "helm_private"."golf_ensure_team_channel"("p_team_id" "uuid") OWNER TO "postgres";

-- Leaving a team (HELD 20261110090400): a person with no live link to the team leaves its channel and team chats
CREATE OR REPLACE FUNCTION "helm_private"."golf_team_remove_departed"(p_team_id uuid, p_user_id uuid)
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

ALTER FUNCTION "helm_private"."golf_team_remove_departed"("p_team_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_team_chats_leave_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_user uuid;
BEGIN
  -- Never fail the roster write.
  BEGIN
    SELECT gp.user_id INTO v_user
    FROM public.golf_players AS gp
    WHERE gp.id = OLD.player_id;
    IF v_user IS NOT NULL THEN
      PERFORM helm_private.golf_team_remove_departed(OLD.team_id, v_user);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING
      'golf team chats removal failed for team % player %: % (%)',
      OLD.team_id, OLD.player_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_team_chats_leave_member"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_team_chats_leave_staff"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_user uuid;
BEGIN
  -- Never fail the staff write.
  BEGIN
    SELECT gc.user_id INTO v_user
    FROM public.golf_coaches AS gc
    WHERE gc.id = OLD.coach_id;
    IF v_user IS NOT NULL THEN
      PERFORM helm_private.golf_team_remove_departed(OLD.team_id, v_user);

      -- The channel belongs to a coach who is on the staff. If this one
      -- created it and is no longer staffed, hand it to the primary coach
      -- still there, else the one staffed first. Nobody left: no change.
      UPDATE public.golf_conversations AS c
      SET created_by = heir.user_id
      FROM (
        SELECT gc.user_id
        FROM public.golf_team_coach_staff AS s
        INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
        WHERE s.team_id = OLD.team_id
          AND gc.user_id IS NOT NULL
          AND gc.user_id <> v_user
        ORDER BY coalesce(s.is_primary, false) DESC, s.created_at ASC, s.id ASC
        LIMIT 1
      ) AS heir
      WHERE c.team_id = OLD.team_id
        AND c.is_team_channel
        AND c.created_by = v_user
        AND NOT EXISTS (
          SELECT 1
          FROM public.golf_team_coach_staff AS s2
          INNER JOIN public.golf_coaches AS gc2 ON s2.coach_id = gc2.id
          WHERE s2.team_id = OLD.team_id
            AND gc2.user_id = v_user
        );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING
      'golf team chats removal failed for team % coach %: % (%)',
      OLD.team_id, OLD.coach_id, SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."golf_team_chats_leave_staff"() OWNER TO "postgres";

-- Team channel backfill (HELD 20261110090500): the sweep that file runs once; kept so it can be run again
CREATE OR REPLACE FUNCTION "helm_private"."golf_team_channel_backfill"() RETURNS TABLE("channels_created" integer, "rows_added" integer, "rows_removed" integer)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_team uuid;
  v_person record;
  v_channel uuid;
  v_had_channel boolean;
  v_before integer;
  v_after integer;
  v_created integer := 0;
  v_added integer := 0;
  v_removed integer := 0;
BEGIN
  -- a. Every team with a staffed coach has a channel holding its people.
  FOR v_team IN
    SELECT t.id
    FROM public.golf_teams AS t
    WHERE EXISTS (
      SELECT 1
      FROM public.golf_team_coach_staff AS s
      INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
      WHERE s.team_id = t.id AND gc.user_id IS NOT NULL
    )
    ORDER BY t.id
  LOOP
    SELECT
      count(DISTINCT c.id) > 0,
      count(cp.id)::integer
    INTO v_had_channel, v_before
    FROM public.golf_conversations AS c
    LEFT JOIN public.golf_conversation_participants AS cp
      ON c.id = cp.conversation_id
    WHERE c.team_id = v_team AND c.is_team_channel;

    v_channel := helm_private.golf_ensure_team_channel(v_team);
    CONTINUE WHEN v_channel IS NULL;
    IF NOT v_had_channel THEN
      v_created := v_created + 1;
    END IF;

    INSERT INTO public.golf_conversation_participants (conversation_id, user_id)
    SELECT
      v_channel,
      people.user_id
    FROM (
      SELECT gp.user_id
      FROM public.golf_team_members AS m
      INNER JOIN public.golf_players AS gp ON m.player_id = gp.id
      WHERE m.team_id = v_team
        AND m.status = 'active'::public.team_member_status
        AND gp.user_id IS NOT NULL
      UNION
      SELECT gc.user_id
      FROM public.golf_team_coach_staff AS s
      INNER JOIN public.golf_coaches AS gc ON s.coach_id = gc.id
      WHERE s.team_id = v_team AND gc.user_id IS NOT NULL
    ) AS people
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

    SELECT count(*)::integer INTO v_after
    FROM public.golf_conversation_participants AS cp
    WHERE cp.conversation_id = v_channel;
    v_added := v_added + (v_after - v_before);
  END LOOP;

  -- b. Nobody without a live link stays in a team's channel or team chats.
  FOR v_person IN
    SELECT DISTINCT
      c.team_id,
      cp.user_id
    FROM public.golf_conversation_participants AS cp
    INNER JOIN public.golf_conversations AS c ON cp.conversation_id = c.id
    WHERE c.team_id IS NOT NULL AND (c.is_team_channel OR c.is_team_chat)
  LOOP
    v_removed := v_removed
      + helm_private.golf_team_remove_departed(v_person.team_id, v_person.user_id);
  END LOOP;

  RETURN QUERY SELECT v_created, v_added, v_removed;
END $$;

ALTER FUNCTION "helm_private"."golf_team_channel_backfill"() OWNER TO "postgres";

-- SC-02, 20261115200000 (HELD): sand saves on the PGA Tour's definition.
CREATE OR REPLACE FUNCTION helm_private.golf_hole_sand_save_tour(p_hole_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  -- Sand save on the PGA Tour's definition (SC-02): the hole's first
  -- greenside-bunker shot, holed in two strokes or fewer counting it, whatever
  -- the score. NULL: no greenside-bunker shot. Strokes are the non-penalty
  -- shots (src/lib/utils/shot-helpers.ts calculateHoleStats). A shot belongs to
  -- the hole by hole_id, or by round and hole number when an old row has none.
  WITH hole AS (
    SELECT h.id, h.round_id, h.hole_number
    FROM public.golf_holes AS h
    WHERE h.id = p_hole_id
  ),
  strokes AS (
    SELECT s.shot_number, s.shot_type, s.lie_before
    FROM public.golf_shots AS s
    INNER JOIN hole ON (
      s.hole_id = hole.id
      OR (s.hole_id IS NULL AND s.round_id = hole.round_id AND s.hole_number = hole.hole_number)
    )
    WHERE s.is_penalty IS NOT TRUE
  ),
  first_sand AS (
    SELECT min(strokes.shot_number) AS shot_number
    FROM strokes
    WHERE strokes.lie_before = 'sand' AND strokes.shot_type = 'around_green'
  )
  SELECT CASE
    WHEN f.shot_number IS NULL THEN NULL
    ELSE (SELECT count(*) FROM strokes WHERE strokes.shot_number >= f.shot_number) <= 2
  END
  FROM first_sand AS f;
$$;

ALTER FUNCTION "helm_private"."golf_hole_sand_save_tour"("p_hole_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION helm_private.golf_backfill_sand_save_tour()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_changed integer;
  v_unfixed integer;
  v_cache_off integer;
BEGIN
  -- Archive every hole whose stored flag differs from the Tour rule: holes of
  -- completed rounds whose shots hole out. Scorecard-only holes and holes
  -- whose shots stop short of the hole are never read.
  INSERT INTO helm_private.golf_holes_sand_save_fix_20261115 (
    hole_id, round_id, old_sand_save, new_sand_save, stats_cache_before
  )
  SELECT
    h.id,
    h.round_id,
    h.sand_save,
    t.tour,
    (SELECT to_jsonb(c) FROM public.golf_round_stats_cache AS c WHERE c.round_id = h.round_id)
  FROM public.golf_holes AS h
  INNER JOIN public.golf_rounds AS r ON r.id = h.round_id
  CROSS JOIN LATERAL (SELECT helm_private.golf_hole_sand_save_tour(h.id) AS tour) AS t
  WHERE r.status = 'completed'
    AND EXISTS (
      SELECT 1
      FROM public.golf_shots AS s
      WHERE (s.hole_id = h.id OR (s.hole_id IS NULL AND s.round_id = h.round_id AND s.hole_number = h.hole_number))
        AND s.result = 'hole'
        AND s.is_penalty IS NOT TRUE
    )
    AND h.sand_save IS DISTINCT FROM t.tour
  ON CONFLICT (hole_id) DO UPDATE SET
    round_id = excluded.round_id,
    old_sand_save = excluded.old_sand_save,
    new_sand_save = excluded.new_sand_save,
    stats_cache_before = excluded.stats_cache_before,
    archived_at = excluded.archived_at;

  -- The lifecycle guards let postgres change a completed round's holes under
  -- the transaction-local 'atomic' mark; defer_round_totals keeps the hole
  -- trigger from recomputing round totals (sand_save is not one).
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  PERFORM set_config('helm.defer_round_totals', 'on', true);

  UPDATE public.golf_holes AS h
  SET sand_save = a.new_sand_save
  FROM helm_private.golf_holes_sand_save_fix_20261115 AS a
  WHERE a.hole_id = h.id
    AND a.archived_at = now()
    AND h.sand_save IS NOT DISTINCT FROM a.old_sand_save;
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  PERFORM set_config('helm.defer_round_totals', '', true);

  -- Refresh each touched round's stats cache: trg_update_round_stats_cache
  -- fires on UPDATE OF status (it recounts sand_saves and sand_attempts from
  -- the holes), and the cache row's own trigger refreshes the player's.
  UPDATE public.golf_rounds AS r
  SET status = r.status
  WHERE r.id IN (
    SELECT a.round_id
    FROM helm_private.golf_holes_sand_save_fix_20261115 AS a
    WHERE a.archived_at = now()
  );

  PERFORM set_config('helm.golf_lifecycle_write', '', true);

  SELECT count(*) INTO v_unfixed
  FROM helm_private.golf_holes_sand_save_fix_20261115 AS a
  INNER JOIN public.golf_holes AS h ON h.id = a.hole_id
  WHERE a.archived_at = now()
    AND h.sand_save IS DISTINCT FROM a.new_sand_save;
  IF v_unfixed > 0 THEN
    RAISE EXCEPTION 'sand_save backfill left % archived holes unchanged; rolling back', v_unfixed;
  END IF;

  SELECT count(*) INTO v_cache_off
  FROM (
    SELECT DISTINCT a.round_id
    FROM helm_private.golf_holes_sand_save_fix_20261115 AS a
    WHERE a.archived_at = now()
  ) AS touched
  INNER JOIN public.golf_round_stats_cache AS c ON c.round_id = touched.round_id
  CROSS JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE h.sand_save) AS saves,
      count(*) FILTER (WHERE h.sand_save IS NOT NULL) AS attempts
    FROM public.golf_holes AS h
    WHERE h.round_id = touched.round_id
  ) AS k
  WHERE c.sand_saves IS DISTINCT FROM k.saves
    OR c.sand_attempts IS DISTINCT FROM k.attempts;
  IF v_cache_off > 0 THEN
    RAISE EXCEPTION 'sand_save backfill: % round stats caches disagree with their holes; rolling back', v_cache_off;
  END IF;

  RETURN v_changed;
END
$$;

ALTER FUNCTION "helm_private"."golf_backfill_sand_save_tour"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION helm_private.golf_backfill_scrambling_sand_saves()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_changed integer;
  v_off integer;
BEGIN
  -- Archive every completed round whose cached scramble counts differ from
  -- the rule update_round_stats_cache now writes.
  INSERT INTO helm_private.golf_round_cache_scrambling_fix_20261116 (
    round_id, old_scrambles_converted, old_scramble_attempts,
    new_scrambles_converted, new_scramble_attempts
  )
  SELECT c.round_id, c.scrambles_converted, c.scramble_attempts, k.made, k.chances
  FROM public.golf_round_stats_cache AS c
  INNER JOIN public.golf_rounds AS r ON r.id = c.round_id
  CROSS JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE (h.gir = false AND (h.score - h.par) <= 0) OR h.sand_save = true)::integer AS made,
      count(*) FILTER (WHERE h.gir = false OR h.sand_save IS NOT NULL)::integer AS chances
    FROM public.golf_holes AS h
    WHERE h.round_id = c.round_id AND h.score IS NOT NULL
  ) AS k
  WHERE r.status = 'completed'
    AND (c.scrambles_converted IS DISTINCT FROM k.made
      OR c.scramble_attempts IS DISTINCT FROM k.chances)
  ON CONFLICT (round_id) DO UPDATE SET
    old_scrambles_converted = excluded.old_scrambles_converted,
    old_scramble_attempts = excluded.old_scramble_attempts,
    new_scrambles_converted = excluded.new_scrambles_converted,
    new_scramble_attempts = excluded.new_scramble_attempts,
    archived_at = excluded.archived_at;

  -- Refresh each archived round's cache: trg_update_round_stats_cache fires
  -- on UPDATE OF status, and the cache row's own trigger refreshes the
  -- player's. The lifecycle guard lets postgres touch a completed round under
  -- the transaction-local 'atomic' mark.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);

  UPDATE public.golf_rounds AS r
  SET status = r.status
  WHERE r.id IN (
    SELECT a.round_id
    FROM helm_private.golf_round_cache_scrambling_fix_20261116 AS a
    WHERE a.archived_at = now()
  );
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  PERFORM set_config('helm.golf_lifecycle_write', '', true);

  SELECT count(*) INTO v_off
  FROM helm_private.golf_round_cache_scrambling_fix_20261116 AS a
  INNER JOIN public.golf_round_stats_cache AS c ON c.round_id = a.round_id
  WHERE a.archived_at = now()
    AND (c.scrambles_converted IS DISTINCT FROM a.new_scrambles_converted
      OR c.scramble_attempts IS DISTINCT FROM a.new_scramble_attempts);
  IF v_off > 0 THEN
    RAISE EXCEPTION 'scrambling backfill: % round stats caches disagree with the new rule; rolling back', v_off;
  END IF;

  RETURN v_changed;
END
$$;


ALTER FUNCTION "helm_private"."golf_backfill_scrambling_sand_saves"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION helm_private.golf_backfill_one_gir_rule()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_changed integer;
  v_unfixed integer;
BEGIN
  -- Archive every scored hole whose flag the rule reads differently, or that
  -- carries an up-and-down on a green hit in regulation.
  INSERT INTO helm_private.golf_holes_gir_fix_20261115 (
    hole_id, round_id, old_gir, new_gir, old_up_and_down, new_up_and_down, stats_cache_before
  )
  SELECT
    h.id,
    h.round_id,
    h.gir,
    g.gir,
    h.up_and_down,
    CASE WHEN g.gir IS TRUE THEN NULL ELSE h.up_and_down END,
    (SELECT to_jsonb(c) FROM public.golf_round_stats_cache AS c WHERE c.round_id = h.round_id)
  FROM public.golf_holes AS h
  CROSS JOIN LATERAL (
    SELECT public.golf_hole_gir(
      h.par, h.score, h.putts,
      public.golf_hole_shot_to_green(h.round_id, h.hole_number, h.score)
    ) AS gir
  ) AS g
  WHERE h.score IS NOT NULL
    AND (h.gir IS DISTINCT FROM g.gir OR (g.gir IS TRUE AND h.up_and_down IS NOT NULL))
  -- A hole only matches while it is off the rule, so a re-run archives its
  -- current state again.
  ON CONFLICT (hole_id) DO UPDATE SET
    round_id = excluded.round_id,
    old_gir = excluded.old_gir,
    new_gir = excluded.new_gir,
    old_up_and_down = excluded.old_up_and_down,
    new_up_and_down = excluded.new_up_and_down,
    stats_cache_before = excluded.stats_cache_before,
    archived_at = excluded.archived_at;
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  -- Completed rounds' holes change only under the lifecycle guard's
  -- transaction-local 'atomic' mark. The per-hole totals trigger is deferred
  -- and each touched round is recomputed once; that UPDATE of golf_rounds
  -- fires trg_update_round_stats_cache (greens, scrambling), whose cache row
  -- refreshes the player's in turn.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  PERFORM set_config('helm.defer_round_totals', 'on', true);

  UPDATE public.golf_holes AS h
  SET gir = a.new_gir,
      up_and_down = a.new_up_and_down
  FROM helm_private.golf_holes_gir_fix_20261115 AS a
  WHERE a.hole_id = h.id
    AND a.archived_at = now();

  PERFORM set_config('helm.defer_round_totals', '', true);

  PERFORM public.recompute_golf_round_totals(x.round_id)
  FROM (
    SELECT DISTINCT a.round_id
    FROM helm_private.golf_holes_gir_fix_20261115 AS a
    WHERE a.archived_at = now()
  ) AS x;

  PERFORM set_config('helm.golf_lifecycle_write', '', true);

  SELECT count(*) INTO v_unfixed
  FROM helm_private.golf_holes_gir_fix_20261115 AS a
  INNER JOIN public.golf_holes AS h ON h.id = a.hole_id
  WHERE a.archived_at = now()
    AND (h.gir IS DISTINCT FROM a.new_gir OR h.up_and_down IS DISTINCT FROM a.new_up_and_down);
  IF v_unfixed > 0 THEN
    RAISE EXCEPTION 'one GIR rule backfill left % archived holes off the rule; rolling back', v_unfixed;
  END IF;

  RETURN v_changed;
END
$$;

ALTER FUNCTION "helm_private"."golf_backfill_one_gir_rule"() OWNER TO "postgres";
-- Demo team generator (HELD 20261115211000) and demo write guard (HELD 20261115211100): src/lib/golf/demo/writer.ts
CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_check"("p_team" "uuid", "p_table" "text") RETURNS "void"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
BEGIN
  IF p_team IS DISTINCT FROM helm_private.golf_demo_team_id() THEN
    RAISE EXCEPTION 'golf_demo: refusing team %, the generator writes the demo team only', p_team
      USING ERRCODE = '42501';
  END IF;
  IF p_table IS NOT NULL AND NOT (p_table = ANY (helm_private.golf_demo_tables())) THEN
    RAISE EXCEPTION 'golf_demo: % is not one of the generator''s tables', p_table
      USING ERRCODE = '42501';
  END IF;
END
$$;


ALTER FUNCTION "helm_private"."golf_demo_check"("p_team" "uuid", "p_table" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_key_sql"("p_table" "text", "p_source" "text") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT 'pg_catalog.concat_ws(''|'', '
    || pg_catalog.string_agg(pg_catalog.format(p_source, pk.col), ', ' ORDER BY pk.ord)
    || ')'
  FROM helm_private.golf_demo_pk(p_table) AS pk
$$;


ALTER FUNCTION "helm_private"."golf_demo_key_sql"("p_table" "text", "p_source" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_marks"("p_table" "text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  PERFORM pg_catalog.set_config('helm.golf_demo_writer', 'generator', true);
  PERFORM pg_catalog.set_config('helm.golf_lifecycle_write', 'atomic', true);
  PERFORM pg_catalog.set_config('helm.round_live_off', 'on', true);
  PERFORM pg_catalog.set_config('helm.defer_round_totals', 'on', true);
  PERFORM pg_catalog.set_config(
    'helm.tournament_write',
    CASE
      WHEN p_table = 'golf_events' THEN 'rounds'
      WHEN p_table IN ('golf_tournament_entries', 'golf_tournament_round_lineups') THEN 'substitute'
      ELSE ''
    END,
    true);
END
$$;


ALTER FUNCTION "helm_private"."golf_demo_marks"("p_table" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_parent"("p_table" "text", OUT "parent_table" "text", OUT "fk_column" "text") RETURNS "record"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT m.parent_table, m.fk_column
  FROM (VALUES
    ('golf_event_attendance', 'golf_events', 'event_id'),
    ('golf_qualifier_round_courses', 'golf_qualifiers', 'qualifier_id'),
    ('golf_holes', 'golf_rounds', 'round_id'),
    ('golf_shots', 'golf_rounds', 'round_id'),
    ('golf_qualifier_entries', 'golf_qualifiers', 'qualifier_id'),
    ('golf_qualifier_selections', 'golf_qualifiers', 'qualifier_id'),
    ('golf_task_assignments', 'golf_tasks', 'task_id'),
    ('golf_messages', 'golf_conversations', 'conversation_id')
  ) AS m (child, parent_table, fk_column)
  WHERE m.child = p_table
$$;


ALTER FUNCTION "helm_private"."golf_demo_parent"("p_table" "text", OUT "parent_table" "text", OUT "fk_column" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_pk"("p_table" "text") RETURNS TABLE("col" "text", "typ" "text", "ord" integer)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT a.attname::text, pg_catalog.format_type(a.atttypid, a.atttypmod), k.ord::integer
  FROM pg_catalog.pg_index AS i
  CROSS JOIN LATERAL pg_catalog.unnest(i.indkey::smallint[]) WITH ORDINALITY AS k (attnum, ord)
  JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
  WHERE i.indrelid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(p_table))
    AND i.indisprimary
  ORDER BY k.ord
$$;


ALTER FUNCTION "helm_private"."golf_demo_pk"("p_table" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_tables"() RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT ARRAY[
    'golf_players',
    'golf_team_members',
    'golf_team_seasons',
    'golf_events',
    'golf_event_attendance',
    'golf_tournaments',
    'golf_tournament_rounds',
    'golf_tournament_entries',
    'golf_tournament_round_lineups',
    'golf_tournament_field_teams',
    'golf_tournament_field_scores',
    'golf_qualifiers',
    'golf_qualifier_round_courses',
    'golf_rounds',
    'golf_holes',
    'golf_shots',
    'golf_qualifier_entries',
    'golf_qualifier_selections',
    'golf_tournament_player_rounds',
    'golf_practice_plans',
    'golf_practice_plan_versions',
    'golf_tasks',
    'golf_task_assignments',
    'golf_announcements',
    'golf_travel_itineraries',
    'golf_messages'
  ]::text[]
$$;


ALTER FUNCTION "helm_private"."golf_demo_tables"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_team_id"() RETURNS "uuid"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  SELECT '6ecdd1a6-63fe-4beb-b094-00118f334163'::uuid
$$;


ALTER FUNCTION "helm_private"."golf_demo_team_id"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_demo_write_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_rows jsonb[];
  v_row jsonb;
  v_ref uuid;
  v_team uuid;
BEGIN
  IF pg_catalog.current_setting('helm.golf_demo_writer', true) = 'generator' OR auth.uid() IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  -- The owner's own logins edit the demo team (owner, 16 Nov 2026: "Not read
  -- only"). Test, QA and shared demo logins are not listed and stay refused.
  IF EXISTS (SELECT 1 FROM helm_private.golf_demo_editors AS d WHERE d.user_id = auth.uid()) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  v_rows := CASE TG_OP
    WHEN 'INSERT' THEN ARRAY[pg_catalog.to_jsonb(NEW)]
    WHEN 'DELETE' THEN ARRAY[pg_catalog.to_jsonb(OLD)]
    ELSE ARRAY[pg_catalog.to_jsonb(OLD), pg_catalog.to_jsonb(NEW)]
  END;

  FOREACH v_row IN ARRAY v_rows LOOP
    v_team := NULL;
    IF TG_NARGS = 0 THEN
      v_team := (v_row->>'team_id')::uuid;
    ELSE
      v_ref := (v_row->>TG_ARGV[0])::uuid;
      IF v_ref IS NOT NULL THEN
        CASE TG_ARGV[1]
          WHEN 'golf_rounds' THEN
            SELECT r.team_id INTO v_team FROM public.golf_rounds AS r WHERE r.id = v_ref;
          WHEN 'golf_events' THEN
            SELECT e.team_id INTO v_team FROM public.golf_events AS e WHERE e.id = v_ref;
          WHEN 'golf_conversations' THEN
            SELECT c.team_id INTO v_team FROM public.golf_conversations AS c WHERE c.id = v_ref;
          WHEN 'golf_messages' THEN
            SELECT c.team_id INTO v_team
              FROM public.golf_messages AS m
              JOIN public.golf_conversations AS c ON c.id = m.conversation_id
             WHERE m.id = v_ref;
          WHEN 'golf_tasks' THEN
            SELECT t.team_id INTO v_team FROM public.golf_tasks AS t WHERE t.id = v_ref;
          WHEN 'golf_qualifiers' THEN
            SELECT q.team_id INTO v_team FROM public.golf_qualifiers AS q WHERE q.id = v_ref;
          ELSE
            RAISE EXCEPTION 'golf_demo_write_guard: no lookup for %', TG_ARGV[1];
        END CASE;
      END IF;
    END IF;

    IF v_team = helm_private.golf_demo_team_id() THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'This is a shared demo team: changes are not saved.',
        DETAIL = 'golf_demo_read_only',
        HINT = 'The demo team is rewritten each day by its generator (src/lib/golf/demo).';
    END IF;
  END LOOP;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;


ALTER FUNCTION "helm_private"."golf_demo_write_guard"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_replies_close_at"("p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_all_day" boolean, "p_time_zone" "text")
returns timestamptz
language sql
stable
set search_path = ''
as $$
    select case
        when p_start is null then null
        when p_all_day is not true then p_start
        else (
            (
                (case when p_end > p_start then p_end else p_start end)
                at time zone 'UTC'
            )::date + 1
        )::timestamp at time zone p_time_zone
    end;
$$;

ALTER FUNCTION "helm_private"."golf_replies_close_at"("p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_all_day" boolean, "p_time_zone" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_replies_close_at"("p_start" timestamp with time zone, "p_end" timestamp with time zone, "p_all_day" boolean, "p_time_zone" "text") IS 'When an event stops taking replies: a timed one as it starts, an all-day one at midnight in the team''s zone after its last day (HUB-C18). Same rule as src/lib/calendar/reply-lock.ts.';

CREATE OR REPLACE FUNCTION "helm_private"."golf_event_attendance_player_guard"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_event record;
    v_started timestamptz;
    v_choosable constant text[] := array[
        'pending', 'accepted', 'declined', 'tentative',
        'attending', 'not_attending', 'maybe'
    ];
begin
    -- Service role, migrations and the SQL editor carry no user.
    if auth.uid() is null then
        return new;
    end if;

    select e.team_id, e.start_time, e.end_time, e.all_day, e.status,
        e.rsvp_deadline
    into v_event
    from public.golf_events as e
    where e.id = new.event_id;

    -- An unknown event is refused by the foreign key; nothing to judge here.
    if not found then
        return new;
    end if;

    if public.is_golf_team_coach(v_event.team_id) then
        return new;
    end if;

    if tg_op = 'INSERT' then
        new.attendance_status := null;
        new.checked_in := false;
        new.checked_in_at := null;
        new.notes := null;
        new.notified_at := null;
        if new.status is not null and not (new.status = any (v_choosable)) then
            raise exception 'golf_event_attendance: a player cannot set status %', new.status
                using errcode = '42501';
        end if;
    else
        if
            new.event_id is distinct from old.event_id
            or new.player_id is distinct from old.player_id
            or new.attendance_status is distinct from old.attendance_status
            or new.checked_in is distinct from old.checked_in
            or new.checked_in_at is distinct from old.checked_in_at
            or new.notes is distinct from old.notes
            or new.notified_at is distinct from old.notified_at
        then
            raise exception 'golf_event_attendance: a player can change only their own reply'
                using errcode = '42501';
        end if;
        if
            new.status is not distinct from old.status
            and new.rsvp_at is not distinct from old.rsvp_at
        then
            return new;
        end if;
        if new.status is not null and not (new.status = any (v_choosable)) then
            raise exception 'golf_event_attendance: a player cannot set status %', new.status
                using errcode = '42501';
        end if;
        if old.status is not null and not (old.status = any (v_choosable)) then
            raise exception 'golf_event_attendance: a coach set this status; a player cannot change it'
                using errcode = '42501';
        end if;
    end if;

    -- The reply lock, as rsvp.ts updateRSVP applies it.
    if v_event.status = 'cancelled' then
        raise exception 'golf_event_attendance: the event is cancelled'
            using errcode = '42501';
    end if;
    v_started := helm_private.golf_replies_close_at(
        v_event.start_time,
        v_event.end_time,
        v_event.all_day,
        case
            when v_event.all_day
                then public.golf_team_timezone(v_event.team_id)
        end
    );
    if v_started is not null and v_started <= now() then
        raise exception 'golf_event_attendance: the event has started'
            using errcode = '42501';
    end if;
    if v_event.rsvp_deadline is not null and v_event.rsvp_deadline < now() then
        raise exception 'golf_event_attendance: the RSVP deadline has passed'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

ALTER FUNCTION "helm_private"."golf_event_attendance_player_guard"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_event_attendance_player_guard"() IS 'Calendar audit F1: a player writes only their own reply (status, rsvp_at) on golf_event_attendance, before the event starts or its RSVP deadline; marks and notes are the coach''s.';

COMMENT ON FUNCTION "helm_private"."golf_demo_team_id"() IS 'The one team the demo generator writes (src/lib/demo/config.ts DEMO_TEAM_ID).';
COMMENT ON FUNCTION "helm_private"."golf_demo_write_guard"() IS 'DD-13: refuses a signed-in account''s writes to demo-team rows. The generator (helm.golf_demo_writer = generator), writes with no signed-in user and the owner''s logins (helm_private.golf_demo_editors) pass.';

CREATE OR REPLACE FUNCTION "helm_private"."tournament_score_note_private"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
BEGIN
  IF NEW.note IS NOT NULL THEN
    IF btrim(NEW.note) <> '' AND public.is_golf_team_coach(NEW.team_id) THEN
      INSERT INTO public.golf_tournament_score_notes (round_event_id, team_id, player_id, note, updated_by, updated_at)
      VALUES (NEW.round_event_id, NEW.team_id, NEW.player_id, left(btrim(NEW.note), 280), (SELECT auth.uid()), pg_catalog.now())
      ON CONFLICT (round_event_id, player_id) DO UPDATE
        SET note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
    END IF;
    NEW.note := NULL;
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION "helm_private"."tournament_score_note_private"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."guard_tournament_score_write"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_round uuid;
  v_status text;
  v_official timestamptz;
BEGIN
  -- A cascade (a player or GolfHelm round removed, ON DELETE SET NULL) is not
  -- a score write: it must never be blocked by a frozen round.
  IF pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP = 'DELETE' THEN v_round := OLD.round_event_id; ELSE v_round := NEW.round_event_id; END IF;
  SELECT r.status, t.official_at INTO v_status, v_official
  FROM public.golf_tournament_rounds r
  JOIN public.golf_tournaments t ON t.id = r.tournament_id
  WHERE r.round_event_id = v_round;
  IF NOT FOUND THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF v_official IS NOT NULL THEN
    RAISE EXCEPTION 'official' USING ERRCODE = 'P0001',
      DETAIL = 'the results are official; reopen a round first';
  END IF;
  IF v_status IN ('final', 'cancelled') THEN
    RAISE EXCEPTION 'round_closed' USING ERRCODE = 'P0001',
      DETAIL = format('the round is %s; reopen it first', v_status);
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;

ALTER FUNCTION "helm_private"."guard_tournament_score_write"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."guard_tournament_linked_holes"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
DECLARE
  v_old uuid;
  v_new uuid;
  v_status text;
  v_official timestamptz;
BEGIN
  -- A cascade (a golf round removed, ON DELETE CASCADE) is not a score write.
  IF pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  v_old := CASE WHEN TG_OP <> 'INSERT' THEN OLD.round_id END;
  v_new := CASE WHEN TG_OP <> 'DELETE' THEN NEW.round_id END;
  SELECT r.status, t.official_at INTO v_status, v_official
  FROM public.golf_tournament_player_rounds pr
  JOIN public.golf_tournament_rounds r ON r.round_event_id = pr.round_event_id
  JOIN public.golf_tournaments t ON t.id = r.tournament_id
  WHERE pr.round_id IN (v_old, v_new)
    AND (t.official_at IS NOT NULL OR r.status IN ('final', 'cancelled'))
  ORDER BY (t.official_at IS NULL)
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF v_official IS NOT NULL THEN
    RAISE EXCEPTION 'official' USING ERRCODE = 'P0001',
      DETAIL = 'the results are official; reopen a round first';
  END IF;
  RAISE EXCEPTION 'round_closed' USING ERRCODE = 'P0001',
    DETAIL = format('the round is %s; reopen it first', v_status);
END $$;

ALTER FUNCTION "helm_private"."guard_tournament_linked_holes"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."ensure_tournament_us_row"()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
BEGIN
  INSERT INTO public.golf_tournament_field_teams (tournament_id, team_id, name, is_us)
  SELECT t.id, t.team_id, left(coalesce(nullif(btrim(gt.name), ''), 'Us'), 80), true
  FROM public.golf_tournaments t
  LEFT JOIN public.golf_teams gt ON gt.id = t.team_id
  WHERE t.id = NEW.id
    AND NOT EXISTS (
      SELECT 1 FROM public.golf_tournament_field_teams f
      WHERE f.tournament_id = t.id AND f.is_us);
  RETURN NULL;
END $$;

ALTER FUNCTION "helm_private"."ensure_tournament_us_row"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."helm_lifting_athlete_anonymize"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
begin
    if old.user_id is not null and new.user_id is null then
        new.first_name := null;
        new.last_name := null;
        new.anonymized_at := now();
    end if;
    return new;
end;
$$;

ALTER FUNCTION "helm_private"."helm_lifting_athlete_anonymize"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."users_forget_in_logs"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_email text := lower(nullif(btrim(old.email), ''));
  v_pattern text := helm_private.email_pattern(v_email);
begin
  delete from public.login_attempts as a where lower(a.email) = v_email;

  insert into public.account_deletion_requests (company, user_id, email)
  select c.company, old.id, v_email
  from unnest(
    array['sentry', 'datadog', 'posthog', 'resend', 'own_logs']
  ) as c (company);

  -- Only what the index on user_id finds: the person is waiting. The rest is
  -- clear_deleted_person_from_logs.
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
  where e.user_id = old.id;

  update public.error_logs as l
  set
    user_id = null,
    user_agent = null,
    ip = null,
    url = regexp_replace(l.url, '[?#].*$', ''),
    message = helm_private.without_email(l.message, v_pattern),
    stack = helm_private.without_email(l.stack, v_pattern),
    context = helm_private.log_details_without_person(l.context, v_pattern)
  where l.user_id = old.id;

  return old;
end;
$_$;

ALTER FUNCTION "helm_private"."users_forget_in_logs"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."without_email"("p_text" "text", "p_pattern" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case when p_pattern is null then p_text
    else regexp_replace(p_text, p_pattern, '[removed]', 'gi') end;
$$;

ALTER FUNCTION "helm_private"."without_email"("p_text" "text", "p_pattern" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_documents_mark_posts"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.golf_announcements AS a
     SET removed_attachments = a.removed_attachments + 1
   WHERE a.id IN (
     SELECT l.announcement_id
       FROM public.golf_announcement_documents AS l
      WHERE l.document_id = OLD.id
   );
  RETURN OLD;
END;
$$;

ALTER FUNCTION "helm_private"."golf_documents_mark_posts"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_announcements_mark_edited"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  NEW.edited_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."golf_announcements_mark_edited"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_players_server_marks"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_test IS TRUE OR NEW.anonymized_at IS NOT NULL THEN
      RAISE EXCEPTION 'golf_players_server_marks' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.is_test IS DISTINCT FROM OLD.is_test
    OR NEW.anonymized_at IS DISTINCT FROM OLD.anonymized_at THEN
    RAISE EXCEPTION 'golf_players_server_marks' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."golf_players_server_marks"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."baseball_staff_invite_accept_owner"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  -- No signed-in person: the server's own work.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users AS u
    WHERE u.id = auth.uid()
      AND pg_catalog.lower(pg_catalog.btrim(u.email))
        = pg_catalog.lower(pg_catalog.btrim(OLD.email))
  ) THEN
    RAISE EXCEPTION 'staff_invite_wrong_email' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."baseball_staff_invite_accept_owner"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_messages_sync_bell"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_text text := pg_catalog.btrim(coalesce(new.content, ''));
begin
  if coalesce(new.is_deleted, false) then
    delete from public.golf_calendar_notifications n
     where n.message_id = new.id;
  elsif new.content is distinct from old.content
        and v_text <> ''
        and new.kind = 'text' then
    update public.golf_calendar_notifications n
       set message = case
             when pg_catalog.length(v_text) > 80
               then pg_catalog.left(v_text, 80) || '…'
             else v_text
           end
     where n.message_id = new.id
       and exists (
         select 1
           from public.golf_conversation_participants p
          where p.conversation_id = new.conversation_id
            and p.user_id = n.user_id
       );
  end if;
  return null;
end;
$$;

ALTER FUNCTION "helm_private"."golf_messages_sync_bell"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_messages_sync_bell"() IS 'Keeps the bell true to its message: a delete removes the message''s bell rows, an edit rewrites their text for people still in the conversation.';

CREATE OR REPLACE FUNCTION "helm_private"."golf_confirmed_squad_lock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_rows jsonb[];
  v_row jsonb;
  v_state text;
  v_changed boolean := false;
BEGIN
  -- Service role, migrations and the SQL editor carry no user.
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  -- The qualifier's own row: the trigger's WHEN already says it was and stays
  -- confirmed, and that its size, rounds or course changed.
  IF TG_TABLE_NAME = 'golf_qualifiers' THEN
    v_rows := ARRAY[pg_catalog.to_jsonb(OLD), pg_catalog.to_jsonb(NEW)];
    -- Its course is being deleted, which clears course_id and nothing else.
    IF v_rows[2]->>'course_id' IS NULL
      AND (v_rows[1] - 'course_id' - 'updated_at') = (v_rows[2] - 'course_id' - 'updated_at')
      AND NOT EXISTS (
        SELECT 1 FROM public.golf_courses AS c WHERE c.id = (v_rows[1]->>'course_id')::uuid
      ) THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'The squad is confirmed. Reopen the squad first.' USING ERRCODE = '55000';
  END IF;

  v_rows := CASE TG_OP
    WHEN 'INSERT' THEN ARRAY[pg_catalog.to_jsonb(NEW)]
    WHEN 'DELETE' THEN ARRAY[pg_catalog.to_jsonb(OLD)]
    ELSE ARRAY[pg_catalog.to_jsonb(OLD), pg_catalog.to_jsonb(NEW)]
  END;

  -- An update counts only when a column named by the trigger really changes, so
  -- saving a form with nothing new in it goes through.
  IF TG_OP = 'UPDATE' THEN
    FOR i IN 0 .. TG_NARGS - 1 LOOP
      v_changed := v_changed
        OR (v_rows[1]->TG_ARGV[i]) IS DISTINCT FROM (v_rows[2]->TG_ARGV[i]);
    END LOOP;
    IF NOT v_changed THEN
      RETURN NULL;
    END IF;
  END IF;

  -- A place on score is written by the confirm itself, just after the state.
  IF TG_TABLE_NAME = 'golf_qualifier_selections'
    AND v_rows[1]->>'selection_type' <> 'coach_pick'
    AND v_rows[pg_catalog.cardinality(v_rows)]->>'selection_type' <> 'coach_pick' THEN
    RETURN NULL;
  END IF;

  FOREACH v_row IN ARRAY v_rows LOOP
    -- FOR SHARE waits for a confirm or a reopen that is under way, then reads
    -- the state it left. No row: the qualifier is being deleted.
    SELECT q.selection_state INTO v_state
      FROM public.golf_qualifiers AS q
     WHERE q.id = (v_row->>'qualifier_id')::uuid
       FOR SHARE;
    CONTINUE WHEN v_state IS DISTINCT FROM 'selected';

    -- The player's own row is gone: their account is being deleted.
    CONTINUE WHEN TG_OP = 'DELETE' AND v_row ? 'player_id' AND NOT EXISTS (
      SELECT 1 FROM public.golf_players AS p WHERE p.id = (v_row->>'player_id')::uuid
    );

    RAISE EXCEPTION 'The squad is confirmed. Reopen the squad first.' USING ERRCODE = '55000';
  END LOOP;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "helm_private"."golf_confirmed_squad_lock"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_confirmed_squad_lock"() IS 'Refuses a change to who is entered, the courses, the coach''s picks, the rounds or the squad size while a qualifier''s squad is confirmed. Reopening is the way to change them.';

-- Reports follow the seat (HELD 20261223220000).
CREATE OR REPLACE FUNCTION "helm_private"."golf_content_reports_seat_start"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  -- The message row decides, not the copies the report carries.
  IF EXISTS (
    SELECT 1
    FROM public.golf_messages m
    JOIN public.golf_conversation_participants p
      ON p.conversation_id = m.conversation_id
    WHERE m.id = NEW.message_id
      AND p.user_id = NEW.reporter_id
      AND COALESCE(m.created_at, 'infinity'::timestamptz) < p.sees_from
  ) THEN
    RAISE EXCEPTION 'Message not found' USING errcode = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."golf_content_reports_seat_start"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_content_reports_seat_start"() IS 'Before insert on golf_content_reports: a message from before the reporter''s own start in the conversation (sees_from) cannot be reported, so its text is never copied into a report they can read.';

-- An edit follows where the alert's owner starts to read (HELD 20261223221000).
CREATE OR REPLACE FUNCTION "helm_private"."golf_calendar_notifications_seat_start"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.golf_messages m
    JOIN public.golf_conversation_participants p
      ON p.conversation_id = m.conversation_id
    WHERE m.id = OLD.message_id
      AND p.user_id = OLD.user_id
      AND COALESCE(m.created_at, 'infinity'::timestamptz) < p.sees_from
  ) THEN
    NEW.message := OLD.message;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."golf_calendar_notifications_seat_start"() OWNER TO "postgres";

COMMENT ON FUNCTION "helm_private"."golf_calendar_notifications_seat_start"() IS 'Before update of golf_calendar_notifications.message: an alert about a message from before its owner''s own start in the conversation (sees_from) keeps the words it had, so an edit they cannot read never reaches them.';

-- Round corrections (HELD 20261223170000).
CREATE OR REPLACE FUNCTION "helm_private"."golf_hole_snapshot"("p_round_id" "uuid", "p_hole_number" integer) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'hole', jsonb_build_object(
      'hole_number', h.hole_number, 'par', h.par, 'yardage', h.yardage,
      'score', h.score, 'putts', h.putts, 'fairway_hit', h.fairway_hit,
      'gir', h.gir, 'penalty_strokes', h.penalty_strokes,
      'up_and_down', h.up_and_down, 'sand_save', h.sand_save
    ),
    'shots', s.shots,
    'putt_details', coalesce(s.putts, '[]'::jsonb),
    'approach_details', coalesce(s.approaches, '[]'::jsonb)
  )
  from public.golf_holes as h
  cross join lateral (
    select
      jsonb_agg(jsonb_build_object(
        'shot_number', g.shot_number, 'shot_type', g.shot_type,
        'club_type', g.club_type, 'lie_before', g.lie_before,
        'lie_after', g.lie_after,
        'distance_to_hole_before', g.distance_to_hole_before,
        'distance_unit_before', g.distance_unit_before, 'result', g.result,
        'distance_to_hole_after', g.distance_to_hole_after,
        'distance_unit_after', g.distance_unit_after,
        'shot_distance', g.shot_distance, 'miss_direction', g.miss_direction,
        'putt_break', g.putt_break, 'putt_slope', g.putt_slope,
        'putt_distance_feet', g.putt_distance_feet, 'putt_made', g.putt_made,
        'is_penalty', g.is_penalty, 'penalty_type', g.penalty_type,
        'lie_after_recovery', g.lie_after_recovery
      ) order by g.shot_number) as shots,
      jsonb_agg(jsonb_build_object(
        'hole_number', h.hole_number, 'shot_number', g.shot_number,
        'miss_tags', to_jsonb(coalesce(d.miss_tags, '{}'::text[])),
        'break_direction', d.break_direction,
        'estimated_break_inches', d.estimated_break_inches,
        'distance_feet', d.distance_feet, 'made', d.made
      ) order by g.shot_number) filter (where d.shot_id is not null) as putts,
      jsonb_agg(jsonb_build_object(
        'hole_number', h.hole_number, 'shot_number', g.shot_number,
        'miss_direction', a.miss_direction, 'lie_type', a.lie_type,
        'distance_from_green_yards', a.distance_from_green_yards
      ) order by g.shot_number) filter (where a.shot_id is not null)
        as approaches
    from public.golf_shots as g
    left join public.putt_details as d on d.shot_id = g.id
    left join public.approach_miss_details as a on a.shot_id = g.id
    where g.round_id = h.round_id and g.hole_number = h.hole_number
  ) as s
  where h.round_id = p_round_id
    and h.hole_number = p_hole_number
    and s.shots is not null
$$;

ALTER FUNCTION "helm_private"."golf_hole_snapshot"("p_round_id" "uuid", "p_hole_number" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."apply_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_hole_id uuid;
  v_shots_before jsonb;
BEGIN
  SELECT h.id INTO STRICT v_hole_id
  FROM public.golf_holes AS h
  WHERE h.round_id = p_round_id AND h.hole_number = p_hole_number;

  -- Kept for the words written on each shot, which p_after does not carry.
  SELECT jsonb_agg(to_jsonb(s)) INTO v_shots_before
  FROM public.golf_shots AS s
  WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number;

  -- Transaction-local, as submit_round_atomic sets it: the guards on a
  -- completed round's rows let postgres through under this mark only.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);
  -- The totals are written once, after the hole is whole again.
  PERFORM set_config('helm.defer_round_totals', 'on', true);

  -- Putt and approach details go with their shot (ON DELETE CASCADE).
  DELETE FROM public.golf_shots AS s
  WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number;

  INSERT INTO public.golf_shots (
    round_id, hole_id, hole_number, shot_number,
    shot_type, club_type, lie_before, lie_after, lie_after_recovery,
    distance_to_hole_before, distance_unit_before,
    result, distance_to_hole_after, distance_unit_after,
    shot_distance, miss_direction,
    putt_break, putt_slope, putt_distance_feet, putt_made,
    is_penalty, penalty_type
  )
  SELECT
    p_round_id, v_hole_id, p_hole_number, (s.shot ->> 'shot_number')::integer,
    s.shot ->> 'shot_type', s.shot ->> 'club_type',
    s.shot ->> 'lie_before', s.shot ->> 'lie_after',
    (s.shot ->> 'lie_after_recovery')::boolean,
    (s.shot ->> 'distance_to_hole_before')::numeric,
    s.shot ->> 'distance_unit_before',
    s.shot ->> 'result',
    (s.shot ->> 'distance_to_hole_after')::numeric,
    s.shot ->> 'distance_unit_after',
    (s.shot ->> 'shot_distance')::numeric, s.shot ->> 'miss_direction',
    s.shot ->> 'putt_break', s.shot ->> 'putt_slope',
    (s.shot ->> 'putt_distance_feet')::numeric,
    (s.shot ->> 'putt_made')::boolean,
    coalesce((s.shot ->> 'is_penalty')::boolean, false),
    s.shot ->> 'penalty_type'
  FROM jsonb_array_elements(p_after -> 'shots') AS s (shot)
  ORDER BY (s.shot ->> 'shot_number')::integer;

  -- What was written on a shot stays with that shot. It is found again by what
  -- it was, else by its place among the strokes (or the penalties) of the
  -- hole. Words on a shot that is gone go to the hole's last shot.
  WITH was AS (
    SELECT
      o.shot_number, o.notes, coalesce(o.is_penalty, false) AS penalty,
      jsonb_build_array(
        o.shot_type, o.lie_before, o.distance_to_hole_before,
        o.distance_unit_before, o.result, o.distance_to_hole_after,
        o.distance_unit_after
      ) AS content
    FROM jsonb_populate_recordset(null::public.golf_shots, v_shots_before) AS o
  ), now_is AS (
    SELECT
      g.id, g.shot_number, coalesce(g.is_penalty, false) AS penalty,
      jsonb_build_array(
        g.shot_type, g.lie_before, g.distance_to_hole_before,
        g.distance_unit_before, g.result, g.distance_to_hole_after,
        g.distance_unit_after
      ) AS content
    FROM public.golf_shots AS g
    WHERE g.round_id = p_round_id AND g.hole_number = p_hole_number
  ), was_placed AS (
    SELECT
      w.*,
      row_number() OVER (PARTITION BY w.penalty, w.content ORDER BY w.shot_number) AS twin,
      row_number() OVER (PARTITION BY w.penalty ORDER BY w.shot_number) AS place
    FROM was AS w
  ), now_placed AS (
    SELECT
      n.*,
      row_number() OVER (PARTITION BY n.penalty, n.content ORDER BY n.shot_number) AS twin,
      row_number() OVER (PARTITION BY n.penalty ORDER BY n.shot_number) AS place
    FROM now_is AS n
  ), carried AS (
    SELECT
      coalesce(
        (SELECT n.id FROM now_placed AS n WHERE n.penalty = w.penalty AND n.content = w.content AND n.twin = w.twin),
        (SELECT n.id FROM now_placed AS n WHERE n.penalty = w.penalty AND n.place = w.place),
        (SELECT n.id FROM now_placed AS n ORDER BY n.shot_number DESC LIMIT 1)
      ) AS id,
      w.shot_number, w.notes
    FROM was_placed AS w
    WHERE w.notes IS NOT NULL AND btrim(w.notes) <> ''
  )
  UPDATE public.golf_shots AS g
  SET notes = c.notes
  FROM (
    SELECT k.id, string_agg(k.notes, E'\n' ORDER BY k.shot_number) AS notes
    FROM carried AS k
    GROUP BY k.id
  ) AS c
  WHERE g.id = c.id;

  -- The same limits submit_round_atomic puts on the details.
  INSERT INTO public.putt_details (
    shot_id, miss_tags, break_direction, estimated_break_inches,
    distance_feet, made
  )
  SELECT
    g.id,
    ARRAY(SELECT jsonb_array_elements_text(coalesce(d.putt -> 'miss_tags', '[]'::jsonb))),
    CASE WHEN d.putt ->> 'break_direction' IN ('left_to_right', 'right_to_left', 'straight', 'multiple')
      THEN d.putt ->> 'break_direction' END,
    -- greatest() and least() skip nulls, so "not recorded" is kept apart.
    CASE WHEN d.putt ->> 'estimated_break_inches' IS NOT NULL
      THEN greatest(0, least(120, (d.putt ->> 'estimated_break_inches')::integer)) END,
    CASE WHEN d.putt ->> 'distance_feet' IS NOT NULL
      THEN greatest(0, least(500, (d.putt ->> 'distance_feet')::numeric)) END,
    coalesce((d.putt ->> 'made')::boolean, false)
  FROM jsonb_array_elements(coalesce(p_after -> 'putt_details', '[]'::jsonb)) AS d (putt)
  INNER JOIN public.golf_shots AS g
    ON g.round_id = p_round_id
    AND g.hole_number = p_hole_number
    AND g.shot_number = (d.putt ->> 'shot_number')::integer;

  INSERT INTO public.approach_miss_details (
    shot_id, miss_direction, lie_type, distance_from_green_yards
  )
  SELECT
    g.id,
    CASE WHEN d.miss ->> 'miss_direction' IN ('short', 'long', 'left', 'right', 'short_left', 'short_right', 'long_left', 'long_right')
      THEN d.miss ->> 'miss_direction' END,
    CASE WHEN d.miss ->> 'lie_type' IN ('fairway', 'rough', 'sand', 'bunker', 'recovery', 'hazard', 'green', 'tee', 'other', 'penalty', 'deep_rough')
      THEN d.miss ->> 'lie_type' END,
    CASE WHEN d.miss ->> 'distance_from_green_yards' IS NOT NULL
      THEN greatest(0, (d.miss ->> 'distance_from_green_yards')::numeric) END
  FROM jsonb_array_elements(coalesce(p_after -> 'approach_details', '[]'::jsonb)) AS d (miss)
  INNER JOIN public.golf_shots AS g
    ON g.round_id = p_round_id
    AND g.hole_number = p_hole_number
    AND g.shot_number = (d.miss ->> 'shot_number')::integer;

  -- Score, putts and penalties are counted from the shots, never taken from
  -- the caller. Par and yardage stay. The gir flag is the hole's own trigger's.
  UPDATE public.golf_holes AS h
  SET
    score = c.strokes,
    putts = c.putts,
    penalty_strokes = c.penalties,
    fairway_hit = (p_after #>> '{hole,fairway_hit}')::boolean,
    up_and_down = (p_after #>> '{hole,up_and_down}')::boolean,
    sand_save = (p_after #>> '{hole,sand_save}')::boolean
  FROM (
    SELECT
      count(*)::integer AS strokes,
      (count(*) FILTER (WHERE s.shot_type = 'putting' AND s.is_penalty IS NOT TRUE))::integer AS putts,
      (count(*) FILTER (WHERE s.is_penalty))::integer AS penalties
    FROM public.golf_shots AS s
    WHERE s.round_id = p_round_id AND s.hole_number = p_hole_number
  ) AS c
  WHERE h.id = v_hole_id;

  PERFORM set_config('helm.defer_round_totals', '', true);
  PERFORM public.recompute_golf_round_totals(p_round_id);
  PERFORM public.recalculate_round_strokes_gained(p_round_id);

  -- Both calls above end the mark they set, so it is set again here.
  PERFORM set_config('helm.golf_lifecycle_write', 'atomic', true);

  -- The figures recompute_golf_round_totals leaves alone. Naming status fires
  -- the stats cache even when only a sand save or a penalty changed.
  UPDATE public.golf_rounds AS r
  SET
    status = r.status,
    front_nine = t.front_nine,
    back_nine = t.back_nine,
    total_penalties = t.penalties
  FROM (
    SELECT
      sum(h.score) FILTER (WHERE h.hole_number <= 9) AS front_nine,
      sum(h.score) FILTER (WHERE h.hole_number > 9) AS back_nine,
      coalesce(sum(h.penalty_strokes), 0) AS penalties
    FROM public.golf_holes AS h
    WHERE h.round_id = p_round_id
  ) AS t
  WHERE r.id = p_round_id;

  PERFORM set_config('helm.golf_lifecycle_write', '', true);
END;
$$;

ALTER FUNCTION "helm_private"."apply_golf_round_correction"("p_round_id" "uuid", "p_hole_number" integer, "p_after" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_correction_is_whole"("p_hole_number" integer, "p_after" "jsonb") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(
    jsonb_typeof(p_after) = 'object'
    and jsonb_typeof(p_after -> 'hole') = 'object'
    and jsonb_typeof(p_after -> 'shots') = 'array'
    and (p_after #>> '{hole,hole_number}')::integer = p_hole_number
    and jsonb_array_length(p_after -> 'shots') between 1 and 20
    and (p_after #>> '{hole,score}')::integer
      = jsonb_array_length(p_after -> 'shots')
    and p_after -> 'shots' -> -1 ->> 'result' = 'hole'
    and not exists (
      select 1
      from jsonb_array_elements(p_after -> 'shots')
        with ordinality as s (shot, place)
      where (s.shot ->> 'shot_number')::integer is distinct from s.place
        or (s.shot ->> 'result' = 'hole'
          and s.place < jsonb_array_length(p_after -> 'shots'))
    ),
    false
  )
$$;

ALTER FUNCTION "helm_private"."golf_correction_is_whole"("p_hole_number" integer, "p_after" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_counting_team"("p_round_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(q.team_id, pr.team_id, r.team_id)
  from public.golf_rounds as r
  left join public.golf_qualifiers as q on q.id = r.qualifier_id
  left join public.golf_tournament_player_rounds as pr on pr.round_id = r.id
  where r.id = p_round_id
$$;

ALTER FUNCTION "helm_private"."golf_round_counting_team"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."golf_round_self_corrected"("p_round_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1
    from public.golf_round_corrections as c
    where c.round_id = p_round_id
      and c.status = 'applied'
      and c.decided_by is null
  )
$$;

ALTER FUNCTION "helm_private"."golf_round_self_corrected"("p_round_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."guard_golf_corrected_round_type"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_team uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT (coalesce(NEW.round_type IN ('qualifier', 'qualifying', 'tournament'), false) OR NEW.qualifier_id IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF NEW.round_type IS NOT DISTINCT FROM OLD.round_type
    AND NEW.qualifier_id IS NOT DISTINCT FROM OLD.qualifier_id THEN
    RETURN NEW;
  END IF;
  -- The new qualifier's team, which the round itself may not carry. With no
  -- team anywhere the type counts in nobody's results.
  v_team := coalesce(
    (SELECT q.team_id FROM public.golf_qualifiers AS q WHERE q.id = NEW.qualifier_id),
    NEW.team_id
  );
  IF v_team IS NULL OR coalesce(public.is_golf_team_coach(v_team), false) THEN
    RETURN NEW;
  END IF;
  IF helm_private.golf_round_self_corrected(NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'corrected_round',
      DETAIL = 'The player corrected this round, so a coach has to count it.';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."guard_golf_corrected_round_type"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "helm_private"."guard_golf_corrected_round_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.round_id IS NULL
    OR coalesce(public.is_golf_team_coach(NEW.team_id), false) THEN
    RETURN NEW;
  END IF;
  -- Behind a correction still being made, so neither misses the other. The
  -- foreign key takes this same lock a moment later.
  PERFORM 1 FROM public.golf_rounds AS r
  WHERE r.id = NEW.round_id
  FOR KEY SHARE;
  IF helm_private.golf_round_self_corrected(NEW.round_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'corrected_round',
      DETAIL = 'The player corrected this round, so a coach has to count it.';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "helm_private"."guard_golf_corrected_round_link"() OWNER TO "postgres";
