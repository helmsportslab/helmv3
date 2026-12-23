-- Undoes 20261223041000_account_delete_clears_logs.sql.
-- Log rows already emptied stay empty. The waiting requests are dropped with
-- their table: copy them out first if any are still open.
begin;

drop trigger if exists users_forget_in_logs_on_delete on public.users;
drop function if exists helm_private.users_forget_in_logs();
drop function if exists helm_private.without_email(text, text);
drop function if exists helm_private.log_details_hold(jsonb, text, text);
drop function if exists helm_private.log_details_without_person(jsonb, text);
drop function if exists public.finish_account_deletion_request(uuid, text);
drop table if exists public.account_deletion_requests;

commit;
