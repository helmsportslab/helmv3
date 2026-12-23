-- STATUS: WRITTEN, NOT APPLIED (HOLD, see HELD.md).
-- Written 23 Dec 2026 (coachhelm-52 and coachhelm-27).
--
-- Needs: 20261216120000_golf_ugc_reports_blocks.sql (the reports table).
--
-- Risk: low. Only adds: two nullable columns, one column with a constant
--   default, two indexes and one new function. Nothing is deleted, dropped,
--   replaced or rewritten, and no row changes. ALTER TABLE takes a short lock
--   on golf_coachhelm_chat_conversations and golf_content_reports (small
--   tables; lock_timeout gives up instead of waiting).
--
-- Why:
-- 1. A saved CoachHelm chat does not keep the team it was started for, so a
--   coach of two teams sees both teams' chats in one list and an old chat
--   opens on whichever team is active.
-- 2. "Offensive or harmful" can't be given as the reason for a thumbs down on
--   a CoachHelm answer, so it never reaches the people who read reports.
--
-- What:
-- 1. golf_coachhelm_chat_conversations.team_id: the team the chat was started
--   for. Nullable: chats from before this file have none.
-- 2. golf_content_reports.coachhelm_message_id: the reported CoachHelm answer.
--   No foreign key: a player's answers are not stored, so theirs is only the
--   id its screen was given. snapshot_from_reporter says the copied text came
--   from the reporter's device (a player's answer) and not from our tables.
-- 3. golf_report_coachhelm_answer(): files one report of an answer, as
--   golf_report_message() does for a message. A coach's answer is read from
--   their own chat; a player's comes with the call and is marked so.
--
-- RLS: unchanged. The chats' owner-only policy and the reports' two policies
--   cover the new columns. Clients still cannot insert a report: the new
--   function is SECURITY DEFINER and checks the caller.
--
-- Code: src/lib/coachhelm/v3/chat/persistence.ts (team_id),
--   src/clubhouse/data/coachhelm-chat.ts, src/app/golf/actions/
--   coachhelm-feedback.ts, src/app/admin/reports/page.tsx. Each works without
--   this file: a chat then has no team, and a harmful answer is kept as a
--   plain thumbs down while the person is told the report wasn't sent.
--
-- Checks: supabase/tests/rls/coachhelm_harmful_answers_and_chat_team.sql.
--
-- ROLLBACK: drop function if exists
-- ROLLBACK:   public.golf_report_coachhelm_answer(uuid, text);
-- ROLLBACK: alter table public.golf_content_reports
-- ROLLBACK:   drop column if exists snapshot_from_reporter,
-- ROLLBACK:   drop column if exists coachhelm_message_id;
-- ROLLBACK: alter table public.golf_coachhelm_chat_conversations
-- ROLLBACK:   drop column if exists team_id;
-- (Reports already filed stay; they lose the id of the answer.)
--
-- VERIFY: select 1 from pg_attribute where attrelid = 'public.golf_coachhelm_chat_conversations'::regclass and attname = 'team_id' and not attnotnull and not attisdropped;
-- VERIFY: select 1 where (select count(*) from pg_attribute where attrelid = 'public.golf_content_reports'::regclass and attname in ('coachhelm_message_id', 'snapshot_from_reporter') and not attisdropped) = 2;
-- VERIFY: select 1 from pg_index where indexrelid = to_regclass('public.golf_content_reports_reporter_answer_key') and indisunique and indisvalid;
-- VERIFY: select 1 where has_function_privilege('authenticated', 'public.golf_report_coachhelm_answer(uuid, text)', 'EXECUTE') and not has_function_privilege('anon', 'public.golf_report_coachhelm_answer(uuid, text)', 'EXECUTE');
-- VERIFY: select 1 where not has_table_privilege('authenticated', 'public.golf_content_reports', 'INSERT');

set local lock_timeout = '3s';

-- 1. The team a chat was started for -----------------------------------------

alter table public.golf_coachhelm_chat_conversations
add column if not exists team_id uuid
references public.golf_teams (id) on delete set null;

create index if not exists golf_coachhelm_chat_conversations_team_idx
on public.golf_coachhelm_chat_conversations (team_id)
where team_id is not null;

