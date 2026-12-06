-- Bito Connect: historical proposition context, isolated review candidate.
-- STAGING ONLY: exact previously reviewed synthetic Supabase project omdxaxicsolspjzbsjfb.
-- Never execute on production. All access remains closed; preserves existing evidence.
-- No data backfill, no account activation, no transport login changes.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
 if current_database() <> 'postgres' or current_user <> 'postgres'
 or md5(pg_get_functiondef('bito_portal_private.runtime_object_terms(text,text,jsonb)'::regprocedure)) <> '6f49b180d233e18db1188a16ce1b5e9e'
 or md5(pg_get_functiondef('bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid)'::regprocedure)) <> 'eaca74724796676be36d0e2075837306'
 or exists(select 1 from bito_portal_private.settings where enabled)
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' and rolcanlogin)
 or exists(select 1 from pg_stat_activity where left(usename::text,12)='bito_portal_')
 or not exists(select 1 from bito_portal_private.publications where id='b51a8ba7-a15c-44d3-80f3-df94194dc6d3' and status='gepauzeerd' and revision=4 and released_revision=3)
 or not exists(select 1 from bito_portal_private.accounts where id='0c07cdcf-5e89-4055-b556-8b49f48e1e3a' and status='opgeschort' and revision=2)
 then raise exception 'Isolated closed review guard failed'; end if;
end $guard$;
-- Require the complete known synthetic fixture and a closed platform.
do $extra_guard$
begin
 if (select count(*) from bito_portal_private.terms_evidence)<>3
 or (select count(*) from bito_portal_private.interest_events)<>3
 or (select count(*) from public.biedingen)<>1
 or (select count(*) from pg_class where relnamespace='bito_portal_private'::regnamespace and relkind in ('r','p'))<>46
 then raise exception 'Unexpected synthetic fixture';end if;
end $extra_guard$;
create temp table prior_receipt_context_evidence on commit drop as
 select id,to_jsonb(e) original from bito_portal_private.terms_evidence e;
create temp table prior_receipt_context_functions on commit drop as
 select oid,proowner,proacl,prosecdef from pg_proc where pronamespace='bito_portal_private'::regnamespace
 and proname in ('runtime_object_terms','receipt_history_projection');
-- Existing evidence remains untouched. New context lives on the same
-- append-only evidence row, and originates only from the authorized release.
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
 on bito_portal_private.terms_evidence to bito_connect_review_terms_executor;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_terms(p_issuer text, p_subject text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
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

-- Structural checks only. Full flow still needs a disposable database,
-- separate investor identities, release/rename/revoke and receipt/PDF tests.
do $verify$
begin
 if exists(select 1 from bito_portal_private.terms_evidence where receipt_publication_id is not null or receipt_title is not null or receipt_fee_bp is not null)
 then raise exception 'Unexpected historical backfill';end if;
 if not has_column_privilege('bito_connect_review_terms_executor','bito_portal_private.terms_evidence','receipt_title','INSERT')
 or has_column_privilege('bito_connect_review_receipt_executor','bito_portal_private.terms_evidence','receipt_title','INSERT')
 or has_column_privilege('bito_connect_review_terms_executor','bito_portal_private.terms_evidence','receipt_title','UPDATE')
 or has_column_privilege('anon','bito_portal_private.terms_evidence','receipt_title','SELECT')
 or has_column_privilege('authenticated','bito_portal_private.terms_evidence','receipt_title','SELECT')
 then raise exception 'Receipt context privilege boundary';end if;
end $verify$;
do $final_verify$
begin
 if (select count(*) from prior_receipt_context_evidence)<>(select count(*) from bito_portal_private.terms_evidence)
 or exists(select 1 from prior_receipt_context_evidence r left join bito_portal_private.terms_evidence e using(id)
 where e.id is null or to_jsonb(e)-array['receipt_publication_id','receipt_publication_revision','receipt_title','receipt_region','receipt_fee_bp'] is distinct from r.original)
 then raise exception 'Historical evidence changed';end if;
 if (select count(*) from prior_receipt_context_functions)<>2 or exists(select 1 from prior_receipt_context_functions f left join pg_proc n on n.oid=f.oid where n.oid is null or n.proowner is distinct from f.proowner or n.proacl is distinct from f.proacl or n.prosecdef is distinct from f.prosecdef)
 then raise exception 'Function ownership or privileges changed';end if;
 if exists(select 1 from bito_portal_private.settings where enabled)
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' and rolcanlogin)
 or exists(select 1 from pg_stat_activity where left(usename::text,12)='bito_portal_')
 then raise exception 'Closed staging boundary changed';end if;
end $final_verify$;
commit;
