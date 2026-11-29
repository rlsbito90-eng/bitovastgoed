-- Disposable schema-aligned proof only; no production migration.
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create role portal_ci_consent_writer nologin noinherit nobypassrls;
create role portal_ci_consent_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_consent_executor;
grant usage on schema bito_portal_private to portal_ci_consent_writer;
grant select(user_id,role) on public.user_roles to portal_ci_consent_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_consent_executor;
create policy consent_relation on public.relaties for select to portal_ci_consent_executor using(true);
grant execute on function bito_portal_private.crm_object_available(uuid) to portal_ci_consent_executor;
create table bito_portal_private.seller_permissions(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 party_id uuid not null references public.relaties(id),
 channel text not null check(channel in ('email','whatsapp','overeenkomst','mondeling')),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 500),
 confirmed_at timestamptz not null,
 registered_by uuid not null references auth.users(id),
 registered_at timestamptz not null default now(),
 audience text not null check(audience in ('besloten','geselecteerd','vertrouwelijk')),
 location_scope text not null check(location_scope in ('verborgen','regio','plaats','adres')),
 allow_images boolean not null,
 allow_documents boolean not null,
 expires_at timestamptz,
 revoked_at timestamptz,
 revoked_by uuid references auth.users(id),
 revoke_reason text check(length(trim(revoke_reason)) between 1 and 500),
 check(expires_at is null or expires_at>confirmed_at),
 check((revoked_at is null and revoked_by is null and revoke_reason is null) or (revoked_at is not null and revoked_by is not null and revoke_reason is not null))
);
create unique index seller_permission_one_current on bito_portal_private.seller_permissions(object_id) where revoked_at is null;
alter table bito_portal_private.seller_permissions enable row level security;
revoke all on bito_portal_private.seller_permissions from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_publication_writer,portal_ci_brochure_generator,portal_ci_source_reader,portal_ci_consent_writer;
grant select,insert on bito_portal_private.seller_permissions to portal_ci_consent_executor;
grant update(revoked_at,revoked_by,revoke_reason) on bito_portal_private.seller_permissions to portal_ci_consent_executor;
create policy permission_executor on bito_portal_private.seller_permissions for all to portal_ci_consent_executor using(true) with check(true);
-- Staff explicitly attests having checked authority and underlying evidence.
-- Relation membership alone is not proof of authority. No auto-inference.
-- Expected previous ID protects against stale replacement and revocation.
create function bito_portal_private.register_seller_permission(
 p_actor uuid,p_object uuid,p_previous uuid,p_party uuid,p_channel text,p_evidence text,p_confirmed timestamptz,p_audience text,p_location text,p_images boolean,p_documents boolean,p_expires timestamptz,p_authority_reviewed boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare previous uuid; result uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_authority_reviewed is distinct from true or p_confirmed is null or p_confirmed>now() or (p_expires is not null and p_expires<=now()) or p_evidence is null or length(trim(p_evidence)) not between 1 and 500 then raise exception 'evidence_required';end if;
 if not bito_portal_private.crm_object_available(p_object) then raise exception 'object_not_available';end if;
 if not exists(select 1 from public.relaties where id=p_party and soft_deleted_at is null) then raise exception 'party_not_available';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 if previous is distinct from p_previous then raise exception 'consent_revision_conflict';end if;
 if previous is not null then
  update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=p_actor,revoke_reason='Vervangen door nieuwe registratie' where id=previous;
 end if;
 insert into bito_portal_private.seller_permissions(object_id,party_id,channel,evidence_ref,confirmed_at,registered_by,audience,location_scope,allow_images,allow_documents,expires_at)
 values(p_object,p_party,p_channel,trim(p_evidence),p_confirmed,p_actor,p_audience,p_location,p_images,p_documents,p_expires) returning id into result;
 return result;
end $$;
create function bito_portal_private.revoke_seller_permission(p_actor uuid,p_object uuid,p_expected uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 500 then raise exception 'reason_required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 update bito_portal_private.seller_permissions set revoked_at=now(),revoked_by=p_actor,revoke_reason=trim(p_reason) where id=p_expected and object_id=p_object and revoked_at is null;
 get diagnostics n=row_count;if n<>1 then raise exception 'consent_revision_conflict';end if;return true;
end $$;
-- Strict audience equality until audience semantics and recipient scope are
-- confirmed. Location rank limits explicitly reviewed disclosure, not free-text
-- detection. Reviewer must verify text and images against allowed scope.
create function bito_portal_private.seller_permission_allows(p_object uuid,p_version uuid,p_audience text,p_location text,p_images boolean,p_documents boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(bito_portal_private.crm_object_available(p_object) and exists(
 select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null
 where s.object_id=p_object and s.id=p_version and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and s.audience=p_audience and array_position(array['verborgen','regio','plaats','adres'],p_location)<=array_position(array['verborgen','regio','plaats','adres'],s.location_scope)
 and (p_images is false or (p_images is true and s.allow_images)) and (p_documents is false or (p_documents is true and s.allow_documents))),false)
$$;
grant create on schema bito_portal_private to portal_ci_consent_executor;
alter function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean) owner to portal_ci_consent_executor;
alter function bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text) owner to portal_ci_consent_executor;
alter function bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean) owner to portal_ci_consent_executor;
revoke create on schema bito_portal_private from portal_ci_consent_executor;
revoke all on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_publication_writer,portal_ci_brochure_generator,portal_ci_source_reader;
grant execute on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean),bito_portal_private.revoke_seller_permission(uuid,uuid,uuid,text),bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean) to portal_ci_consent_writer;
commit;
