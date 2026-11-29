\set ON_ERROR_STOP on
begin;
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000151','fixture',true,'00000000-0000-4000-8000-000000000088');
set local role portal_ci_internal_publication;
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000151';p uuid;w jsonb;cmd jsonb;
 off_policy constant jsonb:='{"nda":{"vereist":false,"tekst":""},"koperfee":{"vereist":false,"tekst":"not released","voor":["bod"]}}';
begin
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','aanmaken_standaard','inhoud',jsonb_build_object('titel','Fixture','regio','Test','vastgoedtype','Bedrijfspand','samenvatting','Test'),'kenmerken',jsonb_build_object('rendementsbasisBevestigd',false)));
 p:=(w->'concept'->>'id')::uuid;
 if w->'voorwaarden'->'nda'->'vereist' is distinct from 'false'::jsonb or w->'voorwaarden'->'koperfee'->'vereist' is distinct from 'true'::jsonb then raise exception 'Incorrect defaults';end if;
 cmd:=jsonb_build_object('objectId',o,'id',p,'actie','opslaan_geheel','expectedRevision',2,'wijzigingen',jsonb_build_object('niveau','besloten','inhoud',w->'concept'->'inhoud','teaser',null,'relatieMachtigingen','[]'::jsonb,'accountMachtigingen','[]'::jsonb),'kenmerken',w->'kenmerken');
 perform bito_portal_private.runtime_internal_publication(a,o,cmd);
 perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','toestemming_koppelen','id',p,'expectedRevision',4));
 begin
  perform bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',5));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'agreement_terms_required' then raise;end if;end;
 w:=bito_portal_private.runtime_internal_publication(a,o,cmd||jsonb_build_object('expectedRevision',5,'voorwaarden',off_policy));
 if w->'voorwaarden' is distinct from off_policy then raise exception 'Switch not saved';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','lezen'));
 if w->'voorwaarden' is distinct from off_policy then raise exception 'Switch not persistent';end if;
 w:=bito_portal_private.runtime_internal_publication(a,o,jsonb_build_object('objectId',o,'actie','publiceren','id',p,'expectedRevision',7));
 if w->'concept'->>'status' is distinct from 'gepubliceerd' then raise exception 'Release denied';end if;
 perform set_config('portal_ci.agreement_pub',p::text,true);
end $$;
reset role;
do $$ begin
 if not exists(select 1 from bito_portal_private.agreement_policies where publication_id=current_setting('portal_ci.agreement_pub')::uuid and revision=8 and not nda_required and not fee_required and fee_text is null and cardinality(fee_actions)=0) then raise exception 'Release policy not pinned';end if;
end $$;
rollback;
select 'PASS: NDA off, fee on by default, persistent override and atomic release policy' as result;
