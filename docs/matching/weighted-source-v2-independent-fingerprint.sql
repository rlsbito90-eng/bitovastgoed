-- READ ONLY. Run immediately before and independently after the rollback trial.
-- Compare JSON excluding observation timestamp (none included). Concurrent
-- legitimate CRM writes can change data digests; report rather than overwrite.
-- No raw CRM data is returned. Check run scope and row counts before use.
WITH row_fingerprints AS (
 SELECT 'objecten' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.objecten t
 UNION ALL
 SELECT 'zoekprofielen' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.zoekprofielen t
 UNION ALL
 SELECT 'relaties' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.relaties t
 UNION ALL
 SELECT 'relatie_contactpersonen' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.relatie_contactpersonen t
 UNION ALL
 SELECT 'object_pipeline' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.object_pipeline t
 UNION ALL
 SELECT 'relatie_rendementscriteria' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.relatie_rendementscriteria t
 UNION ALL
 SELECT 'relatie_risicovoorkeuren' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.relatie_risicovoorkeuren t
 UNION ALL
 SELECT 'relatie_object_matchbesluiten' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY t.id),'')) AS digest FROM public.relatie_object_matchbesluiten t
), table_security AS (
 SELECT c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls,
  pg_get_userbyid(c.relowner) AS owner,c.relacl::text AS acl
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten')
), policies AS (
 SELECT tablename,policyname,permissive,roles,cmd,qual,with_check
 FROM pg_policies WHERE schemaname='public' AND tablename IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten')
), functions AS (
 SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_userbyid(p.proowner) AS owner,p.proacl::text AS acl,p.prosecdef,
  p.proconfig,md5(pg_get_functiondef(p.oid)) AS definition_digest
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE (n.nspname='public' AND p.proname IN ('bito_matching_https_source_v1','bito_matching_https_source_v2','is_intern_gebruiker'))
 OR (n.nspname='bito_matching_https_private' AND p.proname='session_is_current')
), roles AS (
 SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls
 FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','authenticator') OR rolname LIKE 'bito_%'
), memberships AS (
 SELECT r.rolname AS role,m.rolname AS member,a.admin_option
 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member
 WHERE r.rolname IN (SELECT rolname FROM roles) OR m.rolname IN (SELECT rolname FROM roles)
)
SELECT jsonb_build_object(
 'data',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM row_fingerprints x),
 'tables',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM table_security x),
 'policy_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY tablename,policyname),'')) FROM policies x),
 'functions',(SELECT jsonb_agg(to_jsonb(x) ORDER BY nspname,proname,args) FROM functions x),
 'roles_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY rolname),'')) FROM roles x),
 'memberships_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY role,member,admin_option),'')) FROM memberships x),
 'v2_absent',to_regprocedure('public.bito_matching_https_source_v2(uuid)') IS NULL
) AS fingerprint;
