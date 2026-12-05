\set ON_ERROR_STOP on
begin;
do $assert_object_terms$
declare actor constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 subject constant text:='http-approved';
 party uuid; p uuid; rev integer; old_rev integer; consent uuid; mandate uuid; w jsonb;
 platform uuid; nda uuid; fee uuid; fee2 uuid; nda2 uuid; nda_proof uuid; fee_proof uuid; fee2_proof uuid;
 h text:=encode(sha256(convert_to('Synthetic terms only','UTF8')),'hex');
 h2 text:=encode(sha256(convert_to('Synthetic revised terms','UTF8')),'hex');
 cmd jsonb; result jsonb; nda_cmd jsonb; fee_cmd jsonb; media_id uuid; old_media uuid;
begin
 select id,revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 select relatie_id into strict party from bito_portal_private.accounts where identity_subject=subject;
 update public.objecten set status='beschikbaar',verkoper_relatie_id=party where id=obj;
 consent:=bito_portal_private.register_seller_permission(actor,obj,null,party,'overeenkomst','fixture permission',now(),'besloten','regio',true,true,null,true);
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::integer;
 mandate:=bito_portal_private.register_exclusive_mandate(actor,obj,null,consent,'publicatie',45,12,now(),null,'fixture mandate','','fixture proof',true);
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',rev));
 rev:=(w->'concept'->>'revision')::integer;
 insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
 values('platform_nda',1,'Synthetic terms only',h,actor) returning id into platform;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('object_nda',obj,1,'Synthetic terms only',h,actor) returning id into nda;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('buyer_fee',obj,1,'Synthetic terms only',h,actor) returning id into fee;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,buyer_fee_version,fee_actions)
 values(p,rev,platform,nda,fee,array['bod']);
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'detail') is distinct from 'platform_nda_verplicht' then raise exception 'Platform gate not enforced';end if;
 if bito_portal_private.versioned_agreement_status(issuer,'http-pending',p,rev,'detail') is distinct from 'geen_toegang' then raise exception 'Pending account allowed';end if;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-versioned-fixture','UTF8'));
 select id into strict media_id from bito_portal_private.media_releases where publication_id=p and revision=rev;
 if bito_portal_private.runtime_offer_detail(issuer,subject,p) is not null or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) then raise exception 'Unaccepted platform NDA allowed data';end if;
 nda_cmd:=jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',rev);
 fee_cmd:=jsonb_build_object('actie','lezen','soort','buyer_fee','id',p,'revision',rev);
 begin
  perform bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'platform_nda_required' then raise;end if;end;
 perform bito_portal_private.runtime_platform_nda(issuer,subject,jsonb_build_object('actie','bevestigen','versie',platform,'hash',h,'bevoegd',true,'akkoord',true));
 begin
  perform bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'object_nda_required' then raise;end if;end;
 if exists(select 1 from unnest(array['detail','media','brochure','interesse','introductie','bezichtiging','bod']) x(action) where bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,x.action) is distinct from 'object_nda_verplicht') then raise exception 'Object NDA gate missing on an action';end if;
 if not exists(select 1 from bito_portal_private.runtime_locked_offers(issuer,subject,null,p,1)) or bito_portal_private.runtime_offer_detail(issuer,subject,p) is not null then raise exception 'Locked discovery incorrect';end if;
 if exists(select 1 from bito_portal_private.agreement_terms(issuer,subject,p,rev,'nda')) then raise exception 'Legacy terms exposed for converted publication';end if;
 if bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd)->>'status' is distinct from 'akkoord_verplicht' then raise exception 'NDA initially not required';end if;
 cmd:=nda_cmd||jsonb_build_object('actie','bevestigen','versie',nda,'hash',h,'bevoegd',true,'akkoord',true);
 result:=bito_portal_private.runtime_object_terms(issuer,subject,cmd);nda_proof:=(result->>'bewijs')::uuid;
 if nda_proof is null or bito_portal_private.runtime_object_terms(issuer,subject,cmd) is distinct from result then raise exception 'NDA acceptance not idempotent';end if;
 if jsonb_array_length(bito_portal_private.runtime_own_receipts(issuer,subject,null,nda_proof))<>1 or bito_portal_private.runtime_own_receipts(issuer,subject,null,nda_proof)->0->>'partij' is null then raise exception 'Exact own receipt missing';end if;
 if jsonb_array_length(bito_portal_private.runtime_relation_receipts(actor,party,null,nda_proof))<>1 then raise exception 'Exact relation receipt missing';end if;
 if jsonb_array_length(bito_portal_private.runtime_relation_receipts(actor,'00000000-0000-4000-8000-000000000010',null,nda_proof))<>0 and party<>'00000000-0000-4000-8000-000000000010' then raise exception 'Wrong relation receipt disclosed';end if;
 begin perform bito_portal_private.runtime_own_receipts(issuer,'http-pending',null,nda_proof);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_relation_receipts('00000000-0000-4000-8000-000000000002',party,null,nda_proof);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 if exists(select 1 from unnest(array['detail','media','brochure','interesse','introductie','bezichtiging']) x(action) where bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,x.action) is distinct from 'toegestaan') then raise exception 'Fee blocked a non-fee action';end if;
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'bod') is distinct from 'fee_verplicht' then raise exception 'Bid fee gate missing';end if;
 if bito_portal_private.runtime_offer_detail(issuer,subject,p) is null or not exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev) where data=convert_to('%PDF-versioned-fixture','UTF8')) or not exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id) where mime='image/png' and data=(select data from bito_portal_private.prepared_media where id='30000000-0000-4000-8000-000000000061' and mime='image/png')) then raise exception 'Authorized read routes failed';end if;
 if bito_portal_private.runtime_bid_api(issuer,subject,jsonb_build_object('actie','bod_status','id',p,'revision',rev))->>'status' is distinct from 'fee_verplicht' then raise exception 'Bid endpoint did not enforce fee';end if;
 if bito_portal_private.runtime_interest_api(issuer,subject,jsonb_build_object('actie','bezichtiging_status','id',p,'revision',rev))->>'status' is distinct from 'toegestaan' then raise exception 'Viewing endpoint incorrectly gated';end if;
 result:=bito_portal_private.runtime_interest_api(issuer,subject,jsonb_build_object('actie','interesse','id',p,'revision',rev));
 if result->>'bewijs' is null then raise exception 'Interest endpoint failed';end if;
 cmd:=fee_cmd||jsonb_build_object('actie','bevestigen','versie',fee,'hash',h,'bevoegd',true,'akkoord',true);
 result:=bito_portal_private.runtime_object_terms(issuer,subject,cmd);fee_proof:=(result->>'bewijs')::uuid;
 if fee_proof is null or bito_portal_private.runtime_object_terms(issuer,subject,cmd) is distinct from result then raise exception 'Fee acceptance not idempotent';end if;
 if exists(select 1 from unnest(array['detail','media','brochure','interesse','introductie','bezichtiging','bod']) x(action) where bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,x.action) is distinct from 'toegestaan') then raise exception 'Valid agreements not recognized';end if;
 if bito_portal_private.runtime_bid_api(issuer,subject,jsonb_build_object('actie','bod_status','id',p,'revision',rev))->>'status' is distinct from 'toegestaan' then raise exception 'Accepted fee not recognized by bid endpoint';end if;
 old_media:=media_id;
 -- Unchanged terms across a genuine new publication revision.
 old_rev:=rev;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',(w->'concept'->>'revision')::integer));
 rev:=(w->'concept'->>'revision')::integer;
 if bito_portal_private.agreement_status(issuer,subject,p,rev,'detail') is distinct from 'niet_ingesteld' or bito_portal_private.runtime_offer_detail(issuer,subject,p) is not null then raise exception 'Missing converted pin fell back to old gate';end if;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,buyer_fee_version,fee_actions)
 values(p,rev,platform,nda,fee,array['bod']);
 begin
  perform bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 nda_cmd:=nda_cmd||jsonb_build_object('revision',rev);fee_cmd:=fee_cmd||jsonb_build_object('revision',rev);
 if bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd)->>'bewijs' is distinct from nda_proof::text or bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd)->>'bewijs' is distinct from fee_proof::text then raise exception 'Unchanged agreements lost on republication';end if;
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,old_rev,'brochure') is distinct from 'geen_toegang' or bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'Republication gate incorrect';end if;
 insert into bito_portal_private.released_brochures(publication_id,revision,data) values(p,rev,convert_to('%PDF-versioned-new','UTF8'));
 select id into strict media_id from bito_portal_private.media_releases where publication_id=p and revision=rev;
 if not exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev) where data=convert_to('%PDF-versioned-new','UTF8')) or not exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,rev,media_id)) or exists(select 1 from bito_portal_private.runtime_media_bytes(issuer,subject,p,old_rev,old_media)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,old_rev)) then raise exception 'Republication download access incorrect';end if;
 -- Change fee only, retain accepted NDA.
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('buyer_fee',obj,2,'Synthetic revised terms',h2,actor) returning id into fee2;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',(w->'concept'->>'revision')::integer));
 rev:=(w->'concept'->>'revision')::integer;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,buyer_fee_version,fee_actions)
 values(p,rev,platform,nda,fee2,array['bod']);
 nda_cmd:=nda_cmd||jsonb_build_object('revision',rev);fee_cmd:=fee_cmd||jsonb_build_object('revision',rev);
 if bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd)->>'bewijs' is distinct from nda_proof::text or bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd)->>'status' is distinct from 'akkoord_verplicht' then raise exception 'Independent fee version change failed';end if;
 begin
  perform bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd||jsonb_build_object('actie','bevestigen','versie',fee,'hash',h,'bevoegd',true,'akkoord',true));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'bod') is distinct from 'fee_verplicht' or bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'brochure') is distinct from 'toegestaan' then raise exception 'Fee change blocked information or allowed bid';end if;
 result:=bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd||jsonb_build_object('actie','bevestigen','versie',fee2,'hash',h2,'bevoegd',true,'akkoord',true));
 fee2_proof:=(result->>'bewijs')::uuid;
 if fee2_proof is null or fee2_proof=fee_proof then raise exception 'New fee proof absent';end if;
 -- Change NDA only, retain fee once the new NDA is accepted.
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('object_nda',obj,2,'Synthetic revised terms',h2,actor) returning id into nda2;
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','pauzeren','id',p,'expectedRevision',rev));
 w:=bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('objectId',obj,'actie','publiceren','id',p,'expectedRevision',(w->'concept'->>'revision')::integer));
 rev:=(w->'concept'->>'revision')::integer;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,buyer_fee_version,fee_actions)
 values(p,rev,platform,nda2,fee2,array['bod']);
 nda_cmd:=nda_cmd||jsonb_build_object('revision',rev);fee_cmd:=fee_cmd||jsonb_build_object('revision',rev);
 if bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd)->>'status' is distinct from 'akkoord_verplicht' then raise exception 'New NDA not required';end if;
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'media') is distinct from 'object_nda_verplicht' then raise exception 'New NDA did not block media';end if;
 perform bito_portal_private.runtime_object_terms(issuer,subject,nda_cmd||jsonb_build_object('actie','bevestigen','versie',nda2,'hash',h2,'bevoegd',true,'akkoord',true));
 if bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd)->>'bewijs' is distinct from fee2_proof::text then raise exception 'NDA change incorrectly reset fee';end if;
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'NDA change reset valid fee';end if;
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(fee2_proof,actor,'Synthetic withdrawal');
 if bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,'bod') is distinct from 'fee_verplicht' then raise exception 'Withdrawn fee proof allowed bid';end if;
 perform bito_portal_private.revoke_exclusive_mandate(actor,obj,mandate,'fixture termination');
 begin
  perform bito_portal_private.runtime_object_terms(issuer,subject,fee_cmd);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 if exists(select 1 from unnest(array['detail','media','brochure','interesse','introductie','bezichtiging','bod']) x(action) where bito_portal_private.versioned_agreement_status(issuer,subject,p,rev,x.action) is distinct from 'geen_toegang') then raise exception 'Terminated mandate allowed action';end if;
 if has_function_privilege('authenticated','bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text)','EXECUTE') then raise exception 'Versioned gate role boundary';end if;
 if bito_portal_private.runtime_offer_detail(issuer,subject,p) is not null or exists(select 1 from bito_portal_private.runtime_offers(issuer,subject,null,p,1)) or exists(select 1 from bito_portal_private.runtime_brochure(issuer,subject,p,rev)) then raise exception 'Terminated mandate allowed actual read';end if;
 begin
  perform bito_portal_private.runtime_bid_api(issuer,subject,jsonb_build_object('actie','bod_status','id',p,'revision',rev));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'bid_not_available' then raise;end if;end;
 if (select count(*) from bito_portal_private.terms_evidence where id in (nda_proof,fee_proof,fee2_proof))<>3 then raise exception 'Historical proofs lost';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_object_terms(text,text,jsonb)','EXECUTE') or has_table_privilege('portal_ci_terms_worker','bito_portal_private.terms_evidence','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Object terms role boundary';end if;
end $assert_object_terms$;
rollback;
select 'PASS: object NDA and fee independent versions, republication reuse, historical proofs and mandate denial' as result;
