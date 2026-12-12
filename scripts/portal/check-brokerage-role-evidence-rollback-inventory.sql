-- Independent read-only before/after inventory for rollback rehearsal.
BEGIN READ ONLY;
SET LOCAL statement_timeout='30s';
WITH data AS (
SELECT 'public.objecten' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM public.objecten t
 UNION ALL
SELECT 'public.relaties' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM public.relaties t
 UNION ALL
SELECT 'public.deals' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM public.deals t
 UNION ALL
SELECT 'public.biedingen' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM public.biedingen t
 UNION ALL
SELECT 'public.user_roles' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM public.user_roles t
 UNION ALL
SELECT 'bito_portal_private.brokerage_streams' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.brokerage_streams t
 UNION ALL
SELECT 'bito_portal_private.brokerage_revisions' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.brokerage_revisions t
 UNION ALL
SELECT 'bito_portal_private.agreement_template_drafts' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.agreement_template_drafts t
 UNION ALL
SELECT 'bito_portal_private.agreement_template_reviews' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.agreement_template_reviews t
 UNION ALL
SELECT 'bito_portal_private.agreement_template_versions' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.agreement_template_versions t
 UNION ALL
SELECT 'bito_portal_private.agreement_document_releases' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.agreement_document_releases t
 UNION ALL
SELECT 'bito_portal_private.publications' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.publications t
 UNION ALL
SELECT 'bito_portal_private.accounts' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.accounts t
 UNION ALL
SELECT 'bito_portal_private.pilot_legal_evidence' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.pilot_legal_evidence t
 UNION ALL
SELECT 'bito_portal_private.settings' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.settings t
 UNION ALL
SELECT 'bito_portal_private.brokerage_role_drafts' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.brokerage_role_drafts t
 UNION ALL
SELECT 'bito_portal_private.exclusive_mandates' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.exclusive_mandates t
 UNION ALL
SELECT 'bito_portal_private.publication_versions' AS relation,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) AS fingerprint FROM bito_portal_private.publication_versions t
)
SELECT (SELECT jsonb_agg(to_jsonb(d) ORDER BY relation) FROM data d) AS data,
jsonb_build_object(
'roles',md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r),'')),
'memberships',md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m),'')),
'policies',md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p),'')),
'functions',md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'relation_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity)::text,E'\n' ORDER BY c.oid) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'column_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(a.attrelid,a.attnum,a.attacl)::text,E'\n' ORDER BY a.attrelid,a.attnum) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth') AND a.attnum>0 AND NOT a.attisdropped),'')),
'schema_rights',md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,n.nspacl)::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'constraints',md5(coalesce((SELECT string_agg(to_jsonb(c)::text,E'\n' ORDER BY c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'triggers',md5(coalesce((SELECT string_agg(to_jsonb(t)::text,E'\n' ORDER BY t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth')),'')),
'default_rights',md5(coalesce((SELECT string_agg(to_jsonb(d)::text,E'\n' ORDER BY d.oid) FROM pg_default_acl d),''))) AS security;
COMMIT;
