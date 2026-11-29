\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Isolated platform NDA command. Existing runtime routes remain unchanged.
-- Only approved, currently linked accounts in this first increment.
create role portal_ci_terms_executor nologin noinherit nobypassrls;
create role portal_ci_terms_worker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_terms_executor;
grant usage on schema bito_portal_private to portal_ci_terms_worker;
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals to portal_ci_terms_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_terms_executor;
grant select(id,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_terms_executor;
grant insert(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until) on bito_portal_private.terms_evidence to portal_ci_terms_executor;
create policy terms_executor_settings on bito_portal_private.settings for select to portal_ci_terms_executor using(true);
create policy terms_executor_accounts on bito_portal_private.accounts for select to portal_ci_terms_executor using(true);
create policy terms_executor_relations on public.relaties for select to portal_ci_terms_executor using(true);
create policy terms_executor_contacts on public.relatie_contactpersonen for select to portal_ci_terms_executor using(true);
create policy terms_executor_versions on bito_portal_private.terms_versions for select to portal_ci_terms_executor using(kind='platform_nda');
create policy terms_executor_version_withdrawals on bito_portal_private.terms_version_withdrawals for select to portal_ci_terms_executor using(true);
create policy terms_executor_evidence on bito_portal_private.terms_evidence for select to portal_ci_terms_executor using(exists(select 1 from bito_portal_private.terms_versions v where v.id=version_id and v.kind='platform_nda'));
create policy terms_executor_evidence_insert on bito_portal_private.terms_evidence for insert to portal_ci_terms_executor with check(exists(select 1 from bito_portal_private.terms_versions v where v.id=version_id and v.kind='platform_nda'));
create policy terms_executor_evidence_withdrawals on bito_portal_private.terms_evidence_withdrawals for select to portal_ci_terms_executor using(true);
create function bito_portal_private.runtime_platform_nda(p_issuer text,p_subject text,p_command jsonb)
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
 select * into e from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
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
grant create on schema bito_portal_private to portal_ci_terms_executor;
alter function bito_portal_private.runtime_platform_nda(text,text,jsonb) owner to portal_ci_terms_executor;
revoke create on schema bito_portal_private from portal_ci_terms_executor;
revoke all on function bito_portal_private.runtime_platform_nda(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_platform_nda(text,text,jsonb) to portal_ci_terms_worker;
commit;
