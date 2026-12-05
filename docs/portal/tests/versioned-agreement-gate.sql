\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Read-only decision gate, parallel to existing gates until cutover is verified.
-- No terms text or internal evidence IDs are returned. No permission is granted
-- by a proof alone; every decision starts with the existing mandate-aware gate.
create role portal_ci_versioned_gate_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_versioned_gate_executor;
grant select on bito_portal_private.accounts,bito_portal_private.terms_release_pins,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals to portal_ci_versioned_gate_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_versioned_gate_executor;
grant execute on function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) to portal_ci_versioned_gate_executor;
create policy versioned_gate_accounts on bito_portal_private.accounts for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_relations on public.relaties for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_pins on bito_portal_private.terms_release_pins for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_versions on bito_portal_private.terms_versions for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_withdrawals on bito_portal_private.terms_version_withdrawals for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_evidence on bito_portal_private.terms_evidence for select to portal_ci_versioned_gate_executor using(true);
create policy versioned_gate_evidence_withdrawals on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_versioned_gate_executor using(true);

create function bito_portal_private.versioned_agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language plpgsql stable security definer set search_path='' as $versioned_gate$
declare a bito_portal_private.accounts%rowtype;
 pin bito_portal_private.terms_release_pins%rowtype;
 current_platform uuid; v_id uuid;
begin
 if p_id is null or p_revision is null or p_revision<1 or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) x where x.id=p_id and x.revision=p_revision) then return 'geen_toegang';end if;
 select ac.* into a from bito_portal_private.accounts ac join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then return 'geen_toegang';end if;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 -- No fallback to an older platform version after expiry or withdrawal.
 select id into current_platform from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if current_platform is distinct from pin.platform_version then return 'niet_ingesteld';end if;
 foreach v_id in array array[pin.platform_version,pin.object_nda_version,pin.buyer_fee_version] loop
  if v_id is not null and not exists(
   select 1 from bito_portal_private.terms_versions v
   where v.id=v_id and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
   and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
  ) then return 'niet_ingesteld';end if;
 end loop;
 if bito_portal_private.current_object_terms(pin.platform_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'platform_nda_verplicht';end if;
 if pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'object_nda_verplicht';end if;
 if pin.buyer_fee_version is not null and p_action=any(pin.fee_actions) and bito_portal_private.current_object_terms(pin.buyer_fee_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'fee_verplicht';end if;
 return 'toegestaan';
end $versioned_gate$;
grant create on schema bito_portal_private to portal_ci_versioned_gate_executor;
alter function bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) owner to portal_ci_versioned_gate_executor;
revoke create on schema bito_portal_private from portal_ci_versioned_gate_executor;
revoke all on function bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) to portal_ci_terms_worker;
commit;
