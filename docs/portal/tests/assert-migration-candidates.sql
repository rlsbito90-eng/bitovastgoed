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
-- Install the first dependency-ordered guards on the fresh schema, not on
-- the historical fixture. Invoker-only smoke test; final worker ACLs open.
\ir ../migration-candidates/07a-fresh-guards.sql
do $fresh$
declare obj constant uuid:='00000000-0000-4000-8000-000000000010';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; permission uuid; platform uuid; object_nda uuid; h text; account uuid; contact uuid; first_proof uuid; second_proof uuid; registration uuid; accepted timestamptz;
begin
 if to_regclass('bito_portal_private.agreement_policies') is not null or to_regclass('bito_portal_private.agreement_acceptances') is not null then raise exception 'Legacy tables present in fresh candidate';end if;
 if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal)<>3 then raise exception 'Fresh trigger installation incomplete';end if;
 if exists(select 1 from pg_proc f where f.pronamespace='bito_portal_private'::regnamespace and (f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE'))) then raise exception 'Unexpected elevated or browser function grant';end if;
 select id into strict p from bito_portal_private.publications where object_id=obj;
 select id into strict permission from bito_portal_private.seller_permissions where object_id=obj;
 select id,terms_hash into strict platform,h from bito_portal_private.terms_versions where kind='platform_nda';
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by) values('object_nda',obj,1,'Synthetic object terms',encode(sha256(convert_to('Synthetic object terms','UTF8')),'hex'),actor) returning id into object_nda;
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,1,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
 begin
  insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,fee_actions) values(p,1,object_nda,'{}');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_terms_pin' then raise;end if;end;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,fee_actions) values(p,1,platform,object_nda,'{}');
 insert into public.relatie_contactpersonen(id,relatie_id,label) values(gen_random_uuid(),obj,'Synthetic contact') returning id into contact;
 insert into bito_portal_private.accounts(identity_issuer,identity_subject) values('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture') returning id into account;
 begin
  update bito_portal_private.accounts set status='goedgekeurd',revision=1,relatie_id=obj,contactpersoon_id=contact,approved_by=actor,approved_at=now() where id=account;
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'onboarding_binding_required' then raise;end if;end;
 insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,party_snapshot,contact_snapshot)
 values(platform,h,account,obj,contact,true,'Synthetic BV','Synthetic contact') returning id,accepted_at into first_proof,accepted;
 begin
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,evidence_revision,replaces_evidence_id) values(platform,h,account,obj,contact,true,2,first_proof);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_evidence_predecessor' then raise;end if;end;
 insert into bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested,accepted_at) values(account,0,platform,h,'{"naam":"Synthetic BV","registratienummer":"12345678","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","vertegenwoordiger":"Synthetic contact"}'::jsonb,true,accepted) returning id into registration;
 insert into bito_portal_private.onboarding_nda_bindings(registration_id,evidence_id,account_id,approved_revision,relation_id,contact_id,verified_party,review_reference,reviewed_by) values(registration,first_proof,account,1,obj,contact,'{"naam":"Synthetic BV","registratienummer":"12345678","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","vertegenwoordiger":"Synthetic contact"}'::jsonb,'Synthetic review',actor);
 update bito_portal_private.accounts set status='goedgekeurd',revision=1,relatie_id=obj,contactpersoon_id=contact,approved_by=actor,approved_at=now() where id=account;
 if not exists(select 1 from bito_portal_private.accounts where id=account and status='goedgekeurd' and revision=1) then raise exception 'Bound approval failed';end if;
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(first_proof,actor,'Synthetic replacement');
 insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,evidence_revision,replaces_evidence_id) values(platform,h,account,obj,contact,true,2,first_proof) returning id into second_proof;
 if second_proof=first_proof or (select count(*) from bito_portal_private.terms_evidence where account_id=account)<>2 then raise exception 'Evidence replacement history failed';end if;
 if exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) then raise exception 'Fresh candidate implicitly enabled';end if;
