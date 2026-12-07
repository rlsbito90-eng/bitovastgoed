-- Read-only pre-install check of the provider-managed Auth boundary.
-- Run only against the verified CRM database. Never changes auth schema,
-- policies, owners, login roles, grants, or reads actual user/session rows.
-- A passing structural CRM preflight does not imply these rights.
WITH session_table AS (
 select c.oid,c.relowner,c.relrowsecurity,c.relforcerowsecurity
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='auth' and c.relname='sessions' and c.relkind='r'
), checks AS (
 select current_user installer,pg_get_userbyid(t.relowner) managed_owner,
 r.rolsuper installer_superuser,r.rolbypassrls installer_bypassrls,
 t.relrowsecurity session_rls,t.relforcerowsecurity session_force_rls,
 pg_has_role(r.oid,t.relowner,'USAGE') owner_usage,
 pg_has_role(r.oid,t.relowner,'MEMBER') owner_membership,
 has_schema_privilege(r.oid,'auth','USAGE') installer_auth_usage,
 has_table_privilege(r.oid,t.oid,'SELECT') installer_session_read,
 has_schema_privilege(r.oid,'auth','USAGE WITH GRANT OPTION') schema_usage_grantable,
 has_table_privilege(r.oid,t.oid,'SELECT WITH GRANT OPTION') session_read_grantable,
 (select count(*) from pg_policy p where p.polrelid=t.oid) policy_count,
 (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname in ('public','auth') and p.prokind='f' and p.prosrc ilike '%auth.sessions%') existing_session_functions,
 (select count(*) from pg_roles where left(rolname::text,12)='bito_portal_') existing_transports
 from session_table t join pg_roles r on r.rolname=current_user
)
select *,
 (installer_superuser or owner_usage) and schema_usage_grantable
 and session_read_grantable as existing_test_acl_install_supported,
 installer='postgres' and managed_owner='supabase_auth_admin' and session_rls and installer_bypassrls
 and installer_auth_usage and installer_session_read and existing_transports=0
 as static_facade_prerequisites_pass,
 false as release_approved
from checks;
