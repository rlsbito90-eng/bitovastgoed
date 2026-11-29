\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Explicit activation of a legally reviewed and officially released Dutch
-- platform NDA. No object/fee release, no production deployment.
create table bito_portal_private.platform_document_activations(
 release_id uuid primary key references bito_portal_private.agreement_document_releases(id),
 terms_id uuid not null unique references bito_portal_private.terms_versions(id),
 activated_by uuid not null references auth.users(id),
 activated_at timestamptz not null default now()
);
alter table bito_portal_private.platform_document_activations enable row level security;
revoke all on bito_portal_private.platform_document_activations from public,anon,authenticated,service_role,portal_ci_template_writer,portal_ci_terms_worker,portal_ci_offer_reader;
grant select,insert on bito_portal_private.platform_document_activations to portal_ci_template_executor;
create policy activation_read on bito_portal_private.platform_document_activations for select to portal_ci_template_executor using(true);
create policy activation_insert on bito_portal_private.platform_document_activations for insert to portal_ci_template_executor with check(true);
grant select on bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals to portal_ci_template_executor;
grant insert(kind,version_no,terms,terms_hash,issued_by) on bito_portal_private.terms_versions to portal_ci_template_executor;
create policy platform_activation_terms_read on bito_portal_private.terms_versions for select to portal_ci_template_executor using(kind='platform_nda');
create policy platform_activation_terms_insert on bito_portal_private.terms_versions for insert to portal_ci_template_executor with check(kind='platform_nda' and object_id is null);
create policy platform_activation_withdrawal_read on bito_portal_private.terms_version_withdrawals for select to portal_ci_template_executor using(true);
create function bito_portal_private.runtime_activate_platform_document(p_actor uuid,p_release uuid,p_expected uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $activate$
declare d bito_portal_private.agreement_document_releases%rowtype;
 s bito_portal_private.agreement_template_versions%rowtype;
 v bito_portal_private.terms_versions%rowtype;
 current_v bito_portal_private.terms_versions%rowtype;
 existing uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_release is null or p_hash is null or p_hash!~'^[0-9a-f]{64}$' then raise exception 'invalid_document_release';end if;
 perform pg_advisory_xact_lock(hashtextextended('platform_nda_nl',739145));
 perform pg_advisory_xact_lock(739128,1);
 select * into d from bito_portal_private.agreement_document_releases where template_key='platform_nda_nl' order by official_version desc limit 1;
 if not found or d.id is distinct from p_release then raise exception 'document_release_conflict';end if;
 select * into strict s from bito_portal_private.agreement_template_versions where id=d.snapshot_id;
 if s.kind<>'platform_nda' or s.language<>'nl' or s.body_hash is distinct from p_hash then raise exception 'approved_snapshot_required';end if;
 select * into current_v from bito_portal_private.terms_versions where kind='platform_nda' order by version_no desc limit 1;
 select terms_id into existing from bito_portal_private.platform_document_activations where release_id=d.id;
 if existing is not null then
  if current_v.id is distinct from existing or current_v.valid_from>now() or (current_v.valid_until is not null and current_v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals where version_id=existing) then raise exception 'terms_not_available';end if;
  v:=current_v;
 else
  if current_v.id is distinct from p_expected or d.official_version<>coalesce(current_v.version_no,0)+1 then raise exception 'activation_version_conflict';end if;
  if current_v.id is not null and not exists(select 1 from bito_portal_private.platform_document_activations where terms_id=current_v.id) then raise exception 'unmapped_platform_version';end if;
  if current_v.id is not null and current_v.terms_hash=s.body_hash then raise exception 'document_unchanged';end if;
  insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
  values('platform_nda',d.official_version,s.body,s.body_hash,p_actor) returning * into v;
  insert into bito_portal_private.platform_document_activations(release_id,terms_id,activated_by) values(d.id,v.id,p_actor);
 end if;
 return jsonb_build_object('releaseId',d.id,'voorwaardenId',v.id,'versie',v.version_no,'hash',v.terms_hash);
end $activate$;
grant create on schema bito_portal_private to portal_ci_template_executor;
alter function bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text) owner to portal_ci_template_executor;
revoke create on schema bito_portal_private from portal_ci_template_executor;
revoke all on function bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text) to portal_ci_template_writer;
-- After first explicit activation no publication may use the legacy fallback.
grant select on bito_portal_private.platform_document_activations to portal_ci_versioned_gate_executor;
create policy activation_gate_read on bito_portal_private.platform_document_activations for select to portal_ci_versioned_gate_executor using(true);
create or replace function bito_portal_private.has_versioned_terms(p_publication uuid)
returns boolean language sql stable security definer set search_path='' as $global_cutover$
 select exists(select 1 from bito_portal_private.platform_document_activations)
 or exists(select 1 from bito_portal_private.terms_release_pins where publication_id=p_publication)
$global_cutover$;
create function bito_portal_private.runtime_platform_activation_status(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $status$
declare d bito_portal_private.agreement_document_releases%rowtype; s bito_portal_private.agreement_template_versions%rowtype;
 v bito_portal_private.terms_versions%rowtype; active_release uuid; usable boolean;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into d from bito_portal_private.agreement_document_releases where template_key='platform_nda_nl' order by official_version desc limit 1;
 if d.id is not null then select * into strict s from bito_portal_private.agreement_template_versions where id=d.snapshot_id;end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' order by version_no desc limit 1;
 select release_id into active_release from bito_portal_private.platform_document_activations where terms_id=v.id;
 usable:=v.id is not null and active_release is not null and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_version_withdrawals where version_id=v.id);
 return jsonb_build_object('latest',case when d.id is null then null else jsonb_build_object('releaseId',d.id,'versie',d.official_version,'hash',s.body_hash) end,
 'current',case when v.id is null then null else jsonb_build_object('voorwaardenId',v.id,'versie',v.version_no,'releaseId',active_release,'usable',usable) end);
end $status$;
grant create on schema bito_portal_private to portal_ci_template_executor;
alter function bito_portal_private.runtime_platform_activation_status(uuid) owner to portal_ci_template_executor;
revoke create on schema bito_portal_private from portal_ci_template_executor;
revoke all on function bito_portal_private.runtime_platform_activation_status(uuid) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_platform_activation_status(uuid) to portal_ci_template_writer;
commit;
