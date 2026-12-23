-- Deleting an account no longer reads every log row while the person waits.
--
-- Why. 20261223041000 clears a deleted person out of admin_events and
-- error_logs inside the delete itself. Rows tied to the account are found
-- through an index, but rows that only hold the email or account id in their
-- details need a read of both tables. On production's 93,000 rows that read
-- took 13 seconds on 2026-12-23, longer than the sign-in service may wait, so
-- the delete could fail and the account would stay.
--
-- What.
-- 1. The delete clears only the rows tied to the account, as before, and adds
--    one more request, own_logs, beside the four for outside companies.
-- 2. clear_deleted_person_from_logs clears the rest for one such request and
--    finishes it, in one transaction, so the email is forgotten only once the
--    logs are clear. The nightly log-retention job calls it.
--
-- Someone may sign up again with the same email before that job runs. A row
-- written after the delete and tied to a live account is theirs and stays.
--
-- Run this straight after 20261223041000, before anybody deletes an account
-- with that version. No existing row changes when this is applied.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 from pg_proc as p
-- VERIFY:   where p.oid = 'public.clear_deleted_person_from_logs(uuid)'::regprocedure
-- VERIFY:   and p.prosecdef
-- VERIFY:   and not has_function_privilege('authenticated', p.oid, 'execute')
-- VERIFY:   and not has_function_privilege('anon', p.oid, 'execute')
-- VERIFY:   and has_function_privilege('service_role', p.oid, 'execute')
-- VERIFY:   and exists (select 1 from pg_constraint as c
-- VERIFY:   where c.conname = 'account_deletion_requests_company_check'
-- VERIFY:   and pg_get_constraintdef(c.oid) like '%own_logs%')

set local lock_timeout = '5s';

alter table public.account_deletion_requests
drop constraint account_deletion_requests_company_check;
alter table public.account_deletion_requests
-- A few rows per deleted account, so the scan this lock waits on is instant.
-- squawk-ignore constraint-missing-not-valid
add constraint account_deletion_requests_company_check
check (company in ('sentry', 'datadog', 'posthog', 'resend', 'own_logs'));

comment on table public.account_deletion_requests is
'What is still to delete for an account that is gone: one row for each outside '
'company, and own_logs for our own logs, which the nightly job clears. '
'The email and account id go once the row is done.';

-- The email as a pattern: every sign escaped, and @ and + also as a link
-- writes them.
create or replace function helm_private.email_pattern(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(
    regexp_replace(p_email, '([.\\+*?()\[\]{}|^$])', '\\\1', 'g'),
    '\+', '(\+|%2B)'), '@', '(@|%40)');
$$;

revoke all on function helm_private.email_pattern(text)
from public, anon, authenticated;

create or replace function helm_private.users_forget_in_logs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(nullif(btrim(old.email), ''));
  v_pattern text := helm_private.email_pattern(v_email);
begin
  delete from public.login_attempts as a where lower(a.email) = v_email;

  insert into public.account_deletion_requests (company, user_id, email)
  select c.company, old.id, v_email
  from unnest(
    array['sentry', 'datadog', 'posthog', 'resend', 'own_logs']
  ) as c (company);

  -- Only what the index on user_id finds: the person is waiting. The rest is
  -- clear_deleted_person_from_logs.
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
  where e.user_id = old.id;

  update public.error_logs as l
  set
    user_id = null,
    user_agent = null,
    ip = null,
    url = regexp_replace(l.url, '[?#].*$', ''),
    message = helm_private.without_email(l.message, v_pattern),
    stack = helm_private.without_email(l.stack, v_pattern),
    context = helm_private.log_details_without_person(l.context, v_pattern)
  where l.user_id = old.id;

  return old;
end;
$$;

-- Clears the log rows that only hold the person's email or account id, then
-- finishes the request. Reads both log tables once, so it has its own time
-- limit. Returns how many rows it cleared; 0 for a request already done.
create or replace function public.clear_deleted_person_from_logs(
    p_request uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
set statement_timeout = '60s'
as $$
declare
  v_user text;
  v_email text;
  v_asked timestamptz;
  v_pattern text;
  v_rows integer;
  v_cleared integer;
begin
  select r.user_id::text, r.email, r.requested_at
  into v_user, v_email, v_asked
  from public.account_deletion_requests as r
  where r.id = p_request and r.company = 'own_logs' and r.done_at is null
  for update;
  if not found then
    return 0;
  end if;
  v_pattern := helm_private.email_pattern(v_email);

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
  where (e.user_id is null or e.created_at <= v_asked)
    and (lower(e.user_email) = v_email
      or helm_private.log_details_hold(e.metadata, 'email', v_email)
      or helm_private.log_details_hold(e.metadata, 'userEmail', v_email)
      or (e.user_id is null
        and helm_private.log_details_hold(e.metadata, 'userId', v_user)));
  get diagnostics v_cleared = row_count;

  update public.error_logs as l
  set
    user_id = null,
    user_agent = null,
    ip = null,
    url = regexp_replace(l.url, '[?#].*$', ''),
    message = helm_private.without_email(l.message, v_pattern),
    stack = helm_private.without_email(l.stack, v_pattern),
    context = helm_private.log_details_without_person(l.context, v_pattern)
  where (l.user_id is null or l.created_at <= v_asked)
    and (helm_private.log_details_hold(l.context, 'email', v_email)
      or helm_private.log_details_hold(l.context, 'userEmail', v_email)
      or (l.user_id is null
        and helm_private.log_details_hold(l.context, 'userId', v_user)));
  get diagnostics v_rows = row_count;
  v_cleared := v_cleared + v_rows;

  perform public.finish_account_deletion_request(
    p_request, format('%s log rows cleared', v_cleared)
  );
  return v_cleared;
end;
$$;

revoke all on function public.clear_deleted_person_from_logs(uuid)
from public, anon, authenticated;
grant execute on function public.clear_deleted_person_from_logs(uuid)
to service_role;