comment on column public.golf_coachhelm_chat_conversations.team_id is
'The team the chat was started for. Null on a chat from before 23 Dec 2026, '
'or once the team is deleted.';

-- 2. A report can be about a CoachHelm answer ---------------------------------

alter table public.golf_content_reports
add column if not exists coachhelm_message_id uuid,
add column if not exists snapshot_from_reporter boolean not null default false;

create unique index if not exists golf_content_reports_reporter_answer_key
on public.golf_content_reports (reporter_id, coachhelm_message_id)
where coachhelm_message_id is not null;

comment on column public.golf_content_reports.coachhelm_message_id is
'Set when the report is about a CoachHelm answer and not a team message. No '
'foreign key: a player''s answers are not stored.';
comment on column public.golf_content_reports.snapshot_from_reporter is
'True when the copied text came from the reporter''s device (a player''s '
'CoachHelm answer, which is not stored), so it is their word for it.';

-- 3. Filing one ---------------------------------------------------------------

create function public.golf_report_coachhelm_answer(
    p_message_id uuid,
    p_answer text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_coach uuid;
  v_player uuid;
  v_team uuid;
  v_text text;
  v_sent_at timestamptz;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_message_id is null then
    raise exception 'Answer not found' using errcode = 'P0002';
  end if;

  select c.id into v_coach from public.golf_coaches c where c.user_id = v_uid limit 1;
  if v_coach is not null then
    -- A coach's answer: an answer (not a question) in one of their own chats, copied from the table.
    select m.content, m.created_at,
           case when public.is_golf_team_coach(v.team_id) then v.team_id end
      into v_text, v_sent_at, v_team
      from public.golf_coachhelm_chat_messages m
      join public.golf_coachhelm_chat_conversations v on v.id = m.conversation_id
     where m.id = p_message_id and m.role = 'assistant' and v.coach_id = v_coach;
    if not found then
      raise exception 'Answer not found' using errcode = 'P0002';
    end if;
    if v_team is null then
      -- A chat with no team: a coach of one team can only have meant that one.
      select s.team_id into v_team
        from public.golf_team_coach_staff s
       where s.coach_id = v_coach
         and not exists (
           select 1 from public.golf_team_coach_staff o
            where o.coach_id = v_coach and o.team_id <> s.team_id
         )
       limit 1;
    end if;
  else
    -- A player's answer is not stored: the text is the one on their screen.
    select p.id into v_player from public.golf_players p where p.user_id = v_uid limit 1;
    v_text := nullif(pg_catalog.btrim(coalesce(p_answer, '')), '');
    if v_player is null or v_text is null then
      raise exception 'Answer not found' using errcode = 'P0002';
    end if;
    select t.team_id into v_team
      from public.golf_team_members t
     where t.player_id = v_player and t.status = 'active'
     order by t.created_at desc
     limit 1;
  end if;

  -- A second report of the same answer returns the first (and does not count).
  select r.id into v_id
    from public.golf_content_reports r
   where r.reporter_id = v_uid and r.coachhelm_message_id = p_message_id;
  if v_id is not null then
    return v_id;
  end if;

  -- The same cap as golf_report_message(), and one count with it: each report emails the ops inbox.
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
    reporter_id, team_id, coachhelm_message_id, reason, content_snapshot,
    snapshot_from_reporter, message_created_at
  ) values (
    v_uid, v_team, p_message_id, 'other',
    pg_catalog.left(coalesce(v_text, ''), 6000),
    v_coach is null, v_sent_at
  )
  on conflict (reporter_id, coachhelm_message_id)
    where coachhelm_message_id is not null
    do nothing
  returning id into v_id;

  if v_id is null then
    select r.id into v_id
      from public.golf_content_reports r
     where r.reporter_id = v_uid and r.coachhelm_message_id = p_message_id;
  end if;
  return v_id;
end
$$;

comment on function public.golf_report_coachhelm_answer(uuid, text) is
'Report a CoachHelm answer as offensive or harmful, into the same list as '
'reported messages. Idempotent per reporter and answer.';

revoke all on function public.golf_report_coachhelm_answer(uuid, text)
from public, anon;
grant execute on function public.golf_report_coachhelm_answer(uuid, text)
to authenticated, service_role;
