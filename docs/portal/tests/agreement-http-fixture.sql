\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000161','fixture',true,'00000000-0000-4000-8000-000000000088');
-- Copy the existing valid synthetic illustration before review/release, so the
-- media draft and publication continue to pin the actual artifact digest.
insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data)
 select '20000000-0000-4000-8000-000000000161','foto','30000000-0000-4000-8000-000000000161','foto',mime,data
 from bito_portal_private.prepared_media where id='30000000-0000-4000-8000-000000000061' and mime='image/png' and active;
update bito_portal_private.settings set enabled=true;
set local role portal_ci_internal_publication;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000161';p uuid;w jsonb;
begin
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','aanmaken_standaard','inhoud',jsonb_build_object('titel','PRIVATE CANARY','regio','Test','vastgoedtype','Bedrijfspand','samenvatting','Test'),'kenmerken',jsonb_build_object('rendementsbasisBevestigd',false)));
 p:=(w->'concept'->>'id')::uuid;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','opslaan_geheel','expectedRevision',2,'wijzigingen',jsonb_build_object('niveau','besloten','inhoud',w->'concept'->'inhoud','teaser',null,'relatieMachtigingen','[]'::jsonb,'accountMachtigingen','[]'::jsonb),'kenmerken',w->'kenmerken','voorwaarden','{"nda":{"vereist":true,"tekst":"NDA fixture"},"koperfee":{"vereist":true,"tekst":"Fee fixture","voor":["bod"]}}'::jsonb,'media','{"selectie":[{"bron":"foto","bronId":"30000000-0000-4000-8000-000000000161","type":"foto","titel":"Synthetische illustratie - geen werkelijk object","hoofdfoto":true}],"beoordeeld":true}'::jsonb));
 perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','toestemming_koppelen','expectedRevision',5));
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'id',p,'actie','publiceren','expectedRevision',6));
 if (w->'concept'->>'revision')::integer<>7 then raise exception 'Fixture version';end if;
 perform set_config('portal_ci.nda_pub',p::text,true);
end $$;
reset role;
insert into bito_portal_private.released_brochures(publication_id,revision,data) values(current_setting('portal_ci.nda_pub')::uuid,7,convert_to('%PDF-fixture','UTF8'));
select set_config('portal_ci.nda_media',(select id::text from bito_portal_private.media_releases where publication_id=current_setting('portal_ci.nda_pub')::uuid and revision=7),true);
commit;
