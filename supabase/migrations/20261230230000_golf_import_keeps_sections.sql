-- A class import keeps two sections of one class.
--
-- Why. golf_import_player_classes (20261021110000) called two rows the same
-- class when the name and the term matched. A lecture and its lab, or two
-- sections, share both, so a schedule that lists them saved the first and
-- skipped the second.
--
-- What. The same function, with the days and the times added to what makes a
-- class the same one. Days compare as a set, times to the minute, and the term
-- without regard to case or spacing, as the screen compares them (importKey in
-- src/clubhouse/data/classes-shape.ts). A row with no days or times matches
-- only a stored row with none. Nothing else moves: the lock, the caller's own
-- access rules, the grants and the shape of the answer.
--
-- Risk: LOW. A function is replaced; no table, policy or row changes. A
-- schedule imported again after a class's time changed now adds the class at
-- its new time, and the screen's review says so before the player saves.
--
-- Order against the app: with or after the release that carries the new Classes
-- screen. That screen warns about a class saved at another time. The one before
-- it doesn't, so on it an import after a time change would add a second class
-- with no word. Until this runs, a second section is skipped and reported so.
--
-- pgTAP: supabase/tests/rls/golf_import_player_classes.sql
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where position('day_key' in pg_get_functiondef(
-- VERIFY:   'public.golf_import_player_classes(uuid, uuid, text, jsonb)'
-- VERIFY:   ::regprocedure)) > 0
-- VERIFY:   and not (select prosecdef from pg_proc where oid =
-- VERIFY:   'public.golf_import_player_classes(uuid, uuid, text, jsonb)'
-- VERIFY:   ::regprocedure)
-- VERIFY:   and has_function_privilege('authenticated',
-- VERIFY:   'public.golf_import_player_classes(uuid, uuid, text, jsonb)',
-- VERIFY:   'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_import_player_classes(uuid, uuid, text, jsonb)',
-- VERIFY:   'execute');
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.golf_import_player_classes(
    p_player_id uuid,
    p_team_id uuid,
    p_term text,
    p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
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

REVOKE ALL ON FUNCTION
public.golf_import_player_classes(uuid, uuid, text, jsonb)
FROM public, anon;
GRANT EXECUTE ON FUNCTION
public.golf_import_player_classes(uuid, uuid, text, jsonb)
TO authenticated;
