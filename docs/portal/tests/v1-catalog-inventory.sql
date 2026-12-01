\set ON_ERROR_STOP on
-- Inventory ONLY the disposable rehearsal catalog. Never include SQL bodies,
-- connection strings, user records, credentials, document data or file paths.
do $guard$
begin
 if current_database()<>'portal_ci' or not exists(select 1 from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http') then raise exception 'Not disposable V1 fixture';end if;
end $guard$;
\pset tuples_only on
\pset format unaligned
select jsonb_pretty(jsonb_build_object(
 'scope','disposable PostgreSQL rehearsal; not production schema',
 'tables',coalesce((select jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'owner',pg_get_userbyid(c.relowner),'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname)
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind in ('r','p')),'[]'::jsonb),
 'functions',coalesce((select jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'owner',r.rolname,'ownerBypassRls',r.rolbypassrls,'ownerSuperuser',r.rolsuper,'securityDefiner',p.prosecdef,
 'configuredSearchPath',coalesce((select v from unnest(p.proconfig) v where v like 'search_path=%' limit 1),'not set'),
 'referencesFixtureColumns',p.prosrc ~ '\m(portal_ci_actief|portal_ci_beschikbaar|portal_ci_toestemming|portal_ci_object_id|portal_ci_plattegrond|portal_ci_vertrouwelijk|test_issuer)\M',
 'referencesFixtureRoles',p.prosrc ~ 'portal_ci_',
 'browserExecute',jsonb_build_object('anon',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated',has_function_privilege('authenticated',p.oid,'EXECUTE'),'service_role',has_function_privilege('service_role',p.oid,'EXECUTE')),
 'executeGrants',coalesce((select jsonb_agg(distinct case when x.grantee=0 then 'PUBLIC' else pg_get_userbyid(x.grantee) end) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.privilege_type='EXECUTE'),'[]'::jsonb)) order by p.oid::regprocedure::text)
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='bito_portal_private' and p.prokind='f'),'[]'::jsonb),
 'policies',coalesce((select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname,'roles',roles,'command',cmd,'permissive',permissive) order by tablename,policyname) from pg_policies where schemaname='bito_portal_private'),'[]'::jsonb),
 'roles',coalesce((select jsonb_agg(jsonb_build_object('role',rolname,'login',rolcanlogin,'superuser',rolsuper,'bypassRls',rolbypassrls,'createRole',rolcreaterole,'createDb',rolcreatedb) order by rolname) from pg_roles where rolname like 'portal_ci_%'),'[]'::jsonb)
));
