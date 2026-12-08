\set ON_ERROR_STOP on
-- Run only after the existing full disposable integration suite.
-- The candidate and every new agreement roll back. Never run on hosted DB.
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or current_user<>'postgres'
 or not exists(select 1 from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http')
 or not exists(select 1 from pg_roles where rolname='portal_ci_object_terms_executor' and not rolcanlogin)
 then raise exception 'Not disposable receipt fixture';end if;
end $guard$;
create temp table prior_receipt_function on commit drop as select oid,proowner,proacl,prosecdef from pg_proc where pronamespace='bito_portal_private'::regnamespace and proname in ('runtime_object_terms','receipt_history_projection');
create temp table prior_receipts on commit drop as select id,to_jsonb(e) as original from bito_portal_private.terms_evidence e;
alter table bito_portal_private.terms_evidence
 add column receipt_publication_id uuid,
 add column receipt_publication_revision integer,
 add column receipt_title text,
 add column receipt_region text,
 add column receipt_fee_bp integer,
 add constraint receipt_proposition_context_check check(
  (receipt_publication_id is null and receipt_publication_revision is null and receipt_title is null and receipt_region is null and receipt_fee_bp is null)
  or (receipt_publication_id is not null and receipt_publication_revision is not null and receipt_publication_revision>0
   and receipt_title is not null and length(trim(receipt_title)) between 1 and 160
   and receipt_region is not null and length(trim(receipt_region)) between 1 and 120
   and (receipt_fee_bp is null or receipt_fee_bp between 1 and 10000))
 );
-- Only the existing non-login, scoped terms executor may insert these
-- additional columns. Receipt readers already have table SELECT.
grant insert(receipt_publication_id,receipt_publication_revision,receipt_title,receipt_region,receipt_fee_bp)
 on bito_portal_private.terms_evidence to portal_ci_object_terms_executor;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_terms(p_issuer text, p_subject text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.receipt_history_projection(p_rel uuid, p_account uuid, p_contact uuid, p_after uuid, p_proof uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(q.item order by q.id),'[]'::jsonb)
 from (
  select e.id,jsonb_build_object('bewijs',e.id,'soort',v.kind,'objectId',v.object_id,'voorwaardenId',v.id,'versie',v.version_no,'hash',e.terms_hash,'tekst',v.terms,'partij',e.party_snapshot,'contact',e.contact_snapshot,'datum',e.accepted_at,'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) || case when b.registration_id is not null then jsonb_build_object('registratie',jsonb_build_object('bewijs',b.registration_id,'partij',b.verified_party,'gecontroleerdOp',b.reviewed_at)) else '{}'::jsonb end || case when e.replaces_evidence_id is not null or x.new_evidence_id is not null then jsonb_build_object('bewijsrevisie',e.evidence_revision,'vervangt',e.replaces_evidence_id,'vervangenDoor',x.new_evidence_id) else '{}'::jsonb end
   || case when e.receipt_publication_id is not null then jsonb_build_object('propositie',jsonb_build_object('publicatieId',e.receipt_publication_id,'revision',e.receipt_publication_revision,'titel',e.receipt_title,'regio',e.receipt_region)) else '{}'::jsonb end
   || case when e.receipt_fee_bp is not null then jsonb_build_object('percentageBp',e.receipt_fee_bp) else '{}'::jsonb end item
  from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
  left join bito_portal_private.onboarding_nda_bindings b on b.evidence_id=e.id and b.account_id=e.account_id and b.relation_id=e.relation_id and b.contact_id=e.contact_id
  left join bito_portal_private.onboarding_evidence_replacements x on x.old_evidence_id=e.id and x.account_id=e.account_id
  where e.relation_id=p_rel and (p_account is null or (e.account_id=p_account and e.contact_id=p_contact))
  and (p_after is null or e.id>p_after) and (p_proof is null or e.id=p_proof) order by e.id limit 26
 ) q
$function$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http';
 obj constant uuid:='20000000-0000-4000-8000-000000000161';
 actor constant uuid:='00000000-0000-4000-8000-000000000001';
 p uuid; rev integer; ttl text; region text; a uuid; rel uuid; contact uuid; nd uuid; fee uuid; k text; cmd jsonb; w jsonb; proof uuid; first_receipt jsonb; fee_receipt jsonb; expected_bp integer;
begin
 if (select count(*) from prior_receipt_function)<>2 or exists(select 1 from prior_receipt_function f left join pg_proc n on n.oid=f.oid where n.oid is null or n.proowner is distinct from f.proowner or n.proacl is distinct from f.proacl or n.prosecdef is distinct from f.prosecdef) then raise exception 'Receipt function privileges changed';end if;
 if exists(select 1 from prior_receipts r join bito_portal_private.terms_evidence e using(id) where to_jsonb(e)-array['receipt_publication_id','receipt_publication_revision','receipt_title','receipt_region','receipt_fee_bp'] is distinct from r.original) then raise exception 'Historical evidence changed';end if;
 if exists(select 1 from bito_portal_private.terms_evidence where receipt_title is not null or receipt_fee_bp is not null) then raise exception 'Unexpected legacy backfill';end if;
 if has_column_privilege('authenticated','bito_portal_private.terms_evidence','receipt_title','SELECT') or has_column_privilege('anon','bito_portal_private.terms_evidence','receipt_title','SELECT') or has_column_privilege('portal_ci_object_terms_executor','bito_portal_private.terms_evidence','receipt_title','UPDATE') then raise exception 'Receipt field privilege boundary';end if;
 select ac.id,ac.relatie_id,ac.contactpersoon_id into strict a,rel,contact from bito_portal_private.accounts ac where identity_issuer=issuer and identity_subject=sub;
 select x.id,x.released_revision,v.titel,v.regio into strict p,rev,ttl,region from bito_portal_private.publications x join bito_portal_private.publication_versions v on v.publication_id=x.id and v.revision=x.released_revision where x.object_id=obj and x.status='gepubliceerd';
 foreach k in array array['object_nda','buyer_fee'] loop
  cmd:=jsonb_build_object('actie','lezen','soort',k,'id',p,'revision',rev);
  w:=bito_portal_private.runtime_object_terms(issuer,sub,cmd);
  if w->>'status' is distinct from 'akkoord_verplicht' then raise exception 'Expected new synthetic agreement: %',k;end if;
  cmd:=cmd||jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','bevoegd',true,'akkoord',true);
  w:=bito_portal_private.runtime_object_terms(issuer,sub,cmd);proof:=(w->>'bewijs')::uuid;
  if proof is null or (bito_portal_private.runtime_object_terms(issuer,sub,cmd)->>'bewijs')::uuid is distinct from proof then raise exception 'Acceptance not idempotent';end if;
  if k='object_nda' then nd:=proof;else fee:=proof;expected_bp:=(w->>'percentageBp')::integer;end if;
  if not exists(select 1 from bito_portal_private.terms_evidence e where e.id=proof and e.receipt_publication_id=p and e.receipt_publication_revision=rev and e.receipt_title=ttl and e.receipt_region=region and e.receipt_fee_bp is not distinct from case when k='buyer_fee' then expected_bp else null end) then raise exception 'Snapshot missing or incorrect: %',k;end if;
 end loop;
 first_receipt:=bito_portal_private.runtime_own_receipts(issuer,sub,null,nd);
 fee_receipt:=bito_portal_private.runtime_own_receipts(issuer,sub,null,fee);
 if jsonb_array_length(first_receipt)<>1 or first_receipt->0->'propositie' is distinct from jsonb_build_object('publicatieId',p,'revision',rev,'titel',ttl,'regio',region) or first_receipt->0 ? 'percentageBp' then raise exception 'NDA history projection mismatch';end if;
 if expected_bp is null or jsonb_array_length(fee_receipt)<>1 or fee_receipt->0->'propositie' is distinct from first_receipt->0->'propositie' or (fee_receipt->0->>'percentageBp')::integer is distinct from expected_bp then raise exception 'Fee history projection mismatch';end if;
 if bito_portal_private.receipt_history_projection(rel,gen_random_uuid(),contact,null,fee) is distinct from '[]'::jsonb then raise exception 'Cross-account evidence leaked';end if;
 if bito_portal_private.runtime_relation_receipts(actor,rel,null,fee) is distinct from fee_receipt then raise exception 'Existing CRM relationship receipt mismatch';end if;
 -- Pause through the real CRM command, rather than rewriting the released
 -- publication/version or historical evidence. History remains personal.
 perform bito_portal_private.runtime_internal_publication(actor,obj,jsonb_build_object('actie','pauzeren','objectId',obj,'id',p,'expectedRevision',rev));
 if bito_portal_private.runtime_own_receipts(issuer,sub,null,nd) is distinct from first_receipt or bito_portal_private.runtime_own_receipts(issuer,sub,null,fee) is distinct from fee_receipt then raise exception 'History changed after publication paused';end if;
 if exists(select 1 from prior_receipts r join bito_portal_private.terms_evidence e using(id) where to_jsonb(e)-array['receipt_publication_id','receipt_publication_revision','receipt_title','receipt_region','receipt_fee_bp'] is distinct from r.original) then raise exception 'Historical evidence changed by new acceptances';end if;
end $test$;
rollback;
select 'PASS: historical receipt context, original proofs, fee, idempotency, account scope, CRM history and paused release' as result;
