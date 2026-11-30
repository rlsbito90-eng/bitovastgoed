\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Personal evidence revisions are not legal document versions. The existing
-- object NDA and fee paths remain single-proof, fail-closed in their scope.
alter table bito_portal_private.terms_evidence add column evidence_revision integer not null default 1 check(evidence_revision>0),add column replaces_evidence_id uuid unique references bito_portal_private.terms_evidence(id);
do $constraint$
declare n text;
begin
 select conname into strict n from pg_constraint where conrelid='bito_portal_private.terms_evidence'::regclass and contype='u' and pg_get_constraintdef(oid)='UNIQUE (version_id, account_id, relation_id, contact_id)';
 execute format('alter table bito_portal_private.terms_evidence drop constraint %I',n);
end $constraint$;
alter table bito_portal_private.terms_evidence add constraint terms_evidence_scope_revision_unique unique(version_id,account_id,relation_id,contact_id,evidence_revision),add constraint terms_evidence_revision_predecessor check((evidence_revision=1)=(replaces_evidence_id is null));
create table bito_portal_private.onboarding_evidence_replacements(
 old_evidence_id uuid primary key references bito_portal_private.terms_evidence(id),
 new_evidence_id uuid not null unique references bito_portal_private.terms_evidence(id),
 registration_id uuid not null unique references bito_portal_private.onboarding_nda_evidence(id),
 account_id uuid not null references bito_portal_private.accounts(id),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500)
);
alter table bito_portal_private.onboarding_evidence_replacements enable row level security;
revoke all on bito_portal_private.onboarding_evidence_replacements from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_onboarding_review_worker;
grant select,insert on bito_portal_private.onboarding_evidence_replacements to portal_ci_onboarding_review_executor;
create policy replacement_read on bito_portal_private.onboarding_evidence_replacements for select to portal_ci_onboarding_review_executor using(true);
create policy replacement_insert on bito_portal_private.onboarding_evidence_replacements for insert to portal_ci_onboarding_review_executor with check(true);
grant insert(evidence_revision,replaces_evidence_id) on bito_portal_private.terms_evidence to portal_ci_onboarding_review_executor;
grant insert(evidence_id,withdrawn_by,reason) on bito_portal_private.terms_evidence_withdrawals to portal_ci_onboarding_review_executor;
create policy replacement_withdrawal_insert on bito_portal_private.terms_evidence_withdrawals for insert to portal_ci_onboarding_review_executor with check(exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.evidence_id=terms_evidence_withdrawals.evidence_id));

create function bito_portal_private.validate_evidence_revision()
returns trigger language plpgsql security definer set search_path='' as $revision$
begin
 if new.evidence_revision>1 and not exists(select 1 from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.kind='platform_nda' join bito_portal_private.terms_evidence_withdrawals w on w.evidence_id=e.id where e.id=new.replaces_evidence_id and e.version_id=new.version_id and e.terms_hash=new.terms_hash and e.account_id=new.account_id and e.relation_id=new.relation_id and e.contact_id=new.contact_id and e.evidence_revision=new.evidence_revision-1 and e.accepted_at<=new.accepted_at) then raise exception 'invalid_evidence_predecessor';end if;
 return new;
