\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Historical party data comes exclusively from the independently reviewed
-- registration binding, never from mutable CRM fields or another agreement.
grant select(registration_id,evidence_id,account_id,relation_id,contact_id,verified_party,reviewed_at) on bito_portal_private.onboarding_nda_bindings to portal_ci_receipt_executor;
create policy receipt_registration_binding on bito_portal_private.onboarding_nda_bindings for select to portal_ci_receipt_executor using(true);
create or replace function bito_portal_private.receipt_history_projection(p_rel uuid,p_account uuid,p_contact uuid,p_after uuid,p_proof uuid)
returns jsonb language sql stable security invoker set search_path='' as $projection$
 select coalesce(jsonb_agg(q.item order by q.id),'[]'::jsonb)
 from (
  select e.id,jsonb_build_object('bewijs',e.id,'soort',v.kind,'objectId',v.object_id,'voorwaardenId',v.id,'versie',v.version_no,'hash',e.terms_hash,'tekst',v.terms,'partij',e.party_snapshot,'contact',e.contact_snapshot,'datum',e.accepted_at,'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) || case when b.registration_id is not null then jsonb_build_object('registratie',jsonb_build_object('bewijs',b.registration_id,'partij',b.verified_party,'gecontroleerdOp',b.reviewed_at)) else '{}'::jsonb end item
  from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
  left join bito_portal_private.onboarding_nda_bindings b on b.evidence_id=e.id and b.account_id=e.account_id and b.relation_id=e.relation_id and b.contact_id=e.contact_id
  where e.relation_id=p_rel and (p_account is null or (e.account_id=p_account and e.contact_id=p_contact))
  and (p_after is null or e.id>p_after) and (p_proof is null or e.id=p_proof) order by e.id limit 26
 ) q
$projection$;
commit;
