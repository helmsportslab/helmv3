-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Apply: npm run db:apply -- \
--   supabase/migrations/20261223190000_golf_team_members_joined_at.sql
--
-- Why: Clubhouse reads the day a player joined in two places. The roster shows
-- "Joined Dec 2026", and the list of quiet players counts a new player from the
-- day they joined and not from the season's first day. Nothing writes that day:
-- golf_team_members.joined_at has no default, and neither way onto a team sets
-- it (acceptJoinRequest in src/app/golf/actions/teams.ts and
-- golf_join_team_with_code). So a player who joined yesterday is called quiet
-- since the season began (cause REC-C27).
--
-- What:
--   1. joined_at gets now() as its default, like the row's own created_at. Both
--      ways onto a team leave the column out, so both are covered and neither
--      changes. An explicit date (the demo team's) is kept.
--   2. Rows with no date get the day their row was made. Every way onto a team
--      inserts the row as the player joins, so that is the day they joined.
--
-- Count, production, read-only, 2026-12-23: 114 rows, 103 with no joined_at (98
-- active, 5 inactive), none of them without created_at. The 11 rows that have a
-- date are not touched.
--
-- Triggers on that UPDATE: updated_at moves to now() on the filled rows. The
-- identity guard, the open round check and the chat triggers watch other
-- columns or status, so they do nothing. Nobody is notified.
--
-- Risk: LOW. No rule and no function changes. A short lock on one small table.
-- App change needed: NONE. The column stays nullable.
-- ORDER: none.
--
-- VERIFY: select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public'
-- VERIFY:   and table_name = 'golf_team_members'
-- VERIFY:   and column_name = 'joined_at' and column_default = 'now()';
-- VERIFY: select 1 where not exists (
-- VERIFY:   select 1 from public.golf_team_members where joined_at is null);
--
-- ROLLBACK: the file on the next line. It takes the default away and leaves the
-- dates, which stay true:
-- supabase/rollbacks/20261223190000_golf_team_members_joined_at.rollback.sql
-- pgTAP: supabase/tests/rls/golf_team_members_joined_at.sql

SET LOCAL lock_timeout = '3s';

ALTER TABLE public.golf_team_members
ALTER COLUMN joined_at SET DEFAULT now();

UPDATE public.golf_team_members
SET joined_at = created_at
WHERE joined_at IS NULL AND created_at IS NOT NULL;
