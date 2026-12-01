\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- V1 strict read interface; legacy functions remain for historical fixtures only.
-- Current CRM identity and versioned legal conditions are checked in the same SQL statement.
grant execute on function bito_portal_private.runtime_live_access(text,text,text) to portal_ci_offer_executor;
create function bito_portal_private.runtime_v1_offer_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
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
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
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
create function bito_portal_private.runtime_v1_offer_detail(p_issuer text,p_subject text,p_email text,p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $detail$
 select jsonb_set(jsonb_set(d.item,'{presentatie,media}',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'media')='toegestaan' then coalesce(d.item#>'{presentatie,media}','[]'::jsonb) else '[]'::jsonb end),'{brochureBeschikbaar}',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'brochure')='toegestaan' then coalesce(d.item->'brochureBeschikbaar','false'::jsonb) else 'false'::jsonb end)
 from (select bito_portal_private.runtime_offer_detail(p_issuer,p_subject,p_id) item) d
 where d.item is not null and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,(d.item->>'revision')::integer,'detail')='toegestaan'
$detail$;
create function bito_portal_private.runtime_v1_media(p_issuer text,p_subject text,p_email text,p_id uuid,p_revision integer,p_media uuid)
returns table(mime text,data bytea) language sql stable security definer set search_path='' as $media$
 select b.mime,b.data from bito_portal_private.runtime_media_bytes(p_issuer,p_subject,p_id,p_revision,p_media) b
 where bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,'media')='toegestaan'
$media$;
create function bito_portal_private.runtime_v1_brochure(p_issuer text,p_subject text,p_email text,p_id uuid,p_revision integer)
returns table(data bytea) language sql stable security definer set search_path='' as $brochure$
 select b.data from bito_portal_private.runtime_brochure(p_issuer,p_subject,p_id,p_revision) b
 where bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p_id,p_revision,'brochure')='toegestaan'
$brochure$;
create role portal_ci_v1_offer_reader nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_v1_offer_reader;
grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer) owner to portal_ci_offer_executor;
alter function bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid) owner to portal_ci_offer_executor;
alter function bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid) owner to portal_ci_offer_executor;
alter function bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer),bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid),bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid),bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer) from public,anon,authenticated,service_role,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer),bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid),bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid),bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer) to portal_ci_v1_offer_reader;
do $test$ begin
 if has_function_privilege('authenticated','bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer)','EXECUTE') or has_function_privilege('portal_ci_v1_offer_reader','bito_portal_private.runtime_offers(text,text,uuid,uuid,integer)','EXECUTE') or has_table_privilege('portal_ci_v1_offer_reader','bito_portal_private.publications','SELECT') then raise exception 'V1 offer role bypass';end if;
 if exists(select 1 from bito_portal_private.runtime_v1_offer_page('wrong','unknown','unknown@example.invalid',null,25)) then raise exception 'Unknown account received offers';end if;
 if bito_portal_private.runtime_v1_offer_detail('wrong','unknown','unknown@example.invalid','00000000-0000-4000-8000-000000000001') is not null then raise exception 'Unknown account received detail';end if;
 if exists(select 1 from bito_portal_private.runtime_v1_brochure('wrong','unknown','unknown@example.invalid','00000000-0000-4000-8000-000000000001',1)) then raise exception 'Unknown account received brochure';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer)','EXECUTE') or has_function_privilege('portal_ci_v1_offer_reader','bito_portal_private.runtime_brochure(text,text,uuid,integer)','EXECUTE') then raise exception 'Brochure role bypass';end if;
end $test$;
commit;