end $fresh$;
select 'PASS: fresh schema first three invoker guards; version pin, bound approval, evidence predecessor; no legacy tables' as result;
-- Additional actual-shaped CRM columns are fixture inputs inside this
-- rollback only. They are NOT changes in the migration candidate.
alter table public.relaties add column bedrijfsnaam text,add column soft_deleted_at timestamptz;
alter table public.relatie_contactpersonen add column naam text;
alter table public.object_fotos add column object_id uuid,add column storage_path text,add column is_plattegrond boolean not null default false,add column bestandsgrootte_bytes bigint,add column updated_at timestamptz;
alter table public.object_documenten add column object_id uuid,add column storage_path text,add column documenttype text,add column vertrouwelijk boolean,add column mime_type text,add column bestandsgrootte_bytes bigint,add column created_at timestamptz,add column bestandsnaam text;
\ir ../migration-candidates/07b-fresh-media-evidence-guards.sql
do $fresh_media$
declare obj constant uuid:='00000000-0000-4000-8000-000000000010';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; a uuid; contact uuid; v uuid; h text; proof uuid; asset uuid; source uuid; digest_value bytea; bytes_value bigint; source_stamp timestamptz:=now(); expected_path text;
begin
 select id,contactpersoon_id into strict a,contact from bito_portal_private.accounts where identity_subject='fresh-guard-fixture';
 update public.relaties set bedrijfsnaam='Current synthetic company' where id=obj;
 update public.relatie_contactpersonen set naam='Current synthetic contact' where id=contact;
 select id,terms_hash into strict v,h from bito_portal_private.terms_versions where kind='object_nda' and object_id=obj;
 insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,party_snapshot,contact_snapshot)
 values(v,h,a,obj,contact,true,'Wrong supplied company','Wrong supplied contact') returning id into proof;
 if not exists(select 1 from bito_portal_private.terms_evidence where id=proof and party_snapshot='Current synthetic company' and contact_snapshot='Current synthetic contact') then raise exception 'Current CRM snapshot missing';end if;
 update public.relaties set bedrijfsnaam='Renamed synthetic company' where id=obj;
 if not exists(select 1 from bito_portal_private.terms_evidence where id=proof and party_snapshot='Current synthetic company') then raise exception 'Prior evidence snapshot changed';end if;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason) values(obj,contact,1,true,actor,'Synthetic blocked contact');
 begin
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested)
  values(v,h,a,obj,contact,true);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 select id into strict p from bito_portal_private.publications where object_id=obj;
 select id,bron_id,digest,octet_length(data) into strict asset,source,digest_value,bytes_value from bito_portal_private.prepared_media where object_id=obj and bron='foto';
 expected_path:=obj::text||'/fotos/synthetic.png';
 insert into public.object_fotos(id,label,object_id,storage_path,bestandsgrootte_bytes,updated_at)
 values(source,'Synthetic source',obj,expected_path,bytes_value,source_stamp);
 insert into bito_portal_private.prepared_media_source_bindings(asset_id,source_path,source_kind,source_bytes,source_version,prepared_digest)
 values(asset,expected_path,'foto',bytes_value,source_stamp,digest_value);
 insert into bito_portal_private.media_drafts(publication_id,asset_id,digest,position,media_type,titel,hoofdfoto)
 values(p,asset,digest_value,1,'foto','Synthetic cover',true);
 update public.object_fotos set updated_at=source_stamp+interval '1 second' where id=source;
 begin
  update bito_portal_private.publications set status='gepubliceerd',revision=1,released_revision=1 where id=p;
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_review_outdated' then raise;end if;end;
 if exists(select 1 from bito_portal_private.media_releases where publication_id=p) or exists(select 1 from bito_portal_private.brochure_jobs where publication_id=p) or exists(select 1 from bito_portal_private.publications where id=p and status='gepubliceerd') then raise exception 'Stale release left partial effects';end if;
 update public.object_fotos set updated_at=source_stamp where id=source;
 update bito_portal_private.publications set status='gepubliceerd',revision=1,released_revision=1 where id=p;
 if not exists(select 1 from bito_portal_private.media_releases where publication_id=p and revision=1 and asset_id=asset and digest=digest_value and hoofdfoto) or not exists(select 1 from bito_portal_private.brochure_jobs where publication_id=p and revision=1 and status='wachtrij') then raise exception 'Fresh source-bound release incomplete';end if;
 update bito_portal_private.publications set status='gepauzeerd',revision=2 where id=p;
 if not exists(select 1 from bito_portal_private.brochure_jobs where publication_id=p and revision=1 and status='vervallen') or not exists(select 1 from bito_portal_private.media_releases where publication_id=p and revision=1 and asset_id=asset) then raise exception 'Pause did not cancel pending job or retain release history';end if;
 if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal)<>6 then raise exception 'Fresh trigger installation incomplete';end if;
 if exists(select 1 from pg_proc f where f.pronamespace='bito_portal_private'::regnamespace and (f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE'))) then raise exception 'Unexpected elevated or browser function grant';end if;
 if exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) then raise exception 'Fresh candidate implicitly enabled';end if;
end $fresh_media$;
select 'PASS: fresh evidence snapshots, source-bound media rollback, brochure queue and pause lifecycle; six invoker triggers' as result;
-- Seller scope fixture fields are local inputs, not candidate CRM DDL.
alter table public.objecten add column status text,add column is_archived boolean not null default false,add column soft_deleted_at timestamptz,add column eigenaar_relatie_id uuid,add column verkoper_relatie_id uuid,add column aanbieder_relatie_id uuid;
\ir ../migration-candidates/07c-fresh-mandate-guards.sql
do $fresh_mandate$
declare obj constant uuid:='00000000-0000-4000-8000-000000000010';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; permission uuid; mandate uuid; first_at timestamptz; end_at timestamptz;
begin
 select id into strict p from bito_portal_private.publications where object_id=obj;
 select id into strict permission from bito_portal_private.seller_permissions where object_id=obj;
 select id into strict mandate from bito_portal_private.exclusive_mandates where object_id=obj;
 update public.objecten set status='beschikbaar',verkoper_relatie_id=obj where id=obj;
 if bito_portal_private.current_publication_permission(obj) is distinct from permission then raise exception 'Current seller authority missing';end if;
 -- Existing synthetic media draft includes a photo, not authorized by consent.
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,3,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'current_seller_consent_required' then raise;end if;end;
 if exists(select 1 from bito_portal_private.publication_versions where publication_id=p and revision=3) or exists(select 1 from bito_portal_private.exclusive_mandates where id=mandate and first_release_at is not null) then raise exception 'Denied release started mandate';end if;
 -- Change only the disposable fixture consent input for the positive case.
 update bito_portal_private.seller_permissions set allow_images=true where id=permission;
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,3,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
 select first_release_at,ends_at into strict first_at,end_at from bito_portal_private.exclusive_mandates where id=mandate;
 if first_at is null or end_at is distinct from ((first_at at time zone 'Europe/Amsterdam')+interval '45 days') at time zone 'Europe/Amsterdam' or not bito_portal_private.exclusive_release_active(p,3) then raise exception 'Exclusive mandate activation failed';end if;
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,4,'besloten',permission,'Synthetic revised title','Synthetic region','Synthetic type','Synthetic description',actor);
 if not exists(select 1 from bito_portal_private.exclusive_mandates where id=mandate and first_release_at=first_at and ends_at=end_at) or not bito_portal_private.exclusive_release_active(p,4) then raise exception 'Republication changed mandate period';end if;
 update public.objecten set verkoper_relatie_id=null where id=obj;
 if bito_portal_private.exclusive_release_active(p,4) or bito_portal_private.current_publication_permission(obj) is not null then raise exception 'Removed seller retained authority';end if;
 update public.objecten set verkoper_relatie_id=obj where id=obj;
 update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=actor,revoke_reason='Synthetic withdrawal' where id=permission;
 if bito_portal_private.exclusive_release_active(p,4) or bito_portal_private.current_publication_permission(obj) is not null then raise exception 'Withdrawn consent retained authority';end if;
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,5,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'current_seller_consent_required' then raise;end if;end;
 if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal)<>7 then raise exception 'Fresh trigger installation incomplete';end if;
 if exists(select 1 from pg_proc f where f.pronamespace='bito_portal_private'::regnamespace and (f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE'))) then raise exception 'Unexpected elevated or browser function grant';end if;
 if exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) then raise exception 'Fresh candidate implicitly enabled';end if;
end $fresh_mandate$;
select 'PASS: fresh seller authority, media permission, mandate timing, republication and revocation; seven invoker triggers' as result;
-- A separate synthetic publication exercises all release guards together.
\ir ../migration-candidates/07d-fresh-legal-release-guards.sql
do $fresh_legal$
declare obj constant uuid:='00000000-0000-4000-8000-000000000012';
 party constant uuid:='00000000-0000-4000-8000-000000000010';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; permission uuid; mandate uuid; platform uuid; k text; body text; kind text;
 review_id uuid; snapshot_id uuid; release_id uuid; sel jsonb; composed jsonb; review_snapshot jsonb;
 nd uuid; fee uuid; nd2 uuid; fee2 uuid;
begin
 insert into public.objecten(id,label,status,verkoper_relatie_id) values(obj,'Synthetic legal release','beschikbaar',party);
 insert into bito_portal_private.publications(object_id) values(obj) returning id into p;
 insert into bito_portal_private.seller_permissions(object_id,party_id,channel,evidence_ref,confirmed_at,registered_by,audience,location_scope,allow_images,allow_documents)
 values(obj,party,'overeenkomst','Synthetic evidence',now(),actor,'besloten','regio',false,false) returning id into permission;
 insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,terms,terms_hash,evidence_ref,registered_by)
 values(obj,permission,party,'publicatie',45,12,now(),'Synthetic terms',encode(sha256(convert_to('Synthetic terms','UTF8')),'hex'),'Synthetic proof',actor) returning id into mandate;
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,1,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'reviewed_object_config_required' then raise;end if;end;
 if exists(select 1 from bito_portal_private.exclusive_release_pins where publication_id=p) or exists(select 1 from bito_portal_private.exclusive_mandates where id=mandate and first_release_at is not null) then raise exception 'Failed legal release started mandate';end if;
 -- Seed synthetic reviewed documents, not operational legal documents.
 select v.id into strict platform from bito_portal_private.terms_versions v where v.kind='platform_nda';
 foreach k in array array['platform_nda_nl','object_nda_c01_nl','buyer_fee_nl'] loop
  kind:=case k when 'platform_nda_nl' then 'platform_nda' when 'buyer_fee_nl' then 'buyer_fee' else 'object_nda_clause' end;
  if k='platform_nda_nl' then select terms into strict body from bito_portal_private.terms_versions where id=platform;
  elsif k='buyer_fee_nl' then body:='Synthetic fee {{fee_percentage}}% ex btw';
  else body:='Synthetic object confidentiality';end if;
  insert into bito_portal_private.agreement_template_drafts(template_key,kind,language,title,body,edited_by) values(k,kind,'nl','Synthetic template',body,actor);
  insert into bito_portal_private.agreement_template_reviews(template_key,revision,kind,language,title,body,reviewer,review_reference,recorded_by) values(k,1,kind,'nl','Synthetic template',body,'Synthetic reviewer','Fixture only',actor) returning id into review_id;
  insert into bito_portal_private.agreement_template_versions(template_key,version_no,review_id,draft_revision,kind,language,title,body,body_hash,approved_by) values(k,1,review_id,1,kind,'nl','Synthetic template',body,encode(sha256(convert_to(body,'UTF8')),'hex'),actor) returning id into snapshot_id;
  insert into bito_portal_private.agreement_document_releases(template_key,official_version,snapshot_id,released_by) values(k,1,snapshot_id,actor) returning id into release_id;
 end loop;
 sel:='{"clauses":[{"key":"c01"}],"fee":{"vereist":true,"percentageBp":200,"voor":["bod"]}}';
 composed:=bito_portal_private.compose_official_object_terms(sel);
 if composed->>'fee' is distinct from 'Synthetic fee 2,00% ex btw' then raise exception 'Fresh fee composition failed';end if;
 insert into bito_portal_private.object_terms_configs(publication_id,revision,selection,sources,nda_text,fee_text,fee_bps,fee_actions,edited_by)
 values(p,1,sel,composed->'sources',composed->>'nda',composed->>'fee',200,array['bod'],actor);
 begin
  perform bito_portal_private.assert_reviewed_config_revision(p,1);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 review_snapshot:=composed||jsonb_build_object('selection',sel);
 insert into bito_portal_private.object_terms_config_reviews(publication_id,config_revision,snapshot,reviewer,reference,recorded_by) values(p,1,review_snapshot,'Synthetic reviewer','Fixture only',actor);
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,1,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'active_platform_nda_required' then raise;end if;end;
 insert into bito_portal_private.platform_document_activations(release_id,terms_id,activated_by)
 select id,platform,actor from bito_portal_private.agreement_document_releases where template_key='platform_nda_nl';
 perform bito_portal_private.assert_reviewed_config_revision(p,1);
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,1,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
 select object_nda_version,buyer_fee_version into strict nd,fee from bito_portal_private.terms_release_pins where publication_id=p and revision=1 and platform_version=platform and fee_actions=array['bod'];
 if nd is null or fee is null or not exists(select 1 from bito_portal_private.object_fee_metadata where terms_id=fee and basis_points=200) or not bito_portal_private.exclusive_release_active(p,1) then raise exception 'Fresh legal release missing pins';end if;
 update bito_portal_private.publications set status='gepubliceerd',revision=1,released_revision=1 where id=p;
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,2,'besloten',permission,'Synthetic revised title','Synthetic region','Synthetic type','Synthetic description',actor);
 select object_nda_version,buyer_fee_version into strict nd2,fee2 from bito_portal_private.terms_release_pins where publication_id=p and revision=2;
 if nd2 is distinct from nd or fee2 is distinct from fee then raise exception 'Unchanged terms were reissued';end if;
 sel:=jsonb_set(sel,'{fee,percentageBp}','150');composed:=bito_portal_private.compose_official_object_terms(sel);
 update bito_portal_private.object_terms_configs set revision=2,selection=sel,sources=composed->'sources',nda_text=composed->>'nda',fee_text=composed->>'fee',fee_bps=150 where publication_id=p;
 begin
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
  values(p,3,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'reviewed_config_required' then raise;end if;end;
 if exists(select 1 from bito_portal_private.exclusive_release_pins where publication_id=p and revision=3) then raise exception 'Unreviewed change left mandate pin';end if;
 insert into bito_portal_private.object_terms_config_reviews(publication_id,config_revision,snapshot,reviewer,reference,recorded_by) values(p,2,composed||jsonb_build_object('selection',sel),'Synthetic reviewer','Fixture only',actor);
 insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by)
 values(p,3,'besloten',permission,'Synthetic title','Synthetic region','Synthetic type','Synthetic description',actor);
 select object_nda_version,buyer_fee_version into strict nd2,fee2 from bito_portal_private.terms_release_pins where publication_id=p and revision=3;
 if nd2 is distinct from nd or fee2 is not distinct from fee or not exists(select 1 from bito_portal_private.object_fee_metadata where terms_id=fee2 and basis_points=150) then raise exception 'Changed fee did not preserve NDA and issue new fee';end if;
 if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='bito_portal_private'::regnamespace and not t.tgisinternal)<>8 then raise exception 'Fresh trigger installation incomplete';end if;
 if exists(select 1 from pg_proc f where f.pronamespace='bito_portal_private'::regnamespace and (f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE'))) then raise exception 'Unexpected elevated or browser function grant';end if;
 if exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) then raise exception 'Fresh candidate implicitly enabled';end if;
end $fresh_legal$;
select 'PASS: fresh reviewed legal release, active platform NDA, stable legal versions and changed fee; eight invoker triggers' as result;
-- Install the fresh account, terms and offer runtime in dependency order.
-- These owner-only calls use a synthetic identity; no real authentication.
alter table public.relaties add column kvk_nummer text,add column vestigingsadres text,add column vestigingspostcode text,add column vestigingsplaats text,add column vestigingsland text;
alter table public.relatie_contactpersonen add column email text;
\ir ../migration-candidates/07e-fresh-account-offer-runtime.sql
\ir ../migration-candidates/07f-fresh-terms-transaction.sql
-- Expand only the synthetic CRM prerequisites inside the enclosing rollback.
-- Native CRM enums (metadata-only catalog, 2026-12-03).
create type public.pipeline_fase as enum ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest','indicatieve_bieding','onderhandeling','loi_ontvangen','due_diligence','koopovereenkomst_concept','koopovereenkomst_getekend','transport_closing','afgerond','afgevallen');
create type public.interesse_niveau as enum ('koud','lauw','warm','zeer_warm');
create type public.taak_prioriteit as enum ('laag','normaal','hoog','urgent');
create type public.taak_status as enum ('open','in_uitvoering','afgerond','wacht_op_reactie','geannuleerd');
alter table public.object_pipeline add column object_id uuid references public.objecten(id),add column relatie_id uuid references public.relaties(id),add column pipeline_fase public.pipeline_fase not null default 'match_gevonden',add column interesse_niveau public.interesse_niveau not null default 'lauw',add column soft_deleted_at timestamptz,add column updated_at timestamptz not null default now(),add column notities text,add column fee_akkoord boolean not null default false,add column nda_getekend boolean not null default false;
alter table public.object_pipeline alter column id set default gen_random_uuid();
alter table public.object_pipeline add unique(object_id,relatie_id);
-- Actual enum labels verified through read-only CRM metadata on 2026-12-03.
-- These types exist in production already; creation here is fixture-only.
create type public.biedingstatus as enum ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen');
create type public.biedingtype as enum ('indicatief','openingsbod','voorwaardelijk','onvoorwaardelijk','eindbod','tegenvoorstel','verhoogd_bod','schriftelijk','mondeling');
create type public.bieding_richting as enum ('van_koper','van_verkoper','namens_verkoper','intern');
create type public.voorbehoud_status as enum ('geen','ja','onbekend','nader_te_bepalen');
create table public.biedingen(
 id uuid primary key default gen_random_uuid(),object_id uuid not null references public.objecten(id),relatie_id uuid not null references public.relaties(id),object_pipeline_id uuid references public.object_pipeline(id),deal_id uuid,bedrag bigint,currency text not null default 'EUR',bieddatum date not null,geldig_tot date,status public.biedingstatus not null default 'ontvangen',offer_type public.biedingtype not null default 'indicatief',bod_karakter text,richting public.bieding_richting not null default 'van_koper',financieringsvoorbehoud public.voorbehoud_status not null default 'onbekend',dd_voorbehoud public.voorbehoud_status not null default 'onbekend',gewenste_levering date,kosten_type text,voorwaarden text,bron text,is_best_offer boolean not null default false,is_final_offer boolean not null default false,aangemaakt_door uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.taken alter column id set default gen_random_uuid(),add column owner_user_id uuid references auth.users(id),add column titel text not null,add column type_taak text,add column prioriteit public.taak_prioriteit not null,add column status public.taak_status not null,add column object_id uuid references public.objecten(id),add column relatie_id uuid references public.relaties(id),add column source_kind text,add column source_id uuid,add column source_slot text,add column deadline date,add column deadline_tijd time,add column soft_deleted_at timestamptz,add column created_at timestamptz not null default now();
create unique index uq_taken_active_source_slot_per_user on public.taken(owner_user_id,source_kind,source_id,source_slot)
 where owner_user_id is not null and source_kind is not null and source_id is not null and source_slot is not null and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
-- CRM integration prerequisites, copied from the read-only 2026-12-03 catalog.
-- Existing bid audit migration, reused unmodified in both local rehearsals.
\ir ../../../supabase/migrations/20261116083421_biedboek_append_only_audit_events.sql
create type public.volgende_actie_type as enum ('bellen','mailen','whatsapp','nda_sturen','stukken_delen','bezichtiging_plannen','bieding_opvolgen','onderhandelen','overig');
alter table public.object_pipeline add column volgende_actie public.volgende_actie_type,add column volgende_actie_omschrijving text,add column volgende_actie_datum date;
alter table public.taken add column deal_id uuid;
-- Existing production trigger body (metadata only); never installed on CRM by this file.
create function public.sync_pipeline_next_action_task()
returns trigger language plpgsql security definer set search_path to 'public','auth' as $crm_trigger$
declare
  v_user_id uuid;
  v_task_id uuid;
  v_active boolean;
  v_title text;
  v_type text;
begin
  v_active := new.soft_deleted_at is null
    and new.pipeline_fase::text not in ('afgerond', 'afgevallen', 'afgehaakt', 'afgewezen_door_ons', 'gewonnen')
    and new.volgende_actie_datum is not null;
  select t.id,t.owner_user_id into v_task_id,v_user_id
  from public.taken t where t.source_kind='object_pipeline' and t.source_id=new.id
    and t.source_slot='volgende_actie' and t.soft_deleted_at is null
    and t.status in ('open','in_uitvoering','wacht_op_reactie')
  order by t.created_at asc,t.id asc limit 1;
  v_user_id:=coalesce(v_user_id,auth.uid());
  if not v_active then
    if v_task_id is not null then update public.taken set status='geannuleerd' where id=v_task_id;end if;
    return new;
  end if;
  if v_user_id is null then return new;end if;
  v_title:=coalesce(nullif(btrim(new.volgende_actie_omschrijving),''),'Volgende actie kandidaat');
  v_type:=case new.volgende_actie::text
    when 'bellen' then 'Bellen' when 'mailen' then 'E-mailen' when 'whatsapp' then 'WhatsApp'
    when 'nda_opvolgen' then 'NDA opvolgen' when 'bieding_opvolgen' then 'Bieding opvolgen'
    when 'bod_opvolgen' then 'Bieding opvolgen' when 'bezichtiging_plannen' then 'Bezichtiging plannen'
    when 'bezichtiging_inplannen' then 'Bezichtiging plannen' else 'Follow-up' end;
  if v_task_id is not null then
    update public.taken set owner_user_id=v_user_id,titel=v_title,type_taak=v_type,
      deadline=new.volgende_actie_datum,deadline_tijd=null,prioriteit=coalesce(prioriteit,'normaal'),
      relatie_id=new.relatie_id,object_id=new.object_id,deal_id=null,source_kind='object_pipeline',
      source_id=new.id,source_slot='volgende_actie' where id=v_task_id;
    return new;
  end if;
  insert into public.taken(owner_user_id,titel,type_taak,deadline,deadline_tijd,prioriteit,status,relatie_id,object_id,source_kind,source_id,source_slot)
  values(v_user_id,v_title,v_type,new.volgende_actie_datum,null,'normaal','open',new.relatie_id,new.object_id,'object_pipeline',new.id,'volgende_actie')
  on conflict do nothing;
  return new;
end $crm_trigger$;
revoke all on function public.sync_pipeline_next_action_task() from public,anon,authenticated,service_role;
create trigger trg_sync_pipeline_next_action_task after insert or update of volgende_actie,volgende_actie_omschrijving,volgende_actie_datum,pipeline_fase,soft_deleted_at,relatie_id,object_id on public.object_pipeline for each row execute function public.sync_pipeline_next_action_task();
-- Existing CHECKs directly relevant to Connect submissions.
alter table public.biedingen add check(bod_karakter is null or bod_karakter in ('indicatief','formeel'));
alter table public.taken add check((source_kind is null and source_id is null and source_slot is null) or (source_kind is not null and source_id is not null and source_slot is not null));
\ir ../migration-candidates/07g-fresh-commercial-runtime.sql
\ir ../migration-candidates/07h-fresh-followup.sql
\ir ../migration-candidates/07i-fresh-brochure-runtime.sql
\ir ../migration-candidates/07j-fresh-publication-commands.sql
-- Synthetic auth session shape only, inside this rollback. The real table
-- is a prerequisite, never created by the Connect installation.
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),not_after timestamptz);
alter table auth.sessions enable row level security;
\ir ../migration-candidates/07k-fresh-account-lifecycle.sql
\ir ../migration-candidates/07l-fresh-account-approval.sql
\ir ../migration-candidates/07m-fresh-account-corrections.sql
\ir ../migration-candidates/07n-fresh-runtime-support.sql
\ir ../migration-candidates/07o-fresh-legal-admin.sql
\ir ../migration-candidates/07p-fresh-mandate-runtime.sql
\ir ../migration-candidates/07q-fresh-mandate-media.sql
\ir ../migration-candidates/07r-fresh-media-preparation.sql
\ir ../migration-candidates/07s-fresh-history-runtime.sql
\ir ../migration-candidates/07t-fresh-internal-workspace.sql
do $fresh_runtime$
declare obj constant uuid:='00000000-0000-4000-8000-000000000012';
 party constant uuid:='00000000-0000-4000-8000-000000000010';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='fresh-guard-fixture';
 mail constant text:='fresh@example.invalid';
 p uuid; a uuid; contact uuid; nd jsonb; fee jsonb; accepted jsonb; proof uuid; verified jsonb;
