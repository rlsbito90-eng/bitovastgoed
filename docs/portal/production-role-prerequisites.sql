-- Read-only prerequisite check on the verified production CRM.
-- Does not read customer records, secrets, or auth records; no role or schema changes.
WITH wanted(t) AS (VALUES ('relaties'),('relatie_contactpersonen'),('objecten'),('object_fotos'),('object_documenten'),('object_pipeline'),('biedingen'),('user_roles'),('taken'),('notification_events')),
rels AS (
 SELECT w.t,c.oid,c.relowner,c.relrowsecurity,c.relforcerowsecurity
 FROM wanted w LEFT JOIN pg_namespace n ON n.nspname='public'
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=w.t AND c.relkind='r'
), checks AS (
 SELECT current_user AS installer,current_database() AS database,
 (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser,
 (SELECT rolcreaterole FROM pg_roles WHERE rolname=current_user) AS create_role,
 (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user) AS bypass_rls,
 has_database_privilege(current_user,current_database(),'CREATE') AS schema_creation,
 current_setting('createrole_self_grant',true) AS default_self_grant,
 (SELECT context FROM pg_settings WHERE name='createrole_self_grant') AS self_grant_context,
 to_regnamespace('bito_portal_private') IS NULL AS connect_schema_absent,
 (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' OR left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_') AS conflicting_roles,
 (SELECT count(*) FROM rels WHERE oid IS NOT NULL AND relrowsecurity AND pg_has_role(current_user,relowner,'USAGE')) AS crm_owned_rls_tables,
 (SELECT count(*) FROM rels WHERE oid IS NOT NULL AND has_table_privilege(current_user,oid,'SELECT WITH GRANT OPTION') AND has_table_privilege(current_user,oid,'INSERT WITH GRANT OPTION') AND has_table_privilege(current_user,oid,'UPDATE WITH GRANT OPTION')) AS grantable_tables,
 (SELECT count(*) FROM pg_policy p JOIN rels r ON p.polrelid=r.oid WHERE NOT p.polpermissive AND 0=ANY(p.polroles)) AS restrictive_public_policies,
 EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE') AS public_schema_create_public
)
SELECT *,installer='postgres' AND database='postgres' AND NOT superuser AND create_role AND bypass_rls AND schema_creation AND self_grant_context='user' AND connect_schema_absent AND conflicting_roles=0 AND crm_owned_rls_tables=10 AND grantable_tables=10 AND restrictive_public_policies=0 AND NOT public_schema_create_public AS role_prerequisites_pass,
false AS release_approved FROM checks;
