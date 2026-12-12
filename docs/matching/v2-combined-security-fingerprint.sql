-- READ ONLY. Run immediately before and independently after the rollback trial.
-- Compare JSON excluding observation timestamp (none included). Concurrent
-- legitimate CRM writes can change data digests; report rather than overwrite.
-- No raw CRM data is returned. Check run scope and row counts before use.
WITH private_rows AS (
 SELECT 'assessments' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.assessments t
 UNION ALL
 SELECT 'contexts' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.contexts t
 UNION ALL
 SELECT 'grants' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.grants t
 UNION ALL
 SELECT 'policies' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.policies t
 UNION ALL
 SELECT 'policy_head' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.policy_head t
 UNION ALL
 SELECT 'ranking_admins' AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) AS digest FROM bito_matching_private.ranking_admins t
 UNION ALL
 SELECT 'v2_weight_revisions',count(*),md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) FROM bito_matching_private.v2_weight_revisions t
 UNION ALL
 SELECT 'v2_weight_head',count(*),md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) FROM bito_matching_private.v2_weight_head t
), private_relations AS (
 SELECT c.relname AS name,c.relkind,pg_get_userbyid(c.relowner) AS owner,c.relacl::text AS acl,c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_matching_private' AND c.relkind IN ('r','p','S','v','m')
), private_schema AS (
 SELECT nspname,pg_get_userbyid(nspowner) AS owner,nspacl::text AS acl FROM pg_namespace WHERE nspname IN ('bito_matching_private','bito_matching_https_private')
), private_policies AS (
 SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='bito_matching_private'
), scoped_structure AS (
 SELECT n.nspname,c.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text AS acl,pg_get_expr(d.adbin,d.adrelid) AS default_expr
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
 WHERE (n.nspname='bito_matching_private' OR (n.nspname='public' AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten'))) AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
), scoped_constraints AS (
 SELECT n.nspname,c.relname,k.conname,k.convalidated,pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='bito_matching_private' OR (n.nspname='public' AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten')))
), scoped_indexes AS (
 SELECT n.nspname,c.relname,i.relname AS indexname,x.indisvalid,x.indisready,pg_get_indexdef(i.oid) AS definition FROM pg_index x JOIN pg_class c ON c.oid=x.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_class i ON i.oid=x.indexrelid WHERE (n.nspname='bito_matching_private' OR (n.nspname='public' AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten')))
), scoped_triggers AS (
 SELECT n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='bito_matching_private' OR (n.nspname='public' AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten')))
), private_functions AS (
 SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS args,pg_get_userbyid(p.proowner) AS owner,p.proacl::text AS acl,p.prosecdef,p.proconfig,md5(pg_get_functiondef(p.oid)) AS definition_digest FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('bito_matching_private','bito_matching_https_private') AND p.prokind IN ('f','p')
), row_fingerprints AS (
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
 WHERE (n.nspname='public' AND p.proname IN ('bito_matching_https_source_v1','bito_matching_https_source_v2','bito_matching_source_v1','bito_matching_revision_v1','bito_matching_link_v1','is_intern_gebruiker'))
 OR (n.nspname='bito_matching_https_private' AND p.proname='session_is_current')
), roles AS (
 SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls
 FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','authenticator') OR rolname LIKE 'bito_%'
), memberships AS (
 SELECT r.rolname AS role,m.rolname AS member,g.rolname AS grantor,a.admin_option,a.inherit_option,a.set_option
 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor
 WHERE r.rolname IN (SELECT rolname FROM roles) OR m.rolname IN (SELECT rolname FROM roles)
)
SELECT jsonb_build_object(
 'data',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM row_fingerprints x),
 'tables',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM table_security x),
 'policy_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY tablename,policyname),'')) FROM policies x),
 'functions',(SELECT jsonb_agg(to_jsonb(x) ORDER BY nspname,proname,args) FROM functions x),
 'roles_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY rolname),'')) FROM roles x),
 'memberships_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY role,member,grantor,admin_option,inherit_option,set_option),'')) FROM memberships x),
 'private_data',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM private_rows x),
 'private_relations',(SELECT jsonb_agg(to_jsonb(x) ORDER BY name) FROM private_relations x),
 'private_schema',(SELECT jsonb_agg(to_jsonb(x) ORDER BY nspname) FROM private_schema x),
 'private_policies_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY tablename,policyname),'')) FROM private_policies x),
 'structure_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY nspname,relname,attnum),'')) FROM scoped_structure x),
 'constraints_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY nspname,relname,conname),'')) FROM scoped_constraints x),
 'indexes_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY nspname,relname,indexname),'')) FROM scoped_indexes x),
 'triggers_digest',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,',' ORDER BY nspname,relname,tgname),'')) FROM scoped_triggers x),
 'private_functions',(SELECT jsonb_agg(to_jsonb(x) ORDER BY nspname,proname,args) FROM private_functions x),
 'legacy_sequence',(SELECT jsonb_build_object('last_value',last_value,'is_called',is_called) FROM bito_matching_private.assessments_seq_seq),
 'weight_revisions_absent',to_regclass('bito_matching_private.v2_weight_revisions') IS NULL,
 'weight_head_absent',to_regclass('bito_matching_private.v2_weight_head') IS NULL,
 'correction_absent',to_regclass('bito_matching_private.v2_score_corrections') IS NULL,
 'login_absent',NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_matching_login'),
 'user_roles_digest',(SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY to_jsonb(t)::text),'')) FROM public.user_roles t),
 'v2_absent',to_regprocedure('public.bito_matching_https_source_v2(uuid)') IS NULL
) AS fingerprint;
