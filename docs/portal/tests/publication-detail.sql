\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Narrow current detail projection, same immutable fields as brochure input.
create function bito_portal_private.runtime_offer_detail(p_issuer text,p_subject text,p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(o)||jsonb_build_object('presentatie',v.kenmerken||jsonb_build_object('media',coalesce((select jsonb_agg(to_jsonb(m)) from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,o.id,o.revision) m),'[]'::jsonb)),
 'brochureBeschikbaar',exists(select 1 from bito_portal_private.runtime_brochure(p_issuer,p_subject,o.id,o.revision)))
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_id,1) o
 join bito_portal_private.publication_versions v on v.publication_id=o.id and v.revision=o.revision
 where p_id is not null
$$;
grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.runtime_offer_detail(text,text,uuid) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_offer_detail(text,text,uuid) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_publication_writer,portal_ci_brochure_generator;
grant execute on function bito_portal_private.runtime_offer_detail(text,text,uuid) to portal_ci_offer_reader;
commit;
