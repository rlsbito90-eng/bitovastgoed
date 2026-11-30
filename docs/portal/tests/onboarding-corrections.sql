\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- A correction supersedes the pending registration revision, never its proof.
create table bito_portal_private.onboarding_corrections(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 registration_id uuid not null unique references bito_portal_private.onboarding_nda_evidence(id),
 old_revision integer not null check(old_revision>=0),
 new_revision integer not null check(new_revision=old_revision+1),
 reason text not null check(reason in ('partijgegevens','vertegenwoordiger','bevoegdheid','overig')),
 reference text not null check(length(trim(reference)) between 1 and 500),
 requested_by uuid not null references auth.users(id),
 requested_at timestamptz not null default now(),
 unique(account_id,new_revision)
);
alter table bito_portal_private.onboarding_corrections enable row level security;
revoke all on bito_portal_private.onboarding_corrections from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_onboarding_review_worker;
grant select,insert on bito_portal_private.onboarding_corrections to portal_ci_onboarding_review_executor;
create policy correction_read on bito_portal_private.onboarding_corrections for select to portal_ci_onboarding_review_executor using(true);
create policy correction_insert on bito_portal_private.onboarding_corrections for insert to portal_ci_onboarding_review_executor with check(true);
alter table bito_portal_private.access_events drop constraint access_events_event_type_check;
alter table bito_portal_private.access_events add constraint access_events_event_type_check check(event_type in ('aanvraag','goedgekeurd','afgewezen','opgeschort','ingetrokken','koppeling_gewijzigd','herbeoordelen','registratie_correctie'));
create function bito_portal_private.runtime_request_onboarding_correction(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $correct$
declare a bito_portal_private.accounts%rowtype; o bito_portal_private.onboarding_nda_evidence%rowtype; correction uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>4096 or (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['accountId','expectedRevision','bewijs','reden','referentie']) or jsonb_typeof(p_cmd->'expectedRevision') is distinct from 'number' or jsonb_typeof(p_cmd->'reden') is distinct from 'string' or p_cmd->>'reden' not in ('partijgegevens','vertegenwoordiger','bevoegdheid','overig') or jsonb_typeof(p_cmd->'referentie') is distinct from 'string' or length(trim(p_cmd->>'referentie')) not between 1 and 500 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer where ac.id=(p_cmd->>'accountId')::uuid and ac.status='in_beoordeling' and ac.revision::text=p_cmd->>'expectedRevision' and ac.revision<2147483647 for update of ac;
 if not found then raise exception 'onboarding_review_conflict';end if;
 select * into o from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision order by (version_id=(select v.id from bito_portal_private.terms_versions v where v.kind='platform_nda' and v.valid_from<=now() order by v.version_no desc limit 1)) desc nulls last,accepted_at desc,id desc limit 1;
 if not found or o.id::text is distinct from p_cmd->>'bewijs' or exists(select 1 from bito_portal_private.onboarding_nda_bindings b where b.registration_id=o.id) then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.onboarding_corrections(account_id,registration_id,old_revision,new_revision,reason,reference,requested_by) values(a.id,o.id,a.revision,a.revision+1,p_cmd->>'reden',trim(p_cmd->>'referentie'),p_actor) returning id into correction;
 update bito_portal_private.accounts set revision=a.revision+1,updated_at=now() where id=a.id and revision=a.revision and status='in_beoordeling';
 if not found then raise exception 'onboarding_review_conflict';end if;
 insert into bito_portal_private.access_events(account_id,actor_user_id,event_type,account_revision,previous_status,new_status) values(a.id,p_actor,'registratie_correctie',a.revision+1,'in_beoordeling','in_beoordeling');
 return jsonb_build_object('accountId',a.id,'revision',a.revision+1,'status','in_beoordeling','vervangenBewijs',o.id,'correctie',correction);
end $correct$;
grant create on schema bito_portal_private to portal_ci_onboarding_review_executor;
alter function bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb) owner to portal_ci_onboarding_review_executor;
revoke create on schema bito_portal_private from portal_ci_onboarding_review_executor;
revoke all on function bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb) to portal_ci_onboarding_review_worker;
-- Expose only the category of the current correction to its own pending applicant.
grant select(account_id,new_revision,reason) on bito_portal_private.onboarding_corrections to portal_ci_onboarding_executor;
create policy correction_applicant_category on bito_portal_private.onboarding_corrections for select to portal_ci_onboarding_executor using(true);
create or replace function bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $onboarding$
declare a bito_portal_private.accounts%rowtype; v bito_portal_private.terms_versions%rowtype; e bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie'; correction_reason text;
begin
 if jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>1 then raise exception 'invalid_command';end if;
 elsif act='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','versie','hash','accountRevision','partij','bevoegd','akkoord']) or p_cmd->'bevoegd' is distinct from 'true'::jsonb or p_cmd->'akkoord' is distinct from 'true'::jsonb or not bito_portal_private.valid_onboarding_party(p_cmd->'partij') or jsonb_typeof(p_cmd->'accountRevision') is distinct from 'number' then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 select ac.* into a from bito_portal_private.accounts ac join bito_portal_private.settings s on s.singleton and s.enabled and s.test_issuer=ac.identity_issuer
 where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='in_beoordeling';
 if not found then raise exception 'account_not_available' using errcode='42501';end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' and valid_from<=now() order by version_no desc limit 1;
 if not found or not exists(select 1 from bito_portal_private.platform_document_activations x where x.terms_id=v.id) or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 select * into e from bito_portal_private.onboarding_nda_evidence where account_id=a.id and account_revision=a.revision and version_id=v.id;
 if act='bevestigen' then
  if p_cmd->>'versie' is distinct from v.id::text or p_cmd->>'hash' is distinct from v.terms_hash or p_cmd->>'accountRevision' is distinct from a.revision::text then raise exception 'terms_revision_conflict';end if;
  if e.id is not null and e.party is distinct from p_cmd->'partij' then raise exception 'onboarding_party_conflict';end if;
  if e.id is null then
   insert into bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested)
   values(a.id,a.revision,v.id,v.terms_hash,p_cmd->'partij',true) returning * into e;
  end if;
 end if;
 if e.id is null then select c.reason into correction_reason from bito_portal_private.onboarding_corrections c where c.account_id=a.id and c.new_revision=a.revision;end if;
 return jsonb_build_object('status',case when e.id is null then 'akkoord_verplicht' else 'registratieakkoord' end,
 'accountRevision',a.revision,'versie',v.id,'nummer',v.version_no,'hash',v.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',e.id,'datum',e.accepted_at,'partij',e.party,'toegang',false)||case when correction_reason is not null then jsonb_build_object('correctieReden',correction_reason) else '{}'::jsonb end;
end $onboarding$;
commit;
