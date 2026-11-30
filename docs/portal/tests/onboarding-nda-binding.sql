\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Synthetic-only approval bridge. Original registration evidence is immutable.
create table bito_portal_private.onboarding_nda_bindings(
 registration_id uuid primary key references bito_portal_private.onboarding_nda_evidence(id),
 evidence_id uuid not null unique references bito_portal_private.terms_evidence(id),
 account_id uuid not null references bito_portal_private.accounts(id),
 approved_revision integer not null,
 relation_id uuid not null references public.relaties(id),
 contact_id uuid not null references public.relatie_contactpersonen(id),
 verified_party jsonb not null,
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 unique(account_id,approved_revision)
);
alter table bito_portal_private.onboarding_nda_bindings enable row level security;
revoke all on bito_portal_private.onboarding_nda_bindings from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication;
create role portal_ci_onboarding_review_executor nologin noinherit nobypassrls;
create role portal_ci_onboarding_review_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_onboarding_review_executor;
grant usage on schema bito_portal_private to portal_ci_onboarding_review_worker;
grant select(user_id,role) on public.user_roles to portal_ci_onboarding_review_executor;
grant select(id,label,soft_deleted_at) on public.relaties to portal_ci_onboarding_review_executor;
grant select(id,label,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_onboarding_review_executor;
create policy onboarding_review_relation on public.relaties for select to portal_ci_onboarding_review_executor using(true);
create policy onboarding_review_contact on public.relatie_contactpersonen for select to portal_ci_onboarding_review_executor using(true);
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.platform_document_activations,bito_portal_private.onboarding_nda_evidence,bito_portal_private.terms_evidence,bito_portal_private.onboarding_nda_bindings to portal_ci_onboarding_review_executor;
-- The existing account transaction performs optimistic update and audit.
grant update on bito_portal_private.accounts to portal_ci_onboarding_review_executor;
grant insert on bito_portal_private.access_events to portal_ci_onboarding_review_executor;
grant insert(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until) on bito_portal_private.terms_evidence to portal_ci_onboarding_review_executor;
grant insert on bito_portal_private.onboarding_nda_bindings to portal_ci_onboarding_review_executor;
grant execute on function bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean),bito_portal_private.valid_onboarding_party(jsonb) to portal_ci_onboarding_review_executor;
do $policies$
declare t text;
begin
 foreach t in array array['settings','accounts','terms_versions','terms_version_withdrawals','platform_document_activations','onboarding_nda_evidence','terms_evidence','onboarding_nda_bindings'] loop
  execute format('create policy onboarding_review_read on bito_portal_private.%I for select to portal_ci_onboarding_review_executor using(true)',t);
 end loop;
end $policies$;
create policy onboarding_review_account_update on bito_portal_private.accounts for update to portal_ci_onboarding_review_executor using(true) with check(true);
create policy onboarding_review_audit_insert on bito_portal_private.access_events for insert to portal_ci_onboarding_review_executor with check(true);
create policy onboarding_review_proof_insert on bito_portal_private.terms_evidence for insert to portal_ci_onboarding_review_executor with check(exists(select 1 from bito_portal_private.terms_versions v where v.id=version_id and v.kind='platform_nda'));
create policy onboarding_review_binding_insert on bito_portal_private.onboarding_nda_bindings for insert to portal_ci_onboarding_review_executor with check(true);

-- Refuse approvals by the legacy account command. This guard is deliberately
-- unconditional in the disposable fixture once the bridge is installed.
create function bito_portal_private.require_onboarding_binding()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if new.status='goedgekeurd' and (old.status is distinct from new.status or old.revision is distinct from new.revision or old.relatie_id is distinct from new.relatie_id or old.contactpersoon_id is distinct from new.contactpersoon_id) then
  if not exists(select 1 from bito_portal_private.onboarding_nda_bindings b
   join bito_portal_private.onboarding_nda_evidence o on o.id=b.registration_id
   join bito_portal_private.terms_evidence e on e.id=b.evidence_id
   where b.account_id=new.id and b.approved_revision=new.revision and b.relation_id=new.relatie_id and b.contact_id=new.contactpersoon_id and b.reviewed_by=new.approved_by
   and o.account_id=new.id and o.account_revision=old.revision and o.version_id=e.version_id and o.terms_hash=e.terms_hash and o.accepted_at=e.accepted_at
   and e.account_id=new.id and e.relation_id=new.relatie_id and e.contact_id=new.contactpersoon_id) then raise exception 'onboarding_binding_required';end if;
 end if;
 return new;
