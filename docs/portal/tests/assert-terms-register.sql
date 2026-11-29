\set ON_ERROR_STOP on
begin;
do $$
declare actor constant uuid:='00000000-0000-4000-8000-000000000001';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 other_obj constant uuid:='20000000-0000-4000-8000-000000000171';
 a bito_portal_private.accounts%rowtype; p uuid; rev integer;
 platform uuid; fee uuid; foreign_fee uuid; proof uuid;
 h text:=encode(sha256(convert_to('Synthetic terms only','UTF8')),'hex');
 role_name text; table_name text;
begin
 select * into strict a from bito_portal_private.accounts where identity_subject='http-approved';
 select id,released_revision into strict p,rev from bito_portal_private.publications where object_id=obj;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('platform_nda',null,1,'Synthetic terms only',h,actor) returning id into platform;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('buyer_fee',obj,1,'Synthetic terms only',h,actor) returning id into fee;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
 values('buyer_fee',other_obj,1,'Synthetic terms only',h,actor) returning id into foreign_fee;
 begin
  insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
  values('platform_nda',null,1,'Synthetic terms only',h,actor);
  raise exception 'duplicate platform version accepted';
 exception when unique_violation then null;end;
 begin
  insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by)
  values('platform_nda',null,2,'Synthetic terms only',repeat('0',64),actor);
  raise exception 'wrong hash accepted';
 exception when check_violation then null;end;
 begin
  insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,buyer_fee_version,fee_actions)
  values(p,rev,platform,foreign_fee,array['bod']);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_terms_pin' then raise;end if;end;
 begin
  insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,fee_actions)
  values(p,rev,fee,array[]::text[]);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_terms_pin' then raise;end if;end;
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,buyer_fee_version,fee_actions)
 values(p,rev,platform,fee,array['bod']);
 insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested)
 values(platform,h,a.id,a.relatie_id,a.contactpersoon_id,true) returning id into proof;
 begin
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested)
  values(fee,repeat('0',64),a.id,a.relatie_id,a.contactpersoon_id,true);
  raise exception 'wrong evidence hash accepted';
 exception when foreign_key_violation then null;end;
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(proof,actor,'Synthetic withdrawal');
 if not exists(select 1 from bito_portal_private.terms_evidence where id=proof and terms_hash=h) then raise exception 'historical evidence lost';end if;
 foreach role_name in array array['anon','authenticated','service_role','portal_ci_offer_reader','portal_ci_agreement_user','portal_ci_internal_publication','portal_ci_agreement_executor'] loop
  foreach table_name in array array['terms_versions','terms_version_withdrawals','terms_release_pins','terms_evidence','terms_evidence_withdrawals'] loop
   if has_table_privilege(role_name,'bito_portal_private.'||table_name,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'terms register role boundary';end if;
  end loop;
 end loop;
end $$;
rollback;
select 'PASS: independent terms register scope, hash integrity, history and role isolation' as result;
