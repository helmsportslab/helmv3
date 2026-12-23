-- A deleted player leaves only their rounds, without a name.
--
-- Why. Deleting a player's sign-in keeps the golf_players row, so that rounds
-- and shots survive (20260819200000, owner decision 2026-08-18). Because the
-- row stays, nothing that hangs from it was ever deleted: classes, goals,
-- CoachHelm chats, coach notes and the rest stayed in the database, and the
-- handicap stayed on the row.
--
-- What.
-- 1. golf_player_unlink_rules lists every table that points at a player and
--    says what happens to it: 'keep', 'detach' (empty the link) or 'delete'.
--    golf_player_unlink_clears_everything.sql fails when a new table that
--    points at golf_players is not on the list.
-- 2. golf_player_forget does it for one player, and empties the free text on
--    the rows that stay.
-- 3. A trigger runs it in the same transaction that removes the sign-in, so
--    the account is deleted with all of this or not at all.
-- 4. The row itself also loses handicap and handicap_index.
-- 5. An unfinished round no longer stops the team place of a player whose
--    account is gone from being removed. Nobody is left to finish it.
--
-- Kept: rounds, holes and shots, the numbers worked out per round, and the
-- player's nameless line in qualifiers and tournaments the team has played.
-- Removing those lines would change other players' results.
--
-- No existing data changes when this is applied. Accounts deleted before it
-- are for scripts/repair/clear-deleted-players.sql, run by hand.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_trigger
-- VERIFY:   where tgrelid = 'public.golf_players'::regclass
-- VERIFY:   and tgname = 'golf_players_forget_on_unlink' and tgenabled = 'O'
-- VERIFY:   and not exists (select 1 from pg_constraint as c
-- VERIFY:   join pg_attribute as a on a.attrelid = c.conrelid
-- VERIFY:   and a.attnum = any (c.conkey)
-- VERIFY:   where c.contype = 'f'
-- VERIFY:   and c.confrelid = 'public.golf_players'::regclass
-- VERIFY:   and (c.conrelid, a.attname::text) not in
-- VERIFY:   (select ('public.' || r.table_name)::regclass, r.column_name
-- VERIFY:   from helm_private.golf_player_unlink_rules() as r))

create or replace function helm_private.golf_player_unlink_rules()
returns table (table_name text, column_name text, action text)
language sql
immutable
set search_path = ''
as $$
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

comment on function helm_private.golf_player_unlink_rules() is
'What happens to each table that points at a player when that player deletes '
'their account: keep, detach or delete. Add a row here with every new table '
'that references golf_players.';

-- The holes or shots of a discarded round, in the same order, without words.
create or replace function helm_private.golf_without_notes(p_items jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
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

create or replace function helm_private.golf_player_forget(p_player_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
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
$$;

comment on function helm_private.golf_player_forget(uuid) is
'Deletes everything about one player except their rounds and their nameless '
'line in results. Called when their sign-in is deleted.';

-- SECURITY DEFINER: the sign-in is removed by whichever server role deletes
-- the account, and a finished round only accepts this edit from the owner.
create or replace function helm_private.golf_player_forget_on_unlink()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform helm_private.golf_player_forget(new.id);
    return null;
end;
$$;

revoke all on function helm_private.golf_player_unlink_rules() from public;
revoke all on function helm_private.golf_without_notes(jsonb) from public;
revoke all on function helm_private.golf_player_forget(uuid) from public;
revoke all on function helm_private.golf_player_forget_on_unlink() from public;

drop trigger if exists golf_players_forget_on_unlink on public.golf_players;

create trigger golf_players_forget_on_unlink
after update of user_id on public.golf_players
for each row
when (old.user_id is not null and new.user_id is null)
execute function helm_private.golf_player_forget_on_unlink();

create or replace function public.golf_player_anonymize_on_unlink()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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

revoke execute on function public.golf_player_anonymize_on_unlink()
from public, anon;

create or replace function
helm_private.prevent_team_member_active_round_stranding()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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