begin
 select id,contactpersoon_id into strict a,contact from bito_portal_private.accounts where identity_subject=sub;
 select id into strict p from bito_portal_private.publications where object_id=obj;
 update public.relaties set bedrijfsnaam='Synthetic BV',kvk_nummer='12345678',vestigingsadres='Synthetic street 1',vestigingspostcode='1234 AB',vestigingsplaats='Synthetic city',vestigingsland='Nederland' where id=party;
 update public.relatie_contactpersonen set naam='Synthetic contact',email=mail where id=contact;
 verified:=jsonb_build_object('naam','Synthetic BV','registratienummer','12345678','adres','Synthetic street 1 1234 AB Synthetic city','land','Nederland','vertegenwoordiger','Synthetic contact');
 -- Earlier guard fixture must already contain the complete immutable party.
 -- Do not rewrite historical bindings to make the later live-access check pass.
 if not exists(select 1 from bito_portal_private.onboarding_nda_bindings b join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id join bito_portal_private.terms_evidence e on e.id=b.evidence_id where b.account_id=a and b.verified_party=verified and o.party=verified and e.party_snapshot=verified->>'naam' and e.contact_snapshot=verified->>'vertegenwoordiger') then raise exception 'Synthetic historical registration snapshot mismatch';end if;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason) values(party,contact,2,false,actor,'Synthetic unblock');
 update bito_portal_private.publications set revision=3,released_revision=3 where id=p;
 if bito_portal_private.runtime_live_access(issuer,sub,mail) or exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,mail,null,25)) then raise exception 'Disabled fresh runtime exposed account or offer';end if;
 -- Temporary activation only inside this rollback, using no real issuer.
 update bito_portal_private.settings set external_issuer=issuer,enabled=true where singleton;
 if not bito_portal_private.runtime_live_access(issuer,sub,mail) or bito_portal_private.runtime_live_access(issuer,sub,'wrong@example.invalid') then raise exception 'Fresh identity source gate failed';end if;
 if bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'status' is distinct from 'geaccepteerd' then raise exception 'Fresh platform proof missing';end if;
 if bito_portal_private.versioned_agreement_status(issuer,sub,p,3,'detail') is distinct from 'object_nda_verplicht' or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null or exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,mail,null,25) x where x.item->>'id'=p::text) or not exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,mail,null,25) x where x.id=p) then raise exception 'Fresh locked offer boundary failed';end if;
 nd:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',3));
 begin
  perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',3,'versie',nd->>'versie','hash',repeat('0',64),'bevoegd',true,'akkoord',true));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 accepted:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',3,'versie',nd->>'versie','hash',nd->>'hash','bevoegd',true,'akkoord',true));
 proof:=(accepted->>'bewijs')::uuid;
 if bito_portal_private.lock_current_release(p,3) is distinct from obj or bito_portal_private.lock_current_release(p,2) is not null then raise exception 'Fresh release lock revision mismatch';end if;
 -- A stale confirmation must fail even with a valid hash from current terms.
 begin
  perform bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',2,'versie',nd->>'versie','hash',nd->>'hash','bevoegd',true,'akkoord',true));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'terms_not_available' then raise;end if;end;
 accepted:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',3,'versie',nd->>'versie','hash',nd->>'hash','bevoegd',true,'akkoord',true));
 if (accepted->>'bewijs')::uuid is distinct from proof then raise exception 'Fresh repeat acceptance changed evidence';end if;
 if proof is null or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is null or not exists(select 1 from bito_portal_private.runtime_v1_offer_page(issuer,sub,mail,null,25) x where x.item->>'id'=p::text) or bito_portal_private.versioned_agreement_status(issuer,sub,p,3,'interesse') is distinct from 'toegestaan' or bito_portal_private.versioned_agreement_status(issuer,sub,p,3,'bod') is distinct from 'fee_verplicht' then raise exception 'Fresh object proof or independent fee gate failed';end if;
 fee:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','lezen','soort','buyer_fee','id',p,'revision',3));
 if fee->>'percentageBp' is distinct from '150' then raise exception 'Fresh fee amount mismatch';end if;
 accepted:=bito_portal_private.runtime_object_terms(issuer,sub,jsonb_build_object('actie','bevestigen','soort','buyer_fee','id',p,'revision',3,'versie',fee->>'versie','hash',fee->>'hash','bevoegd',true,'akkoord',true));
 if accepted->>'bewijs' is null or bito_portal_private.versioned_agreement_status(issuer,sub,p,3,'bod') is distinct from 'toegestaan' then raise exception 'Fresh fee acceptance failed';end if;
 -- Test all three submissions with the current legal and identity gates.
 declare
  cmd jsonb; first_result jsonb; second_result jsonb; request_id uuid:=gen_random_uuid();
  candidate uuid; linked_task uuid; day date:=(now() at time zone 'Europe/Amsterdam')::date;
 begin
  cmd:=jsonb_build_object('actie','interesse','id',p,'revision',3);
  first_result:=bito_portal_private.runtime_v1_action(issuer,sub,mail,cmd);
  second_result:=bito_portal_private.runtime_v1_action(issuer,sub,mail,cmd);
  if first_result->>'bewijs' is null or first_result->>'bewijs' is distinct from second_result->>'bewijs' then raise exception 'Interest replay mismatch';end if;
  select id into strict candidate from public.object_pipeline where object_id=obj and relatie_id=party;
  cmd:=jsonb_build_object('actie','bezichtiging','id',p,'revision',3,'voorkeur','Synthetic preference','momenten',jsonb_build_array(jsonb_build_object('datum',to_char(day+2,'YYYY-MM-DD'),'tijd','10:00')));
  first_result:=bito_portal_private.runtime_v1_action(issuer,sub,mail,cmd);
  if first_result->>'bewijs' is null then raise exception 'Viewing receipt missing';end if;
  cmd:=jsonb_build_object('actie','bod','id',p,'revision',3,'requestId',request_id,'bevestigd',true,'bod',jsonb_build_object('bedrag',500000,'karakter','indicatief','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char(day+10,'YYYY-MM-DD'),'levering',null,'voorwaarden','Synthetic conditions'));
  first_result:=bito_portal_private.runtime_v1_action(issuer,sub,mail,cmd);
  second_result:=bito_portal_private.runtime_v1_action(issuer,sub,mail,cmd);
  if first_result->>'bewijs' is null or first_result->>'bewijs' is distinct from second_result->>'bewijs' then raise exception 'Bid replay mismatch';end if;
  begin
   perform bito_portal_private.runtime_v1_action(issuer,sub,mail,jsonb_set(cmd,'{bod,bedrag}','500001'));
   raise exception 'unexpected_success';
  exception when raise_exception then if sqlerrm<>'bid_request_conflict' then raise;end if;end;
  if (select count(*) from public.biedingen where object_pipeline_id=candidate)<>1 or (select count(*) from bito_portal_private.interest_events where candidate_id=candidate)<>3 then raise exception 'Duplicate or missing commercial records';end if;
  if not exists(select 1 from public.biedingen where object_pipeline_id=candidate and pg_typeof(offer_type)='public.biedingtype'::regtype and pg_typeof(financieringsvoorbehoud)='public.voorbehoud_status'::regtype and pg_typeof(bedrag)='bigint'::regtype and offer_type::text=case when bod_karakter='indicatief' then 'indicatief' else 'schriftelijk' end and richting='van_koper' and status='ontvangen') then raise exception 'Native CRM bid type or mapping mismatch';end if;
  select t.id into strict linked_task from public.taken t where t.source_id=candidate and t.source_kind='object_pipeline';
  if (select count(*) from bito_portal_private.interest_followups where task_id=linked_task and event_id in (select id from bito_portal_private.interest_events where candidate_id=candidate))<>3 then raise exception 'Missing linked follow-up';end if;
  if jsonb_array_length(bito_portal_private.runtime_v1_action(issuer,sub,mail,jsonb_build_object('actie','activiteiten','cursor',null,'type',null))->'items')<>3 then raise exception 'Activity receipt mismatch';end if;
 end;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,3,convert_to('%PDF-synthetic-fresh','UTF8'));
 if not exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,3)) or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,2)) or exists(select 1 from bito_portal_private.runtime_v1_media(issuer,sub,mail,p,3,gen_random_uuid())) then raise exception 'Fresh artifact version or scope gate failed';end if;
 -- Rehearse deletion boundaries, without deleting evidence or adopting a
 -- retention policy. Actual CRM physical deletion semantics require review.
 declare
  deletion_object uuid:=gen_random_uuid(); deletion_publication uuid;
  evidence_before bigint; evidence_after bigint;
 begin
  select count(*) into evidence_before from bito_portal_private.terms_evidence where account_id=a;
  update public.objecten set soft_deleted_at=now() where id=obj;
  if bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,3)) then raise exception 'Soft-deleted object retained external access';end if;
  update public.objecten set soft_deleted_at=null where id=obj;
  update public.relaties set soft_deleted_at=now() where id=party;
  if bito_portal_private.runtime_live_access(issuer,sub,mail) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null then raise exception 'Soft-deleted relation retained external access';end if;
  update public.relaties set soft_deleted_at=null where id=party;
  select count(*) into evidence_after from bito_portal_private.terms_evidence where account_id=a;
  if evidence_before=0 or evidence_after<>evidence_before then raise exception 'Soft-delete removed historical terms evidence';end if;
  -- New disposable source with no other CRM references: the private
  -- publication FK alone must reject physical removal. No real data involved.
  insert into public.objecten(id,label,status,is_archived) values(deletion_object,'Synthetic deletion fixture','beschikbaar',false);
  insert into bito_portal_private.publications(object_id) values(deletion_object) returning id into deletion_publication;
  begin
   delete from public.objecten where id=deletion_object;
   raise exception 'unexpected_success';
  exception when foreign_key_violation then null;end;
  if not exists(select 1 from bito_portal_private.publications where id=deletion_publication) then raise exception 'Physical deletion removed publication history';end if;
  -- Clean only the newly created, never-released test record and source.
  delete from bito_portal_private.publications where id=deletion_publication;
  delete from public.objecten where id=deletion_object;
 end;
 update public.relaties set bedrijfsnaam='Changed synthetic BV' where id=party;
 if bito_portal_private.runtime_live_access(issuer,sub,mail) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null or exists(select 1 from bito_portal_private.runtime_v1_brochure(issuer,sub,mail,p,3)) then raise exception 'Changed legal source retained V1 access';end if;
 update public.relaties set bedrijfsnaam='Synthetic BV' where id=party;
 insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason) values(party,contact,3,true,actor,'Synthetic block');
 if bito_portal_private.runtime_live_access(issuer,sub,mail) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null then raise exception 'Blocked contact retained access';end if;
 update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
 if exists(select 1 from pg_proc f where f.pronamespace='bito_portal_private'::regnamespace and (f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') or has_function_privilege('service_role',f.oid,'EXECUTE'))) then raise exception 'Unexpected elevated or browser function grant';end if;
end $fresh_runtime$;
select 'PASS: fresh account source, terms acceptance, locked and visible offers, fee gate, artifact scope and revocation' as result;
\ir assert-fresh-followup-rights.sql
\ir assert-fresh-action-rights.sql
\ir assert-fresh-read-terms-rights.sql
\ir assert-fresh-brochure-rights.sql
\ir assert-fresh-publication-rights.sql
\ir assert-fresh-support-rights.sql
\ir assert-fresh-history-rights.sql
\ir assert-fresh-account-rights.sql
-- Existing notification foundation is installed by assert-fresh-account-rights.
-- Rehearse native task triggers after that foundation; metadata-only source,
-- 2026-12-03. No dispatch worker, subscription or real recipient.
alter table public.notification_preferences add column task_default_reminder_minutes integer default 60;
alter table public.taken add column reminder_policy text not null default 'none',
 add column reminder_offset_minutes integer,add column reminder_version bigint not null default 1,
 add column planning_bucket text not null default 'open',add column plan_datum date,
 add column plan_tijd time,add column plan_reminder_mode text not null default 'at_time';
alter table public.taken add check(reminder_policy in ('default','none','custom')),
 add check(reminder_offset_minutes is null or reminder_offset_minutes between 0 and 10080),
 add check((reminder_policy='custom' and reminder_offset_minutes is not null) or (reminder_policy in ('default','none') and reminder_offset_minutes is null)),
 add check(planning_bucket in ('open','inbox','later')),
 add check(plan_reminder_mode in ('none','at_time','on_day','day_before','offset_5','offset_10','offset_15','offset_30','offset_60','offset_120','offset_1440','offset_2880','offset_10080'));
CREATE OR REPLACE FUNCTION public.bump_task_reminder_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if old.deadline is distinct from new.deadline
     or old.deadline_tijd is distinct from new.deadline_tijd
     or old.reminder_policy is distinct from new.reminder_policy
     or old.reminder_offset_minutes is distinct from new.reminder_offset_minutes
     or old.prioriteit is distinct from new.prioriteit
     or old.status is distinct from new.status
     or old.soft_deleted_at is distinct from new.soft_deleted_at
     or old.owner_user_id is distinct from new.owner_user_id
     or old.plan_datum is distinct from new.plan_datum
     or old.plan_tijd is distinct from new.plan_tijd
     or old.plan_reminder_mode is distinct from new.plan_reminder_mode then
    new.reminder_version := old.reminder_version + 1;
  end if;
  return new;
end;
$function$;
revoke all on function public.bump_task_reminder_version() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ensure_task_notification_preferences()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.owner_user_id is not null then
    insert into public.notification_preferences (user_id)
    values (new.owner_user_id)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$function$;
revoke all on function public.ensure_task_notification_preferences() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.initialize_source_task_reminder_policy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.source_kind is not null
     and new.reminder_policy = 'none'
     and new.reminder_offset_minutes is null then
    new.reminder_policy := 'default';
  end if;
  return new;
end;
$function$;
revoke all on function public.initialize_source_task_reminder_policy() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.set_taak_owner_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.owner_user_id is null and auth.uid() is not null then
    new.owner_user_id := auth.uid();
  end if;
  return new;
end;
$function$;
revoke all on function public.set_taak_owner_user() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.sync_task_plan_reminder_event(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.taken%rowtype;
  v_timezone text := 'Europe/Amsterdam';
  v_plan_at timestamptz;
  v_occurrence_key text;
  v_mode text;
  v_offset_minutes integer;
begin
  select * into t
  from public.taken
  where id = p_task_id;

  if not found then
    return;
  end if;

  select coalesce(p.timezone, 'Europe/Amsterdam')
    into v_timezone
    from public.notification_preferences p
   where p.user_id = t.owner_user_id;

  v_timezone := coalesce(v_timezone, 'Europe/Amsterdam');
  v_mode := coalesce(t.plan_reminder_mode, 'at_time');

  if t.owner_user_id is null
     or t.soft_deleted_at is not null
     or t.status in ('afgerond', 'geannuleerd')
     or t.plan_datum is null
     or v_mode = 'none'
     or (v_mode = 'at_time' and t.plan_tijd is null)
     or (v_mode like 'offset_%' and t.plan_tijd is null
         and substring(v_mode from 8)::integer < 1440) then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()),
           updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_plan_reminder'
       and resolved_at is null;
    return;
  end if;

  if v_mode like 'offset_%' then
    v_offset_minutes := substring(v_mode from 8)::integer;
    if v_offset_minutes >= 1440 then
      -- Kalenderdagen, niet UTC-uren, zodat 09:00 lokale tijd bij zomertijd
      -- ook echt 09:00 blijft. Zonder werktijd gebruiken we 09:00.
      v_plan_at := ((t.plan_datum - (v_offset_minutes / 1440)) +
                    coalesce(t.plan_tijd, time '09:00')) at time zone v_timezone;
    else
      -- Minuten/uren tellen vanaf het exact gekozen werkmoment.
      v_plan_at := ((t.plan_datum + t.plan_tijd) at time zone v_timezone)
                   - make_interval(mins => v_offset_minutes);
    end if;
  else
    v_plan_at := case v_mode
      when 'on_day' then (t.plan_datum + time '09:00') at time zone v_timezone
      when 'day_before' then ((t.plan_datum - 1) + time '09:00') at time zone v_timezone
      else (t.plan_datum + t.plan_tijd) at time zone v_timezone
    end;
  end if;

  if v_plan_at <= now() then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()),
           updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_plan_reminder'
       and resolved_at is null;
    return;
  end if;

  v_occurrence_key := 'task_plan_reminder:' || t.id::text || ':v' || t.reminder_version::text;

  update public.notification_events
     set resolved_at = coalesce(resolved_at, now()),
         updated_at = now()
   where source_type = 'taak'
     and source_id = t.id::text
     and event_type = 'task_plan_reminder'
     and occurrence_key <> v_occurrence_key
     and resolved_at is null;

  insert into public.notification_events (
    user_id,
    event_type,
    source_type,
    source_id,
    occurrence_key,
    title,
    body,
    priority,
    href,
    scheduled_at,
    metadata
  ) values (
    t.owner_user_id,
    'task_plan_reminder',
    'taak',
    t.id::text,
    v_occurrence_key,
    'Tijd voor je taak',
    t.titel,
    case when t.prioriteit in ('hoog', 'urgent') then 'hoog' else 'normaal' end,
    '/taken/' || t.id::text,
    v_plan_at,
    jsonb_build_object(
      'kind', 'work_plan',
      'plan_datum', t.plan_datum,
      'plan_tijd', t.plan_tijd,
      'reminder_mode', v_mode,
      'plan_at', v_plan_at,
      'timezone', v_timezone
    )
  )
  on conflict (user_id, occurrence_key) do update
    set title = excluded.title,
        body = excluded.body,
        priority = excluded.priority,
        href = excluded.href,
        scheduled_at = excluded.scheduled_at,
        metadata = excluded.metadata,
        updated_at = now()
  where public.notification_events.resolved_at is null
    and public.notification_events.dismissed_at is null;
end;
$function$;
revoke all on function public.sync_task_plan_reminder_event(uuid) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.sync_task_reminder_event(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.taken%rowtype;
  v_timezone text := 'Europe/Amsterdam';
  v_default_minutes integer := 60;
  v_offset integer;
  v_deadline_at timestamptz;
  v_scheduled_at timestamptz;
  v_occurrence_key text;
begin
  select * into t from public.taken where id = p_task_id;
  if not found then return; end if;

  select coalesce(p.timezone, 'Europe/Amsterdam'), p.task_default_reminder_minutes
    into v_timezone, v_default_minutes
    from public.notification_preferences p
   where p.user_id = t.owner_user_id;

  v_timezone := coalesce(v_timezone, 'Europe/Amsterdam');

  if t.reminder_policy = 'custom' then
    v_offset := t.reminder_offset_minutes;
  elsif t.reminder_policy = 'default' then
    v_offset := v_default_minutes;
  else
    v_offset := null;
  end if;

  if t.owner_user_id is null
     or t.soft_deleted_at is not null
     or t.status in ('afgerond', 'geannuleerd')
     or t.deadline is null
     or t.deadline_tijd is null
     or v_offset is null then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()), updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_reminder'
       and resolved_at is null;
    return;
  end if;

  v_deadline_at := (t.deadline + t.deadline_tijd) at time zone v_timezone;

  if v_deadline_at <= now() then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()), updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_reminder'
       and resolved_at is null;
    return;
  end if;

  v_scheduled_at := greatest(v_deadline_at - make_interval(mins => v_offset), now());
  v_occurrence_key := 'task_reminder:' || t.id::text || ':v' || t.reminder_version::text;

  update public.notification_events
     set resolved_at = coalesce(resolved_at, now()), updated_at = now()
   where source_type = 'taak'
     and source_id = t.id::text
     and event_type = 'task_reminder'
     and occurrence_key <> v_occurrence_key
     and resolved_at is null;

  insert into public.notification_events (
    user_id, event_type, source_type, source_id, occurrence_key,
    title, body, priority, href, scheduled_at, metadata
  ) values (
    t.owner_user_id,
    'task_reminder',
    'taak',
    t.id::text,
    v_occurrence_key,
    'Taakherinnering',
    t.titel || ' · deadline ' || to_char(v_deadline_at at time zone v_timezone, 'DD-MM-YYYY HH24:MI'),
    case when t.prioriteit in ('hoog', 'urgent') then 'hoog' else 'normaal' end,
    '/taken/' || t.id::text,
    v_scheduled_at,
    jsonb_build_object(
      'deadline', t.deadline,
      'deadline_tijd', t.deadline_tijd,
      'reminder_policy', t.reminder_policy,
      'reminder_offset_minutes', v_offset,
      'deadline_at', v_deadline_at,
      'timezone', v_timezone
    )
  )
  on conflict (user_id, occurrence_key) do update
    set title = excluded.title,
        body = excluded.body,
        priority = excluded.priority,
        href = excluded.href,
        scheduled_at = excluded.scheduled_at,
        metadata = excluded.metadata,
        updated_at = now()
  where public.notification_events.resolved_at is null
    and public.notification_events.dismissed_at is null;
