-- HUB-C18: a player can answer an all-day event until its last day is over.
-- STATUS: WRITTEN, NOT APPLIED AND NOT RUN ANYWHERE (HOLD, see HELD.md). Do
-- not apply without the owner's yes.
--
-- WHY: an all-day event is stored at midnight UTC on its first day. The player
--   guard (20261203120000, on production) closes replies 24 hours after that,
--   which is 7 PM Eastern (8 PM in summer) or 4 PM Pacific on the first day.
--   On an event that runs several days, nobody can answer from the second day.
-- WHAT: the guard function is replaced with the same function, and one thing in
--   it changes: when an event stops taking replies. The rule moves to
--   helm_private.golf_replies_close_at(), which matches repliesCloseAt() in
--   src/lib/calendar/reply-lock.ts:
--     * a timed event: when it starts, as today;
--     * an all-day event: midnight in the team's time zone after its last day.
--       The last day is the date in end_time when that is after start_time,
--       otherwise the date in start_time.
--   The time zone is the team's setting, or New York when it has none
--   (public.golf_team_timezone).
-- NOT CHANGED: the trigger, the policies and every other refusal: attendance
--   marks, coach notes, coach-only answers, a cancelled event, a passed RSVP
--   deadline. No table and no stored row changes.
-- WHO: nobody can call either function directly.
-- ORDER: before the app change in the same pull request. Until that ships the
--   app keeps closing replies early, so players see no difference. The app
--   change alone would offer a reply that the database refuses.
-- LOCKS: replacing a function takes no table lock.
-- RISK: low. The guard's body on production matched 20261203120000 on
--   2026-12-23 (read only). Check that again before applying, because this
--   file replaces the whole function.
-- ROLLBACK: supabase/rollbacks/
--   20261223150000_golf_all_day_replies_until_day_ends.rollback.sql
-- TEST: supabase/tests/rls/golf_all_day_replies_until_day_ends.sql
-- VERIFY: SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace =
-- VERIFY: 'helm_private'::regnamespace AND proname =
-- VERIFY: 'golf_event_attendance_player_guard' AND prosecdef AND
-- VERIFY: 'search_path=""' = ANY (proconfig) AND
-- VERIFY: position('golf_replies_close_at' IN prosrc) > 0 AND NOT
-- VERIFY: has_function_privilege('authenticated', oid, 'EXECUTE');
-- VERIFY: SELECT 1 WHERE helm_private.golf_replies_close_at(
-- VERIFY: '2026-12-05 00:00+00', NULL, true, 'America/New_York') =
-- VERIFY: '2026-12-06 05:00+00'::timestamptz;

set local lock_timeout = '3s';

create or replace function helm_private.golf_replies_close_at(
    p_start timestamptz,
    p_end timestamptz,
    p_all_day boolean,
    p_time_zone text
)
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

alter function helm_private.golf_replies_close_at(
    timestamptz, timestamptz, boolean, text
) owner to postgres;

revoke all on function helm_private.golf_replies_close_at(
    timestamptz, timestamptz, boolean, text
) from public, anon, authenticated;

comment on function helm_private.golf_replies_close_at(
    timestamptz, timestamptz, boolean, text
) is
'When an event stops taking replies: a timed one as it starts, an all-day one at midnight in the team''s zone after its last day (HUB-C18). Same rule as src/lib/calendar/reply-lock.ts.';

create or replace function helm_private.golf_event_attendance_player_guard()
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

alter function helm_private.golf_event_attendance_player_guard()
owner to postgres;

revoke all on function helm_private.golf_event_attendance_player_guard()
from public, anon, authenticated;
