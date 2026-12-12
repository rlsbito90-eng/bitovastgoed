-- Read-only existing catalog projection for permanent evidence install.
-- Excludes only four named new tables, their indexes/constraints/triggers,
-- exact new zero-argument function and internal FK triggers referencing new constraints.
-- No role, policy, schema ACL or default ACL exclusion. Separate closed guard checks new rights.
BEGIN READ ONLY;
SET LOCAL statement_timeout='30s';
WITH new_tables AS (
 SELECT oid FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind='r' AND relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews')
), new_relations AS (
 SELECT oid FROM new_tables UNION SELECT indexrelid FROM pg_index WHERE indrelid IN (SELECT oid FROM new_tables)
), new_constraints AS (
 SELECT oid FROM pg_constraint WHERE conrelid IN (SELECT oid FROM new_tables)
)
SELECT jsonb_build_object(
'roles',md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r),'')),
'memberships',md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')),
'policies',md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')),
'functions',md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND NOT(n.nspname='bito_portal_private' AND p.proname='review_role_evidence_guard' AND p.pronargs=0)),'')),
'relation_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND c.oid NOT IN (SELECT oid FROM new_relations)),'')),
'column_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(a.attrelid,a.attnum,a.attacl)::text,E'\n' ORDER BY a.attrelid,a.attnum) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND a.attnum>0 AND NOT a.attisdropped AND c.oid NOT IN (SELECT oid FROM new_relations)),'')),
'schema_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'constraints',md5(coalesce((SELECT string_agg(to_jsonb(c)::text,E'\n' ORDER BY c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND c.oid NOT IN (SELECT oid FROM new_constraints)),'')),
'triggers',md5(coalesce((SELECT string_agg(to_jsonb(t)::text,E'\n' ORDER BY t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND t.tgrelid NOT IN (SELECT oid FROM new_tables) AND NOT(t.tgisinternal AND t.tgconstraint IN (SELECT oid FROM new_constraints))),'')),
'default_rights',md5(coalesce((SELECT string_agg(to_jsonb(d)::text,E'\n' ORDER BY d.oid) FROM pg_default_acl d),''))) AS security;
COMMIT;