end $revision$;
grant create on schema bito_portal_private to portal_ci_onboarding_review_executor;
alter function bito_portal_private.validate_evidence_revision() owner to portal_ci_onboarding_review_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_review_executor;
revoke all on function bito_portal_private.validate_evidence_revision() from public,anon,authenticated,service_role;
create trigger validate_evidence_revision before insert on bito_portal_private.terms_evidence for each row execute function bito_portal_private.validate_evidence_revision();
create or replace function bito_portal_private.runtime_platform_nda(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $platform_nda$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.terms_evidence%rowtype; action text:=p_command->>'actie'; current_evidence boolean;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>1 then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>5 or not(p_command ?& array['actie','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 -- Global lock reserved for future version issuance/withdrawal commands.
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac
 join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
 join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=ac.contactpersoon_id and c.relatie_id=ac.relatie_id and c.portal_ci_actief
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 -- Latest effective version is authoritative. Never fall back after withdrawal.
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id order by evidence_revision desc limit 1;
 current_evidence:=e.id is not null and e.terms_hash=v.terms_hash and e.authority_attested and e.accepted_at>=v.valid_from and e.accepted_at<=now() and (e.valid_until is null or e.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and not current_evidence then raise exception 'evidence_review_required';end if;
  if not current_evidence then
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until) returning * into e;
   current_evidence:=true;
  end if;
 end if;
 return jsonb_build_object('versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'status',case when current_evidence then 'geaccepteerd' else 'akkoord_verplicht' end,'bewijs',case when current_evidence then e.id else null end,'datum',case when current_evidence then e.accepted_at else null end);
end $platform_nda$;
create or replace function bito_portal_private.current_object_terms(p_version uuid,p_account uuid,p_relation uuid,p_contact uuid)
returns uuid language sql stable security invoker set search_path='' as $current_proof$
 select e.id from bito_portal_private.terms_evidence e
 join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
 where e.version_id=p_version and e.account_id=p_account and e.relation_id=p_relation and e.contact_id=p_contact
 and not exists(select 1 from bito_portal_private.terms_evidence n where n.version_id=e.version_id and n.account_id=e.account_id and n.relation_id=e.relation_id and n.contact_id=e.contact_id and n.evidence_revision>e.evidence_revision)
 and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
 and e.authority_attested and e.accepted_at>=v.valid_from and e.accepted_at<=now()
 and (e.valid_until is null or e.valid_until>now())
 and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
 and not exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)
$current_proof$;
create or replace function bito_portal_private.runtime_onboarding_review_read(p_actor uuid,p_account uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $read$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; candidate jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into a from bito_portal_private.accounts where id=p_account and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=v.id) desc nulls last,accepted_at desc,id desc limit 1;
 if o.id is not null and o.version_id=v.id then
  select jsonb_build_object('akkoordbewijs',e.id,'relatieId',b.relation_id,'contactpersoonId',b.contact_id,'bewijsrevisie',e.evidence_revision,'zelfdePartij',b.verified_party=o.party)
  into candidate from bito_portal_private.onboarding_nda_bindings b join bito_portal_private.terms_evidence e on e.id=b.evidence_id
  where b.account_id=a.id and b.relation_id=a.relatie_id and b.contact_id=a.contactpersoon_id and e.version_id=v.id and b.approved_revision<a.revision
  and not exists(select 1 from bito_portal_private.terms_evidence n where n.version_id=e.version_id and n.account_id=e.account_id and n.relation_id=e.relation_id and n.contact_id=e.contact_id and n.evidence_revision>e.evidence_revision)
  order by b.approved_revision desc limit 1;
 end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision,'bewijs',case when o.id is null then null else jsonb_build_object('id',o.id,'partij',o.party,'versie',o.version_id,'hash',o.terms_hash,'datum',o.accepted_at,'actueel',coalesce(o.version_id=v.id and o.terms_hash=v.terms_hash and (v.valid_until is null or v.valid_until>now()) and exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id),false)) end)||case when candidate is null then '{}'::jsonb else jsonb_build_object('vervanging',candidate) end;
end $read$;
create or replace function bito_portal_private.runtime_approve_onboarding(p_actor uuid,p_cmd jsonb,p_verified boolean)
returns jsonb language plpgsql security definer set search_path='' as $approve$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; v bito_portal_private.terms_versions%rowtype; e uuid; rel uuid; contact uuid; previous bito_portal_private.terms_evidence%rowtype; prior bito_portal_private.onboarding_nda_bindings%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true then raise exception 'applicant_identity_not_verified';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 or (select count(*) from jsonb_object_keys(p_cmd))<>(case when p_cmd ? 'vervangAkkoordbewijs' then 10 else 9 end) or not(p_cmd ?& array['accountId','expectedRevision','bewijs','relatieId','contactpersoonId','partij','bevoegdheidGecontroleerd','partijGecontroleerd','referentie']) or p_cmd->'bevoegdheidGecontroleerd' is distinct from 'true'::jsonb or p_cmd->'partijGecontroleerd' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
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
 -- A material party change within the same CRM scope needs a separate
 -- object agreement review. Never silently carry previous object proofs over.
 if exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id and b.relation_id=rel and b.contact_id=contact and b.approved_revision=(select max(x.approved_revision) from bito_portal_private.onboarding_nda_bindings x where x.account_id=a.id and x.relation_id=rel and x.contact_id=contact) and b.verified_party is distinct from o.party) then raise exception 'onboarding_party_change_review_required';end if;
 select * into previous from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=rel and contact_id=contact order by evidence_revision desc limit 1;
 if previous.id is not null then
  if p_cmd->>'vervangAkkoordbewijs' is distinct from previous.id::text then raise exception 'evidence_review_required';end if;
  select * into prior from bito_portal_private.onboarding_nda_bindings b where b.evidence_id=previous.id and b.account_id=a.id and b.relation_id=rel and b.contact_id=contact and b.verified_party=o.party and b.approved_revision<a.revision and a.relatie_id=rel and a.contactpersoon_id=contact
  and b.approved_revision=(select max(x.approved_revision) from bito_portal_private.onboarding_nda_bindings x where x.account_id=a.id);
  if not found or previous.evidence_revision>=2147483647 then raise exception 'evidence_review_required';end if;
  insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(previous.id,p_actor,'Technisch vervangen na nieuw registratieakkoord; historisch bewijs blijft behouden') on conflict(evidence_id) do nothing;
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until,evidence_revision,replaces_evidence_id)
  values(v.id,v.terms_hash,a.id,rel,contact,true,o.accepted_at,v.valid_until,previous.evidence_revision+1,previous.id) returning id into e;
  insert into bito_portal_private.onboarding_evidence_replacements(old_evidence_id,new_evidence_id,registration_id,account_id,reviewed_by,review_reference)
  values(previous.id,e,o.id,a.id,p_actor,trim(p_cmd->>'referentie'));
 else
  if p_cmd ? 'vervangAkkoordbewijs' then raise exception 'evidence_review_required';end if;
  insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at,valid_until)
  values(v.id,v.terms_hash,a.id,rel,contact,true,o.accepted_at,v.valid_until) returning id into e;
 end if;
 insert into bito_portal_private.onboarding_nda_bindings(registration_id,evidence_id,account_id,approved_revision,relation_id,contact_id,verified_party,review_reference,reviewed_by)
 values(o.id,e,a.id,a.revision+1,rel,contact,o.party,trim(p_cmd->>'referentie'),p_actor);
 if not bito_portal_private.beoordeel_account(p_actor,a.id,a.revision,'goedkeuren',rel,contact,true) then raise exception 'onboarding_review_conflict';end if;
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','goedgekeurd','registratiebewijs',o.id,'akkoordbewijs',e,'akkoordOp',o.accepted_at);
end $approve$;
grant select(old_evidence_id,new_evidence_id,account_id) on bito_portal_private.onboarding_evidence_replacements to portal_ci_receipt_executor;
create policy replacement_receipt_read on bito_portal_private.onboarding_evidence_replacements for select to portal_ci_receipt_executor using(true);
create or replace function bito_portal_private.receipt_history_projection(p_rel uuid,p_account uuid,p_contact uuid,p_after uuid,p_proof uuid)
returns jsonb language sql stable security invoker set search_path='' as $projection$
 select coalesce(jsonb_agg(q.item order by q.id),'[]'::jsonb)
 from (
  select e.id,jsonb_build_object('bewijs',e.id,'soort',v.kind,'objectId',v.object_id,'voorwaardenId',v.id,'versie',v.version_no,'hash',e.terms_hash,'tekst',v.terms,'partij',e.party_snapshot,'contact',e.contact_snapshot,'datum',e.accepted_at,'bevoegd',e.authority_attested,'ingetrokken',exists(select 1 from bito_portal_private.terms_evidence_withdrawals w where w.evidence_id=e.id)) || case when b.registration_id is not null then jsonb_build_object('registratie',jsonb_build_object('bewijs',b.registration_id,'partij',b.verified_party,'gecontroleerdOp',b.reviewed_at)) else '{}'::jsonb end || case when e.replaces_evidence_id is not null or x.new_evidence_id is not null then jsonb_build_object('bewijsrevisie',e.evidence_revision,'vervangt',e.replaces_evidence_id,'vervangenDoor',x.new_evidence_id) else '{}'::jsonb end item
  from bito_portal_private.terms_evidence e join bito_portal_private.terms_versions v on v.id=e.version_id and v.terms_hash=e.terms_hash
  left join bito_portal_private.onboarding_nda_bindings b on b.evidence_id=e.id and b.account_id=e.account_id and b.relation_id=e.relation_id and b.contact_id=e.contact_id
  left join bito_portal_private.onboarding_evidence_replacements x on x.old_evidence_id=e.id and x.account_id=e.account_id
  where e.relation_id=p_rel and (p_account is null or (e.account_id=p_account and e.contact_id=p_contact))
  and (p_after is null or e.id>p_after) and (p_proof is null or e.id=p_proof) order by e.id limit 26
 ) q
$projection$;
commit;
