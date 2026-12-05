\set ON_ERROR_STOP on
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
alter role portal_ci_offer_reader login password 'fixture_offer_reader_only';
-- Fixed test ID and synthetic bytes, not a rendered PDF or real object.
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000041','fixture',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.publications(id,object_id,revision) values('10000000-0000-4000-8000-000000000041','20000000-0000-4000-8000-000000000041',1);
insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,released_by) values('10000000-0000-4000-8000-000000000041',1,'besloten','00000000-0000-4000-8000-000000000088','Fixture','Testregio','Testtype','Testtekst','00000000-0000-4000-8000-000000000001');
update bito_portal_private.publications set status='gepubliceerd',released_revision=1 where id='10000000-0000-4000-8000-000000000041';
insert into bito_portal_private.released_brochures values('10000000-0000-4000-8000-000000000041',1,convert_to('%PDF-fixture-http','UTF8'),true);
