\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Reactivation is a separate access decision, not a new electronic signature.
create table bito_portal_private.onboarding_reactivations(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 registration_id uuid not null references bito_portal_private.onboarding_nda_bindings(registration_id),
 evidence_id uuid not null references bito_portal_private.terms_evidence(id),
 old_revision integer not null check(old_revision>=0),
 new_revision integer not null check(new_revision=old_revision+1),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 unique(account_id,new_revision)
);
alter table bito_portal_private.onboarding_reactivations enable row level security;
revoke all on bito_portal_private.onboarding_reactivations from public,anon,authenticated,service_role,portal_ci_review,portal_ci_registration,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_onboarding_review_worker;
grant select,insert on bito_portal_private.onboarding_reactivations to portal_ci_onboarding_review_executor;
create policy reactivation_read on bito_portal_private.onboarding_reactivations for select to portal_ci_onboarding_review_executor using(true);
create policy reactivation_insert on bito_portal_private.onboarding_reactivations for insert to portal_ci_onboarding_review_executor with check(true);
grant select on bito_portal_private.terms_evidence_withdrawals to portal_ci_onboarding_review_executor;
create policy reactivation_withdrawal_read on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_onboarding_review_executor using(true);
alter table bito_portal_private.access_events drop constraint access_events_event_type_check;
alter table bito_portal_private.access_events add constraint access_events_event_type_check check(event_type in ('aanvraag','goedgekeurd','afgewezen','opgeschort','ingetrokken','koppeling_gewijzigd','herbeoordelen','registratie_correctie','heractiveerd'));

-- Only an existing independently reviewed binding for the SAME legal scope
-- can be reused. No fallbacks to an older version or unbound evidence.
create function bito_portal_private.reusable_onboarding_binding(p_account uuid)
returns bito_portal_private.onboarding_nda_bindings
language sql stable security invoker set search_path='' as $reusable$
 select b.* from bito_portal_private.onboarding_nda_bindings b
 join bito_portal_private.accounts a on a.id=b.account_id and a.status='opgeschort' and a.relatie_id=b.relation_id and a.contactpersoon_id=b.contact_id
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=a.identity_issuer
 join public.relaties r on r.id=b.relation_id and r.soft_deleted_at is null and r.label=b.verified_party->>'naam'
 join public.relatie_contactpersonen c on c.id=b.contact_id and c.relatie_id=r.id and c.portal_ci_actief and c.label=b.verified_party->>'vertegenwoordiger'
 join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id and o.account_id=a.id and o.party=b.verified_party
 join bito_portal_private.terms_evidence e on e.id=b.evidence_id and e.account_id=a.id and e.relation_id=r.id and e.contact_id=c.id and e.version_id=o.version_id and e.terms_hash=o.terms_hash and e.accepted_at=o.accepted_at and e.authority_attested
 join bito_portal_private.terms_versions v on v.id=e.version_id and v.kind='platform_nda' and v.terms_hash=e.terms_hash
 where a.id=p_account and b.approved_revision<a.revision
 and b.approved_revision=(select max(last_binding.approved_revision) from bito_portal_private.onboarding_nda_bindings last_binding where last_binding.account_id=a.id)
 and v.id=(select x.id from bito_portal_private.terms_versions x where x.kind='platform_nda' and x.valid_from<=now() order by x.version_no desc limit 1)
 and exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id)
 and e.accepted_at>=v.valid_from and e.accepted_at<=now() and (v.valid_until is null or v.valid_until>now()) and (e.valid_until is null or e.valid_until>now())
 and not exists(select 1 from bito_portal_private.terms_version_withdrawals x where x.version_id=v.id)
 and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals x where x.evidence_id=e.id)
 order by b.approved_revision desc limit 1
