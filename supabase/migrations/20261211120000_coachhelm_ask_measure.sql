-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 11 Dec 2026 (Ask measurement package, branch agent/ask-measure, PR
--   #2844); revised the same day after a db-migration-reviewer read.
--   Production read the same day: about 66 Ask answers in 90 days and nothing
--   that says whether an answer helped; the model-call ledger had no cache
--   tokens, no time to first word, no surface and no stop reason.
--
-- Pre-checks (each must return one row before applying):
--   select 1 from information_schema.columns where table_schema = 'public'
--     and table_name = 'golf_coachhelm_chat_conversations'
--     and column_name = 'player_id';
--   select 1 where to_regclass('public.golf_coachhelm_chat_feedback') is null;
--
-- Apply at a quiet hour (the last statement takes a short ACCESS EXCLUSIVE
--   lock on the model-call ledger, which every chat turn writes):
--   npm run test:rls (the pgTAP file is
--   supabase/tests/rls/coachhelm_ask_measure.sql), then, from a clean main
--   after this file has merged (apply.mjs refuses anything else):
--   node scripts/db/apply.mjs
--     supabase/migrations/20261211120000_coachhelm_ask_measure.sql --apply
--     --held-override 20261211120000_coachhelm_ask_measure.sql
--     --reason "<who approved it, and when>"
--   (or discharge the HOLD row in HELD.md first and run npm run db:apply --
--   <file> without the override), then npm run db:types. No deploy is
--   needed or implied.
--
-- What:
-- 1. public.golf_coachhelm_chat_feedback: a coach's or player's thumbs on one
--   Ask answer. rating up | down; reason optional, one of wrong_numbers,
--   didnt_answer, too_long, chart_unclear (with down) or great (with up).
--   One row per rater and message (a second tap changes it; Undo deletes it).
--   Exactly one owner: coach_id (with the conversation the answer is in) or
--   player_id. message_id has no foreign key: a player's answer is not a
--   stored row today. When a row names a conversation, the policies require
--   message_id to be an assistant message in that conversation, and the
--   conversation to be the rater's own (coach: always; player: when named).
--   A player's row with no conversation is METRICS ONLY: its message_id is
--   the id the player's answer stream was given and cannot be checked
--   against anything, so it proves nothing about which answer was rated. A
--   player can write such a row only as themselves (their own player_id and
--   auth.uid()), and it only moves their own count; the usage report counts
--   distinct raters beside rows so one player cannot read as many.
-- 2. public.golf_coachhelm_llm_calls gains five nullable columns, written
--   with each chat turn: cache_read_tokens, cache_write_tokens,
--   first_text_ms, surface, stop_reason. No CHECK on them: a value the code
--   adds later must never make the ledger refuse a row.
--
-- RLS (feedback): enabled; one policy per command. A rater reads, changes
--   and deletes only their own rows (rater_user_id = auth.uid()). A coach
--   may write a row only for an assistant message in a conversation they own
--   (current_coach_id()); a player only as themselves (current_player_id()),
--   and when a conversation is named it must be theirs and hold the answer.
--   anon revoked; authenticated gets SELECT, INSERT, UPDATE, DELETE. The
--   ledger's RLS is unchanged (llm_calls_coach_read; rows are written with
--   the service role).
--
-- Risk: LOW. One new table and five nullable columns with no default (a
--   catalog-only change; no rewrite, no scan). The ledger ALTER is the last
--   statement, so its lock is held only for the commit, and lock_timeout
--   (SET LOCAL, 3s) gives up rather than queue chat turns behind it. No
--   existing row, policy or grant changes.
--
-- Code that writes it, and runs WITHOUT it:
--   src/app/golf/actions/coachhelm-feedback.ts (rateAnswer): on 42P01 or
--   PGRST205 the rating is `unavailable`, the thread keeps the choice on
--   screen and one log line keeps the rating and reason (no id, no words).
--   src/lib/coachhelm/v3/chat/ledger.ts: on 42703 or PGRST204 the ledger row
--   is written again without the five columns; every chat turn also stores
--   the same measures in its own row (ui_parts, `data-turn-measure`).
--   Declared in supabase/schemas/golf/*.sql and supabase/schemas/policies/.
--
-- ORDER: after 20261110120000 and 20261101090200 (both applied).
--
-- VERIFY: select 1 where to_regclass('public.golf_coachhelm_chat_feedback') is
-- VERIFY:   not null;
-- VERIFY: select 1 where (select relrowsecurity from pg_catalog.pg_class
-- VERIFY:   where oid = 'public.golf_coachhelm_chat_feedback'::regclass);
-- VERIFY: select 1 where (select count(*) from pg_catalog.pg_policies
-- VERIFY:   where schemaname = 'public' and tablename =
-- VERIFY:   'golf_coachhelm_chat_feedback') = 4;
-- VERIFY: select 1 where not has_table_privilege('anon',
-- VERIFY:   'public.golf_coachhelm_chat_feedback', 'SELECT');
-- VERIFY: select 1 where (select count(*) from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name =
-- VERIFY:   'golf_coachhelm_llm_calls'
-- VERIFY:   and column_name in ('cache_read_tokens', 'cache_write_tokens',
-- VERIFY:   'first_text_ms', 'surface', 'stop_reason')) = 5;
--
-- ROLLBACK (one transaction; supabase/rollbacks/
--   20261211120000_coachhelm_ask_measure.rollback.sql, then npm run db:types):
-- ROLLBACK: drop table if exists public.golf_coachhelm_chat_feedback;
-- ROLLBACK: alter table public.golf_coachhelm_llm_calls drop column if exists
--   cache_read_tokens, drop column if exists cache_write_tokens, drop column
--   if exists first_text_ms, drop column if exists surface, drop column if
--   exists stop_reason;
--   Cost of rolling back: every rating and the five ledger measures written
--   since are deleted. The app keeps working (see "runs WITHOUT it").

-- No BEGIN or COMMIT in this file: db:apply runs the whole file and its ledger
-- row in one transaction, and a COMMIT here would close that transaction
-- before the ledger row is written. SET LOCAL ends with that transaction.
SET LOCAL lock_timeout = '3s';

-- 1. Thumbs on an answer.
CREATE TABLE IF NOT EXISTS public.golf_coachhelm_chat_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rater_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (
        id
    ) ON DELETE CASCADE,
    coach_id uuid NULL REFERENCES public.golf_coaches (id) ON DELETE CASCADE,
    player_id uuid NULL REFERENCES public.golf_players (id) ON DELETE CASCADE,
    conversation_id uuid NULL
    REFERENCES public.golf_coachhelm_chat_conversations (id)
    ON DELETE CASCADE,
    message_id uuid NOT NULL,
    rating text NOT NULL,
    reason text NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT golf_coachhelm_chat_feedback_rating_check CHECK (
        rating IN ('up', 'down')
    ),
    CONSTRAINT golf_coachhelm_chat_feedback_reason_check CHECK (
        reason IS NULL
        OR reason IN (
            'wrong_numbers', 'didnt_answer', 'too_long',
            'chart_unclear', 'great'
        )
    ),
    -- great goes with up, every other reason with down.
    CONSTRAINT golf_coachhelm_chat_feedback_reason_fits CHECK (
        reason IS NULL OR (reason = 'great') = (rating = 'up')
    ),
    CONSTRAINT golf_coachhelm_chat_feedback_one_owner CHECK (
        (coach_id IS NULL) <> (player_id IS NULL)
    ),
    -- A coach's answer is always in a conversation.
    CONSTRAINT golf_coachhelm_chat_feedback_coach_conversation CHECK (
        coach_id IS NULL OR conversation_id IS NOT NULL
    ),
    CONSTRAINT golf_coachhelm_chat_feedback_one_per_rater UNIQUE (
        rater_user_id, message_id
    )
);

-- The foreign keys' own indexes (cascades and the advisor), and the report's
-- week scan.
-- A new, empty table: nothing to lock out, so CONCURRENTLY buys nothing (and
-- cannot run in db:apply's transaction).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS golf_coachhelm_chat_feedback_conversation_idx
ON public.golf_coachhelm_chat_feedback (conversation_id)
WHERE conversation_id IS NOT NULL;
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS golf_coachhelm_chat_feedback_coach_idx
ON public.golf_coachhelm_chat_feedback (coach_id)
WHERE coach_id IS NOT NULL;
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS golf_coachhelm_chat_feedback_player_idx
ON public.golf_coachhelm_chat_feedback (player_id)
WHERE player_id IS NOT NULL;
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS golf_coachhelm_chat_feedback_created_idx
ON public.golf_coachhelm_chat_feedback (created_at);

COMMENT ON TABLE public.golf_coachhelm_chat_feedback IS
'Thumbs on a CoachHelm Ask answer: up or down and an optional reason from a fixed set. Written only by the rater through rateAnswer (session client, RLS). A player row with no conversation is metrics only (its message_id cannot be checked).'; -- noqa: LT05

ALTER TABLE public.golf_coachhelm_chat_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS golf_coachhelm_chat_feedback_select
ON public.golf_coachhelm_chat_feedback;
CREATE POLICY golf_coachhelm_chat_feedback_select
ON public.golf_coachhelm_chat_feedback
FOR SELECT TO authenticated
USING (rater_user_id = (SELECT auth.uid()));

-- Who may write a row: the rater as themselves, as the coach whose conversation
-- holds the answer, or as the player
-- (with a named conversation: their own, holding the answer; without one:
-- metrics only, see the header).
DROP POLICY IF EXISTS golf_coachhelm_chat_feedback_insert
ON public.golf_coachhelm_chat_feedback;
CREATE POLICY golf_coachhelm_chat_feedback_insert
ON public.golf_coachhelm_chat_feedback
FOR INSERT TO authenticated
WITH CHECK (
    rater_user_id = (SELECT auth.uid())
    AND (
        (
            player_id IS NULL
            AND coach_id = (SELECT public.current_coach_id())
            AND EXISTS (
                SELECT 1
                FROM public.golf_coachhelm_chat_messages AS m
                INNER JOIN public.golf_coachhelm_chat_conversations AS c
                    ON m.conversation_id = c.id
                WHERE
                    m.id = golf_coachhelm_chat_feedback.message_id
                    AND m.conversation_id
                    = golf_coachhelm_chat_feedback.conversation_id
                    AND m.role = 'assistant'
                    AND c.coach_id = (SELECT public.current_coach_id())
            )
        )
        OR (
            coach_id IS NULL
            AND player_id = (SELECT public.current_player_id())
            AND (
                conversation_id IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM public.golf_coachhelm_chat_messages AS m
                    INNER JOIN public.golf_coachhelm_chat_conversations AS c
                        ON m.conversation_id = c.id
                    WHERE
                        m.id = golf_coachhelm_chat_feedback.message_id
                        AND m.conversation_id
                        = golf_coachhelm_chat_feedback.conversation_id
                        AND m.role = 'assistant'
                        AND c.coach_id IS NULL
                        AND c.player_id = (SELECT public.current_player_id())
                )
            )
        )
    )
);

DROP POLICY IF EXISTS golf_coachhelm_chat_feedback_update
ON public.golf_coachhelm_chat_feedback;
CREATE POLICY golf_coachhelm_chat_feedback_update
ON public.golf_coachhelm_chat_feedback
FOR UPDATE TO authenticated
USING (rater_user_id = (SELECT auth.uid()))
WITH CHECK (
    rater_user_id = (SELECT auth.uid())
    AND (
        (
            player_id IS NULL
            AND coach_id = (SELECT public.current_coach_id())
            AND EXISTS (
                SELECT 1
                FROM public.golf_coachhelm_chat_messages AS m
                INNER JOIN public.golf_coachhelm_chat_conversations AS c
                    ON m.conversation_id = c.id
                WHERE
                    m.id = golf_coachhelm_chat_feedback.message_id
                    AND m.conversation_id
                    = golf_coachhelm_chat_feedback.conversation_id
                    AND m.role = 'assistant'
                    AND c.coach_id = (SELECT public.current_coach_id())
            )
        )
        OR (
            coach_id IS NULL
            AND player_id = (SELECT public.current_player_id())
            AND (
                conversation_id IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM public.golf_coachhelm_chat_messages AS m
                    INNER JOIN public.golf_coachhelm_chat_conversations AS c
                        ON m.conversation_id = c.id
                    WHERE
                        m.id = golf_coachhelm_chat_feedback.message_id
                        AND m.conversation_id
                        = golf_coachhelm_chat_feedback.conversation_id
                        AND m.role = 'assistant'
                        AND c.coach_id IS NULL
                        AND c.player_id = (SELECT public.current_player_id())
                )
            )
        )
    )
);

DROP POLICY IF EXISTS golf_coachhelm_chat_feedback_delete
ON public.golf_coachhelm_chat_feedback;
CREATE POLICY golf_coachhelm_chat_feedback_delete
ON public.golf_coachhelm_chat_feedback
FOR DELETE TO authenticated
USING (rater_user_id = (SELECT auth.uid()));

REVOKE ALL ON public.golf_coachhelm_chat_feedback FROM anon;
-- All first, then only what the app uses (also drops the MAINTAIN that Postgres
-- 17 grants on a new table).
REVOKE ALL ON public.golf_coachhelm_chat_feedback FROM authenticated;
GRANT SELECT,
INSERT,
UPDATE,
DELETE ON public.golf_coachhelm_chat_feedback TO authenticated;

-- 2. The ledger's measurement columns, last: its ACCESS EXCLUSIVE lock is then
-- held only until the commit.
-- Nullable, no default: catalog only. The three counts are token totals and
-- milliseconds for one chat turn
-- (tens of thousands at most), and int4 matches the ledger's own prompt_tokens
-- and completion_tokens.
ALTER TABLE public.golf_coachhelm_llm_calls
-- squawk-ignore prefer-bigint-over-int
ADD COLUMN IF NOT EXISTS cache_read_tokens integer NULL,
-- squawk-ignore prefer-bigint-over-int
ADD COLUMN IF NOT EXISTS cache_write_tokens integer NULL,
-- squawk-ignore prefer-bigint-over-int
ADD COLUMN IF NOT EXISTS first_text_ms integer NULL,
ADD COLUMN IF NOT EXISTS surface text NULL,
ADD COLUMN IF NOT EXISTS stop_reason text NULL;

COMMENT ON COLUMN public.golf_coachhelm_llm_calls.cache_read_tokens IS
'Chat turns: input tokens read from the prompt cache (sum over the turn''s calls).'; -- noqa: LT05
COMMENT ON COLUMN public.golf_coachhelm_llm_calls.cache_write_tokens IS
'Chat turns: input tokens written to the prompt cache (sum over the turn''s calls).'; -- noqa: LT05
COMMENT ON COLUMN public.golf_coachhelm_llm_calls.first_text_ms IS
'Chat turns: milliseconds from the request to the first word of the answer; null when it had none.'; -- noqa: LT05
COMMENT ON COLUMN public.golf_coachhelm_llm_calls.surface IS
'Chat turns: ask, quick_chat, practice_helper or player.';
COMMENT ON COLUMN public.golf_coachhelm_llm_calls.stop_reason IS
'Chat turns: how the turn ended (complete, awaiting_decision, refusal, truncated, aborted, error, none).'; -- noqa: LT05
