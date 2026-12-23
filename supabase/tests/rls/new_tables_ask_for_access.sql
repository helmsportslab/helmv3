-- Contract for 20261223210000_new_tables_ask_for_access.sql (held).
--
-- A table or view made after it gives signed-in users nothing until a
-- migration says so. The server keeps its rights, and every table that was
-- already there is unchanged.

BEGIN;
\ir _helpers.sql

SELECT plan(9);

SELECT is_empty(
  $$SELECT a.privilege_type FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclnamespace = 'public'::regnamespace
      AND d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = 'postgres')
      AND d.defaclobjtype = 'r'
      AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')$$,
  'the default for new public tables gives signed-in users nothing'
);

CREATE TABLE public.pgtap_default_access_probe (id int);
CREATE VIEW public.pgtap_default_access_probe_view AS
SELECT id FROM public.pgtap_default_access_probe;

SELECT is_empty(
  $$SELECT a.privilege_type FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = 'public.pgtap_default_access_probe'::regclass
      AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')$$,
  'a new table comes up with no right for signed-in users'
);

SELECT is_empty(
  $$SELECT a.privilege_type FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid = 'public.pgtap_default_access_probe_view'::regclass
      AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')$$,
  'a new view comes up with no right for signed-in users'
);

SELECT ok(
  has_table_privilege('service_role', 'public.pgtap_default_access_probe', 'SELECT')
  AND has_table_privilege('service_role', 'public.pgtap_default_access_probe', 'INSERT')
  AND has_table_privilege('service_role', 'public.pgtap_default_access_probe', 'UPDATE')
  AND has_table_privilege('service_role', 'public.pgtap_default_access_probe', 'DELETE'),
  'the server can use a new table'
);

SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT count(*) FROM public.pgtap_default_access_probe$$,
  '42501',
  NULL,
  'a signed-in user is refused on a table that names no access'
);
RESET ROLE;

GRANT SELECT ON public.pgtap_default_access_probe TO authenticated;

SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT count(*) FROM public.pgtap_default_access_probe$$,
  'a grant in the migration opens the table for reading'
);
SELECT throws_ok(
  $$INSERT INTO public.pgtap_default_access_probe VALUES (1)$$,
  '42501',
  NULL,
  'and opens nothing it did not name'
);
RESET ROLE;

SELECT ok(
  has_table_privilege('authenticated', 'public.golf_rounds', 'SELECT')
  AND has_table_privilege('authenticated', 'public.golf_rounds', 'INSERT')
  AND has_table_privilege('authenticated', 'public.users', 'SELECT'),
  'tables that were already there keep their rights'
);

SELECT isnt_empty(
  $$SELECT 1 FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclnamespace = 'public'::regnamespace
      AND d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = 'postgres')
      AND d.defaclobjtype = 'S'
      AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')$$,
  'the default for sequences is as it was'
);

SELECT * FROM finish();
ROLLBACK;
