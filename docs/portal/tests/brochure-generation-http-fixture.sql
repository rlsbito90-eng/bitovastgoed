\set ON_ERROR_STOP on
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
alter role portal_ci_brochure_generator login password 'fixture_brochure_generator_only';
insert into public.objecten(id,label,portal_ci_beschikbaar,portal_ci_toestemming) values('20000000-0000-4000-8000-000000000061','internal-only-canary',true,'00000000-0000-4000-8000-000000000088');
insert into bito_portal_private.publications(id,object_id,revision) values('10000000-0000-4000-8000-000000000061','20000000-0000-4000-8000-000000000061',1);
insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,vraagprijs,jaarhuur,oppervlakte,released_by) values
 ('10000000-0000-4000-8000-000000000061',1,'besloten','00000000-0000-4000-8000-000000000088','Testobject','Testregio','Bedrijfspand','Synthetische brochure uitsluitend voor de integratietest.',500000,35000,300,'00000000-0000-4000-8000-000000000001');
-- One valid tiny PNG, synthetic rather than actual property imagery.
insert into bito_portal_private.prepared_media(id,object_id,bron,bron_id,media_type,mime,data) values
 ('30000000-0000-4000-8000-000000000061','20000000-0000-4000-8000-000000000061','foto','40000000-0000-4000-8000-000000000061','foto','image/png',decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9V0AAAAASUVORK5CYII=','base64'));
insert into bito_portal_private.media_drafts(publication_id,asset_id,digest,position,media_type,titel,hoofdfoto)
 select '10000000-0000-4000-8000-000000000061',id,digest,1,'foto','Synthetische testafbeelding',true from bito_portal_private.prepared_media where id='30000000-0000-4000-8000-000000000061';
update bito_portal_private.publications set status='gepubliceerd',released_revision=1 where id='10000000-0000-4000-8000-000000000061';
