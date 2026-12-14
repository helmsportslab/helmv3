-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 11 Dec 2026 for CoachHelm Ask post-tournament digests (branch
--   agent/ask-digest, PR "CoachHelm Ask: post-tournament digests (migration
--   held)"). Not applied anywhere, not run against any shared database.
--
-- Apply (owner): node scripts/db/apply.mjs
--   supabase/migrations/20261211150000_golf_coachhelm_ask_digests.sql --apply
--   --held-override 20261211150000_golf_coachhelm_ask_digests --reason "..."
--   after npm run test:rls passes on a local stack (the pgTAP file is
--   supabase/tests/rls/golf_coachhelm_ask_digests.sql).
--
-- Risk: LOW. Additive only: one new table, its indexes, one policy and
--   grants. lock_timeout 3s: the foreign keys take a brief lock on
--   golf_teams and golf_coaches. No existing table, column, policy, grant or
-- function changes.
--
-- What:
--   golf_coachhelm_ask_digests: one short digest per finished tournament or
--   qualifier per coach (4 to 6 lines, each opening Ask on a prefilled
--   question). The figures are computed server-side by the
--   coachhelm-ask-digest cron from the screens' own loaders; the model only
--   words the lines (a Message Batch), and the template wording stands when
--   it does not. The unique (event_kind, event_id, coach_id) key is what
--   makes the cron safe to re-run.
--
-- Retention: the cron deletes digests created more than 30 days ago (the card
--   shows the newest digest from the last 7 days; older rows serve nothing).
--
-- RLS: the coach the digest was written for reads it, while still on the
--   team's staff (public.is_golf_team_coach, as the other golf policies). No
-- player policy, no insert, update or delete policy: only
--   the service role writes. anon holds nothing; authenticated holds SELECT
--   only.
--
-- Code that reads and writes it: src/lib/coachhelm/v3/ask-digest/store.ts
--   (service role) and src/clubhouse/data/ask-digest.ts (the coach's
--   session). Everything runs WITHOUT this migration: on 42P01 / PGRST205
--   the cron writes nothing and Ask draws no card.
--
-- ROLLBACK:
-- supabase/rollbacks/20261211150000_golf_coachhelm_ask_digests.rollback.sql
--   (drop table if exists public.golf_coachhelm_ask_digests; nothing else
--   depends on it).
--
-- VERIFY: select 1 where to_regclass('public.golf_coachhelm_ask_digests') is
-- VERIFY:   not null;
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_coachhelm_ask_digests'::regclass);
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname =
-- VERIFY:   'public' and tablename = 'golf_coachhelm_ask_digests') = 1;
-- VERIFY: select 1 where not has_table_privilege('anon',
-- VERIFY:   'public.golf_coachhelm_ask_digests', 'SELECT');
-- VERIFY: select 1 where not has_table_privilege('authenticated',
-- VERIFY:   'public.golf_coachhelm_ask_digests', 'INSERT');

set local lock_timeout = '3s';

create table if not exists public.golf_coachhelm_ask_digests (
    id uuid primary key default gen_random_uuid(),
    team_id uuid not null references public.golf_teams (id) on delete cascade,
    coach_id uuid not null references public.golf_coaches (
        id
    ) on delete cascade,
    event_kind text not null check (event_kind in ('tournament', 'qualifier')),
    event_id uuid not null,
    event_name text not null check (char_length(event_name) between 1 and 200),
    finished_at timestamptz not null,
    lines jsonb not null check (jsonb_typeof(lines) = 'array'),
    figures jsonb not null default '{}'::jsonb check (
        jsonb_typeof(figures) = 'object'
    ),
    wording text not null default 'template' check (
        wording in ('template', 'pending', 'model')
    ),
    wording_batch_id text,
    wording_requested_at timestamptz,
    wording_settled_at timestamptz,
    cost_usd numeric(10, 6) not null default 0 check (cost_usd >= 0),
    push_sent_at timestamptz,
    created_at timestamptz not null default now(),
    constraint golf_coachhelm_ask_digests_event_coach_key unique (
        event_kind, event_id, coach_id
    )
);

comment on table public.golf_coachhelm_ask_digests is
'CoachHelm Ask digests: one per finished tournament or qualifier per coach. '
'Figures computed server-side; the model only words the lines. Coach-only.';

create index if not exists golf_coachhelm_ask_digests_coach_finished_idx
on public.golf_coachhelm_ask_digests (coach_id, finished_at desc);
create index if not exists golf_coachhelm_ask_digests_team_idx
on public.golf_coachhelm_ask_digests (team_id);
create index if not exists golf_coachhelm_ask_digests_pending_idx
on public.golf_coachhelm_ask_digests (wording_batch_id)
where wording = 'pending';
create index if not exists golf_coachhelm_ask_digests_created_idx
on public.golf_coachhelm_ask_digests (created_at);

alter table public.golf_coachhelm_ask_digests enable row level security;

drop policy if exists golf_coachhelm_ask_digests_select_own
on public.golf_coachhelm_ask_digests;
create policy golf_coachhelm_ask_digests_select_own
on public.golf_coachhelm_ask_digests
for select to authenticated
using (
    coach_id = (select public.current_coach_id())
    and public.is_golf_team_coach(team_id)
);

revoke all on public.golf_coachhelm_ask_digests from anon;
revoke all on public.golf_coachhelm_ask_digests from authenticated;
grant select on public.golf_coachhelm_ask_digests to authenticated;
grant all on public.golf_coachhelm_ask_digests to service_role;
