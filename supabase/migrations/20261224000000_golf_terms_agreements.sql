-- Which terms and privacy policy a new account agreed to, and when.
--
-- Why. Create account says "By creating an account you agree to the Terms of
-- service and Privacy policy", and nothing was saved. Once either page changes
-- nobody can tell which one a person agreed to.
--
-- What. One new table, golf_terms_agreements: a row per account and pair of
-- page dates. The server writes it when the account is made. A person can read
-- their own. Nobody can write, change or remove one from the app. It goes with
-- the account when that is deleted.
--
-- This file changes no row. Accounts made before it have none: they are not
-- filled in, since nobody can say what they saw.
--
-- The app from before this never reads or writes it. The app after it signs
-- people up without it, so either order with the release is safe.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select relrowsecurity from pg_class where oid =
-- VERIFY:   'public.golf_terms_agreements'::regclass)
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename = 'golf_terms_agreements') = 1
-- VERIFY:   and not has_table_privilege('anon',
-- VERIFY:   'public.golf_terms_agreements', 'select')
-- VERIFY:   and not has_table_privilege('authenticated',
-- VERIFY:   'public.golf_terms_agreements', 'insert, update, delete')
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.golf_terms_agreements (
    user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    terms_version date NOT NULL,
    privacy_version date NOT NULL,
    agreed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, terms_version, privacy_version)
);

COMMENT ON TABLE public.golf_terms_agreements IS
'Which terms and privacy policy an account agreed to, by their dates.';

ALTER TABLE public.golf_terms_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.golf_terms_agreements FROM anon, public, authenticated;
GRANT SELECT ON public.golf_terms_agreements TO authenticated;
GRANT ALL ON public.golf_terms_agreements TO service_role;

CREATE POLICY golf_terms_agreements_select ON public.golf_terms_agreements
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
