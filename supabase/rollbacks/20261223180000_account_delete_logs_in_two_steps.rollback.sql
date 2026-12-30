-- Undoes 20261223180000_account_delete_logs_in_two_steps.sql: the delete reads
-- both log tables again, which is slow on production.
-- Own-log requests go, so it stops while any still wait. Finish those first:
--   select public.clear_deleted_person_from_logs(id)
--   from public.account_deletion_requests
--   where company = 'own_logs' and done_at is null;
begin;

do $$
begin
  if exists (
    select 1 from public.account_deletion_requests
    where company = 'own_logs' and done_at is null
  ) then
    raise exception 'own_logs requests still wait: finish them first';
  end if;
end;
$$;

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

drop function if exists public.clear_deleted_person_from_logs(uuid);
drop function if exists helm_private.email_pattern(text);

delete from public.account_deletion_requests where company = 'own_logs';
alter table public.account_deletion_requests
drop constraint account_deletion_requests_company_check;
alter table public.account_deletion_requests
add constraint account_deletion_requests_company_check
check (company in ('sentry', 'datadog', 'posthog', 'resend'));

comment on table public.account_deletion_requests is
'What each outside company still has to delete for an account that is gone. '
'The email and account id go once the company has answered.';

commit;
