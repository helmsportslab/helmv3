-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 23 Dec 2026 for the Rounds fixes (RND-C23): one course logged under
--   two spellings reads as two courses, each with part of the history. Not run
--   against any database, local or shared.
--
-- Why: a round carries its library course when it has one, else the name as
--   typed. Rounds are grouped by that, so "Finley" and "UNC Finley GC" are two
--   courses. Nothing recorded that a coach knows they are one.
--
-- What:
--   golf_course_same_names: a team's list. A row with same_course true reads
--     rounds logged under from_* as the course to_*. A row with same_course
--     false records that a coach said the two are different courses, so the
--     app does not ask again. Keys are the ones the course page's address
--     uses: a golf_courses id, or 'n-' and the normalized name. No round is
--     changed: removing a row gives the two courses back.
--
-- RLS:
--   SELECT: a coach or an active player of the team.
--   INSERT and DELETE: a coach of the team; created_by is the caller.
--   No UPDATE: a row is added or removed. anon holds nothing.
--   No existing policy, grant or function changes.
--
-- Demo: the table has team_id, so it carries
--   helm_private.golf_demo_write_guard(): a change on the shared demo team is
--   refused as every demo write is.
--
-- Risk: LOW. One new table, its indexes, three policies and one trigger. The
--   foreign key takes a brief lock on golf_teams (lock_timeout 3s).
--
-- Code: src/lib/golf/course-same-names.ts (read),
--   src/app/golf/actions/course-names.ts (write). Everything runs WITHOUT this
--   migration: a missing table reads as an empty list and no coach is offered
--   the choice.
--
-- ROLLBACK:
-- supabase/rollbacks/20261223160000_golf_course_same_names.rollback.sql
--   (drops the table; nothing else depends on it).
--
-- VERIFY: select 1 where to_regclass('public.golf_course_same_names') is not null; -- noqa: LT05
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid = 'public.golf_course_same_names'::regclass); -- noqa: LT05
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_course_same_names') = 3; -- noqa: LT05
-- VERIFY: select 1 where not has_table_privilege('anon', 'public.golf_course_same_names', 'SELECT'); -- noqa: LT05
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_course_same_names', 'UPDATE'); -- noqa: LT05
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_course_same_names'::regclass and tgname = 'golf_demo_write_guard' and not tgisinternal; -- noqa: LT05

set local lock_timeout = '3s';

create table if not exists public.golf_course_same_names (
    id uuid primary key default gen_random_uuid(),
    team_id uuid not null references public.golf_teams (id) on delete cascade,
    -- Always a typed name: two library courses are two courses.
    from_key text not null check (
        from_key like 'n-_%' and char_length(from_key) <= 1200
    ),
    from_name text not null check (char_length(from_name) between 1 and 200),
    to_key text not null check (char_length(to_key) between 3 and 1200),
    to_name text not null check (char_length(to_name) between 1 and 200),
    same_course boolean not null default true,
    created_by uuid default auth.uid() references auth.users (
        id
    ) on delete set null,
    created_at timestamptz not null default now(),
    constraint golf_course_same_names_two_courses check (from_key <> to_key),
    constraint golf_course_same_names_pair_key unique (
        team_id, from_key, to_key
    )
);

comment on table public.golf_course_same_names is
'A team''s list of course names: rounds logged under from_* read as to_* '
'(same_course true), or the two are known to be different courses (false). '
'Written by a coach on a player''s course page.';

-- A spelling counts as one course at a time.
create unique index if not exists golf_course_same_names_one_course_idx
on public.golf_course_same_names (team_id, from_key)
where same_course;
create index if not exists golf_course_same_names_created_by_idx
on public.golf_course_same_names (created_by);

alter table public.golf_course_same_names enable row level security;

drop policy if exists golf_course_same_names_select
on public.golf_course_same_names;
create policy golf_course_same_names_select
on public.golf_course_same_names
for select to authenticated
using (
    public.is_golf_team_coach(team_id) or public.is_golf_team_player(team_id)
);

drop policy if exists golf_course_same_names_insert
on public.golf_course_same_names;
create policy golf_course_same_names_insert
on public.golf_course_same_names
for insert to authenticated
with check (
    public.is_golf_team_coach(team_id) and created_by = (select auth.uid())
);

drop policy if exists golf_course_same_names_delete
on public.golf_course_same_names;
create policy golf_course_same_names_delete
on public.golf_course_same_names
for delete to authenticated
using (public.is_golf_team_coach(team_id));

revoke all on public.golf_course_same_names from anon;
revoke all on public.golf_course_same_names from authenticated;
grant select, insert, delete
on public.golf_course_same_names to authenticated;
grant all on public.golf_course_same_names to service_role;

drop trigger if exists golf_demo_write_guard on public.golf_course_same_names;
create trigger golf_demo_write_guard
before insert or update or delete on public.golf_course_same_names
for each row execute function helm_private.golf_demo_write_guard();
