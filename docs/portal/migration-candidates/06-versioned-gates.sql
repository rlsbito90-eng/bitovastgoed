-- REVIEW CANDIDATE 06b — versioned gate reconciliation.
-- Not a complete migration. Replacement rehearsal ONLY, requiring the
-- existing restricted function owners/ACLs and all dependent reviewed helpers.
-- Fresh installs need separately reviewed owners, grants and creation order.
-- No roles, grants, production settings, data changes or legacy fallback.
create or replace function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_v1_offer_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(item jsonb) language sql stable security definer set search_path='' as $page$
 select to_jsonb(o)||jsonb_build_object('presentatie',jsonb_build_object(
 'oppervlakteType',v.kenmerken->'oppervlakteType','huurgrondslag',v.kenmerken->'huurgrondslag',
 'prijsconditie',v.kenmerken->'prijsconditie','peildatum',v.kenmerken->'peildatum',
 'rendementsbasisBevestigd',coalesce(v.kenmerken->'rendementsbasisBevestigd','false'::jsonb),
 'media',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,o.id,o.revision,'media')='toegestaan'
 then coalesce((select jsonb_agg(to_jsonb(m)) from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,o.id,o.revision) m where m.type='foto' and m.hoofdfoto),'[]'::jsonb)
 else '[]'::jsonb end))
 from (
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
 ) o join bito_portal_private.publication_versions v on v.publication_id=o.id and v.revision=o.revision order by o.id
$page$;

create or replace function bito_portal_private.runtime_v1_locked_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(id uuid,revision integer) language sql stable security definer set search_path='' as $locked$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.external_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
$locked$;

create or replace function bito_portal_private.runtime_live_access(p_issuer text,p_subject text,p_email text)
returns boolean language sql stable security definer set search_path='' as $access$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 join lateral(select b.relation_id,b.contact_id,b.verified_party from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id order by b.approved_revision desc limit 1) b on b.relation_id=r.id and b.contact_id=c.id
 where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status='goedgekeurd'
 and p_email is not null and length(p_email) between 1 and 254 and p_email=lower(btrim(p_email)) and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and lower(btrim(c.email))=p_email
 and bito_portal_private.normalize_legal_source(r.vestigingsadres)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingspostcode)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingsplaats)<>''
 and not exists(select 1 from (values
 ('naam',r.bedrijfsnaam),('registratienummer',r.kvk_nummer),('adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats),('land',r.vestigingsland),('vertegenwoordiger',c.naam)
 ) x(k,v) where bito_portal_private.normalize_legal_source(x.v)='' or bito_portal_private.normalize_legal_source(x.v) is distinct from bito_portal_private.normalize_legal_source(b.verified_party->>x.k))
 )
$access$;

create or replace function bito_portal_private.agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language sql stable security definer set search_path='' as $strict$
 select bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,p_action)
$strict$;

create or replace function bito_portal_private.pin_release_agreements()
returns trigger language plpgsql security definer set search_path='' as $strict$
begin
 if bito_portal_private.pin_reviewed_object_config(new.publication_id,new.revision,new.released_by) then return new;end if;
 raise exception 'reviewed_object_config_required';
end $strict$;
