-- Undoes 20261223235000_three_missing_checks.sql:
-- the policy, the two triggers and their functions gone. No row was changed,
-- so none is put back. The app after it works without them. Delete the ledger
-- row for 20261223235000 in the same transaction.
--
-- VERIFY: select 1 where not exists (select 1 from pg_policies where
-- VERIFY:   policyname = 'golf_messages_admin_in_conversation')
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'helm_private.golf_players_server_marks()') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'helm_private.baseball_staff_invite_accept_owner()') is null
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS golf_messages_admin_in_conversation
ON public.golf_messages;

DROP TRIGGER IF EXISTS golf_players_server_marks ON public.golf_players;
DROP FUNCTION IF EXISTS helm_private.golf_players_server_marks();

DROP TRIGGER IF EXISTS baseball_staff_invitations_accept_owner
ON public.baseball_staff_invitations;
DROP FUNCTION IF EXISTS helm_private.baseball_staff_invite_accept_owner();
