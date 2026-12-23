-- Three missing checks: admin message reads, player marks, staff invites.
--
-- Why. In each case the app follows a rule that the database did not hold.
--
-- What. Three additions, each on its own.
-- 1. An admin who is not in a golf conversation no longer reads its messages
--    directly. Reported messages are read on the admin reports page, from the
--    copy kept with the report, and each reading is recorded in audit_log.
--    Everyone else reads what they read before.
-- 2. The two marks on a golf player that take them out of a team's figures
--    (is_test, anonymized_at) are the server's to set. The app never sets
--    either one from a signed-in session.
-- 3. A baseball staff invitation is accepted only by the account it was sent
--    to. The app checks this first; now the database does too.
--
-- Nothing is replaced: one policy, two functions and two triggers are new.
-- The admin read policy stays and the new policy narrows it. No row is
-- changed.
--
-- Order against the app: either. The app from before this works with it (a
-- refused staff invite shows the general message instead of the exact one).
-- The record of a reading starts when the app with it is released.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where exists (select 1 from pg_policies where schemaname =
-- VERIFY:   'public' and tablename = 'golf_messages' and policyname =
-- VERIFY:   'golf_messages_admin_in_conversation' and permissive =
-- VERIFY:   'RESTRICTIVE' and cmd = 'SELECT')
-- VERIFY:   and (select count(*) from pg_trigger where tgenabled = 'O' and
-- VERIFY:   ((tgrelid = 'public.golf_players'::regclass and tgname =
-- VERIFY:   'golf_players_server_marks') or (tgrelid =
-- VERIFY:   'public.baseball_staff_invitations'::regclass and tgname =
-- VERIFY:   'baseball_staff_invitations_accept_owner'))) = 2
SET LOCAL lock_timeout = '5s';

-- RESTRICTIVE: it is added to the read policies, so it can only narrow them.
CREATE POLICY golf_messages_admin_in_conversation ON public.golf_messages
AS RESTRICTIVE
FOR SELECT
TO authenticated
USING (
    (SELECT NOT public.is_admin())
    OR conversation_id IN (
        SELECT public.user_conversation_ids((SELECT auth.uid()))
    )
);

-- Runs as the caller, so current_user is the session's own role. The server
-- and the database's own functions run as other roles and pass.
CREATE FUNCTION helm_private.golf_players_server_marks()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_test IS TRUE OR NEW.anonymized_at IS NOT NULL THEN
      RAISE EXCEPTION 'golf_players_server_marks' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.is_test IS DISTINCT FROM OLD.is_test
    OR NEW.anonymized_at IS DISTINCT FROM OLD.anonymized_at THEN
    RAISE EXCEPTION 'golf_players_server_marks' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.golf_players_server_marks()
FROM public, anon, authenticated;

-- OF: an unlink sets anonymized_at from its own trigger, not from the
-- statement, so it does not fire this one.
CREATE TRIGGER golf_players_server_marks
BEFORE INSERT OR UPDATE OF is_test, anonymized_at ON public.golf_players
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_players_server_marks();

-- SECURITY DEFINER to read auth.users. A refusal here undoes the whole
-- accept, whichever function or statement asked for it.
CREATE FUNCTION helm_private.baseball_staff_invite_accept_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  -- No signed-in person: the server's own work.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users AS u
    WHERE u.id = auth.uid()
      AND pg_catalog.lower(pg_catalog.btrim(u.email))
        = pg_catalog.lower(pg_catalog.btrim(OLD.email))
  ) THEN
    RAISE EXCEPTION 'staff_invite_wrong_email' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION helm_private.baseball_staff_invite_accept_owner()
FROM public, anon, authenticated;

CREATE TRIGGER baseball_staff_invitations_accept_owner
BEFORE UPDATE OF status ON public.baseball_staff_invitations
FOR EACH ROW
WHEN (new.status = 'accepted' AND old.status IS DISTINCT FROM 'accepted')
EXECUTE FUNCTION helm_private.baseball_staff_invite_accept_owner();
