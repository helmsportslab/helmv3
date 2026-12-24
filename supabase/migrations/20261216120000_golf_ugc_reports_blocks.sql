-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 16 Dec 2026 for App Store Guideline 1.2 (user-generated content):
--   report, block and coach removal in GolfHelm team messages (branch
--   agent/ugc-safety, PR "Guideline 1.2: report, block, coach remove, word
--   filter, admin queue, terms"). Not applied anywhere, not run against any
--   shared database. Do not apply until the owner says yes.
--
-- Apply (owner): node scripts/db/apply.mjs
--   supabase/migrations/20261216120000_golf_ugc_reports_blocks.sql --apply
--   --held-override 20261216120000_golf_ugc_reports_blocks --reason "..."
--   after npm run test:rls passes on a local stack (the pgTAP file is
--   supabase/tests/rls/golf_ugc_reports_blocks.sql) and a staging rehearsal
--   of this file plus that pgTAP file in one transaction ending in ROLLBACK.
--   Then npm run db:types (two new tables, six new functions).
--
-- Why: Apple 1.2 requires a way to report offensive content with a timely
--   response, a way to block abusive users, and a filter. Team messages had
--   none of the three, and a coach could not remove a player's message
--   (golf_messages_delete / golf_messages_update_v2 are sender only).
--
-- What:
--   golf_content_reports: one row per report of a message. Written only by
--     golf_report_message(), which fills the team, conversation, sender and a
--     copy of the text from the message itself (so the admin still sees it if
--     the sender deletes it, and the reporter cannot put words in it). One
--     report per reporter per message (unique). Status open / actioned /
--     dismissed, resolved by a platform admin.
--   golf_user_blocks: blocker, blocked, created_at; one row per pair; no
--     self-block. Written only by golf_block_user(), which requires the two
--     people to share a golf conversation (no blocking arbitrary ids). The
--     app hides a blocked person's messages from the blocker and refuses a
--     new one-to-one thread between a blocked pair.
--   golf_report_message(message, reason, note): the reporter must be a
--     participant of the message's conversation and not its sender; the
--     message must not be removed already. A second report of the same
--     message by the same person returns the first report's id. At most 20
--     reports per reporter per hour (54000, hint golf_report_rate_limit):
--     each one emails the ops inbox.
--   golf_blocked_between(a, b): true when either has blocked the other.
--     service_role only (the server's conversation create calls it): granted
--     to signed-in users it would let anyone learn who blocked them.
--   golf_block_user(blocked): the caller blocks someone they share a golf
--     conversation with; a second block of the same person is a no-op.
--   golf_blocked_people(): the caller's blocks, each with whether the two
--     still share a conversation (the server names only those who do).
--   golf_messages_removed_guard (trigger on golf_messages): a client session
--     cannot un-delete or rewrite a removed message, so a coach's removal
--     sticks (the sender's own update policy would otherwise allow it).
--   golf_moderate_delete_message(message): a coach of the conversation's team
--     who is in the conversation soft-deletes someone's message exactly as the
--     sender's own delete does (is_deleted, content '', a poll's payload
--     cleared), closes open reports of it as actioned, and records the removal
--     in public.audit_log (action golf_message_removed_by_coach, the removed
--     text in old_data). On a message already removed it still closes the
--     message's open reports. No golf_messages column is added: a deleted_by column
--     would be writable by the sender through golf_messages_update_v2.
--
-- RLS:
--   golf_content_reports: one SELECT policy (the reporter reads their own, a
--     platform admin, public.is_super_admin(), reads all) and one UPDATE
--     policy (platform admin only). No INSERT or DELETE policy: authenticated
--     holds SELECT, and UPDATE of status, resolved_at and resolved_by only;
--     reports are written by the function. reporter_id and team_id are
--     nullable and SET NULL, so a report outlives its reporter's account and
--     its team.
--   golf_user_blocks: SELECT and DELETE, each blocker_id = auth.uid(). No
--     INSERT (golf_block_user writes) and no UPDATE. anon holds nothing on
--     either table.
--   The functions are SECURITY DEFINER with search_path ''. golf_report_message,
--     golf_block_user, golf_blocked_people and golf_moderate_delete_message:
--     authenticated and service_role. golf_blocked_between: service_role only.
--   No existing policy, grant or function changes.
--
-- Demo: golf_content_reports carries helm_private.golf_demo_write_guard() (it
--   has team_id), so a report on the shared demo team is refused with the
--   same 42501 / golf_demo_read_only as every demo write; the moderation
--   function's update hits golf_messages' own guard. Blocks have no team; the
--   app refuses them for the demo account (withAdminObserved demoSafe).
--
-- Risk: LOW. Additive: two tables, their indexes, policies, two triggers and
--   six functions. It touches one existing table: a new BEFORE UPDATE trigger
--   on golf_messages (golf_messages_removed_guard, below) that refuses a client
--   session un-deleting or rewriting an already removed message. No existing
--   trigger, policy or grant on golf_messages changes. lock_timeout 3s: the
--   foreign keys take a brief lock on golf_teams, golf_messages and
--   golf_conversations, and the trigger a brief SHARE ROW EXCLUSIVE lock on
--   golf_messages (no rewrite). No existing column, policy or function is
--   altered.
--
-- Code: src/app/golf/actions/message-safety.ts (actions), the Clubhouse
--   Messages and Settings screens, src/app/admin/reports. Everything runs
--   WITHOUT this migration: a missing table or function (42P01, 42883,
--   PGRST202, PGRST205) reads as "no blocks, no reports" and the actions say
--   reporting is not available yet.
--
-- ROLLBACK:
-- supabase/rollbacks/20261216120000_golf_ugc_reports_blocks.rollback.sql
--   (drop the five functions and the two tables; nothing else depends on
--   them; audit_log rows written by the moderation function stay).
--
-- VERIFY: select 1 where to_regclass('public.golf_content_reports') is not null;
-- VERIFY: select 1 where to_regclass('public.golf_user_blocks') is not null;
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid = 'public.golf_content_reports'::regclass);
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid = 'public.golf_user_blocks'::regclass);
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_content_reports') = 2;
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname = 'public' and tablename = 'golf_user_blocks') = 2;
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_user_blocks', 'INSERT');
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_content_reports', 'UPDATE') and has_column_privilege('authenticated', 'public.golf_content_reports', 'status', 'UPDATE') and not has_column_privilege('authenticated', 'public.golf_content_reports', 'content_snapshot', 'UPDATE');
-- VERIFY: select 1 where not has_function_privilege('authenticated', 'public.golf_blocked_between(uuid, uuid)', 'EXECUTE');
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.golf_block_user(uuid)', 'EXECUTE');
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_content_reports'::regclass and tgname = 'golf_demo_write_guard' and not tgisinternal;
-- VERIFY: select 1 where (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('golf_blocked_between', 'golf_report_message', 'golf_moderate_delete_message', 'golf_block_user', 'golf_blocked_people') and p.prosecdef and p.proconfig @> array['search_path=""']) = 5;
-- VERIFY: select 1 from pg_attribute where attrelid = 'public.golf_content_reports'::regclass and attname = 'reporter_id' and not attnotnull;
-- VERIFY: select 1 from pg_attribute where attrelid = 'public.golf_content_reports'::regclass and attname = 'team_id' and not attnotnull;
-- VERIFY: select 1 from pg_trigger where tgrelid = 'public.golf_messages'::regclass and tgname = 'golf_messages_removed_guard' and tgenabled = 'O' and not tgisinternal;
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_content_reports', 'INSERT');
-- VERIFY: select 1 where not has_table_privilege('anon', 'public.golf_user_blocks', 'SELECT');
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.golf_moderate_delete_message(uuid)', 'EXECUTE');
-- VERIFY: select 1 where not has_function_privilege('anon', 'public.golf_report_message(uuid, text, text)', 'EXECUTE');