end;
$function$;
revoke all on function public.sync_task_reminder_event(uuid) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.trigger_sync_task_reminder_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.sync_task_reminder_event(new.id);
  perform public.sync_task_plan_reminder_event(new.id);
  return new;
end;
$function$;
revoke all on function public.trigger_sync_task_reminder_event() from public,anon,authenticated,service_role;
CREATE TRIGGER trg_bump_task_reminder_version BEFORE UPDATE ON public.taken FOR EACH ROW EXECUTE FUNCTION bump_task_reminder_version();
CREATE TRIGGER trg_initialize_source_task_reminder_policy BEFORE INSERT ON public.taken FOR EACH ROW EXECUTE FUNCTION initialize_source_task_reminder_policy();
CREATE TRIGGER trg_set_taak_owner_user BEFORE INSERT ON public.taken FOR EACH ROW EXECUTE FUNCTION set_taak_owner_user();
CREATE TRIGGER trg_sync_task_reminder_event AFTER INSERT OR UPDATE OF deadline, deadline_tijd, reminder_policy, reminder_offset_minutes, status, soft_deleted_at, owner_user_id, titel, prioriteit, plan_datum, plan_tijd, plan_reminder_mode ON public.taken FOR EACH ROW EXECUTE FUNCTION trigger_sync_task_reminder_event();
CREATE TRIGGER trg_zz_ensure_task_notification_preferences BEFORE INSERT OR UPDATE OF owner_user_id ON public.taken FOR EACH ROW EXECUTE FUNCTION ensure_task_notification_preferences();

\ir assert-fresh-legal-admin-rights.sql
\ir assert-fresh-mandate-rights.sql
\ir assert-fresh-media-rights.sql
\ir assert-fresh-workspace-rights.sql
\ir assert-fresh-closed-transport.sql
-- Verify that the existing CRM audit and next-action consumer continue to work
-- with the restricted Connect path. No real data; additional CRM task lifecycle
-- checks use a savepoint so the physical runtime fixture remains unchanged.
do $audit_coexist$
begin
 if not exists(select 1 from bito_portal_private.bid_receipts) then raise exception 'Missing bid receipt fixture';end if;
 if exists(select 1 from bito_portal_private.bid_receipts r where
  (select count(*) from public.bieding_audit_events a where a.bieding_id=r.bid_id and a.operation='INSERT')<>1
  or not exists(select 1 from public.bieding_audit_events a where a.bieding_id=r.bid_id and a.operation='INSERT' and a.object_id=(select p.object_id from bito_portal_private.publications p where p.id=r.publication_id) and a.relatie_id=r.relation_id and a.new_snapshot->>'bedrag'=r.submitted_payload->>'bedrag')
 ) then raise exception 'CRM bid audit not atomic or duplicated';end if;
 if has_table_privilege('portal_ci_fresh_ingress','public.bieding_audit_events','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('portal_ci_fresh_action_executor','public.bieding_audit_events','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Connect acquired direct bid audit privileges';end if;
 if has_table_privilege('anon','public.bieding_audit_events','SELECT') or has_table_privilege('authenticated','public.bieding_audit_events','INSERT,UPDATE,DELETE') then raise exception 'Bid audit ACL regression';end if;
end $audit_coexist$;
savepoint crm_task_consumer;
do $task_coexist$
declare
 o uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); c uuid; t uuid;
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
begin
 perform set_config('request.jwt.claim.sub',actor::text,true);
 insert into public.objecten(id,label,status,is_archived) values(o,'Synthetic CRM consumer','beschikbaar',false);
 insert into public.relaties(id,label,bedrijfsnaam) values(r,'Synthetic CRM party','Synthetic CRM party');
 insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau,volgende_actie,volgende_actie_omschrijving,volgende_actie_datum)
 values(o,r,'match_gevonden','lauw','bellen','Synthetic call',current_date+1) returning id into c;
 select id into strict t from public.taken where source_id=c and source_kind='object_pipeline' and source_slot='volgende_actie' and owner_user_id=actor and status='open';
 update public.object_pipeline set pipeline_fase='interesse_ontvangen',volgende_actie_datum=current_date+2 where id=c;
 if (select count(*) from public.taken where source_id=c)<>1 or not exists(select 1 from public.taken where id=t and deadline=current_date+2 and status='open') then raise exception 'Existing CRM task sync duplicated or lost the task';end if;
 update public.object_pipeline set pipeline_fase='afgevallen' where id=c;
 if not exists(select 1 from public.taken where id=t and status='geannuleerd') then raise exception 'Existing CRM task cancellation failed';end if;
end $task_coexist$;
rollback to savepoint crm_task_consumer;
release savepoint crm_task_consumer;
select 'PASS: existing CRM bid audit trigger, restricted audit ACL and next-action task update/cancellation' as result;
-- Mandate tasks were inserted under the actual task triggers. No deadline
-- time is chosen by Connect, so no timed reminder may be fabricated.
do $reminder_native$
begin
 if not exists(select 1 from public.taken where source_kind='connect_mandaat') then raise exception 'Missing mandate task fixture';end if;
 if exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and (t.reminder_policy<>'default' or not exists(select 1 from public.notification_preferences p where p.user_id=t.owner_user_id))) then raise exception 'Existing task reminder defaults/preferences not applied';end if;
 if exists(select 1 from public.notification_events e join public.taken t on e.source_id=t.id::text where e.source_type='taak' and t.source_kind='connect_mandaat' and e.resolved_at is null) then raise exception 'Unexpected timed mandate reminder';end if;
 if exists(select 1 from public.notification_deliveries) then raise exception 'Unexpected notification dispatch';end if;
 if has_function_privilege('portal_ci_fresh_ingress','public.sync_task_reminder_event(uuid)','EXECUTE') or has_function_privilege('portal_ci_fresh_mandate_task_executor','public.sync_task_reminder_event(uuid)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_mandate_task_executor','public.notification_events','INSERT,UPDATE') then raise exception 'Direct notification privilege leaked';end if;
end $reminder_native$;
savepoint crm_reminder_consumer;
do $reminder_lifecycle$
declare
 t uuid; actor constant uuid:='00000000-0000-4000-8000-000000000001';
 future date:=(now() at time zone 'Europe/Amsterdam')::date+5;
begin
 select id into strict t from public.taken where source_kind='connect_mandaat' order by id limit 1;
 update public.taken set owner_user_id=actor,status='open',deadline=future,deadline_tijd='14:00',plan_datum=future,plan_tijd='10:00',reminder_policy='default',reminder_offset_minutes=null where id=t;
 if (select count(*) from public.notification_events where user_id=actor and source_type='taak' and source_id=t::text and resolved_at is null and event_type in ('task_reminder','task_plan_reminder'))<>2 then raise exception 'Existing reminder scheduling failed';end if;
 update public.taken set deadline_tijd='15:00' where id=t;
 if (select count(*) from public.notification_events where user_id=actor and source_type='taak' and source_id=t::text and resolved_at is null and event_type in ('task_reminder','task_plan_reminder'))<>2 then raise exception 'Reminder revision produced duplicates';end if;
 update public.taken set status='afgerond' where id=t;
 if exists(select 1 from public.notification_events where source_type='taak' and source_id=t::text and resolved_at is null) then raise exception 'Completed task retained notification';end if;
 if exists(select 1 from public.notification_deliveries) then raise exception 'Unexpected notification delivery';end if;
