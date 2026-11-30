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
commit;