set local lock_timeout = '3s';

-- Reports ---------------------------------------------------------------------

create table if not exists public.golf_content_reports (
    id uuid primary key default gen_random_uuid(),
    -- Nullable, SET NULL: a report outlives its reporter's account.
    reporter_id uuid references auth.users (id) on delete set null,
    -- Nullable, SET NULL: the safety record outlives a deleted team.
    team_id uuid references public.golf_teams (id) on delete set null,
    content_type text not null default 'message' check (
        content_type in ('message')
    ),
    message_id uuid references public.golf_messages (id) on delete set null,
    conversation_id uuid references public.golf_conversations (
        id
    ) on delete set null,
    reported_user_id uuid references auth.users (id) on delete set null,
    reason text not null check (
        reason in ('harassment', 'hate', 'sexual', 'violence', 'spam', 'other')
    ),
    note text check (note is null or char_length(note) <= 500),
    content_snapshot text not null default '' check (
        char_length(content_snapshot) <= 6000
    ),
    snapshot_has_attachments boolean not null default false,
    message_created_at timestamptz,
    status text not null default 'open' check (
        status in ('open', 'actioned', 'dismissed')
    ),
    created_at timestamptz not null default now(),
    resolved_at timestamptz,
    resolved_by uuid references auth.users (id) on delete set null,
    constraint golf_content_reports_reporter_message_key unique (
        reporter_id, message_id
    )
);