end $reminder_lifecycle$;
rollback to savepoint crm_reminder_consumer;
release savepoint crm_reminder_consumer;
select 'PASS: existing native task defaults, notification preferences, reminder revision and resolution; no dispatch' as result;
-- CRM security regression (review candidate only, never active migration).
-- Existing function from metadata-only catalog. Verified caller on main:
-- supabase/functions/notification-engine-tick/index.ts uses service_role.
-- Retain exact implementation and worker signature. The ONLY proposed
-- production change is the ACL below; separately approve all consumers.
CREATE OR REPLACE FUNCTION public.refresh_task_notification_events(p_user_id uuid)
 RETURNS TABLE(created_count integer, resolved_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_today date := (now() at time zone 'Europe/Amsterdam')::date;
  v_created integer := 0;
  v_resolved integer := 0;
begin
  if p_user_id is null then
    return query select 0, 0;
    return;
  end if;

  insert into public.notification_events (
    user_id, event_type, source_type, source_id, occurrence_key,
    title, body, priority, href, metadata
  )
  select
    t.owner_user_id,
    'task_due_today',
    'taak',
    t.id::text,
    'task_due_today:' || t.id::text || ':' || v_today::text || ':all-day',
    'Taak verloopt vandaag',
    t.titel,
    'hoog',
    '/taken/' || t.id::text,
    jsonb_build_object('deadline', t.deadline, 'prioriteit', t.prioriteit)
  from public.taken t
  where t.owner_user_id = p_user_id
    and t.soft_deleted_at is null
    and t.status not in ('afgerond', 'geannuleerd')
    and t.deadline = v_today
    and t.deadline_tijd is null
  on conflict (user_id, occurrence_key) do nothing;
  get diagnostics v_created = row_count;

  insert into public.notification_events (
    user_id, event_type, source_type, source_id, occurrence_key,
    title, body, priority, href, metadata
  )
  select
    t.owner_user_id,
    'task_overdue',
    'taak',
    t.id::text,
    'task_overdue:' || t.id::text || ':' || t.deadline::text || ':' || coalesce(left(t.deadline_tijd::text, 5), 'eod'),
    'Taak verlopen',
    t.titel,
    'kritiek',
    '/taken/' || t.id::text,
    jsonb_build_object('deadline', t.deadline, 'deadline_tijd', t.deadline_tijd, 'prioriteit', t.prioriteit)
  from public.taken t
  where t.owner_user_id = p_user_id
    and t.soft_deleted_at is null
    and t.status not in ('afgerond', 'geannuleerd')
    and t.deadline is not null
    and t.deadline < v_today
  on conflict (user_id, occurrence_key) do nothing;
  get diagnostics v_resolved = row_count;
  v_created := v_created + v_resolved;
  v_resolved := 0;

  insert into public.notification_events (
    user_id, event_type, source_type, source_id, occurrence_key,
    title, body, priority, href, scheduled_at, metadata
  )
  select
    t.owner_user_id,
    'high_priority_task',
    'taak',
    t.id::text,
    'high_priority_task:' || t.id::text || ':v' || t.reminder_version::text,
    case when t.prioriteit = 'urgent' then 'Urgente taak' else 'Hoge prioriteitstaak' end,
    t.titel,
    'hoog',
    '/taken/' || t.id::text,
    x.attention_at,
    jsonb_build_object(
      'deadline', t.deadline,
      'deadline_tijd', t.deadline_tijd,
      'prioriteit', t.prioriteit,
      'attention_offset_minutes', x.attention_minutes,
      'deadline_at', x.deadline_at,
      'timezone', coalesce(p.timezone, 'Europe/Amsterdam')
    )
  from public.taken t
  left join public.notification_preferences p on p.user_id = t.owner_user_id
  cross join lateral (
    select
      case when t.prioriteit = 'urgent' then 60 else 30 end as attention_minutes,
      (t.deadline + t.deadline_tijd) at time zone coalesce(p.timezone, 'Europe/Amsterdam') as deadline_at
  ) d
  cross join lateral (
    select
      d.attention_minutes,
      d.deadline_at,
      d.deadline_at - make_interval(mins => d.attention_minutes) as attention_at
  ) x
  where t.owner_user_id = p_user_id
    and t.soft_deleted_at is null
    and t.status not in ('afgerond', 'geannuleerd')
    and t.prioriteit in ('hoog', 'urgent')
    and t.deadline is not null
    and t.deadline_tijd is not null
    and t.reminder_policy <> 'none'
    and x.deadline_at > now()
    and x.attention_at > now()
    and not exists (
      select 1
      from public.notification_events r
      where r.user_id = t.owner_user_id
        and r.source_type = 'taak'
        and r.source_id = t.id::text
        and r.event_type = 'task_reminder'
        and r.resolved_at is null
        and r.dismissed_at is null
        and r.scheduled_at = x.attention_at
    )
  on conflict (user_id, occurrence_key) do update
    set title = excluded.title,
        body = excluded.body,
        priority = excluded.priority,
        href = excluded.href,
        scheduled_at = excluded.scheduled_at,
        metadata = excluded.metadata,
        updated_at = now()
  where public.notification_events.resolved_at is null
    and public.notification_events.dismissed_at is null;
  get diagnostics v_resolved = row_count;
  v_created := v_created + v_resolved;
  v_resolved := 0;

  update public.notification_events e
     set resolved_at = now(), updated_at = now()
   where e.user_id = p_user_id
     and e.source_type = 'taak'
     and e.resolved_at is null
     and e.event_type in ('task_due_today', 'task_overdue', 'high_priority_task')
     and (
       not exists (
         select 1 from public.taken t
          where t.id::text = e.source_id
            and t.owner_user_id = p_user_id
            and t.soft_deleted_at is null
            and t.status not in ('afgerond', 'geannuleerd')
       )
       or (e.event_type = 'task_due_today' and not exists (
         select 1 from public.taken t
          where t.id::text = e.source_id and t.owner_user_id = p_user_id
            and t.soft_deleted_at is null and t.status not in ('afgerond', 'geannuleerd')
            and t.deadline = v_today and t.deadline_tijd is null
       ))
       or (e.event_type = 'task_overdue' and not exists (
         select 1 from public.taken t
          where t.id::text = e.source_id and t.owner_user_id = p_user_id
            and t.soft_deleted_at is null and t.status not in ('afgerond', 'geannuleerd')
            and t.deadline is not null and t.deadline < v_today
       ))
       or (e.event_type = 'high_priority_task' and not exists (
         select 1
         from public.taken t
         left join public.notification_preferences p on p.user_id = t.owner_user_id
         cross join lateral (
           select
             case when t.prioriteit = 'urgent' then 60 else 30 end as attention_minutes,
             (t.deadline + t.deadline_tijd) at time zone coalesce(p.timezone, 'Europe/Amsterdam') as deadline_at
         ) d
         cross join lateral (
           select d.deadline_at - make_interval(mins => d.attention_minutes) as attention_at
         ) x
         where t.id::text = e.source_id
           and t.owner_user_id = p_user_id
           and t.soft_deleted_at is null
           and t.status not in ('afgerond', 'geannuleerd')
           and t.prioriteit in ('hoog', 'urgent')
           and t.deadline is not null
           and t.deadline_tijd is not null
           and t.reminder_policy <> 'none'
           and d.deadline_at > now()
           and e.occurrence_key = 'high_priority_task:' || t.id::text || ':v' || t.reminder_version::text
           and not exists (
             select 1
             from public.notification_events r
             where r.user_id = t.owner_user_id
               and r.source_type = 'taak'
               and r.source_id = t.id::text
               and r.event_type = 'task_reminder'
               and r.resolved_at is null
               and r.dismissed_at is null
               and r.scheduled_at = x.attention_at
           )
       ))
     );
  get diagnostics v_resolved = row_count;

  return query select v_created, v_resolved;
end;
$function$;
revoke all on function public.refresh_task_notification_events(uuid) from public,anon,authenticated;
grant execute on function public.refresh_task_notification_events(uuid) to service_role;
do $refresh_acl$
begin
 if has_function_privilege('anon','public.refresh_task_notification_events(uuid)','EXECUTE') or has_function_privilege('authenticated','public.refresh_task_notification_events(uuid)','EXECUTE') or has_function_privilege('portal_ci_fresh_ingress','public.refresh_task_notification_events(uuid)','EXECUTE') or has_function_privilege('portal_ci_fresh_mandate_task_executor','public.refresh_task_notification_events(uuid)','EXECUTE') or not has_function_privilege('service_role','public.refresh_task_notification_events(uuid)','EXECUTE') then raise exception 'Refresh RPC privilege boundary failed';end if;
end $refresh_acl$;
savepoint crm_refresh_consumer;
do $refresh_fixture$
declare
 a constant uuid:='00000000-0000-4000-8000-000000000001';
 b constant uuid:='00000000-0000-4000-8000-000000000002';
 x uuid; y uuid;
begin
 insert into public.taken(owner_user_id,titel,prioriteit,status,deadline,reminder_policy)
 values(a,'Synthetic refresh A','normaal','open',(now() at time zone 'Europe/Amsterdam')::date,'none') returning id into x;
 insert into public.taken(owner_user_id,titel,prioriteit,status,deadline,reminder_policy)
 values(b,'Synthetic refresh B','normaal','open',(now() at time zone 'Europe/Amsterdam')::date,'none') returning id into y;
 perform set_config('bito.refresh_task_a',x::text,true);
 perform set_config('bito.refresh_task_b',y::text,true);
end $refresh_fixture$;
set local role authenticated;
do $refresh_browser$
declare
 a constant uuid:='00000000-0000-4000-8000-000000000001';
 b constant uuid:='00000000-0000-4000-8000-000000000002';
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin
  perform public.refresh_task_notification_events(b);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform public.refresh_task_notification_events(a);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
end $refresh_browser$;
reset role;
set local role anon;
do $refresh_anon$
begin
 begin
  perform public.refresh_task_notification_events('00000000-0000-4000-8000-000000000001');
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
end $refresh_anon$;
reset role;
do $refresh_no_effect$
begin
 if exists(select 1 from public.notification_events where source_type='taak' and source_id in(current_setting('bito.refresh_task_a'),current_setting('bito.refresh_task_b'))) then raise exception 'Denied browser call had side effects';end if;
end $refresh_no_effect$;
set local role service_role;
select * from public.refresh_task_notification_events('00000000-0000-4000-8000-000000000001');
select * from public.refresh_task_notification_events('00000000-0000-4000-8000-000000000001');
reset role;
do $refresh_scope$
begin
 if (select count(*) from public.notification_events where source_type='taak' and source_id=current_setting('bito.refresh_task_a') and event_type='task_due_today' and resolved_at is null)<>1 or exists(select 1 from public.notification_events where source_type='taak' and source_id=current_setting('bito.refresh_task_b')) then raise exception 'Service refresh scope or idempotency failed';end if;
end $refresh_scope$;
set local role service_role;
select * from public.refresh_task_notification_events('00000000-0000-4000-8000-000000000002');
reset role;
update public.taken set status='afgerond' where id=current_setting('bito.refresh_task_a')::uuid;
set local role service_role;
select * from public.refresh_task_notification_events('00000000-0000-4000-8000-000000000001');
reset role;
do $refresh_resolution$
begin
 if not exists(select 1 from public.notification_events where source_type='taak' and source_id=current_setting('bito.refresh_task_a') and event_type='task_due_today' and resolved_at is not null) or (select count(*) from public.notification_events where source_type='taak' and source_id=current_setting('bito.refresh_task_b') and event_type='task_due_today' and resolved_at is null)<>1 then raise exception 'Service refresh resolution or independent scope failed';end if;
 if exists(select 1 from public.notification_deliveries) then raise exception 'Unexpected notification dispatch';end if;
end $refresh_resolution$;
rollback to savepoint crm_refresh_consumer;
release savepoint crm_refresh_consumer;
select 'PASS: existing notification refresh service-only ACL, browser denial, scoped deduplicated events and resolution; no dispatch' as result;

-- CRM number generators: preserve existing browser and DEFAULT consumers.
-- Review-only candidate based on the 2026-12-03 metadata catalog. The entire
-- additional fixture rolls back; no real sequence is accessed or advanced.
savepoint crm_number_consumer;
alter table public.objecten add column intern_referentienummer text,add column crm_objectnummer text;
create sequence public.crm_objectnummer_seq;
-- Under SECURITY DEFINER current_user is the function owner, NOT the
-- invoker. Resolve the real SQL role (SET ROLE or session role), not an
-- untrusted role claim. Internal authenticated requests must also pass the
-- existing CRM actor predicate. Only the already trusted service/owner
-- entrypoints may operate without a user JWT.
create function public.generate_refnummer()
returns text language plpgsql security definer set search_path to 'public','pg_temp' as $ref_candidate$
declare
  jaar text;
  volgnr int;
  invoker text:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
begin
  if invoker not in ('postgres','service_role') and
    (invoker<>'authenticated' or not public.is_intern_gebruiker(auth.uid())) then
    raise exception 'internal_actor_required' using errcode='42501';
  end if;
  -- Keep the historical fallback but do not swallow an authorization error.
  begin
    jaar:=to_char(now(),'YYYY');
    select coalesce(max(cast(nullif(regexp_replace(intern_referentienummer,'^BITO-\d{4}-',''),'') as int)),0)+1 into volgnr
      from public.objecten where intern_referentienummer~('^BITO-'||jaar||'-\d+$');
    return 'BITO-'||jaar||'-'||lpad(volgnr::text,3,'0');
  exception when others then
    return 'BITO-'||to_char(now(),'YYYY-MMDDHH24MI');
  end;
end $ref_candidate$;
create function public.next_crm_objectnummer()
returns text language plpgsql security definer set search_path to 'public','pg_temp' as $number_candidate$
declare
 invoker text:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
begin
 if invoker not in ('postgres','service_role') and
   (invoker<>'authenticated' or not public.is_intern_gebruiker(auth.uid())) then
   raise exception 'internal_actor_required' using errcode='42501';
 end if;
 return 'OBJ-'||lpad(nextval('public.crm_objectnummer_seq')::text,6,'0');
end $number_candidate$;
revoke all on function public.generate_refnummer(),public.next_crm_objectnummer() from public,anon,authenticated,service_role;
grant execute on function public.generate_refnummer(),public.next_crm_objectnummer() to authenticated,service_role;
alter table public.objecten alter column crm_objectnummer set default public.next_crm_objectnummer();
-- Match existing service access for the synthetic INSERT consumer only.
grant insert(id,label,status,is_archived,intern_referentienummer),select(crm_objectnummer) on public.objecten to service_role;
update public.objecten set intern_referentienummer='BITO-'||to_char(now(),'YYYY')||'-007'
where id='00000000-0000-4000-8000-000000000010';
set local role authenticated;
do $number_denied$
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
 begin
  perform public.generate_refnummer();raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform public.next_crm_objectnummer();raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.objecten(id,label,status,is_archived) values(gen_random_uuid(),'Denied object','beschikbaar',false);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.generate_refnummer();raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 begin
  perform public.next_crm_objectnummer();raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
end $number_denied$;
reset role;
do $number_no_effect$
begin
 if (select is_called from public.crm_objectnummer_seq) then raise exception 'Denied requests advanced sequence';end if;
 if exists(select 1 from public.objecten where label='Denied object') then raise exception 'Denied request created object';end if;
 if has_function_privilege('anon','public.generate_refnummer()','EXECUTE') or has_function_privilege('anon','public.next_crm_objectnummer()','EXECUTE') or has_function_privilege('portal_ci_fresh_ingress','public.next_crm_objectnummer()','EXECUTE') or has_sequence_privilege('authenticated','public.crm_objectnummer_seq','USAGE') then raise exception 'Number generator privileges too broad';end if;
end $number_no_effect$;
set local role authenticated;
do $number_internal$
declare n text;
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if public.generate_refnummer() is distinct from ('BITO-'||to_char(now(),'YYYY')||'-008') then raise exception 'Internal reference RPC regression';end if;
 insert into public.objecten(id,label,status,is_archived) values(gen_random_uuid(),'Synthetic employee object','beschikbaar',false) returning crm_objectnummer into n;
 if n is distinct from 'OBJ-000001' then raise exception 'Internal DEFAULT regression';end if;
end $number_internal$;
reset role;
set local role service_role;
do $number_service$
declare n text;
begin
 perform set_config('request.jwt.claim.sub','',true);
 if public.generate_refnummer() is distinct from ('BITO-'||to_char(now(),'YYYY')||'-008') then raise exception 'Service reference regression';end if;
 insert into public.objecten(id,label,status,is_archived) values(gen_random_uuid(),'Synthetic service object','beschikbaar',false) returning crm_objectnummer into n;
 if n is distinct from 'OBJ-000002' then raise exception 'Service DEFAULT regression';end if;
end $number_service$;
reset role;
do $number_owner$
begin
 if public.next_crm_objectnummer() is distinct from 'OBJ-000003' then raise exception 'Owner maintenance regression';end if;
end $number_owner$;
rollback to savepoint crm_number_consumer;
release savepoint crm_number_consumer;
select 'PASS: candidate CRM number authorization, denied sequence advance, existing internal RPC, column DEFAULT and service/owner behavior' as result;

-- CRM productiekern + bronimport review-only. Exact observed column types
-- and function bodies, no data, no operational trigger/constraint replica.
-- Synthetic shells and guard modifications are rolled back as one savepoint.
savepoint crm_commercial_authorization;
create table public.off_market_brieven (id uuid primary key default gen_random_uuid(), signaal_id uuid, eigenaar_naam text, eigenaar_bedrijfsnaam text, verzendadres text, objectadres text, objectomschrijving text, aanhef text, onderwerp text, brieftekst text, status text, verzonden_op timestamp with time zone, aangemaakt_door uuid, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone, archived_reason text, kanaal text, campagne_stap text, geadresseerde_key text, printdatum date, postdatum date, verzendstatus text, opvolgdatum date, gekoppelde_taak_id uuid, responsstatus text, responsdatum date, respons_kanaal text, respons_samenvatting text, vastgoedkans_id uuid, briefnummer text, selectie_id uuid, object_id uuid, relatie_id uuid, actieve_versie integer, vervanging_van_brief_id uuid, definitief_op timestamp with time zone, vergrendeld_op timestamp with time zone, annuleringsreden text, copy_variant_id uuid, copy_profiel text, copy_variant_key text, copy_variant_code text, copy_hypothese text, respons_richting text, geadresseerde_label text, adresseerwijze text);
alter table public.off_market_brieven enable row level security;
revoke all on table public.off_market_brieven from public,anon,authenticated;
create table public.off_market_brief_versies (id uuid primary key default gen_random_uuid(), brief_id uuid, versienummer integer, status text, inhoud_snapshot jsonb, geadresseerde_snapshot jsonb, template_id text, template_versie text, bestand_referentie text, aangemaakt_door uuid, created_at timestamp with time zone, vervallen_op timestamp with time zone, verzonden_op timestamp with time zone);
alter table public.off_market_brief_versies enable row level security;
revoke all on table public.off_market_brief_versies from public,anon,authenticated;
create table public.off_market_printbatches (id uuid primary key default gen_random_uuid(), batchnummer text, status text, documentversie integer, aanvulling_op_batch_id uuid, aangemaakt_door uuid, created_at timestamp with time zone, heropend_op timestamp with time zone, printdatum timestamp with time zone, verzenddatum timestamp with time zone, geannuleerd_op timestamp with time zone, annuleringsreden text, bron_type text);
alter table public.off_market_printbatches enable row level security;
revoke all on table public.off_market_printbatches from public,anon,authenticated;
create table public.off_market_printbatch_brieven (id uuid primary key default gen_random_uuid(), batch_id uuid, brief_id uuid, brief_versie_id uuid, toegevoegd_door uuid, created_at timestamp with time zone, verwijderd_op timestamp with time zone, afwijkingsstatus text, afwijkingsreden text);
alter table public.off_market_printbatch_brieven enable row level security;
revoke all on table public.off_market_printbatch_brieven from public,anon,authenticated;
create table public.off_market_productie_events (id uuid primary key default gen_random_uuid(), operation_key text, event_type text, signaal_id uuid, selectie_id uuid, brief_id uuid, brief_versie_id uuid, batch_id uuid, batchdocument_id uuid, actor_id uuid, event_at timestamp with time zone, metadata jsonb, vastgoedkans_id uuid, unique(operation_key));
alter table public.off_market_productie_events enable row level security;
revoke all on table public.off_market_productie_events from public,anon,authenticated;
create table public.off_market_productie_nummerreeksen (reeks_type text, reeks_sleutel text, laatste_nummer integer, updated_at timestamp with time zone, primary key(reeks_type,reeks_sleutel));
alter table public.off_market_productie_nummerreeksen enable row level security;
revoke all on table public.off_market_productie_nummerreeksen from public,anon,authenticated;
alter table public.vastgoedrekenen_bronpakketten add column code text, add column versie integer, add column naam text, add column status text, add column bron_type text, add column bron_naam text, add column bron_referentie text, add column bron_versie text, add column prijspeildatum date, add column geldig_vanaf date, add column vervaldatum date, add column valuta_code text, add column geografische_scope text, add column location_keys text[], add column meetgrondslag text, add column scope_inclusief text, add column scope_exclusief text, add column indexeringsmethode text, add column betrouwbaarheid text, add column toelichting text, add column system_managed boolean, add column goedgekeurd_door uuid, add column goedgekeurd_op timestamp with time zone, add column created_by uuid, add column created_at timestamp with time zone, add column updated_at timestamp with time zone;
alter table public.vastgoedrekenen_bronpakketten alter column id set default gen_random_uuid();
create table public.vastgoedrekenen_kengetallen (id uuid primary key default gen_random_uuid(), code text, naam text, categorie text, eenheid text, minimum_waarde numeric, basis_waarde numeric, maximum_waarde numeric, scenario_veld text, bron_type text, bron_naam text, bron_referentie text, bron_peildatum date, geldig_vanaf date, vervaldatum date, toepassingsgebied text[], regio text[], projectfase text[], risicoklasse text[], betrouwbaarheid text, toelichting text, actief boolean, versie integer, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone, asset_type_codes text[], strategy_codes text[], project_phase_codes text[], risk_class_codes text[], quality_level_codes text[], complexity_codes text[], location_type_codes text[], market_condition_codes text[], scenario_profile_codes text[], location_keys text[], unit_code text, vat_treatment_code text, classification_schema_version integer, conservative_band text, optimistic_band text, bronpakket_id uuid);
alter table public.vastgoedrekenen_kengetallen enable row level security;
revoke all on table public.vastgoedrekenen_kengetallen from public,anon,authenticated;
alter table public.vastgoedrekenen_bronimport_runs add column bronpakket_id uuid, add column bestand_naam text, add column bestand_type text, add column bestand_grootte bigint, add column bestand_sha256 text, add column werkblad text, add column kolom_mapping jsonb, add column validatie_samenvatting jsonb, add column rij_aantal integer, add column geimporteerd_aantal integer, add column created_by uuid, add column created_at timestamp with time zone;
alter table public.vastgoedrekenen_bronimport_runs alter column id set default gen_random_uuid();
create table public.vastgoedrekenen_taxonomie_opties (id uuid primary key default gen_random_uuid(), dimension_code text, option_code text, label text, parent_dimension_code text, parent_option_code text, description text, sort_order integer, active boolean, version integer, system_managed boolean, created_by uuid, created_at timestamp with time zone, updated_at timestamp with time zone);
alter table public.vastgoedrekenen_taxonomie_opties enable row level security;
revoke all on table public.vastgoedrekenen_taxonomie_opties from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.off_market_productiekern_assert_interne_actor(p_actor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'productiekern_auth_verplicht'; end if;
  if p_actor_id is null or p_actor_id is distinct from v_user_id then raise exception 'productiekern_actor_mismatch'; end if;
  if not public.is_intern_gebruiker(v_user_id) then raise exception 'productiekern_intern_gebruiker_verplicht'; end if;
end;
$function$;
revoke all on function public.off_market_productiekern_assert_interne_actor(uuid) from public,anon,authenticated,service_role;
grant execute on function public.off_market_productiekern_assert_interne_actor(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.off_market_batch_gepost_markeren(p_batch_id uuid, p_actor_id uuid, p_operation_key text, p_verwacht_documentversie integer, p_verzenddatum timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_status text;
  v_documentversie integer;
  v_printdatum timestamptz;
  v_bestaande_verzenddatum timestamptz;
  v_aantal integer;
  v_postdatum date;
  v_event_brief_id uuid;
  v_event_brief_versie_id uuid;
begin
  perform public.off_market_productiekern_assert_interne_actor(p_actor_id);
  if p_batch_id is null then raise exception 'batch_id_verplicht'; end if;
  if p_actor_id is null then raise exception 'actor_id_verplicht'; end if;
  if nullif(trim(p_operation_key), '') is null then raise exception 'operation_key_verplicht'; end if;
  if p_verzenddatum is null then raise exception 'verzenddatum_verplicht'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_operation_key, 0));

  -- Idempotente retry: dezelfde batchhandeling is dan al volledig uitgevoerd.
  if exists (
    select 1
    from public.off_market_productie_events
    where operation_key = p_operation_key
  ) then
    return;
  end if;

  select status, documentversie, printdatum, verzenddatum
    into v_status, v_documentversie, v_printdatum, v_bestaande_verzenddatum
  from public.off_market_printbatches
  where id = p_batch_id
  for update;

  if not found then raise exception 'batch_niet_gevonden'; end if;
  if v_status <> 'geprint' then raise exception 'batch_niet_geprint'; end if;
  if v_printdatum is null then raise exception 'printdatum_ontbreekt'; end if;
  if v_bestaande_verzenddatum is not null then raise exception 'verzenddatum_bestaat_al'; end if;
  if v_documentversie <> p_verwacht_documentversie then raise exception 'optimistic_lock_conflict'; end if;

  select count(*)
    into v_aantal
  from public.off_market_printbatch_brieven pb
  where pb.batch_id = p_batch_id
    and pb.verwijderd_op is null;

  if v_aantal = 0 then raise exception 'batch_zonder_brieven'; end if;

  -- Fail-closed vóór de eerste mutatie. Een geprinte BAT mag alleen atomisch
  -- worden gepost wanneer iedere actieve koppeling nog een definitieve brief
  -- met de bijbehorende actieve immutable versie bevat.
  if exists (
    select 1
    from public.off_market_printbatch_brieven pb
    left join public.off_market_brief_versies bv
      on bv.id = pb.brief_versie_id
    left join public.off_market_brieven b
      on b.id = pb.brief_id
    where pb.batch_id = p_batch_id
      and pb.verwijderd_op is null
      and (
        bv.id is null
        or b.id is null
        or bv.brief_id <> b.id
        or bv.status <> 'actief'
        or b.status <> 'definitief'
      )
  ) then
    raise exception 'batch_bevat_niet_verzendbare_brief';
  end if;

  -- Houd ook bij een streng audit-schema één bestaande brief/versie als
  -- representatieve referentie aan. De metadata blijft expliciet aangeven dat
  -- het event de volledige batchtransactie betreft.
  select pb.brief_id, pb.brief_versie_id
    into v_event_brief_id, v_event_brief_versie_id
  from public.off_market_printbatch_brieven pb
  where pb.batch_id = p_batch_id
    and pb.verwijderd_op is null
  order by pb.brief_id, pb.brief_versie_id
  limit 1;

  v_postdatum := (p_verzenddatum at time zone 'Europe/Amsterdam')::date;

  update public.off_market_brief_versies bv
  set status = 'verzonden',
      verzonden_op = p_verzenddatum
  where exists (
    select 1
    from public.off_market_printbatch_brieven pb
    where pb.batch_id = p_batch_id
      and pb.verwijderd_op is null
      and pb.brief_versie_id = bv.id
  );

  update public.off_market_brieven b
  set status = 'verstuurd',
      verzendstatus = 'gepost',
      printdatum = coalesce(b.printdatum, v_printdatum::date),
      postdatum = v_postdatum,
      verzonden_op = p_verzenddatum,
      opvolgdatum = v_postdatum + 21,
      updated_at = p_verzenddatum
  where exists (
    select 1
    from public.off_market_printbatch_brieven pb
    where pb.batch_id = p_batch_id
      and pb.verwijderd_op is null
      and pb.brief_id = b.id
  );

  update public.off_market_printbatches
  set status = 'gepost',
      verzenddatum = p_verzenddatum
  where id = p_batch_id;

  -- Gebruik het bestaande productie-eventtype; metadata maakt expliciet dat dit
  -- één atomische BAT-handeling was. De operation_key borgt idempotentie.
  insert into public.off_market_productie_events(
    id,
    operation_key,
    event_type,
    batch_id,
    brief_id,
    brief_versie_id,
    actor_id,
    event_at,
    metadata
  ) values (
    gen_random_uuid(),
    p_operation_key,
    'brief_gepost',
    p_batch_id,
    v_event_brief_id,
    v_event_brief_versie_id,
    p_actor_id,
    p_verzenddatum,
    jsonb_build_object(
      'modus', 'atomische_batch',
      'aantal_brieven', v_aantal,
      'postdatum', v_postdatum,
      'opvolgdatum', v_postdatum + 21,
      'documentversie', v_documentversie
    )
  );
end;
$function$;
revoke all on function public.off_market_batch_gepost_markeren(uuid,uuid,text,integer,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.off_market_batch_gepost_markeren(uuid,uuid,text,integer,timestamptz) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.off_market_brief_definitief_maken(p_brief_id uuid, p_brief_versie_id uuid, p_actor_id uuid, p_operation_key text, p_verwacht_versienummer integer, p_uitgevoerd_op timestamp with time zone, p_jaar integer)
 RETURNS TABLE(brief_id uuid, briefnummer text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_briefnummer text; v_status text; v_bestaand_nummer text; v_versienummer integer;
  v_signaal_id uuid; v_vastgoedkans_id uuid; v_selectie_id uuid;
begin
  perform public.off_market_productiekern_assert_interne_actor(p_actor_id);
  if nullif(trim(p_operation_key),'') is null then raise exception 'operation_key_verplicht'; end if;
  if p_verwacht_versienummer<1 then raise exception 'ongeldig_verwacht_versienummer'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_operation_key,0));
  if exists(select 1 from public.off_market_productie_events where operation_key=p_operation_key) then
    return query select e.brief_id,e.metadata->>'briefnummer' from public.off_market_productie_events e where e.operation_key=p_operation_key; return;
  end if;
  select b.status,b.briefnummer,b.signaal_id,b.vastgoedkans_id,b.selectie_id into v_status,v_bestaand_nummer,v_signaal_id,v_vastgoedkans_id,v_selectie_id from public.off_market_brieven b where b.id=p_brief_id for update;
  if not found then raise exception 'brief_niet_gevonden'; end if;
  if num_nonnulls(v_signaal_id,v_vastgoedkans_id)<>1 then raise exception 'brief_bron_ongeldig'; end if;
  if v_status is distinct from 'concept' then raise exception 'brief_niet_concept'; end if;
  if v_bestaand_nummer is not null then raise exception 'briefnummer_bestaat_al'; end if;
  select v.versienummer into v_versienummer from public.off_market_brief_versies v where v.id=p_brief_versie_id and v.brief_id=p_brief_id and v.status='actief' for update;
  if not found then raise exception 'actieve_briefversie_niet_gevonden'; end if;
  if v_versienummer<>p_verwacht_versienummer then raise exception 'optimistic_lock_conflict'; end if;
  v_briefnummer:=public.reserveer_off_market_briefnummer(p_jaar);
  update public.off_market_brieven set briefnummer=v_briefnummer,status='definitief',definitief_op=p_uitgevoerd_op,vergrendeld_op=p_uitgevoerd_op where id=p_brief_id;
  insert into public.off_market_productie_events(id,operation_key,event_type,signaal_id,vastgoedkans_id,selectie_id,brief_id,brief_versie_id,actor_id,event_at,metadata)
  values(gen_random_uuid(),p_operation_key,'briefnummer_uitgegeven',v_signaal_id,v_vastgoedkans_id,v_selectie_id,p_brief_id,p_brief_versie_id,p_actor_id,p_uitgevoerd_op,
    jsonb_build_object('briefnummer',v_briefnummer,'versienummer',v_versienummer,'bron',case when v_vastgoedkans_id is null then 'off_market_radar' else 'pandenverkenner' end));
  return query select p_brief_id,v_briefnummer;
end; $function$;
revoke all on function public.off_market_brief_definitief_maken(uuid,uuid,uuid,text,integer,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function public.off_market_brief_definitief_maken(uuid,uuid,uuid,text,integer,timestamptz,integer) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.off_market_brief_gepost_markeren(p_brief_id uuid, p_brief_versie_id uuid, p_batch_id uuid, p_geadresseerde_key text, p_actor_id uuid, p_operation_key text, p_verwacht_versienummer integer, p_verzenddatum timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_briefstatus text; v_versienummer integer; v_batchstatus text; v_printdatum timestamptz; v_openstaand integer; v_signaal_id uuid; v_vastgoedkans_id uuid;
begin
  perform public.off_market_productiekern_assert_interne_actor(p_actor_id);
  if nullif(trim(p_geadresseerde_key),'') is null then raise exception 'geadresseerde_key_verplicht'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_operation_key,0));
  if exists(select 1 from public.off_market_productie_events where operation_key=p_operation_key) then return; end if;
  select status,signaal_id,vastgoedkans_id into v_briefstatus,v_signaal_id,v_vastgoedkans_id from public.off_market_brieven where id=p_brief_id for update;
  if not found then raise exception 'brief_niet_gevonden'; end if;
  if v_briefstatus<>'definitief' then raise exception 'brief_niet_definitief'; end if;
  if num_nonnulls(v_signaal_id,v_vastgoedkans_id)<>1 then raise exception 'brief_bron_ongeldig'; end if;
  select versienummer into v_versienummer from public.off_market_brief_versies where id=p_brief_versie_id and brief_id=p_brief_id and status='actief' for update;
  if not found then raise exception 'actieve_briefversie_niet_gevonden'; end if;
  if v_versienummer<>p_verwacht_versienummer then raise exception 'optimistic_lock_conflict'; end if;
  select status,printdatum into v_batchstatus,v_printdatum from public.off_market_printbatches where id=p_batch_id for update;
  if not found then raise exception 'batch_niet_gevonden'; end if;
  if v_batchstatus not in ('geprint','gedeeltelijk_gepost') or v_printdatum is null then raise exception 'batch_niet_geprint'; end if;
  if not exists(select 1 from public.off_market_printbatch_brieven where batch_id=p_batch_id and brief_id=p_brief_id and brief_versie_id=p_brief_versie_id and verwijderd_op is null) then raise exception 'briefversie_niet_in_batch'; end if;
  update public.off_market_brief_versies set status='verzonden',verzonden_op=p_verzenddatum where id=p_brief_versie_id;
  insert into public.off_market_productie_events(id,operation_key,event_type,signaal_id,vastgoedkans_id,brief_id,brief_versie_id,batch_id,actor_id,event_at,metadata)
  values(gen_random_uuid(),p_operation_key,'brief_gepost',v_signaal_id,v_vastgoedkans_id,p_brief_id,p_brief_versie_id,p_batch_id,p_actor_id,p_verzenddatum,jsonb_build_object('geadresseerde_key',p_geadresseerde_key,'bron',case when v_vastgoedkans_id is null then 'off_market_radar' else 'pandenverkenner' end));
  select count(*) into v_openstaand from public.off_market_printbatch_brieven pb join public.off_market_brief_versies bv on bv.id=pb.brief_versie_id where pb.batch_id=p_batch_id and pb.verwijderd_op is null and bv.status<>'verzonden';
  update public.off_market_printbatches set status=case when v_openstaand=0 then 'gepost' else 'gedeeltelijk_gepost' end,verzenddatum=p_verzenddatum where id=p_batch_id;
end; $function$;
revoke all on function public.off_market_brief_gepost_markeren(uuid,uuid,uuid,text,uuid,text,integer,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.off_market_brief_gepost_markeren(uuid,uuid,uuid,text,uuid,text,integer,timestamptz) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.reserveer_off_market_briefnummer(p_jaar integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_volgnummer integer;
begin
  if p_jaar < 2000 or p_jaar > 9999 then raise exception 'Ongeldig jaar voor briefnummer: %', p_jaar using errcode = '22023'; end if;
  insert into public.off_market_productie_nummerreeksen (reeks_type,reeks_sleutel,laatste_nummer) values ('brief',p_jaar::text,1)
  on conflict (reeks_type,reeks_sleutel) do update set laatste_nummer = public.off_market_productie_nummerreeksen.laatste_nummer + 1, updated_at = now()
  returning laatste_nummer into v_volgnummer;
  if v_volgnummer > 999999 then raise exception 'Briefnummerreeks voor % is uitgeput', p_jaar using errcode = '22003'; end if;
  return 'BR' || p_jaar::text || lpad(v_volgnummer::text, 6, '0');
end; $function$;
revoke all on function public.reserveer_off_market_briefnummer(integer) from public,anon,authenticated,service_role;
grant execute on function public.reserveer_off_market_briefnummer(integer) to service_role;

CREATE OR REPLACE FUNCTION public.vastgoedrekenen_import_kengetallen(p_bronpakket_id uuid, p_bestand jsonb, p_kolom_mapping jsonb, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_package public.vastgoedrekenen_bronpakketten%rowtype;
  v_row jsonb;
  v_row_count integer;
  v_distinct_code_count integer;
  v_imported integer := 0;
  v_run_id uuid;
  v_code text;
  v_name text;
  v_category text;
  v_unit_code text;
  v_vat_code text;
  v_scenario_field text;
  v_conservative_band text;
  v_optimistic_band text;
  v_minimum numeric;
  v_basis numeric;
  v_maximum numeric;
  v_location_keys text[];
  v_file_name text := nullif(btrim(p_bestand->>'bestand_naam'), '');
  v_file_type text := lower(nullif(btrim(p_bestand->>'bestand_type'), ''));
  v_file_size bigint;
  v_file_hash text := lower(nullif(btrim(p_bestand->>'bestand_sha256'), ''));
  v_sheet text := nullif(btrim(p_bestand->>'werkblad'), '');
  v_validation jsonb := coalesce(p_bestand->'validatie_samenvatting', '{}'::jsonb);
begin
  if v_actor is null then
    raise exception 'Bronimport vereist een aangemelde gebruiker.';
  end if;
  if not public.is_intern_gebruiker(v_actor) then
    raise exception 'internal_actor_required' using errcode='42501';
  end if;

  select * into v_package
  from public.vastgoedrekenen_bronpakketten
  where id = p_bronpakket_id
  for update;

  if not found then
    raise exception 'Bronpakket bestaat niet.';
  end if;
  if v_package.status <> 'concept' or v_package.system_managed then
    raise exception 'Importeren kan uitsluitend in een regulier conceptbronpakket.';
  end if;
  if v_package.prijspeildatum is null or v_package.geldig_vanaf is null or v_package.vervaldatum is null then
    raise exception 'Bronpakket mist prijspeil- of geldigheidsdata.';
  end if;

  if jsonb_typeof(p_bestand) <> 'object' or jsonb_typeof(p_kolom_mapping) <> 'object' then
    raise exception 'Bestandsmetadata of kolomkoppeling is ongeldig.';
  end if;
  if v_file_name is null or v_file_type is null or v_file_type not in ('csv', 'xls', 'xlsx') then
    raise exception 'Bestandsnaam of bestandstype is ongeldig.';
  end if;
  if jsonb_typeof(p_bestand->'bestand_grootte') <> 'number' then
    raise exception 'Bestandsgrootte ontbreekt of is ongeldig.';
  end if;
  v_file_size := (p_bestand->>'bestand_grootte')::bigint;
  if v_file_size < 0 or v_file_size > 10485760 then
    raise exception 'Bestandsgrootte valt buiten de toegestane grens van 10 MB.';
  end if;
  if v_file_hash is null or v_file_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'SHA-256-bestandshash ontbreekt of is ongeldig.';
  end if;

  if exists (
    select 1 from public.vastgoedrekenen_bronimport_runs run
    where run.bronpakket_id = p_bronpakket_id
      and run.bestand_sha256 = v_file_hash
      and run.werkblad is not distinct from v_sheet
  ) then
    raise exception 'Dit bestand en werkblad zijn al in dit bronpakket geïmporteerd.';
  end if;

  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Importregels moeten als een JSON-array worden aangeleverd.';
  end if;
  v_row_count := jsonb_array_length(p_rows);
  if v_row_count < 1 or v_row_count > 1000 then
    raise exception 'Een import moet tussen 1 en 1000 regels bevatten.';
  end if;

  select count(distinct lower(btrim(value->>'code')))
    into v_distinct_code_count
  from jsonb_array_elements(p_rows) item(value);
  if v_distinct_code_count <> v_row_count then
    raise exception 'Het importbestand bevat lege of dubbele registercodes.';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) item(value)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Een importregel is geen object.';
    end if;

    v_code := lower(nullif(btrim(v_row->>'code'), ''));
    v_name := nullif(btrim(v_row->>'naam'), '');
    v_category := nullif(btrim(v_row->>'categorie'), '');
    v_unit_code := nullif(btrim(v_row->>'unit_code'), '');
    v_vat_code := nullif(btrim(v_row->>'vat_treatment_code'), '');
    v_scenario_field := nullif(btrim(v_row->>'scenario_veld'), '');
    v_conservative_band := nullif(btrim(v_row->>'conservative_band'), '');
    v_optimistic_band := nullif(btrim(v_row->>'optimistic_band'), '');

    if v_code is null or v_code !~ '^[a-z0-9][a-z0-9_]*$' then
      raise exception 'Registercode is leeg of ongeldig.';
    end if;
    if v_name is null then
      raise exception 'Naam ontbreekt bij registercode %.', v_code;
    end if;
    if nullif(btrim(v_row->>'eenheid'), '') is null then
      raise exception 'Leesbare eenheid ontbreekt bij registercode %.', v_code;
    end if;
    if v_category not in ('rendement', 'opbrengst', 'bouwkosten', 'projectkosten', 'verkoopkosten', 'exploitatie', 'fiscaal', 'methodologie', 'overig') then
      raise exception 'Categorie is ongeldig bij registercode %.', v_code;
    end if;
    if exists (select 1 from public.vastgoedrekenen_kengetallen where lower(code) = v_code) then
      raise exception 'Registercode % bestaat al. Bestaande regels worden nooit automatisch overschreven.', v_code;
    end if;

    if jsonb_typeof(v_row->'minimum_waarde') <> 'number'
      or jsonb_typeof(v_row->'basis_waarde') <> 'number'
      or jsonb_typeof(v_row->'maximum_waarde') <> 'number'
    then
      raise exception 'Bandbreedte bevat geen geldige getallen bij registercode %.', v_code;
    end if;
    v_minimum := (v_row->>'minimum_waarde')::numeric;
    v_basis := (v_row->>'basis_waarde')::numeric;
    v_maximum := (v_row->>'maximum_waarde')::numeric;
    if not (v_minimum <= v_basis and v_basis <= v_maximum) then
      raise exception 'Bandbreedte voldoet niet aan minimum ≤ basis ≤ maximum bij registercode %.', v_code;
    end if;

    if v_unit_code is null or not exists (
      select 1 from public.vastgoedrekenen_taxonomie_opties
      where dimension_code = 'unit' and option_code = v_unit_code and active
    ) then
      raise exception 'Eenheid ontbreekt of is niet actief bij registercode %.', v_code;
    end if;
    if v_vat_code is not null and not exists (
      select 1 from public.vastgoedrekenen_taxonomie_opties
      where dimension_code = 'vat_treatment' and option_code = v_vat_code and active
    ) then
      raise exception 'Btw-behandeling is ongeldig bij registercode %.', v_code;
    end if;
    if (v_unit_code = 'eur' or left(v_unit_code, 4) = 'eur_') and v_vat_code is null then
      raise exception 'Eurogrondslag vereist een btw-behandeling bij registercode %.', v_code;
    end if;

    if v_scenario_field is not null and v_scenario_field not in (
      'sale_target_margin_percentage', 'sale_target_roi_percentage', 'sale_target_margin_amount',
      'sale_costs_percentage', 'unforeseen_percentage', 'target_bar', 'vacancy_percentage',
      'operating_cost_percentage', 'maintenance_reserve_percentage', 'management_cost_percentage'
    ) then
      raise exception 'Scenario-koppeling is ongeldig bij registercode %.', v_code;
    end if;
    if v_conservative_band is not null and v_conservative_band not in ('minimum', 'basis', 'maximum') then
      raise exception 'Conservatieve profielband is ongeldig bij registercode %.', v_code;
    end if;
    if v_optimistic_band is not null and v_optimistic_band not in ('minimum', 'basis', 'maximum') then
      raise exception 'Optimistische profielband is ongeldig bij registercode %.', v_code;
    end if;

    if not public.vastgoedrekenen_import_codes_valid('asset_type', v_row->'asset_type_codes')
      or not public.vastgoedrekenen_import_codes_valid('strategy', v_row->'strategy_codes')
      or not public.vastgoedrekenen_import_codes_valid('project_phase', v_row->'project_phase_codes')
      or not public.vastgoedrekenen_import_codes_valid('risk_class', v_row->'risk_class_codes')
      or not public.vastgoedrekenen_import_codes_valid('quality_level', v_row->'quality_level_codes')
      or not public.vastgoedrekenen_import_codes_valid('complexity', v_row->'complexity_codes')
      or not public.vastgoedrekenen_import_codes_valid('location_type', v_row->'location_type_codes')
      or not public.vastgoedrekenen_import_codes_valid('market_condition', v_row->'market_condition_codes')
      or not public.vastgoedrekenen_import_codes_valid('scenario_profile', v_row->'scenario_profile_codes')
    then
      raise exception 'Een classificatiecode is ongeldig of inactief bij registercode %.', v_code;
    end if;

    if v_row->'location_keys' is not null and jsonb_typeof(v_row->'location_keys') <> 'array' then
      raise exception 'Gebiedssleutels zijn ongeldig bij registercode %.', v_code;
    end if;
    v_location_keys := array(
      select distinct value from jsonb_array_elements_text(coalesce(v_row->'location_keys', '[]'::jsonb)) item(value)
    );
    if cardinality(v_location_keys) = 0 then
      v_location_keys := v_package.location_keys;
    elsif exists (
      select 1 from unnest(v_location_keys) key
      where not (key = any(v_package.location_keys))
    ) then
      raise exception 'Gebiedssleutel valt buiten de officiële scope van het bronpakket bij registercode %.', v_code;
    end if;
  end loop;

  for v_row in select value from jsonb_array_elements(p_rows) item(value)
  loop
    v_code := lower(btrim(v_row->>'code'));
    v_unit_code := btrim(v_row->>'unit_code');
    v_location_keys := array(
      select distinct value from jsonb_array_elements_text(coalesce(v_row->'location_keys', '[]'::jsonb)) item(value)
    );
    if cardinality(v_location_keys) = 0 then
      v_location_keys := v_package.location_keys;
    end if;

    insert into public.vastgoedrekenen_kengetallen (
      code, naam, categorie, eenheid,
      minimum_waarde, basis_waarde, maximum_waarde,
      conservative_band, optimistic_band, scenario_veld,
      bron_type, bron_naam, bron_referentie, bron_peildatum, geldig_vanaf, vervaldatum,
      toepassingsgebied, regio, projectfase, risicoklasse,
      betrouwbaarheid, toelichting, actief, versie,
      asset_type_codes, strategy_codes, project_phase_codes, risk_class_codes,
      quality_level_codes, complexity_codes, location_type_codes, market_condition_codes,
      scenario_profile_codes, location_keys, unit_code, vat_treatment_code,
      classification_schema_version, bronpakket_id, created_by
    ) values (
      v_code,
      btrim(v_row->>'naam'),
      btrim(v_row->>'categorie'),
      btrim(v_row->>'eenheid'),
      (v_row->>'minimum_waarde')::numeric,
      (v_row->>'basis_waarde')::numeric,
      (v_row->>'maximum_waarde')::numeric,
      nullif(btrim(v_row->>'conservative_band'), ''),
      nullif(btrim(v_row->>'optimistic_band'), ''),
      nullif(btrim(v_row->>'scenario_veld'), ''),
      v_package.bron_type,
      v_package.bron_naam,
      v_package.bron_referentie,
      v_package.prijspeildatum,
      v_package.geldig_vanaf,
      v_package.vervaldatum,
      '{}', '{}', '{}', '{}',
      v_package.betrouwbaarheid,
      nullif(btrim(v_row->>'toelichting'), ''),
      true,
      1,
      array(select value from jsonb_array_elements_text(coalesce(v_row->'asset_type_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'strategy_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'project_phase_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'risk_class_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'quality_level_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'complexity_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'location_type_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'market_condition_codes', '[]'::jsonb)) item(value)),
      array(select value from jsonb_array_elements_text(coalesce(v_row->'scenario_profile_codes', '[]'::jsonb)) item(value)),
      v_location_keys,
      v_unit_code,
      nullif(btrim(v_row->>'vat_treatment_code'), ''),
      coalesce((v_row->>'classification_schema_version')::integer, 1),
      v_package.id,
      v_actor
    );
    v_imported := v_imported + 1;
  end loop;

  insert into public.vastgoedrekenen_bronimport_runs (
    bronpakket_id, bestand_naam, bestand_type, bestand_grootte, bestand_sha256,
    werkblad, kolom_mapping, validatie_samenvatting, rij_aantal, geimporteerd_aantal, created_by
  ) values (
    v_package.id, v_file_name, v_file_type, v_file_size, v_file_hash,
    v_sheet, p_kolom_mapping, v_validation, v_row_count, v_imported, v_actor
  ) returning id into v_run_id;

  return jsonb_build_object('import_run_id', v_run_id, 'imported_count', v_imported);
end;
$function$;
revoke all on function public.vastgoedrekenen_import_kengetallen(uuid,jsonb,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vastgoedrekenen_import_kengetallen(uuid,jsonb,jsonb,jsonb) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.vastgoedrekenen_import_codes_valid(p_dimension text, p_codes jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_codes is null then true
    when jsonb_typeof(p_codes) <> 'array' then false
    else not exists (
      select 1
      from jsonb_array_elements_text(p_codes) as code(value)
      where not exists (
        select 1
        from public.vastgoedrekenen_taxonomie_opties option
        where option.dimension_code = p_dimension
          and option.option_code = code.value
          and option.active
      )
    )
  end;
$function$;
revoke all on function public.vastgoedrekenen_import_codes_valid(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vastgoedrekenen_import_codes_valid(text,jsonb) to service_role;


-- Two independent synthetic letter/batch paths and one synthetic import.
insert into public.off_market_brieven(id,signaal_id,status) values
 ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000010','concept'),
 ('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000010','concept');
insert into public.off_market_brief_versies(id,brief_id,versienummer,status) values
 ('50000000-0000-4000-8000-000000000011','50000000-0000-4000-8000-000000000001',1,'actief'),
 ('50000000-0000-4000-8000-000000000012','50000000-0000-4000-8000-000000000002',1,'actief');
insert into public.off_market_printbatches(id,status,documentversie,printdatum) values
 ('50000000-0000-4000-8000-000000000021','geprint',1,now()),
 ('50000000-0000-4000-8000-000000000022','geprint',1,now());
insert into public.off_market_printbatch_brieven(batch_id,brief_id,brief_versie_id) values
 ('50000000-0000-4000-8000-000000000021','50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000011'),
 ('50000000-0000-4000-8000-000000000022','50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000012');
insert into public.vastgoedrekenen_bronpakketten(id,status,system_managed,prijspeildatum,geldig_vanaf,vervaldatum,location_keys,bron_type,bron_naam,betrouwbaarheid)
 values('50000000-0000-4000-8000-000000000030','concept',false,current_date,current_date,current_date+365,array['NL'],'synthetic','Synthetic source','synthetic');
insert into public.vastgoedrekenen_taxonomie_opties(dimension_code,option_code,active) values('unit','percentage',true);
select set_config('bito.synthetic_import_file',jsonb_build_object('bestand_naam','synthetic.csv','bestand_type','csv','bestand_grootte',100,'bestand_sha256',repeat('a',64))::text,true);
select set_config('bito.synthetic_import_rows','[{"code":"synthetic_review","naam":"Synthetic","categorie":"rendement","eenheid":"%","unit_code":"percentage","minimum_waarde":1,"basis_waarde":2,"maximum_waarde":3}]',true);
set local role authenticated;
do $commercial_denied$
declare
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 external constant uuid:='00000000-0000-4000-8000-000000000003';
 claim text; submitted uuid; expected text; command text;
begin
 for claim,submitted,expected in select * from (values
 ('',actor,'productiekern_auth_verplicht'),
 (external::text,actor,'productiekern_actor_mismatch'),
 (external::text,external,'productiekern_intern_gebruiker_verplicht'),
 (actor::text,external,'productiekern_actor_mismatch')
 ) x(claim,submitted,expected) loop
  perform set_config('request.jwt.claim.sub',claim,true);
  foreach command in array array[
   'select * from public.off_market_brief_definitief_maken(''50000000-0000-4000-8000-000000000001'',''50000000-0000-4000-8000-000000000011'',$1,''synthetic-finalize-a'',1,now(),2026)',
   'select public.off_market_batch_gepost_markeren(''50000000-0000-4000-8000-000000000021'',$1,''synthetic-batch-a'',1,now())',
   'select public.off_market_brief_gepost_markeren(''50000000-0000-4000-8000-000000000002'',''50000000-0000-4000-8000-000000000012'',''50000000-0000-4000-8000-000000000022'',''synthetic'',$1,''synthetic-post-b'',1,now())'
  ] loop
   begin
    execute command using submitted;
    raise exception 'unexpected_success';
   exception when raise_exception then if sqlerrm<>expected then raise;end if;end;
  end loop;
 end loop;
 perform set_config('request.jwt.claim.sub',external::text,true);
 begin
  perform public.vastgoedrekenen_import_kengetallen('50000000-0000-4000-8000-000000000030',current_setting('bito.synthetic_import_file')::jsonb,'{}',current_setting('bito.synthetic_import_rows')::jsonb);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.vastgoedrekenen_import_kengetallen('50000000-0000-4000-8000-000000000030',current_setting('bito.synthetic_import_file')::jsonb,'{}',current_setting('bito.synthetic_import_rows')::jsonb);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'Bronimport vereist een aangemelde gebruiker.' then raise;end if;end;
end $commercial_denied$;
reset role;
do $commercial_no_effect$
begin
 if exists(select 1 from public.off_market_productie_events) or exists(select 1 from public.off_market_productie_nummerreeksen) or exists(select 1 from public.off_market_brieven where status<>'concept' or briefnummer is not null) or exists(select 1 from public.off_market_printbatches where status<>'geprint') or exists(select 1 from public.vastgoedrekenen_kengetallen) then raise exception 'Denied commercial request changed data';end if;
 if has_function_privilege('authenticated','public.off_market_productiekern_assert_interne_actor(uuid)','EXECUTE') or has_function_privilege('authenticated','public.reserveer_off_market_briefnummer(integer)','EXECUTE') or has_function_privilege('authenticated','public.vastgoedrekenen_import_codes_valid(text,jsonb)','EXECUTE') or has_function_privilege('anon','public.off_market_brief_definitief_maken(uuid,uuid,uuid,text,integer,timestamptz,integer)','EXECUTE') or has_function_privilege('portal_ci_fresh_ingress','public.vastgoedrekenen_import_kengetallen(uuid,jsonb,jsonb,jsonb)','EXECUTE') then raise exception 'Commercial authorization helper or ingress privilege leak';end if;
end $commercial_no_effect$;
set local role authenticated;
do $commercial_positive$
declare
 actor constant uuid:='00000000-0000-4000-8000-000000000002';
 nr text; result jsonb;
begin
 perform set_config('request.jwt.claim.sub',actor::text,true);
 select briefnummer into strict nr from public.off_market_brief_definitief_maken('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000011',actor,'synthetic-finalize-a',1,now(),2026);
 if nr<>'BR2026000001' then raise exception 'Internal finalize regression';end if;
 select briefnummer into strict nr from public.off_market_brief_definitief_maken('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000011',actor,'synthetic-finalize-a',1,now(),2026);
 if nr<>'BR2026000001' then raise exception 'Internal retry regression';end if;
 select briefnummer into strict nr from public.off_market_brief_definitief_maken('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000012',actor,'synthetic-finalize-b',1,now(),2026);
 if nr<>'BR2026000002' then raise exception 'Second finalize regression';end if;
 perform public.off_market_batch_gepost_markeren('50000000-0000-4000-8000-000000000021',actor,'synthetic-batch-a',1,now());
 perform public.off_market_batch_gepost_markeren('50000000-0000-4000-8000-000000000021',actor,'synthetic-batch-a',1,now());
 perform public.off_market_brief_gepost_markeren('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000012','50000000-0000-4000-8000-000000000022','synthetic',actor,'synthetic-post-b',1,now());
 perform public.off_market_brief_gepost_markeren('50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000012','50000000-0000-4000-8000-000000000022','synthetic',actor,'synthetic-post-b',1,now());
 result:=public.vastgoedrekenen_import_kengetallen('50000000-0000-4000-8000-000000000030',current_setting('bito.synthetic_import_file')::jsonb,'{}',current_setting('bito.synthetic_import_rows')::jsonb);
 if result->>'imported_count' is distinct from '1' then raise exception 'Internal import regression';end if;
end $commercial_positive$;
reset role;
do $commercial_results$
declare actor constant uuid:='00000000-0000-4000-8000-000000000002';
begin
 if (select count(*) from public.off_market_productie_events)<>4 or exists(select 1 from public.off_market_productie_events where actor_id is distinct from actor) or (select laatste_nummer from public.off_market_productie_nummerreeksen where reeks_type='brief' and reeks_sleutel='2026')<>2 or (select count(*) from public.off_market_printbatches where status='gepost')<>2 or (select count(*) from public.off_market_brief_versies where status='verzonden')<>2 then raise exception 'Commercial audit or posting regression';end if;
 if (select count(*) from public.vastgoedrekenen_kengetallen where code='synthetic_review' and created_by=actor)<>1 or (select count(*) from public.vastgoedrekenen_bronimport_runs where bronpakket_id='50000000-0000-4000-8000-000000000030' and created_by=actor and geimporteerd_aantal=1)<>1 then raise exception 'Import actor or row regression';end if;
 if exists(select 1 from public.notification_deliveries) then raise exception 'Unexpected notification delivery';end if;
end $commercial_results$;
rollback to savepoint crm_commercial_authorization;
release savepoint crm_commercial_authorization;
select 'PASS: four CRM commercial/import actor guards before writes, authorized synthetic finalize/post/import, idempotency and audit' as result;

-- Export only structural metadata before rollback, never data or paths.
\pset tuples_only on
\pset format unaligned
\o portal-ci-artifacts/v1-release/candidate-tables.json
select jsonb_pretty(jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)) order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r';
\o
\pset tuples_only off
\pset format aligned
rollback;
do $cleanup$ begin if to_regnamespace('bito_portal_private') is not null or to_regclass('public.taken') is not null or to_regclass('public.biedingen') is not null or exists(select 1 from pg_roles where rolname like 'portal_ci_fresh_%' or left(rolname::text,12)='bito_portal_') or to_regclass('auth.sessions') is not null then raise exception 'Candidate rehearsal left schema or roles behind';end if;end $cleanup$;
select 'PASS: candidates 01-06; disabled, no client grants, RLS, permission FK, evidence hash, media scope, runtime constraints, rollback' as result;
