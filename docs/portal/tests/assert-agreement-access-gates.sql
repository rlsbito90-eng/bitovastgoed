\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000161','fixture',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values('20000000-0000-4000-8000-000000000161','foto','30000000-0000-4000-8000-000000000161','foto','image/jpeg',decode('ffd8ff010203','hex'));
update bito_portal_private.settings set enabled=true;
set local role portal_ci_internal_publication;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000161';p uuid;w jsonb;
begin
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','aanmaken_standaard','inhoud',jsonb_build_object('titel','PRIVATE CANARY','regio','Test','vastgoedtype','Bedrijfspand','samenvatting','Test'),'kenmerken',jsonb_build_object('rendementsbasisBevestigd',false)));
 p:=(w->'concept'->>'id')::uuid;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','opslaan_geheel','expectedRevision',2,'wijzigingen',jsonb_build_object('niveau','besloten','inhoud',w->'concept'->'inhoud','teaser',null,'relatieMachtigingen','[]'::jsonb,'accountMachtigingen','[]'::jsonb),'kenmerken',w->'kenmerken','voorwaarden','{"nda":{"vereist":true,"tekst":"NDA fixture"},"koperfee":{"vereist":true,"tekst":"Fee fixture","voor":["bod"]}}'::jsonb,'media','{"selectie":[{"bron":"foto","bronId":"30000000-0000-4000-8000-000000000161","type":"foto","titel":"Foto","hoofdfoto":true}],"beoordeeld":true}'::jsonb));
 perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','toestemming_koppelen','expectedRevision',5));
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','publiceren','expectedRevision',6));
 if (w->'concept'->>'revision')::integer<>7 then raise exception 'Fixture version';end if;
 perform set_config('portal_ci.nda_pub',p::text,true);
end $$;
reset role;
insert into bito_portal_private.released_brochures(publication_id,revision,data) values(current_setting('portal_ci.nda_pub')::uuid,7,convert_to('%PDF-fixture','UTF8'));
select set_config('portal_ci.nda_media',(select id::text from bito_portal_private.media_releases where publication_id=current_setting('portal_ci.nda_pub')::uuid and revision=7),true);
do $$ begin
 if has_function_privilege('portal_ci_offer_reader','bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer)','EXECUTE') or has_function_privilege('portal_ci_agreement_user','bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer)','EXECUTE') then raise exception 'Eligibility bypass';end if;
end $$;
set local role portal_ci_offer_reader;
do $$
declare i constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';s constant text:='http-approved';p uuid:=current_setting('portal_ci.nda_pub')::uuid;m uuid:=current_setting('portal_ci.nda_media')::uuid;
begin
 if exists(select 1 from bito_portal_private.runtime_offers(i,s,null,p,1)) or bito_portal_private.runtime_offer_detail(i,s,p) is not null or exists(select 1 from bito_portal_private.runtime_media_manifest(i,s,p,7)) or exists(select 1 from bito_portal_private.runtime_media_bytes(i,s,p,7,m)) or exists(select 1 from bito_portal_private.runtime_brochure(i,s,p,7)) then raise exception 'NDA bypass via existing endpoint';end if;
end $$;
reset role;
set local role portal_ci_agreement_user;
do $$
declare i constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';s constant text:='http-approved';p uuid:=current_setting('portal_ci.nda_pub')::uuid;h text;
begin
 if not exists(select 1 from bito_portal_private.runtime_locked_offers(i,s,null,p,1) where id=p and revision=7) or exists(select 1 from bito_portal_private.runtime_locked_offers(i,'http-pending',null,p,1)) then raise exception 'Locked discovery wrong';end if;
 if exists(select 1 from bito_portal_private.agreement_terms(i,s,p,7,'fee')) then raise exception 'Fee before NDA';end if;
 select hash into h from bito_portal_private.agreement_terms(i,s,p,7,'nda');
 perform bito_portal_private.accept_agreement(i,s,p,7,'nda',h,true);
 if exists(select 1 from bito_portal_private.runtime_locked_offers(i,s,null,p,1)) or bito_portal_private.agreement_status(i,s,p,7,'bod') is distinct from 'fee_verplicht' then raise exception 'Post NDA transition invalid';end if;
end $$;
reset role;
set local role portal_ci_offer_reader;
do $$
declare i constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';s constant text:='http-approved';p uuid:=current_setting('portal_ci.nda_pub')::uuid;m uuid:=current_setting('portal_ci.nda_media')::uuid;
begin
 if not exists(select 1 from bito_portal_private.runtime_offers(i,s,null,p,1) where titel='PRIVATE CANARY') or bito_portal_private.runtime_offer_detail(i,s,p) is null or not exists(select 1 from bito_portal_private.runtime_media_bytes(i,s,p,7,m)) or not exists(select 1 from bito_portal_private.runtime_brochure(i,s,p,7)) then raise exception 'Accepted NDA not applied';end if;
 if exists(select 1 from bito_portal_private.runtime_brochure(i,s,p,6)) then raise exception 'Stale revision exposed';end if;
end $$;
reset role;
update public.objecten set portal_ci_toestemming=null where id='20000000-0000-4000-8000-000000000161';
set local role portal_ci_offer_reader;
do $$ begin
 if bito_portal_private.runtime_offer_detail('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',current_setting('portal_ci.nda_pub')::uuid) is not null then raise exception 'Acceptance overrides withdrawal';end if;
end $$;
reset role;
rollback;
select 'PASS: NDA enforced by shared list/detail/media/brochure projection, locked discovery and withdrawal' as result;
