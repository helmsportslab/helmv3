-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 11 Dec 2026 for CoachHelm Ask player actions (owner, 11 Dec 2026:
--   a player's Ask may act, starting with RSVP to an event and acknowledging
--   an announcement, each behind the player's own Confirm on a card).
--
-- Independent of 20261211120000_coachhelm_ask_measure (PR #2844, also
--   HELD): different tables (that one touches golf_coachhelm_llm_calls and
--   adds golf_coachhelm_chat_feedback). Either can be applied first.
--
-- Pre-checks (each must return one row before applying):
--   select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'golf_coachhelm_action_runs'
--     and column_name = 'run_at';
--   select 1 where to_regprocedure('public.current_player_id()') is not null
--     and to_regprocedure('public.is_team_player(uuid)') is not null;
--   select 1 where not exists (select 1 from information_schema.columns
--     where table_schema = 'public'
--     and table_name = 'golf_coachhelm_action_runs'
--     and column_name = 'player_id');
--   select 1 where not exists (select 1 from public.golf_coachhelm_action_runs
--     where coach_id is null);
--
-- Apply: npm run test:rls (the pgTAP file is
--   supabase/tests/rls/coachhelm_action_runs_player_owner.sql), then, from a
--   clean main after this file has merged (apply.mjs refuses anything else):
--   node scripts/db/apply.mjs
--     supabase/migrations/20261211130000_coachhelm_action_runs_player_owner.sql
--     --apply
--     --held-override 20261211130000_coachhelm_action_runs_player_owner.sql
--     --reason "<who approved it, and when>"
--   (or discharge the HOLD row in HELD.md first and run npm run db:apply --
--   <file> without the override), then npm run db:types. No deploy is
--   needed or implied.
--
-- Why: golf_coachhelm_action_runs is the ledger every CoachHelm action goes
--   through (proposal, Confirm claim, Undo hold, receipt). It is coach-only
--   today: coach_id NOT NULL and one policy, coach_id = current_coach_id().
--   A player has no coach id, so a player's card could never be recorded,
--   and an action that is not recorded is never offered (engine/tasks.ts).
--   Same shape as 20261101090200 (HM3), which gave the chat conversations a
--   player owner.
--
-- What:
--   player_id uuid NULL, FK golf_players(id) ON DELETE CASCADE.
--   coach_id loses NOT NULL; CHECK golf_coachhelm_action_runs_one_owner:
--     exactly one of coach_id, player_id is set. Every existing row has
--     coach_id set and player_id null, so it validates as it is added.
--   UNIQUE INDEX (player_id, idempotency_key): a player's idempotency key,
--     as (coach_id, idempotency_key) is a coach's. Not partial, because
--     PostgREST's on_conflict needs a plain unique index to infer against;
--     coach rows carry player_id NULL and NULLs never collide. It also
--     serves the player_id foreign key.
--   Three player policies, TO authenticated, on rows with coach_id IS NULL
--     and player_id = the caller's own player id:
--       select  read their own rows;
--       insert  write their own row, for a team they are an ACTIVE player
--               on (is_team_player), never with a coach id;
--       update  change their own row and keep it theirs (no coach id, no
--               other player).
--     No delete policy: authenticated has no DELETE grant on this table
--     (20260725170000), and that is unchanged.
--
-- RLS: the coach policy coachhelm_action_runs_coach_only is unchanged. Its
--   USING and WITH CHECK are coach_id = current_coach_id(), which is never
--   true for a player row (coach_id NULL), so a coach cannot read or write a
--   player's run, and a coach cannot write a row without their own coach id.
--   anon keeps no grant (revoked in 20260725170000 and 20260725210000).
--   Grants unchanged.
--
-- Risk: LOW. One nullable column, one DROP NOT NULL, one CHECK, one unique
--   index and three policies on a small append-mostly ledger (a few thousand
--   rows): the CHECK and the index scan it under their locks in
--   milliseconds; lock_timeout bounds the wait for the lock at 5s. Nothing
--   is rewritten or backfilled.
--
-- Code: src/lib/coachhelm/v3/chat/action-runs.ts and engine/tasks.ts write a
--   player's rows; src/lib/coachhelm/v3/chat/player-actions.ts runs a
--   player's Confirm. The app runs WITHOUT this migration: a player's card
--   is refused when it is recorded (Postgres 42703 / PostgREST PGRST204 on
--   player_id, or 23502 on coach_id), and the player is told plainly that
--   actions are not available in Ask yet. Nothing is written. After
--   applying, the next player turn records its card; no deploy is needed
--   beyond the code this ships with.
--
-- ORDER: after 20261101090000 (run_at, the held status) and 20261007105000
--   (the ledger's foreign-key indexes).
--
-- VERIFY: select 1 where exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public'
-- VERIFY:   and table_name = 'golf_coachhelm_action_runs'
-- VERIFY:   and column_name = 'player_id');
-- VERIFY: select 1 where exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public'
-- VERIFY:   and table_name = 'golf_coachhelm_action_runs'
-- VERIFY:   and column_name = 'coach_id' and is_nullable = 'YES');
-- VERIFY: select 1 where exists (select 1 from pg_catalog.pg_constraint
-- VERIFY:   where conrelid = 'public.golf_coachhelm_action_runs'::regclass
-- VERIFY:   and conname = 'golf_coachhelm_action_runs_one_owner'
-- VERIFY:   and convalidated);
-- VERIFY: select 1 where (select count(*) from pg_catalog.pg_policies
-- VERIFY:   where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_coachhelm_action_runs'
-- VERIFY:   and policyname like 'coachhelm_action_runs_player_%') = 3;
--
-- ROLLBACK (one transaction; supabase/rollbacks/
--   20261211130000_coachhelm_action_runs_player_owner.rollback.sql):
--   delete the player rows, drop the three policies, the index and the
--   CHECK, set coach_id NOT NULL again and drop player_id.
--   Cost of rolling back: every player's ledger row is deleted (their
--   RSVPs and acknowledgements themselves stay: those live in their own
--   tables). A held player row deleted inside its 8 s window is not
--   written; the player's card then fails when it looks for its receipt.

