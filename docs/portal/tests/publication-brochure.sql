\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Dedicated external artifact table. No IM field or arbitrary document key.
-- Only a trusted future generation service may insert reviewed brochure bytes.
create table bito_portal_private.released_brochures(
 publication_id uuid not null,revision integer not null,
 data bytea not null check(octet_length(data) between 5 and 20971520 and substring(data from 1 for 5)=convert_to('%PDF-','UTF8')),
 active boolean not null default true,
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);
alter table bito_portal_private.released_brochures enable row level security;
revoke all on bito_portal_private.released_brochures from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_publication_writer,portal_ci_offer_reader;
grant select on bito_portal_private.released_brochures to portal_ci_offer_executor;
create policy brochure_read on bito_portal_private.released_brochures for select to portal_ci_offer_executor using(true);
create function bito_portal_private.runtime_brochure(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(data bytea) language sql stable security definer set search_path='' as $$
 select b.data
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.released_brochures b on b.publication_id=p.id and b.revision=p.revision and b.active
 where p.revision=p_revision
 and not exists(select 1 from bito_portal_private.media_releases m
  left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
  where m.publication_id=p.id and m.revision=p.revision and a.id is null)
$$;
grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.runtime_brochure(text,text,uuid,integer) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_brochure(text,text,uuid,integer) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_publication_writer;
grant execute on function bito_portal_private.runtime_brochure(text,text,uuid,integer) to portal_ci_offer_reader;
commit;
