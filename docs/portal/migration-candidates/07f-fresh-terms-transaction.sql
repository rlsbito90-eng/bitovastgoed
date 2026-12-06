-- Review-only fresh-schema candidate. Apply after 07e, only in disposable rollback.
-- Preserve row-first lock order; no worker grants or elevated function owners.
create function bito_portal_private.lock_current_release(p_id uuid,p_revision integer)
returns uuid language plpgsql volatile set search_path='' as $release$
declare obj uuid;
begin
 select p.object_id into obj from bito_portal_private.publications p
 where p.id=p_id and p.status='gepubliceerd' and p.released_revision=p_revision for share of p;
 return obj;
end $release$;
revoke all on function bito_portal_private.lock_current_release(uuid,integer) from public,anon,authenticated,service_role;

create or replace function bito_portal_private.runtime_object_terms(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql set search_path='' as $object_terms$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer; obj uuid;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz; fee_bps integer; snapshot_titel text; snapshot_regio text;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 if action='bevestigen' then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available' using errcode='42501';end if;
 end if;
 perform pg_advisory_xact_lock(739128,1);
 if obj is not null then perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));end if;
 select x.titel,x.regio into snapshot_titel,snapshot_regio from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev;
 if not found then raise exception 'terms_not_available' using errcode='42501';end if;
 platform:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,'{"actie":"lezen"}');
 if platform->>'status' is distinct from 'geaccepteerd' then raise exception 'platform_nda_required';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if not found or platform->>'versie' is distinct from pin.platform_version::text then raise exception 'terms_not_available';end if;
 if k='buyer_fee' and pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then raise exception 'object_nda_required';end if;
 target:=case when k='object_nda' then pin.object_nda_version else pin.buyer_fee_version end;
 if target is null then
  if action='bevestigen' then raise exception 'terms_not_available';end if;
  return jsonb_build_object('id',p,'revision',rev,'soort',k,'status','niet_verplicht','versie',null,'hash',null,'tekst',null,'bewijs',null,'datum',null);
 end if;
 select * into v from bito_portal_private.terms_versions where id=target and kind=k and valid_from<=now();
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 if k='buyer_fee' then select basis_points into fee_bps from bito_portal_private.object_fee_metadata where terms_id=v.id;end if;
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   if obj is distinct from v.object_id or snapshot_titel is null or snapshot_regio is null then raise exception 'receipt_context_not_available';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until,receipt_publication_id,receipt_publication_revision,receipt_title,receipt_region,receipt_fee_bp)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until,p,rev,snapshot_titel,snapshot_regio,fee_bps) returning id into proof;
  end if;
 end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'nummer',v.version_no,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at)||case when fee_bps is null then '{}'::jsonb else jsonb_build_object('percentageBp',fee_bps) end;
end $object_terms$;
revoke all on function bito_portal_private.runtime_object_terms(text,text,jsonb) from public,anon,authenticated,service_role;
