-- Read-only pre/post inventory of EXISTING catalog entries.
-- Only the four exact new roles, five exact new policies, two exact new
-- functions, and ACL entries TO the four new roles are excluded.
-- Compare the nine fingerprints independently before and after installation.
-- The excluded new rights are separately constrained by the exact installer
-- and closed-state check. Never treat this projection as a complete ACL audit.
BEGIN READ ONLY;
SET LOCAL statement_timeout='30s';
WITH new_roles AS (
 SELECT oid FROM pg_roles WHERE rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write')
), old_functions AS (
 SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','bito_portal_private','auth')
 AND NOT(n.nspname='bito_portal_private' AND (
 (p.proname='role_transport_session_read' AND pg_get_function_identity_arguments(p.oid)='p_actor uuid, p_session uuid, p_object uuid')
 OR (p.proname='role_transport_session_append' AND pg_get_function_identity_arguments(p.oid)='p_actor uuid, p_session uuid, p_object uuid, p_expected integer, p_side text, p_seller uuid, p_reason text')))
), old_relations AS (
 SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','bito_portal_private','auth')
)
SELECT
 md5(coalesce((SELECT string_agg((to_jsonb(r)-'rolpassword')::text,E'\n' ORDER BY rolname) FROM pg_roles r WHERE oid NOT IN (SELECT oid FROM new_roles)),'')) AS roles,
 md5(coalesce((SELECT string_agg(to_jsonb(m)::text,E'\n' ORDER BY roleid,member,grantor) FROM pg_auth_members m WHERE roleid NOT IN (SELECT oid FROM new_roles)),'')) AS memberships,
 md5(coalesce((SELECT string_agg(to_jsonb(p)::text,E'\n' ORDER BY schemaname,tablename,policyname) FROM pg_policies p WHERE NOT (
 (schemaname='public' AND ((tablename='objecten' AND policyname='role_transport_session_objects') OR (tablename='user_roles' AND policyname='role_transport_session_users') OR (tablename='relaties' AND policyname='role_transport_session_relations')))
 OR (schemaname='bito_portal_private' AND tablename='brokerage_role_drafts' AND policyname IN ('role_transport_session_read','role_transport_session_append')))),'')) AS policies,
 md5(coalesce((SELECT string_agg(jsonb_build_array(to_jsonb(p)-'proacl', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable),'[]'::jsonb) FROM aclexplode(NULLIF(coalesce(p.proacl,acldefault('f',p.proowner)),'{}'::aclitem[])) a WHERE a.grantee NOT IN (SELECT oid FROM new_roles)))::text,E'\n' ORDER BY p.oid) FROM old_functions p),'')) AS functions,
 md5(coalesce((SELECT string_agg(jsonb_build_array(c.oid,c.relowner,c.relrowsecurity,c.relforcerowsecurity,(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable),'[]'::jsonb) FROM aclexplode(NULLIF(coalesce(c.relacl,CASE WHEN c.relkind='S' THEN acldefault('s',c.relowner) ELSE acldefault('r',c.relowner) END),'{}'::aclitem[])) a WHERE a.grantee NOT IN (SELECT oid FROM new_roles)))::text,E'\n' ORDER BY c.oid) FROM old_relations c),'')) AS relation_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(a.attrelid,a.attnum,(SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.grantee,g.grantor,g.privilege_type,g.is_grantable),'[]'::jsonb) FROM aclexplode(NULLIF(a.attacl,'{}'::aclitem[])) g WHERE g.grantee NOT IN (SELECT oid FROM new_roles)))::text,E'\n' ORDER BY a.attrelid,a.attnum) FROM pg_attribute a JOIN old_relations c ON c.oid=a.attrelid WHERE a.attnum>0 AND NOT a.attisdropped),'')) AS column_rights,
 md5(coalesce((SELECT string_agg(jsonb_build_array(n.oid,n.nspowner,(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.grantee,a.grantor,a.privilege_type,a.is_grantable),'[]'::jsonb) FROM aclexplode(NULLIF(coalesce(n.nspacl,acldefault('n',n.nspowner)),'{}'::aclitem[])) a WHERE a.grantee NOT IN (SELECT oid FROM new_roles)))::text,E'\n' ORDER BY n.oid) FROM pg_namespace n WHERE n.nspname IN ('public','bito_portal_private','auth')),'')) AS schema_rights,
 md5(coalesce((SELECT string_agg(to_jsonb(c)::text,E'\n' ORDER BY c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname IN ('public','bito_portal_private','auth')),'')) AS constraints,
 md5(coalesce((SELECT string_agg(to_jsonb(d)::text,E'\n' ORDER BY d.oid) FROM pg_default_acl d),'')) AS default_rights;
COMMIT;
