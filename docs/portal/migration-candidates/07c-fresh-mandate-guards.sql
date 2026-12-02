-- REVIEW CANDIDATE 07c — fresh seller authority guard, after 07a/b.
-- Invoker-only disposable smoke test; no operational rights or new roles.
-- Source logic from reviewed CRM contract and publication permission cutover.
create function bito_portal_private.crm_object_available(p_object uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.objecten o where o.id=p_object and o.status::text='beschikbaar' and not o.is_archived and o.soft_deleted_at is null)
$$;

create function bito_portal_private.seller_permission_allows(p_object uuid,p_version uuid,p_audience text,p_location text,p_images boolean,p_documents boolean)
returns boolean language sql stable set search_path='' as $$
 select coalesce(bito_portal_private.crm_object_available(p_object) and exists(
 select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null
 where s.object_id=p_object and s.id=p_version and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and s.audience=p_audience and array_position(array['verborgen','regio','plaats','adres'],p_location)<=array_position(array['verborgen','regio','plaats','adres'],s.location_scope)
 and (p_images is false or (p_images is true and s.allow_images)) and (p_documents is false or (p_documents is true and s.allow_documents))),false)
$$;

create function bito_portal_private.current_publication_permission(p_object uuid)
returns uuid language sql stable set search_path='' as $permission$
 select s.id from bito_portal_private.exclusive_mandates m
 join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id
 join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null
 join public.objecten o on o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)
 where m.object_id=p_object and m.revoked_at is null and m.agreed_at<=now()
 and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now())
 and (coalesce(m.contract_start_at,m.first_release_at) is null or coalesce(m.contract_start_at,m.first_release_at)<=now()) and (m.ends_at is null or m.ends_at>now())
 and s.channel in ('email','whatsapp','overeenkomst') and s.confirmed_at<=now() and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and bito_portal_private.crm_object_available(p_object)
$permission$;

create function bito_portal_private.pin_exclusive_mandate()
returns trigger language plpgsql set search_path='' as $$
declare obj uuid; m bito_portal_private.exclusive_mandates%rowtype; images boolean; docs boolean;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=obj and revoked_at is null for update;
 if not found or (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then raise exception 'exclusive_mandate_required';end if;
 if new.toestemming_versie is distinct from m.permission_id or new.toestemming_versie is distinct from bito_portal_private.current_publication_permission(obj) then raise exception 'current_seller_consent_required';end if;
 select coalesce(bool_or(media_type='foto'),false),coalesce(bool_or(media_type<>'foto'),false) into images,docs from bito_portal_private.media_drafts where publication_id=new.publication_id;
 if not exists(select 1 from public.objecten o where o.id=obj and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) or not bito_portal_private.seller_permission_allows(obj,m.permission_id,new.niveau,case when new.kenmerken->>'adres' is not null then 'adres' else 'regio' end,images,docs) then raise exception 'current_seller_consent_required';end if;
 if m.first_release_at is null then
  update bito_portal_private.exclusive_mandates set first_release_at=now(),ends_at=case when m.start_mode='publicatie' then ((now() at time zone 'Europe/Amsterdam')+make_interval(days=>m.duration_days)) at time zone 'Europe/Amsterdam' else m.ends_at end where id=m.id;
 end if;
 insert into bito_portal_private.exclusive_release_pins(publication_id,revision,mandate_id) values(new.publication_id,new.revision,m.id);
 return new;
end $$;

create function bito_portal_private.exclusive_release_active(p_id uuid,p_revision integer)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from bito_portal_private.exclusive_release_pins x join bito_portal_private.exclusive_mandates m on m.id=x.mandate_id join bito_portal_private.publications p on p.id=x.publication_id and p.object_id=m.object_id join bito_portal_private.publication_versions v on v.publication_id=x.publication_id and v.revision=x.revision and v.toestemming_versie=m.permission_id join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null where x.publication_id=p_id and x.revision=p_revision and m.revoked_at is null and m.first_release_at<=now() and coalesce(m.contract_start_at,m.first_release_at)<=now() and m.ends_at>now() and s.channel in ('email','whatsapp','overeenkomst') and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and bito_portal_private.crm_object_available(m.object_id) and exists(select 1 from public.objecten o where o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)))
$$;
revoke all on function bito_portal_private.crm_object_available(uuid) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.current_publication_permission(uuid) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.pin_exclusive_mandate() from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.exclusive_release_active(uuid,integer) from public,anon,authenticated,service_role;
create trigger pin_exclusive_mandate after insert on bito_portal_private.publication_versions for each row execute function bito_portal_private.pin_exclusive_mandate();
