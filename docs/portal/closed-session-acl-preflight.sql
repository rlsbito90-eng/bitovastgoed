-- Metadata-only verification of the closed external session installation.
-- Derived from exact transport inventory at f1acd3a34bf3a89dd30feb27920c81623f374b43. No writes, no secrets.
-- Run only against an explicitly verified target after closed installation.
-- PASS is not a release authorization. No login, membership or data grants are created.
WITH expected(role,signature) AS (VALUES
 ('bito_portal_external_session','bito_connect_auth.session_exists(uuid,uuid)')
), resolved AS (SELECT e.*,to_regprocedure(signature)::oid fn FROM expected e),
transport AS (SELECT * FROM pg_roles WHERE left(rolname::text,12)='bito_portal_'),
actual AS (SELECT r.rolname::text role,p.oid fn FROM transport r CROSS JOIN pg_proc p
 WHERE p.pronamespace=to_regnamespace('bito_connect_auth') AND has_function_privilege(r.oid,p.oid,'EXECUTE')),
missing AS (SELECT e.role,e.signature FROM resolved e LEFT JOIN actual a USING(role,fn) WHERE a.fn IS NULL),
extra AS (SELECT a.role,a.fn::regprocedure::text AS signature FROM actual a LEFT JOIN resolved e USING(role,fn) WHERE e.fn IS NULL),
checks AS (
 SELECT (SELECT count(*) FROM expected) expected_grants,(SELECT count(*) FROM actual) actual_grants,
 (SELECT count(DISTINCT role) FROM expected) expected_roles,(SELECT count(*) FROM transport) actual_roles,
 (SELECT count(*) FROM missing) missing_grants,(SELECT count(*) FROM extra) extra_grants,
 (SELECT count(*) FROM transport WHERE rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit) unsafe_roles,
 (SELECT count(*) FROM pg_auth_members a WHERE a.member IN(SELECT oid FROM transport)) memberships,
 (SELECT count(*) FROM transport t CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','auth','storage','bito_portal_private','bito_connect_auth') AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege(t.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(t.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) direct_table_grants,
 (SELECT count(*) FROM transport t CROSS JOIN pg_namespace n WHERE n.nspname IN ('public','auth','storage','bito_portal_private','bito_connect_auth') AND has_schema_privilege(t.oid,n.oid,'CREATE')) schema_create,
 (SELECT count(*) FROM actual a JOIN pg_proc p ON p.oid=a.fn WHERE NOT p.prosecdef OR NOT coalesce('search_path=""'=ANY(p.proconfig),false)) unsafe_function_mode,
 (SELECT count(*) FROM pg_proc p WHERE p.pronamespace=to_regnamespace('bito_connect_auth') AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE'))) client_execute,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('bito_connect_auth') AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) missing_rls
)
SELECT *,expected_grants=actual_grants AND expected_roles=actual_roles AND missing_grants=0 AND extra_grants=0 AND unsafe_roles=0 AND memberships=0 AND direct_table_grants=0 AND schema_create=0 AND unsafe_function_mode=0 AND client_execute=0 AND missing_rls=0 AND to_regnamespace('bito_connect_auth') IS NOT NULL AS closed_acl_pass,
 (SELECT coalesce(jsonb_agg(to_jsonb(missing)),'[]') FROM missing) missing,
 (SELECT coalesce(jsonb_agg(to_jsonb(extra)),'[]') FROM extra) extra,
 false AS release_approved FROM checks;
