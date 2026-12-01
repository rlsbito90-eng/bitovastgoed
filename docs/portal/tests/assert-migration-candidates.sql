\set ON_ERROR_STOP on
-- Runs before the historical fixture schema, always rolled back.
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or to_regnamespace('bito_portal_private') is not null then raise exception 'Not a clean disposable fixture';end if;
end $guard$;
\ir ../migration-candidates/01-private-foundation.sql
\ir ../migration-candidates/02-publication-authority.sql
\ir ../migration-candidates/03-legal-evidence.sql
\ir ../migration-candidates/04-publication-media.sql
-- Minimal synthetic FK target only. The real taken table is a CRM prerequisite,
-- not part of the migration candidate. No task writes outside this rollback.
create table public.taken(id uuid primary key);
\ir ../migration-candidates/05-commercial-transactions.sql
\ir ../migration-candidates/06-runtime-support.sql
do $test$
declare r text; t text; p uuid; consent uuid; mandate uuid; terms uuid; asset uuid;
 obj constant uuid:='00000000-0000-4000-8000-000000000010'; actor constant uuid:='00000000-0000-4000-8000-000000000001'; other_party constant uuid:='00000000-0000-4000-8000-000000000011';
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
 for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r' loop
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
 insert into public.relaties(id,label) values(other_party,'Synthetic other party');
 insert into bito_portal_private.seller_permissions(object_id,party_id,channel,evidence_ref,confirmed_at,registered_by,audience,location_scope,allow_images,allow_documents)
 values(obj,obj,'overeenkomst','Synthetic evidence',now(),actor,'besloten','regio',false,false) returning id into consent;
 begin
  insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,terms,terms_hash,evidence_ref,registered_by)
  values(obj,consent,other_party,'publicatie',45,12,now(),'Synthetic terms',repeat('a',64),'Synthetic proof',actor);
  raise exception 'unexpected_success';
 exception when foreign_key_violation then null;end;
 insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,terms,terms_hash,evidence_ref,registered_by)
 values(obj,consent,obj,'publicatie',45,12,now(),'Synthetic terms',repeat('a',64),'Synthetic proof',actor) returning id into mandate;
 begin
  update bito_portal_private.exclusive_mandates set first_release_at=now() where id=mandate;
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 begin
  update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=actor where id=mandate;
  raise exception 'unexpected_success';
 exception when check_violation then null;end;

 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r')<>46 then raise exception 'Unexpected candidate table count';end if;
 if exists(select 1 from bito_portal_private.terms_versions) or exists(select 1 from bito_portal_private.platform_document_activations) or exists(select 1 from bito_portal_private.prepared_media) or exists(select 1 from bito_portal_private.brochure_jobs) then raise exception 'Unexpected legal or media activation';end if;
 begin
  insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by) values('platform_nda',1,'Synthetic terms',repeat('0',64),actor);
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by) values('platform_nda',1,'Synthetic terms',encode(sha256(convert_to('Synthetic terms','UTF8')),'hex'),actor) returning id into terms;
 if exists(select 1 from bito_portal_private.platform_document_activations where terms_id=terms) then raise exception 'Draft terms activated implicitly';end if;
 begin
  insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values(obj,'document',gen_random_uuid(),'foto','image/png',decode('89504e470d0a1a0a','hex'));
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values(obj,'foto',gen_random_uuid(),'foto','image/png',decode('89504e470d0a1a0a','hex')) returning id into asset;
 if not exists(select 1 from bito_portal_private.prepared_media where id=asset and digest=sha256(data)) then raise exception 'Media digest incorrect';end if;
 if exists(select 1 from bito_portal_private.media_releases) then raise exception 'Prepared media released implicitly';end if;
 if exists(select 1 from bito_portal_private.interest_events) or exists(select 1 from bito_portal_private.bid_receipts) or exists(select 1 from bito_portal_private.offer_email_preferences) or exists(select 1 from bito_portal_private.request_budgets) then raise exception 'Unexpected transaction or runtime activation';end if;
 begin
  insert into bito_portal_private.request_budgets(surface,window_start,client_key,used) values('portal',now(),'raw-client-key',1);
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
 begin
  insert into bito_portal_private.request_budgets(surface,window_start,client_key,used) values('portal',now(),repeat('a',64),601);
  raise exception 'unexpected_success';
 exception when check_violation then null;end;
end $test$;
-- Export only structural metadata before rollback, never data or paths.
\pset tuples_only on
\pset format unaligned
\o portal-ci-artifacts/v1-release/candidate-tables.json
select jsonb_pretty(jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r';
\o
\pset tuples_only off
\pset format aligned
rollback;
do $cleanup$ begin if to_regnamespace('bito_portal_private') is not null or to_regclass('public.taken') is not null then raise exception 'Candidate rehearsal left schema behind';end if;end $cleanup$;
select 'PASS: candidates 01-06; disabled, no client grants, RLS, permission FK, evidence hash, media scope, runtime constraints, rollback' as result;
