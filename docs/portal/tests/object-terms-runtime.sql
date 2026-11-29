\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Parallel proof-of-concept; does not replace the current publication gates.
create role portal_ci_object_terms_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_object_terms_executor;
grant select on bito_portal_private.accounts,bito_portal_private.terms_release_pins,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals to portal_ci_object_terms_executor;
grant insert(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until) on bito_portal_private.terms_evidence to portal_ci_object_terms_executor;
grant execute on function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.runtime_platform_nda(text,text,jsonb) to portal_ci_object_terms_executor;
create policy object_terms_accounts on bito_portal_private.accounts for select to portal_ci_object_terms_executor using(true);
create policy object_terms_pins on bito_portal_private.terms_release_pins for select to portal_ci_object_terms_executor using(true);
create policy object_terms_versions on bito_portal_private.terms_versions for select to portal_ci_object_terms_executor using(kind in ('object_nda','buyer_fee'));
create policy object_terms_withdrawals on bito_portal_private.terms_version_withdrawals for select to portal_ci_object_terms_executor using(true);
create policy object_terms_evidence on bito_portal_private.terms_evidence for select to portal_ci_object_terms_executor using(exists(select 1 from bito_portal_private.terms_versions v where v.id=version_id));
create policy object_terms_evidence_insert on bito_portal_private.terms_evidence for insert to portal_ci_object_terms_executor with check(exists(select 1 from bito_portal_private.terms_versions v where v.id=version_id));
create policy object_terms_evidence_withdrawals on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_object_terms_executor using(true);

create function bito_portal_private.current_object_terms(p_version uuid,p_account uuid,p_relation uuid,p_contact uuid)
returns uuid language sql stable security invoker set search_path='' as $current_proof$
 select e.id from bito_portal_private.terms_evidence e
 join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
 where e.version_id=p_version and e.account_id=p_account and e.relation_id=p_relation and e.contact_id=p_contact
 and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
 and e.authority_attested and e.accepted_at>=v.valid_from and e.accepted_at<=now()
 and (e.valid_until is null or e.valid_until>now())
 and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
 and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)
$current_proof$;
revoke all on function bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) to portal_ci_object_terms_executor;

create function bito_portal_private.runtime_object_terms(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $object_terms$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev) then raise exception 'terms_not_available' using errcode='42501';end if;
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
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until) returning id into proof;
  end if;
 end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at);
end $object_terms$;
grant create on schema bito_portal_private to portal_ci_object_terms_executor;
alter function bito_portal_private.runtime_object_terms(text,text,jsonb) owner to portal_ci_object_terms_executor;
revoke create on schema bito_portal_private from portal_ci_object_terms_executor;
revoke all on function bito_portal_private.runtime_object_terms(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_object_terms(text,text,jsonb) to portal_ci_terms_worker;
commit;