-- No BEGIN or COMMIT in this file: db:apply runs the whole file and its ledger
-- row in one transaction, and a COMMIT here would close that transaction
-- before the ledger row is written. SET LOCAL ends with that transaction.
-- (A hand run: psql -1 -f <file>.)
SET LOCAL lock_timeout = '5s';

-- A new column with no values yet: the foreign key has no rows to check, and
-- the lock is bounded by lock_timeout.
ALTER TABLE public.golf_coachhelm_action_runs
-- squawk-ignore adding-foreign-key-constraint
ADD COLUMN IF NOT EXISTS player_id uuid NULL REFERENCES public.golf_players (
    id
) ON DELETE CASCADE;

COMMENT ON COLUMN public.golf_coachhelm_action_runs.player_id IS
'The player whose own Ask proposed this run (11 Dec 2026). Exactly one of coach_id, player_id is set (golf_coachhelm_action_runs_one_owner).'; -- noqa: LT05

-- On purpose: a player's row has no coach. The CHECK below keeps exactly one
-- owner, and every existing client writes coach_id (the coach code is
-- unchanged).
ALTER TABLE public.golf_coachhelm_action_runs
-- squawk-ignore ban-drop-not-null
ALTER COLUMN coach_id DROP NOT NULL;

DO $player_owner$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.golf_coachhelm_action_runs'::regclass
      AND conname = 'golf_coachhelm_action_runs_one_owner'
  ) THEN
    ALTER TABLE public.golf_coachhelm_action_runs
        ADD CONSTRAINT golf_coachhelm_action_runs_one_owner
      CHECK ((coach_id IS NULL) <> (player_id IS NULL));
  END IF;
END
$player_owner$;

-- A small ledger (8 rows on 12 Dec 2026) and every player_id is null, so the
-- build is milliseconds; CONCURRENTLY cannot run in db:apply's transaction.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX IF NOT EXISTS golf_coachhelm_action_runs_player_idem_unique
ON public.golf_coachhelm_action_runs (player_id, idempotency_key);

DROP POLICY IF EXISTS coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_select
ON public.golf_coachhelm_action_runs
FOR SELECT TO authenticated
USING (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
);

DROP POLICY IF EXISTS coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_insert
ON public.golf_coachhelm_action_runs
FOR INSERT TO authenticated
WITH CHECK (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
    AND public.is_team_player(team_id)
);

DROP POLICY IF EXISTS coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs;
CREATE POLICY coachhelm_action_runs_player_update
ON public.golf_coachhelm_action_runs
FOR UPDATE TO authenticated
USING (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
)
WITH CHECK (
    coach_id IS NULL
    AND player_id = (SELECT public.current_player_id())
    -- The team stays one the player plays on (security review, 12 Dec 2026):
    -- without it a player could move their own
    -- row to any team through PostgREST. A player removed mid-hold then cannot
    -- record the outcome; the write itself
    -- would be refused for the same reason.
    AND public.is_team_player(team_id)
);