$reusable$;
create or replace function bito_portal_private.require_onboarding_binding()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if new.status='goedgekeurd' and (old.status is distinct from new.status or old.revision is distinct from new.revision or old.relatie_id is distinct from new.relatie_id or old.contactpersoon_id is distinct from new.contactpersoon_id) then
  if not exists(select 1 from bito_portal_private.onboarding_nda_bindings b
   join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id
   join bito_portal_private.terms_evidence e on e.id=b.evidence_id
   where b.account_id=new.id and b.approved_revision=new.revision and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and b.reviewed_by=new.approved_by
   and o.account_id=new.id and o.account_revision=old.revision and o.version_id=e.version_id and o.terms_hash=e.terms_hash and o.accepted_at=e.accepted_at
   and e.account_id=new.id and e.relation_id=new.relatie_id and e.contact_id=new.contactpersoon_id) and not exists(select 1 from bito_portal_private.onboarding_reactivations x join bito_portal_private.onboarding_nda_bindings b on b.registration_id=x.registration_id and b.evidence_id=x.evidence_id where old.status='opgeschort' and x.account_id=new.id and x.old_revision=old.revision and x.new_revision=new.revision and x.reviewed_by=new.approved_by and b.account_id=new.id and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and old.relatie_id=new.relatie_id and old.contactpersoon_id=new.contactpersoon_id) then raise exception 'onboarding_binding_required';end if;
 end if;
 return new;
end $guard$;
create function bito_portal_private.runtime_reactivation_read(p_actor uuid,p_account uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $read$
declare a bito_portal_private.accounts%rowtype; b bito_portal_private.onboarding_nda_bindings%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into a from bito_portal_private.accounts where id=p_account and status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into b from bito_portal_private.reusable_onboarding_binding(a.id);
 if b.registration_id is not null then select * into o from bito_portal_private.onboarding_nda_evidence where id=b.registration_id;end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision,'bewijs',case when b.registration_id is null then null else jsonb_build_object('registratiebewijs',b.registration_id,'akkoordbewijs',b.evidence_id,'relatieId',b.relation_id,'contactpersoonId',b.contact_id,'partij',b.verified_party,'datum',o.accepted_at,'versie',o.version_id,'hash',o.terms_hash) end);
end $read$;
create function bito_portal_private.runtime_reactivation_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable security definer set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;
create function bito_portal_private.runtime_reactivate_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $reactivate$
declare a bito_portal_private.accounts%rowtype; b bito_portal_private.onboarding_nda_bindings%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; rid uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>9 or not(p_cmd ?& array['accountId','expectedRevision','registratiebewijs','akkoordbewijs','relatieId','contactpersoonId','partij','ongewijzigdGecontroleerd','referentie']) or p_cmd->'ongewijzigdGecontroleerd' is distinct from 'true'::jsonb or jsonb_typeof(p_cmd->'expectedRevision') is distinct from 'number' or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='opgeschort' and ac.revision::text=p_cmd->>'expectedRevision' and ac.revision<2147483647 for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into b from bito_portal_private.reusable_onboarding_binding(a.id);
 if b.registration_id is null then raise exception 'onboarding_reactivation_unavailable';end if;
 if b.registration_id::text is distinct from p_cmd->>'registratiebewijs' or b.evidence_id::text is distinct from p_cmd->>'akkoordbewijs' or b.relation_id::text is distinct from p_cmd->>'relatieId' or b.contact_id::text is distinct from p_cmd->>'contactpersoonId' or b.verified_party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
 select * into strict o from bito_portal_private.onboarding_nda_evidence where id=b.registration_id;
 insert into bito_portal_private.onboarding_reactivations(account_id,registration_id,evidence_id,old_revision,new_revision,reviewed_by,review_reference)
 values(a.id,b.registration_id,b.evidence_id,a.revision,a.revision+1,p_actor,trim(p_cmd->>'referentie')) returning id into rid;
 update bito_portal_private.accounts set status='goedgekeurd',revision=a.revision+1,approved_by=p_actor,approved_at=now(),updated_at=now() where id=a.id and revision=a.revision and status='opgeschort';
 if not found then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status) values(a.id,p_actor,'heractiveerd',a.revision+1,'opgeschort','goedgekeurd');
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','goedgekeurd','registratiebewijs',b.registration_id,'akkoordbewijs',b.evidence_id,'akkoordOp',o.accepted_at,'heractivatie',rid);
end $reactivate$;
grant create on schema bito_portal_private to portal_ci_onboarding_review_executor;
alter function bito_portal_private.reusable_onboarding_binding(uuid) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_reactivation_read(uuid,uuid) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean) owner to portal_ci_onboarding_review_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_review_executor;
revoke all on function bito_portal_private.reusable_onboarding_binding(uuid),bito_portal_private.runtime_reactivation_read(uuid,uuid),bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer),bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_reactivation_read(uuid,uuid),bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer),bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean) to portal_ci_onboarding_review_worker;
commit;
