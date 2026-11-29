\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Synthetic incremental cutover only. Legacy fixture publications remain
-- on their original gate. Once any versioned pin exists, every later
-- release must have its own pin; absence does NOT fall back to legacy.
create function bito_portal_private.has_versioned_terms(p_publication uuid)
returns boolean language sql stable security definer set search_path='' as $has_pins$
 select exists(select 1 from bito_portal_private.terms_release_pins where publication_id=p_publication)
$has_pins$;
grant create on schema bito_portal_private to portal_ci_versioned_gate_executor;
alter function bito_portal_private.has_versioned_terms(uuid) owner to portal_ci_versioned_gate_executor;
revoke create on schema bito_portal_private from portal_ci_versioned_gate_executor;
revoke all on function bito_portal_private.has_versioned_terms(uuid) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader;
grant execute on function bito_portal_private.has_versioned_terms(uuid),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) to portal_ci_offer_executor,portal_ci_agreement_executor;
-- Existing function identities, ACLs and mandate-aware predicates remain.
create or replace function bito_portal_private.agreement_status(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_action text)
returns text language plpgsql stable security definer set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; p bito_portal_private.agreement_policies%rowtype;
begin
 if bito_portal_private.has_versioned_terms(p_id) then
  return bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,p_action);
 end if;
 if p_id is null or p_revision is null or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) o where o.id=p_id and o.revision=p_revision) then return 'geen_toegang';end if;
 select * into a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into p from bito_portal_private.agreement_policies where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 if p.nda_required and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'nda_verplicht';end if;
 if p.fee_required and p_action=any(p.fee_actions) and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p_id and e.revision=p_revision and e.kind='fee' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id) then return 'fee_verplicht';end if;
 return 'toegestaan';
end $$;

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
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision
   and (not ap.nda_required or exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id))) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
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
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision and ap.nda_required
 and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id)) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.agreement_terms(p_issuer text,p_subject text,p_id uuid,p_revision integer,p_kind text)
returns table(tekst text,hash text) language plpgsql stable security definer set search_path='' as $$
declare p bito_portal_private.agreement_policies%rowtype; t text;
begin
 -- Old command must never record or present obsolete terms for converted objects.
 if bito_portal_private.has_versioned_terms(p_id) then return;end if;
 if p_kind is null or p_kind not in ('nda','fee') or bito_portal_private.agreement_status(p_issuer,p_subject,p_id,p_revision,'detail') in ('geen_toegang','niet_ingesteld') then return;end if;
 if p_kind='fee' and bito_portal_private.agreement_status(p_issuer,p_subject,p_id,p_revision,'detail')<>'toegestaan' then return;end if;
 select * into p from bito_portal_private.agreement_policies where publication_id=p_id and revision=p_revision;
 t:=case when p_kind='nda' and p.nda_required then p.nda_text when p_kind='fee' and p.fee_required then p.fee_text else null end;
 if t is not null then return query select t,encode(sha256(convert_to(t,'UTF8')),'hex');end if;
end $$;
commit;