comment on table public.golf_content_reports is
'Reports of objectionable team messages (App Store 1.2). Written by '
'golf_report_message() only; the reporter reads their own, a platform admin '
'reads and resolves all.';

create index if not exists golf_content_reports_open_idx
on public.golf_content_reports (created_at)
where status = 'open';
create index if not exists golf_content_reports_message_idx
on public.golf_content_reports (message_id);
create index if not exists golf_content_reports_team_idx
on public.golf_content_reports (team_id);
create index if not exists golf_content_reports_conversation_idx
on public.golf_content_reports (conversation_id);
create index if not exists golf_content_reports_reported_user_idx
on public.golf_content_reports (reported_user_id);
create index if not exists golf_content_reports_resolved_by_idx
on public.golf_content_reports (resolved_by);

alter table public.golf_content_reports enable row level security;

drop policy if exists golf_content_reports_select
on public.golf_content_reports;
create policy golf_content_reports_select
on public.golf_content_reports
for select to authenticated
using (
    reporter_id = (select auth.uid())
    or (select public.is_super_admin())
);

drop policy if exists golf_content_reports_update_admin
on public.golf_content_reports;
create policy golf_content_reports_update_admin
on public.golf_content_reports
for update to authenticated
using ((select public.is_super_admin()))
with check ((select public.is_super_admin()));

revoke all on public.golf_content_reports from anon;
revoke all on public.golf_content_reports from authenticated;
grant select on public.golf_content_reports to authenticated;
grant update (status, resolved_at, resolved_by)
on public.golf_content_reports to authenticated;
grant all on public.golf_content_reports to service_role;

drop trigger if exists golf_demo_write_guard on public.golf_content_reports;
create trigger golf_demo_write_guard
before insert or update or delete on public.golf_content_reports
for each row execute function helm_private.golf_demo_write_guard();

-- Blocks ----------------------------------------------------------------------

create table if not exists public.golf_user_blocks (
    blocker_id uuid not null default auth.uid() references auth.users (
        id
    ) on delete cascade,
    blocked_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (blocker_id, blocked_id),
    constraint golf_user_blocks_not_self check (blocker_id <> blocked_id)
);

comment on table public.golf_user_blocks is
'Who a person blocked in GolfHelm messages (App Store 1.2). Private to the '
'blocker; golf_blocked_between() answers either direction.';

create index if not exists golf_user_blocks_blocked_idx
on public.golf_user_blocks (blocked_id);

alter table public.golf_user_blocks enable row level security;

drop policy if exists golf_user_blocks_select_own on public.golf_user_blocks;
create policy golf_user_blocks_select_own
on public.golf_user_blocks
for select to authenticated
using (blocker_id = (select auth.uid()));

-- No INSERT policy or grant: golf_block_user() writes, after checking the two
-- share a conversation.
drop policy if exists golf_user_blocks_insert_own on public.golf_user_blocks;

drop policy if exists golf_user_blocks_delete_own on public.golf_user_blocks;
create policy golf_user_blocks_delete_own
on public.golf_user_blocks
for delete to authenticated
using (blocker_id = (select auth.uid()));

revoke all on public.golf_user_blocks from anon;
revoke all on public.golf_user_blocks from authenticated;
grant select, delete on public.golf_user_blocks to authenticated;
grant all on public.golf_user_blocks to service_role;

-- Functions -------------------------------------------------------------------

create or replace function public.golf_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.golf_user_blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b)
        or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

comment on function public.golf_blocked_between(uuid, uuid) is
'True when p_a and p_b have blocked each other in either direction. '
'service_role only: the server refuses a new one-to-one thread with it.';

