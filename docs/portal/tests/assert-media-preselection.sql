\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values
 ('20000000-0000-4000-8000-000000000111','fixture',true,'00000000-0000-4000-8000-000000000088'),('20000000-0000-4000-8000-000000000112','other fixture',true,'00000000-0000-4000-8000-000000000088');
insert into public.object_fotos(id,label,portal_ci_object_id) values
 ('30000000-0000-4000-8000-000000000111','photo','20000000-0000-4000-8000-000000000111');
insert into bito_portal_private.prepared_media(object_id,bron,bron_id,media_type,mime,data) values
 ('20000000-0000-4000-8000-000000000111','foto','30000000-0000-4000-8000-000000000111','foto','image/jpeg',decode('ffd8ff010203','hex'));
set local role portal_ci_internal_publication;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001'; o constant uuid:='20000000-0000-4000-8000-000000000111'; other constant uuid:='20000000-0000-4000-8000-000000000112'; p uuid; w jsonb;
 items constant jsonb:='[{"bron":"foto","bronId":"30000000-0000-4000-8000-000000000111","type":"foto","titel":"Objectfoto 1","hoofdfoto":true}]';
 cmd constant jsonb:='{"actie":"aanmaken_standaard","inhoud":{"titel":"Fixture","regio":"Test","vastgoedtype":"Bedrijfspand","samenvatting":"Test"},"kenmerken":{"rendementsbasisBevestigd":false}}';
begin
 begin
  perform bito_portal_private.runtime_internal_publication(a,other,cmd||jsonb_build_object('objectId',other,'mediaVoorselectie',items));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_source_denied' then raise;end if;end;
 w:=bito_portal_private.runtime_internal_publication(a,o,cmd||jsonb_build_object('objectId',o,'mediaVoorselectie',items));
 p:=(w->'concept'->>'id')::uuid;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','lezen'));
 if w->'mediaVoorselectie' is distinct from items or w->'mediaSelectie' is distinct from '[]'::jsonb then raise exception 'Preselection not preserved or released';end if;
 perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','opslaan','id',p,'expectedRevision',2,'wijzigingen',jsonb_build_object('niveau','besloten','inhoud',cmd->'inhoud','teaser',null,'relatieMachtigingen','[]'::jsonb,'accountMachtigingen','[]'::jsonb)));
 perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','toestemming_koppelen','id',p,'expectedRevision',3));
 begin
  perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',4));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'media_review_required' then raise;end if;end;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','opslaan_media','id',p,'expectedRevision',4,'selectie',items,'beoordeeld',true));
 if w->'mediaVoorselectie' is distinct from 'null'::jsonb or w->'mediaSelectie' is distinct from items then raise exception 'Reviewed selection not stored';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',5));
 if w->'concept'->>'status' is distinct from 'gepubliceerd' then raise exception 'Reviewed release denied';end if;
 perform set_config('portal_ci.preselect_pub',p::text,true);
end $$;
reset role;
do $$ begin
 if exists(select 1 from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000112') then raise exception 'Failed initialization not rolled back';end if;
 if (select count(*) from bito_portal_private.media_releases where publication_id=current_setting('portal_ci.preselect_pub')::uuid)<>1 then raise exception 'Release mismatch';end if;
end $$;
rollback;
select 'PASS: persistent unreviewed media preselection, object boundary and release gate' as result;
