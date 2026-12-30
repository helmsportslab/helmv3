-- ROLLBACK for supabase/migrations/20261223150000_golf_all_day_replies_until_day_ends.sql
--
-- Puts the guard back word for word as 20261203120000 has it and removes the
-- helper. No row changes either way. WHAT IT COSTS: replies to an all-day event
-- close 24 hours after its stored start again. Take the app change back first,
-- or players are offered a reply that the database refuses.

set local lock_timeout = '3s';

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

    select e.team_id, e.start_time, e.all_day, e.status, e.rsvp_deadline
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
    v_started := case
        when v_event.start_time is null then null
        when v_event.all_day then v_event.start_time + interval '24 hours'
        else v_event.start_time
    end;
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

drop function if exists helm_private.golf_replies_close_at(
    timestamptz, timestamptz, boolean, text
);
