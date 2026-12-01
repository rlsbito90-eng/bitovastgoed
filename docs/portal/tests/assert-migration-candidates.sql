\set ON_ERROR_STOP on
-- Runs before the historical fixture schema, always rolled back.
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or to_regnamespace('bito_portal_private') is not null then raise exception 'Not a clean disposable fixture';end if;
end $guard$;
\ir ../migration-candidates/01-private-foundation.sql
\ir ../migration-candidates/02-publication-authority.sql
do $test$
declare r text; t text; p uuid;
begin
 if (select count(*) from bito_portal_private.settings)<>1 or not exists(select 1 from bito_portal_private.settings where singleton and not enabled and external_issuer is null) then raise exception 'Unsafe initial configuration';end if;
 begin
  update bito_portal_private.settings set enabled=true where singleton;
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 begin
  update bito_portal_private.settings set external_issuer='https://invalid.example.invalid' where singleton;
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 foreach t in array array['settings','accounts','access_events','seller_permissions','publications','publication_versions','publication_relation_grants','publication_account_grants','exclusive_mandates','exclusive_release_pins'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing for %',t;end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_schema_privilege(r,'bito_portal_private','USAGE') or has_schema_privilege(r,'bito_portal_private','CREATE') or has_table_privilege(r,'bito_portal_private.'||t,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Unexpected client grant % %',r,t;end if;
  end loop;
 end loop;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='bito_portal_private') then raise exception 'Unexpected runtime functions';end if;
 if exists(select 1 from information_schema.columns where table_schema in ('public','bito_portal_private') and (column_name like 'portal_ci_%' or column_name='test_issuer')) then raise exception 'Synthetic columns introduced';end if;
 if exists(select 1 from bito_portal_private.accounts) or exists(select 1 from bito_portal_private.seller_permissions) or exists(select 1 from bito_portal_private.publications) then raise exception 'Unexpected initial data';end if;
 -- Use the existing synthetic object solely to test the release foreign key.
 insert into bito_portal_private.publications(object_id) values('00000000-0000-4000-8000-000000000010') returning id into p;
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,1,'besloten',gen_random_uuid(),'Synthetic title','Synthetic region','Synthetic type','Synthetic description','00000000-0000-4000-8000-000000000001');
  raise exception 'unexpected_success';
 exception when foreign_key_violation then null;end;
 if exists(select 1 from bito_portal_private.publication_versions) then raise exception 'Unverified permission release inserted';end if;
end $test$;
rollback;
do $cleanup$ begin if to_regnamespace('bito_portal_private') is not null then raise exception 'Candidate rehearsal left schema behind';end if;end $cleanup$;
select 'PASS: private foundation and publication candidates; disabled, no client grants, RLS, exact permission FK, rollback' as result;
