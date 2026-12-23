-- Undoes 20261223235500_golf_staff_changes.sql: the five functions gone. The
-- file changed no row, so none is put back; a coach removed or changed since
-- stays as the head coach left them.
--
-- VERIFY: select 1 where to_regprocedure(
-- VERIFY:   'public.golf_team_remove_coach(uuid,uuid)') is null
-- VERIFY:   and to_regprocedure(
-- VERIFY:   'public.golf_team_set_coach_role(uuid,uuid,text)') is null
SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.golf_team_remove_coach(uuid, uuid);
DROP FUNCTION IF EXISTS public.golf_team_set_coach_role(uuid, uuid, text);
DROP FUNCTION IF EXISTS
helm_private.golf_staff_invites_stop(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS helm_private.golf_staff_invite_nonce(text);
DROP FUNCTION IF EXISTS helm_private.golf_staff_change_gate(uuid, uuid);