end $guard$;
create trigger require_onboarding_binding before update on bito_portal_private.accounts for each row execute function bito_portal_private.require_onboarding_binding();

-- Only trusted server uses this identity projection to reverify applicant at
-- the external provider. Never serialize issuer/subject into the admin UI.
create function bito_portal_private.runtime_onboarding_review_identity(p_actor uuid,p_account uuid,p_revision integer)
returns jsonb language plpgsql stable security definer set search_path='' as $identity$
declare a bito_portal_private.accounts%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=p_account and ac.revision=p_revision and ac.status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('issuer',a.identity_issuer,'subject',a.identity_subject);
end $identity$;
create function bito_portal_private.runtime_onboarding_review_read(p_actor uuid,p_account uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $read$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into a from bito_portal_private.accounts where id=p_account and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=v.id) desc nulls last,accepted_at desc,id desc limit 1;
 return jsonb_build_object('accountId',a.id,'revision',a.revision,'bewijs',case when o.id is null then null else jsonb_build_object('id',o.id,'partij',o.party,'versie',o.version_id,'hash',o.terms_hash,'datum',o.accepted_at,'actueel',coalesce(o.version_id=v.id and o.terms_hash=v.terms_hash and (v.valid_until is null or v.valid_until>now()) and exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id),false)) end);
end $read$;

create function bito_portal_private.runtime_approve_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $approve$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; v bito_portal_private.terms_versions%rowtype; e uuid; rel uuid; contact uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>9 or not(p_cmd ?& array['accountId','expectedRevision','bewijs','relatieId','contactpersoonId','partij','bevoegdheidGecontroleerd','partijGecontroleerd','referentie']) or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or p_cmd->'partijGecontroleerd' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into o from bito_portal_private.onboarding_nda_evidence where id=(p_cmd->>'bewijs')::uuid and account_id=a.id and account_revision=a.revision and version_id=v.id and terms_hash=v.terms_hash and authority_attested and accepted_at>=v.valid_from and accepted_at<=now();
 if not found then raise exception 'onboarding_review_conflict';end if;
 if o.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
 rel:=(p_cmd->>'relatieId')::uuid;contact:=(p_cmd->>'contactpersoonId')::uuid;
 -- Fixture has only labels, not legal registry fields. Require exact names
 -- plus explicit independent manual registry/authority review reference.
 if not exists(select 1 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id and c.portal_ci_actief where r.id=rel and c.id=contact and r.soft_deleted_at is null and r.label=o.party->>'naam' and c.label=o.party->>'vertegenwoordiger') then raise exception 'onboarding_party_conflict';end if;
 if exists(select 1 from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=rel and contact_id=contact) then raise exception 'evidence_review_required';end if;
 insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until)
 values(v.id,v.terms_hash,a.id,rel,contact,true,o.accepted_at,v.valid_until) returning id into e;
 insert into bito_portal_private.onboarding_nda_bindings(registration_id,evidence_id,account_id,approved_revision,relation_id,contact_id,verified_party,review_reference,reviewed_by)
 values(o.id,e,a.id,a.revision+1,rel,contact,o.party,trim(p_cmd->>'referentie'),p_actor);
 if not bito_portal_private.beoordeel_account(p_actor,a.id,a.revision,'goedkeuren',rel,contact,true) then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','goedgekeurd','registratiebewijs',o.id,'akkoordbewijs',e,'akkoordOp',o.accepted_at);
end $approve$;
grant create on schema bito_portal_private to portal_ci_onboarding_review_executor;
alter function bito_portal_private.require_onboarding_binding() owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_onboarding_review_read(uuid,uuid) owner to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean) owner to portal_ci_onboarding_review_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_review_executor;
revoke all on function bito_portal_private.require_onboarding_binding(),bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer),bito_portal_private.runtime_onboarding_review_read(uuid,uuid),bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer),bito_portal_private.runtime_onboarding_review_read(uuid,uuid),bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean) to portal_ci_onboarding_review_worker;
commit;
