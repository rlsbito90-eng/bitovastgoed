\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Late upgrade of the synthetic test runtime. Eligibility and disclosure are
-- distinct: NDA acceptance must not depend on already having full detail.
create function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer) owner to portal_ci_offer_executor;
revoke all on function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer) to portal_ci_agreement_executor;
create or replace function bito_portal_private.agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language plpgsql stable security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; p bito_portal_private.agreement_policies%rowtype;
begin
 if p_id is null or p_revision is null or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) o where o.id=p_id and o.revision=p_revision) then return 'geen_toegang';end if;
 select * into a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into p from bito_portal_private.agreement_policies where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 if p.nda_required and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'nda_verplicht';end if;
 if p.fee_required and p_action=any(p.fee_actions) and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='fee' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'fee_verplicht';end if;
 return 'toegestaan';
end $$;

grant select on bito_portal_private.agreement_policies,bito_portal_private.agreement_acceptances to portal_ci_offer_executor;
create policy agreement_offer_policy on bito_portal_private.agreement_policies for select to portal_ci_offer_executor using(true);
create policy agreement_offer_accept on bito_portal_private.agreement_acceptances for select to portal_ci_offer_executor using(true);
-- Keep existing function identity: all dependent detail, manifest, byte and
-- brochure functions use this same gated projection. Filter BEFORE limit.
create or replace function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 and exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision
   and (not ap.nda_required or exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

revoke execute on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) from portal_ci_agreement_executor;
-- No title, region, money, address, media, or raw CRM fields before NDA.
create function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 and exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision and ap.nda_required
 and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

alter function bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_locked_offers(text,text,uuid,uuid,integer) to portal_ci_agreement_user;
commit;
