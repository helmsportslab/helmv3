-- A class is in the team's term when the coach gave the term its own name.
--
-- Why. A class says "Fall 2026"; a coach can call the saved term anything, such
-- as "Autumn semester". golf_class_in_term matched the two names only, so a
-- renamed term held no classes: nobody showed as in class and nothing said so.
-- The calendar and the Classes screen already match by dates
-- (teamTermFor in src/lib/golf/class-calendar.ts).
--
-- What. The same function, now with that rule. The name still decides first,
-- without regard to case or spacing. When none of the team's terms has the
-- class's name, the class is in the saved term its season mostly covers: the
-- one sharing the most days, and at least half of that term's own. The season
-- dates are TERM_WINDOWS in the app's semester helper. A class with no term
-- keeps its 45-day rule. A season nobody can read is in no term, as before.
--
-- Risk: LOW to read, and it is meant to change what a coach sees: on a team
-- whose term was renamed, players who share now show as in class. Sharing, the
-- per-class switch and every "not in class" rule still apply. Their pushes can
-- wait until class ends too, as they do on a team whose term has the usual
-- name (golf_class_hold_until, unless the team turned that off). The year is
-- read as 0 to 9 only: "\d" also takes other scripts' digits, which don't cast,
-- and one such class would fail the read for the whole team. No table, policy
-- or row changes, and the grants stay as they are.
--
-- Order against the app: before the release that carries the new Classes
-- screen, which tells a player on such a team that their classes count.
--
-- pgTAP: supabase/tests/rls/golf_class_term_by_dates.sql
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where position('mostly covers' in pg_get_functiondef(
-- VERIFY:   'public.golf_class_in_term(text, timestamptz,
-- VERIFY:   public.golf_team_terms)'::regprocedure)) > 0
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_class_in_term(text, timestamptz,
-- VERIFY:   public.golf_team_terms)', 'execute');
SET LOCAL lock_timeout = '5s';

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
