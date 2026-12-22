-- Deleting an account empties the person out of the logs.
--
-- Why. The privacy policy says a person's details are gone within 30 days of
-- deleting their account. The delete touched no log: admin_events and
-- error_logs only lost the link to the person, and kept the email, network
-- address and device for up to 13 months. Nothing recorded that the outside
-- companies still held data either.
--
-- What.
-- 1. account_deletion_requests: one row per outside company (Sentry, Datadog,
--    PostHog, Resend) for each deleted account, due in 30 days. It holds the
--    email and account id only until the company has answered.
-- 2. finish_account_deletion_request writes the answer and forgets the person.
-- 3. A trigger on public.users does both parts in the transaction that deletes
--    the account. It runs before the row goes, while admin_events.user_id and
--    error_logs.user_id still say whose rows they are. Setting user_id to null
--    here is what the foreign keys would do next, so large logs are written
--    once, not twice.
--
-- 4. The same trigger deletes the person's login_attempts rows: email, network
--    address and device of a mistyped password, which nothing else empties.
--
-- The server logger puts a caller's own details one level down, under metadata
-- and extra, so the clean-up looks and removes there too. A row nobody is tied
-- to, like a failed sign-up, is found by the email or account id it holds.
--
-- What broke, when and where stays in the logs. Only the person goes.
-- No existing row changes when this is applied.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_class as t
-- VERIFY:   where t.oid = 'public.account_deletion_requests'::regclass
-- VERIFY:   and t.relrowsecurity
-- VERIFY:   and not has_table_privilege('authenticated', t.oid, 'select')
-- VERIFY:   and not has_table_privilege('anon', t.oid, 'select')
-- VERIFY:   and exists (select 1 from pg_trigger as g
-- VERIFY:   where g.tgrelid = 'public.users'::regclass
-- VERIFY:   and g.tgname = 'users_forget_in_logs_on_delete'
-- VERIFY:   and g.tgenabled = 'O')

begin;

set local lock_timeout = '5s';

create table public.account_deletion_requests (
    id uuid primary key default gen_random_uuid(),
    company text not null
    check (company in ('sentry', 'datadog', 'posthog', 'resend')),
    user_id uuid,
    email text,
    requested_at timestamptz not null default now(),
    due_at timestamptz not null default now() + interval '30 days',
    done_at timestamptz,
    answer text,
    constraint account_deletion_requests_done_forgets_person check (
        done_at is null or (user_id is null and email is null)
    )
);

comment on table public.account_deletion_requests is
'What each outside company still has to delete for an account that is gone. '
'The email and account id go once the company has answered.';

create index idx_account_deletion_requests_waiting
on public.account_deletion_requests (due_at) where done_at is null;

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select, insert, update, delete on public.account_deletion_requests
to service_role;

create or replace function public.finish_account_deletion_request(
    p_id uuid, p_answer text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.account_deletion_requests
  set done_at = now(), answer = p_answer, user_id = null, email = null
  where id = p_id and done_at is null;
$$;

revoke all on function public.finish_account_deletion_request(uuid, text)
from public, anon, authenticated;
grant execute on function public.finish_account_deletion_request(uuid, text)
to service_role;

create or replace function helm_private.users_forget_in_logs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(nullif(btrim(old.email), ''));
  -- The email as a pattern: every sign escaped, and @ and + also as a link
  -- writes them.
  v_pattern text := replace(replace(
    regexp_replace(v_email, '([.\\+*?()\[\]{}|^$])', '\\\1', 'g'),
    '\+', '(\+|%2B)'), '@', '(@|%40)');
begin
  delete from public.login_attempts as a where lower(a.email) = v_email;

  insert into public.account_deletion_requests (company, user_id, email)
  select c.company, old.id, v_email
  from unnest(array['sentry', 'datadog', 'posthog', 'resend']) as c (company);

  update public.admin_events as e
  set
    user_id = null,
    user_email = null,
    browser_info = null,
    session_id = null,
    url = regexp_replace(e.url, '[?#].*$', ''),
    title = helm_private.without_email(e.title, v_pattern),
    message = helm_private.without_email(e.message, v_pattern),
    stack_trace = helm_private.without_email(e.stack_trace, v_pattern),
    metadata = helm_private.log_details_without_person(e.metadata, v_pattern)
  where e.user_id = old.id
    or lower(e.user_email) = v_email
    or helm_private.log_details_hold(e.metadata, 'email', v_email)
    or helm_private.log_details_hold(e.metadata, 'userEmail', v_email)
    or (e.user_id is null
      and helm_private.log_details_hold(e.metadata, 'userId', old.id::text));

  update public.error_logs as l
  set
    user_id = null,
    user_agent = null,
    ip = null,
    url = regexp_replace(l.url, '[?#].*$', ''),
    message = helm_private.without_email(l.message, v_pattern),
    stack = helm_private.without_email(l.stack, v_pattern),
    context = helm_private.log_details_without_person(l.context, v_pattern)
  where l.user_id = old.id
    or helm_private.log_details_hold(l.context, 'email', v_email)
    or helm_private.log_details_hold(l.context, 'userEmail', v_email)
    or (l.user_id is null
      and helm_private.log_details_hold(l.context, 'userId', old.id::text));

  return old;
end;
$$;

create or replace function helm_private.without_email(
    p_text text, p_pattern text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_pattern is null then p_text
    else regexp_replace(p_text, p_pattern, '[removed]', 'gi') end;
$$;

-- Whether a log row's details hold this value under this key, at the top or one
-- level down, where the server logger puts a caller's own details.
create or replace function helm_private.log_details_hold(
    p_details jsonb, p_key text, p_value text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_value = any (array[
    lower(p_details ->> p_key),
    lower(p_details -> 'metadata' ->> p_key),
    lower(p_details -> 'extra' ->> p_key)
  ]), false);
$$;

create or replace function helm_private.log_details_without_person(
    p_details jsonb, p_pattern text
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_gone constant text[] := array[
    'ip', 'userAgent', 'browser', 'userEmail', 'email', 'userId'
  ];
  v_details jsonb := p_details;
  v_part text;
begin
  if jsonb_typeof(v_details) = 'object' then
    v_details := v_details - v_gone;
    foreach v_part in array array['metadata', 'extra'] loop
      if jsonb_typeof(v_details -> v_part) = 'object' then
        v_details := jsonb_set(
          v_details, array[v_part], (v_details -> v_part) - v_gone
        );
      end if;
    end loop;
  end if;
  return helm_private.without_email(v_details::text, p_pattern)::jsonb;
end;
$$;

revoke all on function helm_private.users_forget_in_logs()
from public, anon, authenticated;
revoke all on function helm_private.without_email(text, text)
from public, anon, authenticated;
revoke all on function helm_private.log_details_hold(jsonb, text, text)
from public, anon, authenticated;
revoke all on function helm_private.log_details_without_person(jsonb, text)
from public, anon, authenticated;

create trigger users_forget_in_logs_on_delete
before delete on public.users
for each row execute function helm_private.users_forget_in_logs();

commit;
