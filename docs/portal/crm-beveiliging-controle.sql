-- READ ONLY: inventory and release gates; run in verified environment only.
-- Results are confidential operational metadata. Do not publish them.
begin read only;
select count(*) as existing_admins from public.user_roles r
join auth.users u on u.id=r.user_id where r.role='admin';

-- Table privilege / RLS inventory: privileges do not prove row access.
select c.relname, c.relrowsecurity, c.relforcerowsecurity,
 has_table_privilege('anon',c.oid,'SELECT') as anon_select,
 has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
 has_table_privilege('authenticated',c.oid,'INSERT') as authenticated_insert,
 has_table_privilege('authenticated',c.oid,'UPDATE') as authenticated_update,
 has_table_privilege('authenticated',c.oid,'DELETE') as authenticated_delete
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','p') order by 1;

-- Inspect complete policy expressions, including role-specific and owner policies.
select tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_policies where schemaname in ('public','storage') order by schemaname,tablename,policyname;

-- Review every callable privileged RPC and its callers before changing grants.
select p.oid::regprocedure as signature, p.prosecdef,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
 p.proconfig
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind='f' order by 1;

-- View security options and storage bucket flags, no document content.
select c.relname,c.reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('v','m') order by 1;
select count(*) as buckets, count(*) filter(where public) as public_buckets from storage.buckets;
select t.tgname,p.oid::regprocedure as trigger_function,t.tgenabled
from pg_trigger t join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid
where n.nspname='auth' and c.relname='users' and not t.tgisinternal;
rollback;
