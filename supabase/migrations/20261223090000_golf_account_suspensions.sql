-- A platform admin can suspend an account.
--
-- Why. The report sheet says a reported message is reviewed and that content or
-- the person's access is removed. The queue could remove a message only:
-- nothing could stop an account.
--
-- What.
-- 1. golf_account_suspensions: one row per suspended account. Only a platform
--    admin reads it; only the service role writes it (the admin action, after
--    its own super admin check). The history is in audit_log.
-- 2. golf_is_suspended(): whether the caller is suspended.
-- 3. RESTRICTIVE policies: a suspended account writes no message, reaction,
--    poll answer or new chat, from the moment the row exists. The sign in ban
--    the action also sets stops new sessions; a session already open lasts
--    until its token runs out, which these policies cover.
--
-- The app from before this never reads it. The app after it says suspensions
-- are not set up and offers none until this is applied.
--
-- Rows: a new, empty table.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_account_suspensions'::regclass)
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and policyname like '%\_not\_suspended') = 5
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.golf_account_suspensions', 'insert')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_is_suspended()', 'execute')
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.golf_account_suspensions (
    user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
    suspended_at timestamptz NOT NULL DEFAULT now(),
    suspended_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
    report_id uuid
);

ALTER TABLE public.golf_account_suspensions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.golf_account_suspensions FROM public, anon, authenticated;
GRANT SELECT ON public.golf_account_suspensions TO authenticated;
GRANT ALL ON public.golf_account_suspensions TO service_role;

DROP POLICY IF EXISTS golf_account_suspensions_select_admin
ON public.golf_account_suspensions;
CREATE POLICY golf_account_suspensions_select_admin
ON public.golf_account_suspensions
FOR SELECT TO authenticated USING ((SELECT public.is_super_admin()));

CREATE OR REPLACE FUNCTION public.golf_is_suspended()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.golf_account_suspensions AS s
    WHERE s.user_id = (SELECT auth.uid())
  );
$$;
REVOKE EXECUTE ON FUNCTION public.golf_is_suspended() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.golf_is_suspended() TO authenticated,
service_role;

DROP POLICY IF EXISTS golf_messages_insert_not_suspended
ON public.golf_messages;
CREATE POLICY golf_messages_insert_not_suspended ON public.golf_messages
AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
    NOT (SELECT public.golf_is_suspended())
);

DROP POLICY IF EXISTS golf_messages_update_not_suspended
ON public.golf_messages;
CREATE POLICY golf_messages_update_not_suspended ON public.golf_messages
AS RESTRICTIVE FOR UPDATE TO public USING (
    NOT (SELECT public.golf_is_suspended())
);

DROP POLICY IF EXISTS golf_message_reactions_insert_not_suspended
ON public.golf_message_reactions;
CREATE POLICY golf_message_reactions_insert_not_suspended
ON public.golf_message_reactions
AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
    NOT (SELECT public.golf_is_suspended())
);

DROP POLICY IF EXISTS golf_message_responses_insert_not_suspended
ON public.golf_message_responses;
CREATE POLICY golf_message_responses_insert_not_suspended
ON public.golf_message_responses
AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
    NOT (SELECT public.golf_is_suspended())
);

DROP POLICY IF EXISTS golf_conversations_insert_not_suspended
ON public.golf_conversations;
CREATE POLICY golf_conversations_insert_not_suspended
ON public.golf_conversations
AS RESTRICTIVE FOR INSERT TO public WITH CHECK (
    NOT (SELECT public.golf_is_suspended())
);