create or replace function public.golf_block_user(p_blocked uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_blocked is null or p_blocked = v_uid then
    raise exception 'You can''t block yourself' using errcode = '22023';
  end if;
  if not exists (
    select 1
      from public.golf_conversation_participants mine
      join public.golf_conversation_participants theirs
        on theirs.conversation_id = mine.conversation_id
     where mine.user_id = v_uid
       and theirs.user_id = p_blocked
  ) then
    raise exception 'You can only block someone you share a conversation with'
      using errcode = 'P0002';
  end if;
  insert into public.golf_user_blocks (blocker_id, blocked_id)
  values (v_uid, p_blocked)
  on conflict (blocker_id, blocked_id) do nothing;
  return true;
end
$$;

comment on function public.golf_block_user(uuid) is
'The caller blocks someone they share a golf conversation with. Idempotent.';

create or replace function public.golf_blocked_people()
returns table (
    blocked_id uuid, created_at timestamptz, shares_conversation boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.blocked_id,
         b.created_at,
         exists (
           select 1
             from public.golf_conversation_participants mine
             join public.golf_conversation_participants theirs
               on theirs.conversation_id = mine.conversation_id
            where mine.user_id = b.blocker_id
              and theirs.user_id = b.blocked_id
         )
    from public.golf_user_blocks b
   where b.blocker_id = (select auth.uid())
   order by b.created_at desc;
$$;

comment on function public.golf_blocked_people() is
'The caller''s blocks, newest first, each with whether the two still share a '
'golf conversation (the server names only those who do).';

create or replace function public.golf_report_message(
    p_message_id uuid,
    p_reason text,
    p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_msg record;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_reason is null
     or p_reason not in ('harassment', 'hate', 'sexual', 'violence', 'spam', 'other') then
    raise exception 'Choose a reason for the report' using errcode = '22023';
  end if;
  if v_note is not null and pg_catalog.char_length(v_note) > 500 then
    raise exception 'The note is too long (500 characters at most)' using errcode = '22023';
  end if;

  select m.id, m.sender_id, m.content, m.is_deleted, m.has_attachments,
         m.created_at, m.conversation_id, c.team_id
    into v_msg
    from public.golf_messages m
    join public.golf_conversations c on c.id = m.conversation_id
   where m.id = p_message_id
     and exists (
       select 1
         from public.golf_conversation_participants p
        where p.conversation_id = m.conversation_id
          and p.user_id = v_uid
     );

  if not found then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  if v_msg.sender_id = v_uid then
    raise exception 'You can''t report your own message' using errcode = '22023';
  end if;
  if coalesce(v_msg.is_deleted, false) then
    raise exception 'This message was already removed' using errcode = '22023';
  end if;
  if v_msg.team_id is null then
    raise exception 'This conversation has no team' using errcode = '22023';
  end if;

  -- A second report of the same message returns the first (and does not count).
  select r.id into v_id
    from public.golf_content_reports r
   where r.reporter_id = v_uid and r.message_id = v_msg.id;
  if v_id is not null then
    return v_id;
  end if;

  -- At most 20 reports per reporter per hour: each one emails the ops inbox.
  if (
    select pg_catalog.count(*)
      from public.golf_content_reports r
     where r.reporter_id = v_uid
       and r.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 20 then
    raise exception 'Too many reports in the last hour'
      using errcode = '54000', hint = 'golf_report_rate_limit';
  end if;

  insert into public.golf_content_reports (
    reporter_id, team_id, content_type, message_id, conversation_id,
    reported_user_id, reason, note, content_snapshot,
    snapshot_has_attachments, message_created_at
  ) values (
    v_uid, v_msg.team_id, 'message', v_msg.id, v_msg.conversation_id,
    v_msg.sender_id, p_reason, v_note,
    pg_catalog.left(coalesce(v_msg.content, ''), 6000),
    coalesce(v_msg.has_attachments, false), v_msg.created_at
  )
  on conflict (reporter_id, message_id) do nothing
  returning id into v_id;

  if v_id is null then
    select r.id into v_id
      from public.golf_content_reports r
     where r.reporter_id = v_uid and r.message_id = v_msg.id;
  end if;
  return v_id;
end
$$;

comment on function public.golf_report_message(uuid, text, text) is
'Report a team message the caller can see and did not send. Copies the text '
'into the report. Idempotent per reporter and message.';

create or replace function public.golf_moderate_delete_message(
    p_message_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_msg record;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select m.id, m.sender_id, m.content, m.kind, m.is_deleted,
         m.conversation_id, c.team_id
    into v_msg
    from public.golf_messages m
    join public.golf_conversations c on c.id = m.conversation_id
   where m.id = p_message_id
     and exists (
       select 1
         from public.golf_conversation_participants p
        where p.conversation_id = m.conversation_id
          and p.user_id = v_uid
     );

  if not found then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  if v_msg.team_id is null or not public.is_golf_team_coach(v_msg.team_id) then
    raise exception 'Only a coach of this team can remove messages'
      using errcode = '42501';
  end if;
  if coalesce(v_msg.is_deleted, false) then
    -- Already removed (by its sender or another coach): still close its reports.
    update public.golf_content_reports r
       set status = 'actioned', resolved_at = pg_catalog.now(), resolved_by = v_uid
     where r.message_id = v_msg.id and r.status = 'open';
    return true;
  end if;

  update public.golf_messages m
     set is_deleted = true,
         content = '',
         payload = case when m.kind = 'poll' then null else m.payload end
   where m.id = v_msg.id;

  update public.golf_content_reports r
     set status = 'actioned', resolved_at = pg_catalog.now(), resolved_by = v_uid
   where r.message_id = v_msg.id and r.status = 'open';

  insert into public.audit_log (user_id, action, table_name, record_id, old_data, new_data)
  values (
    v_uid, 'golf_message_removed_by_coach', 'golf_messages', v_msg.id,
    pg_catalog.jsonb_build_object(
      'content', v_msg.content,
      'sender_id', v_msg.sender_id,
      'conversation_id', v_msg.conversation_id,
      'team_id', v_msg.team_id
    ),
    pg_catalog.jsonb_build_object('is_deleted', true)
  );
  return true;
end
$$;

comment on function public.golf_moderate_delete_message(uuid) is
'A coach of the conversation''s team, in the conversation, removes a message '
'(soft delete, as the sender''s own). Closes open reports of it; logs to '
'audit_log.';

revoke all on function public.golf_blocked_between(uuid, uuid)
from public, anon, authenticated;
revoke all on function public.golf_block_user(uuid) from public, anon;
revoke all on function public.golf_blocked_people() from public, anon;
revoke all on function public.golf_report_message(uuid, text, text)
from public, anon;
revoke all on function public.golf_moderate_delete_message(uuid)
from public, anon;
grant execute on function public.golf_block_user(uuid) to authenticated;
grant execute on function public.golf_blocked_people() to authenticated;
grant execute on function public.golf_report_message(uuid, text, text)
to authenticated;
grant execute on function public.golf_moderate_delete_message(uuid)
to authenticated;
grant execute on function public.golf_blocked_between(uuid, uuid)
to service_role;
grant execute on function public.golf_block_user(uuid) to service_role;
grant execute on function public.golf_blocked_people() to service_role;
grant execute on function public.golf_report_message(uuid, text, text)
to service_role;
grant execute on function public.golf_moderate_delete_message(uuid)
to service_role;

-- A removed message stays removed ---------------------------------------------
-- golf_messages_update_v2 lets a sender update their own row and authenticated
-- holds column UPDATE on is_deleted, content and payload, so without this a
-- sender could PATCH a message a coach removed back to life (past the word
-- filter, with its report already closed). Client sessions only: service_role,
-- the owner and SECURITY DEFINER functions (the coach's remove) run as other
-- roles. It fires only on a row that is already removed, so ordinary edits,
-- deletes and golf_messages_poll_freeze are untouched.

create or replace function public.golf_messages_removed_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.is_deleted is distinct from old.is_deleted
     or new.content is distinct from old.content
     or new.payload is distinct from old.payload then
    raise exception 'This message was removed and can''t be changed'
      using errcode = '42501', hint = 'golf_message_removed';
  end if;
  return new;
end
$$;

comment on function public.golf_messages_removed_guard() is
'Client sessions cannot un-delete or rewrite a removed golf message (App '
'Store 1.2: a coach''s removal sticks).';

revoke all on function public.golf_messages_removed_guard()
from public, anon, authenticated;

drop trigger if exists golf_messages_removed_guard on public.golf_messages;
create trigger golf_messages_removed_guard
before update of is_deleted, content, payload on public.golf_messages
for each row
when (old.is_deleted is true)
execute function public.golf_messages_removed_guard();
