-- Undoes 20261223233000_new_tables_ask_for_access.sql: new tables and views
-- in `public` come up with every right for `authenticated` again. Tables made
-- in between keep the rights their own migrations gave them.
--
-- VERIFY: select 1 where exists (select 1 from pg_default_acl d cross join
-- VERIFY: lateral aclexplode(d.defaclacl) a where d.defaclnamespace =
-- VERIFY: 'public'::regnamespace and d.defaclrole = (select oid from pg_roles
-- VERIFY: where rolname = 'postgres') and d.defaclobjtype = 'r' and
-- VERIFY: a.grantee = (select oid from pg_roles where rolname =
-- VERIFY: 'authenticated'));

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
GRANT ALL ON TABLES TO authenticated;
