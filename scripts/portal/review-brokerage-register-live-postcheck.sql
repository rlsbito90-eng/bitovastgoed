-- Independent read-only rollback check, exact original catalogue baseline.
BEGIN READ ONLY;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
-- Exact live baseline observed on 10 December 2026. A change aborts; do not bypass.
DO $preflight$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR current_setting('server_version_num')::integer/10000<>17
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>48
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write'))
 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relname LIKE 'brokerage%')
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 OR EXISTS(SELECT 1 FROM pg_default_acl d WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname='postgres') AND (d.defaclnamespace=0 OR d.defaclnamespace='bito_portal_private'::regnamespace))
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.objecten'::regclass,'public.relaties'::regclass,'public.deals'::regclass,'public.biedingen'::regclass,'public.user_roles'::regclass) AND relrowsecurity AND NOT relforcerowsecurity AND pg_get_userbyid(relowner)='postgres')<>5
 OR (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename IN ('objecten','relaties','deals','biedingen','user_roles')) IS DISTINCT FROM 'a7e470ab5a3ef0d05c86ed06363ad9a0'
 OR (SELECT md5(string_agg(c.relname||':'||coalesce(c.relacl::text,'NULL')||':'||coalesce((SELECT string_agg(a.attname||':'||a.attacl::text,',' ORDER BY a.attname) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL),'NONE'),E'\n' ORDER BY c.relname)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('objecten','relaties','deals','biedingen','user_roles')) IS DISTINCT FROM 'e7048e608aecf50f5de67f36f8513a40'
 THEN RAISE EXCEPTION 'Brokerage live baseline changed or wrong target'; END IF;
END $preflight$;
SELECT 'BROKERAGE_ROLLBACK_VERIFIED' AS result;
COMMIT;
