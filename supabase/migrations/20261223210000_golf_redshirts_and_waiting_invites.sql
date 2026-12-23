-- A player can be marked a redshirt, and a coach can see who they invited.
--
-- Why. The roster had no redshirt, so a redshirt player read as available in
-- the lineup and the counts. And sending invites kept no record, so a coach
-- could not see who was asked, ask again or take one back.
--
-- What. Only adds; no table, column, rule, constraint or row that is there
-- today is changed, dropped or replaced.
-- 1. golf_team_members.redshirt, false for everyone. A column of its own, so
--    the check on `availability` (available, injured, away) stays as it is.
--    It never changes who is on the team or what they can read. It is written
--    under the coach rule that already covers the row.
-- 2. golf_player_invites: one row for a team and an address, written when an
--    invite email goes out. Coaches of that team only. No player, signed in or
--    not, can read it, and it says nothing about whether an address has an
--    account.
--
-- The app works before and after: until this is applied it offers no Redshirt
-- choice and shows no waiting invites, and invites still send.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'golf_team_members'
-- VERIFY:   and column_name = 'redshirt' and is_nullable = 'NO')
-- VERIFY:   and (select relrowsecurity from pg_class
-- VERIFY:   where oid = to_regclass('public.golf_player_invites'))
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_player_invites') = 4
-- VERIFY:   and not has_table_privilege('anon',
-- VERIFY:   'public.golf_player_invites', 'select')
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.golf_team_members
ADD COLUMN redshirt boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.golf_team_members.redshirt IS
'The player is taking a redshirt year. Set by a coach on Roster; read as out '
'in the counts and the lineup. Never changes status or access.';

CREATE TABLE public.golf_player_invites (
    team_id uuid NOT NULL
    REFERENCES public.golf_teams (id) ON DELETE CASCADE,
    email text NOT NULL
    CONSTRAINT golf_player_invites_email_shape
    CHECK (
        email = lower(btrim(email))
        AND char_length(email) BETWEEN 3 AND 254
    ),
    invited_by uuid
    REFERENCES auth.users (id) ON DELETE SET NULL,
    sent_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, email)
);

COMMENT ON TABLE public.golf_player_invites IS
'Clubhouse Roster, Invite players: the addresses a coach emailed an invite to '
'and when it last went. Coaches of the team only.';

CREATE INDEX idx_golf_player_invites_invited_by
ON public.golf_player_invites (invited_by);

ALTER TABLE public.golf_player_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY golf_player_invites_select
ON public.golf_player_invites
FOR SELECT
TO authenticated
USING (public.is_golf_team_coach(team_id));

CREATE POLICY golf_player_invites_insert
ON public.golf_player_invites
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_golf_team_coach(team_id)
    AND invited_by = (SELECT auth.uid())
);

CREATE POLICY golf_player_invites_update
ON public.golf_player_invites
FOR UPDATE
TO authenticated
USING (public.is_golf_team_coach(team_id))
WITH CHECK (
    public.is_golf_team_coach(team_id)
    AND invited_by = (SELECT auth.uid())
);

CREATE POLICY golf_player_invites_delete
ON public.golf_player_invites
FOR DELETE
TO authenticated
USING (public.is_golf_team_coach(team_id));

REVOKE ALL ON public.golf_player_invites FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.golf_player_invites TO authenticated;
GRANT ALL ON public.golf_player_invites TO service_role;

-- The shared demo team stays as it is, like every other team table.
CREATE TRIGGER golf_demo_write_guard
BEFORE INSERT OR DELETE OR UPDATE ON public.golf_player_invites
FOR EACH ROW EXECUTE FUNCTION helm_private.golf_demo_write_guard();
