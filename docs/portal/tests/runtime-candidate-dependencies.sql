\set ON_ERROR_STOP on
-- Metadata only, called inside the disposable replacement transaction.
-- No SQL bodies, user data, passwords, role provisioning or deployment.
do $guard$
begin
 if current_database()<>'portal_ci' or to_regclass('pg_temp.prior_gate_acl') is null then raise exception 'Missing isolated candidate rehearsal';end if;
end $guard$;
\pset tuples_only on
\pset format unaligned
\o portal-ci-artifacts/v1-release/runtime-dependencies.json
with private_objects as (
 select 'pg_class'::regclass as classid,c.oid as objid,0 as objsubid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private'
 union all
 select 'pg_proc'::regclass,p.oid,0 from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace
 union all
 select 'pg_constraint'::regclass,c.oid,0 from pg_constraint c where c.connamespace='bito_portal_private'::regnamespace
 union all
 select 'pg_trigger'::regclass,t.oid,0 from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal
 union all
 select 'pg_policy'::regclass,p.oid,0 from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='bito_portal_private'::regnamespace
), table_acl as (
 select c.relname as table_name,case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,a.privilege_type,a.is_grantable
 from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
 where c.relnamespace='bito_portal_private'::regnamespace and c.relkind in ('r','p')
), column_acl as (
 select c.relname as table_name,col.attname as column_name,case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,a.privilege_type,a.is_grantable
 from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute col on col.attrelid=c.oid and col.attnum>0 and not col.attisdropped cross join lateral aclexplode(col.attacl) a
 where n.nspname in ('public','bito_portal_private') and pg_get_userbyid(a.grantee) like 'portal_ci_%'
)
select jsonb_pretty(jsonb_build_object(
 'scope','rollback-only candidate metadata; catalog dependencies omit unresolved procedural and dynamic SQL references',
 'releaseApproved',false,
 'dependencies',coalesce((select jsonb_agg(jsonb_build_object('dependent',pg_describe_object(d.classid,d.objid,d.objsubid),'referenced',pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid),'type',d.deptype) order by d.classid,d.objid,d.refclassid,d.refobjid,d.refobjsubid) from pg_depend d join private_objects o on o.classid=d.classid and o.objid=d.objid and o.objsubid=d.objsubid),'[]'::jsonb),
 'tableGrants',coalesce((select jsonb_agg(to_jsonb(a) order by a.table_name,a.grantee,a.privilege_type) from table_acl a),'[]'::jsonb),
 'columnGrants',coalesce((select jsonb_agg(to_jsonb(a) order by a.table_name,a.column_name,a.grantee,a.privilege_type) from column_acl a),'[]'::jsonb),
 'functions',coalesce((select jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'owner',pg_get_userbyid(p.proowner),'securityDefiner',p.prosecdef,'executeGrants',(select jsonb_agg(jsonb_build_object('grantee',case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,'grantable',a.is_grantable)) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.privilege_type='EXECUTE')) order by p.oid::regprocedure::text) from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace),'[]'::jsonb),
 'triggers',coalesce((select jsonb_agg(jsonb_build_object('table',c.relname,'name',t.tgname,'function',t.tgfoid::regprocedure::text,'enabled',t.tgenabled) order by c.relname,t.tgname) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal),'[]'::jsonb)
));
\o
\pset tuples_only off
\pset format aligned
