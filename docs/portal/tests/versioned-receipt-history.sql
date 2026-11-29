\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Capture immutable party labels at acceptance; never backfill historic names
-- from mutable CRM data. Legal entity particulars are a future production mapping.
alter table bito_portal_private.terms_evidence add column party_snapshot text,add column contact_snapshot text;
create role portal_ci_receipt_executor nologin noinherit nobypassrls;
create role portal_ci_receipt_internal_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_receipt_internal_worker;
grant usage on schema bito_portal_private,public to portal_ci_receipt_executor;
grant select(id,label,soft_deleted_at) on public.relaties to portal_ci_receipt_executor;
grant select(id,label,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_receipt_executor;
grant select(user_id,role) on public.user_roles to portal_ci_receipt_executor;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.terms_versions,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals to portal_ci_receipt_executor;
create policy receipt_relations on public.relaties for select to portal_ci_receipt_executor using(true);
create policy receipt_contacts on public.relatie_contactpersonen for select to portal_ci_receipt_executor using(true);
create policy receipt_accounts on bito_portal_private.accounts for select to portal_ci_receipt_executor using(true);
create policy receipt_settings on bito_portal_private.settings for select to portal_ci_receipt_executor using(true);
create policy receipt_versions on bito_portal_private.terms_versions for select to portal_ci_receipt_executor using(true);
create policy receipt_evidence on bito_portal_private.terms_evidence for select to portal_ci_receipt_executor using(true);
create policy receipt_withdrawals on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_receipt_executor using(true);
create function bito_portal_private.snapshot_terms_party()
returns trigger language plpgsql security definer set search_path='' as $snapshot$
begin
 select r.label,c.label into new.party_snapshot,new.contact_snapshot
 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id and c.portal_ci_actief
 where r.id=new.relation_id and c.id=new.contact_id;
 if new.party_snapshot is null or length(trim(new.party_snapshot)) not between 1 and 250 or new.contact_snapshot is null or length(trim(new.contact_snapshot)) not between 1 and 250 then raise exception 'terms_not_available';end if;
 return new;
end $snapshot$;
create trigger snapshot_terms_party before insert on bito_portal_private.terms_evidence for each row execute function bito_portal_private.snapshot_terms_party();
-- Internal relation history and investor's own historical proofs share only a
-- projection, not authority. Never returns another account's evidence.
create function bito_portal_private.receipt_history_projection(p_rel uuid,p_account uuid,p_contact uuid,p_after uuid,p_proof uuid)
returns jsonb language sql stable security invoker set search_path='' as $projection$
 select coalesce(jsonb_agg(q.item order by q.id),'[]'::jsonb)
 from (
  select e.id,jsonb_build_object('bewijs',e.id,'soort',v.kind,'objectId',v.object_id,'voorwaardenId',v.id,'versie',v.version_no,'hash',e.terms_hash,'tekst',v.terms,'partij',e.party_snapshot,'contact',e.contact_snapshot,'datum',e.accepted_at,'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) item
  from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
  where e.relation_id=p_rel and (p_account is null or (e.account_id=p_account and e.contact_id=p_contact))
  and (p_after is null or e.id>p_after) and (p_proof is null or e.id=p_proof) order by e.id limit 26
 ) q
$projection$;
create function bito_portal_private.runtime_own_receipts(p_issuer text,p_subject text,p_after uuid,p_proof uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $own$
declare a bito_portal_private.accounts%rowtype;
begin
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
 join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=ac.contactpersoon_id and c.relatie_id=ac.relatie_id and c.portal_ci_actief
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 return bito_portal_private.receipt_history_projection(a.relatie_id,a.id,a.contactpersoon_id,p_after,p_proof);
end $own$;
create function bito_portal_private.runtime_relation_receipts(p_actor uuid,p_rel uuid,p_after uuid,p_proof uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $relation$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_rel is null or not exists(select 1 from public.relaties where id=p_rel) then raise exception 'relation_not_available' using errcode='42501';end if;
 return bito_portal_private.receipt_history_projection(p_rel,null,null,p_after,p_proof);
end $relation$;
grant create on schema bito_portal_private to portal_ci_receipt_executor;
alter function bito_portal_private.snapshot_terms_party() owner to portal_ci_receipt_executor;
alter function bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid) owner to portal_ci_receipt_executor;
alter function bito_portal_private.runtime_own_receipts(text,text,uuid,uuid) owner to portal_ci_receipt_executor;
alter function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) owner to portal_ci_receipt_executor;
revoke create on schema bito_portal_private from portal_ci_receipt_executor;
revoke all on function bito_portal_private.snapshot_terms_party(),bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid),bito_portal_private.runtime_own_receipts(text,text,uuid,uuid),bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_own_receipts(text,text,uuid,uuid) to portal_ci_terms_worker;
grant execute on function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) to portal_ci_receipt_internal_worker;
commit;
