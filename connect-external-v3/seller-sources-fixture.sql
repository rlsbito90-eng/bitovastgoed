-- Runs inside existing rollback-only fixture, no real records.
alter table public.relaties add column bedrijfsnaam text not null default 'Fictieve relatie';
create schema bito_portal_private;
create table bito_portal_private.publications(id uuid primary key,object_id uuid,status text,released_revision integer);
create table bito_portal_private.publication_versions(publication_id uuid,revision integer,titel text,regio text,vraagprijs numeric,primary key(publication_id,revision));
create table bito_portal_private.interest_events(publication_id uuid,revision integer,kind text);
create table public.biedingen(id uuid primary key,object_id uuid,bedrag numeric,status text,bod_karakter text,richting text,currency text,interne_notities text);
alter table public.biedingen add column bieddatum date,add column geldig_tot date,add column geldig_tot_tijd time,add column gewenste_levering date,add column financieringsvoorbehoud text,add column dd_voorbehoud text,add column kosten_type text,add column extra_voorwaarden jsonb,add column afhandeling_voorwaarden jsonb,add column waarborgsom_bedrag bigint,add column waarborgsom_pct numeric;
create table bito_portal_private.bid_receipts(id uuid primary key,publication_id uuid,revision integer,bid_id uuid,received_at timestamptz);
insert into bito_portal_private.publications values('70000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','gepubliceerd',1);
insert into bito_portal_private.publication_versions values('70000000-0000-4000-8000-000000000001',1,'Bron A','Brabant',1250000);
insert into bito_portal_private.interest_events values('70000000-0000-4000-8000-000000000001',1,'interesse'),('70000000-0000-4000-8000-000000000001',1,'bezichtiging'),('70000000-0000-4000-8000-000000000001',2,'interesse');
insert into public.biedingen(id,object_id,bedrag,status,bod_karakter,richting,currency,interne_notities) values('80000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',1180000,'ontvangen','indicatief','van_koper','EUR','DO NOT SHARE'),('80000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',999999,'ontvangen','indicatief','van_koper','EUR','DO NOT SHARE');
update public.biedingen set bieddatum='2026-12-01',geldig_tot='2027-01-15',geldig_tot_tijd='17:00',gewenste_levering='2027-04-01',financieringsvoorbehoud='ja',dd_voorbehoud='geen',kosten_type='k.k.',extra_voorwaarden='[{"type":"overig","karakter":"voorbehoud","deadline":"2027-01-15","toelichting":"75% voorverkoop"},{"type":"lege_oplevering","karakter":"transactiebepaling","deadline":null,"toelichting":"Vrij van huur en gebruik"}]'::jsonb,waarborgsom_pct=10 where id='80000000-0000-4000-8000-000000000001';
insert into bito_portal_private.bid_receipts values('90000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',1,'80000000-0000-4000-8000-000000000001',now()),('90000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001',1,'80000000-0000-4000-8000-000000000002',now());
-- Representative existing prepared-media columns and current-source guards in a disposable database.
create table bito_portal_private.seller_permissions(id uuid primary key,object_id uuid,party_id uuid,allow_images boolean,revoked_at timestamptz,expires_at timestamptz);
alter table bito_portal_private.publication_versions add column toestemming_versie uuid;
insert into bito_portal_private.seller_permissions values('71000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',true,null,null);
update bito_portal_private.publication_versions set toestemming_versie='71000000-0000-4000-8000-000000000001';
create table bito_portal_private.prepared_media(id uuid primary key,object_id uuid,media_type text,mime text,data bytea,digest bytea generated always as(sha256(data)) stored,active boolean,source_current boolean);
create table bito_portal_private.media_releases(id uuid primary key,publication_id uuid,revision integer,asset_id uuid,digest bytea,position integer,media_type text,titel text,hoofdfoto boolean);
create function bito_portal_private.prepared_media_source_current(p_asset uuid,p_object uuid,p_digest bytea) returns boolean language sql stable set search_path='' as $$ select exists(select 1 from bito_portal_private.prepared_media a where a.id=p_asset and a.object_id=p_object and a.digest=p_digest and a.active and a.source_current) $$;
create function bito_portal_private.exclusive_release_active(p_id uuid,p_revision integer) returns boolean language sql stable set search_path='' as $$ select exists(select 1 from bito_portal_private.publications p where p.id=p_id and p.released_revision=p_revision and p.status='gepubliceerd') $$;
insert into bito_portal_private.prepared_media(id,object_id,media_type,mime,data,active,source_current) values
 ('72000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','foto','image/png',decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64'),true,true),
 ('72000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','foto','image/png',decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64'),true,true),
 ('72000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','foto','image/png',decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64'),true,true);
insert into bito_portal_private.media_releases select '73000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',1,id,digest,1,'foto','Gecontroleerde voorbeeldfoto',true from bito_portal_private.prepared_media where id='72000000-0000-4000-8000-000000000001';
insert into bito_portal_private.media_releases select '73000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001',1,id,digest,2,'foto','Verkeerd object',false from bito_portal_private.prepared_media where id='72000000-0000-4000-8000-000000000002';
insert into bito_portal_private.media_releases select '73000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000001',2,id,digest,1,'foto','Andere revisie',false from bito_portal_private.prepared_media where id='72000000-0000-4000-8000-000000000003';
\ir seller-sources-rehearsal.sql
\ir seller-conversation-rehearsal.sql
\ir seller-notifications-fixture.sql
\ir seller-intake-fixture.sql
do $$ declare raw jsonb:='[{"type":"overig","karakter":"voorbehoud","deadline":"2027-01-15","toelichting":"75% voorverkoop"}]'::jsonb; outcomes jsonb; result jsonb;
begin
 outcomes:=jsonb_build_object('["extra-0-overig","Voorbehoud · 75% voorverkoop","2027-01-15"]','vervuld','["extra-0-overig","Voorbehoud · oude afspraak","2027-01-15"]','niet_voldaan','bad-key','vervallen');
 result:=seller_v3_review.project_conditions(raw,'geaccepteerd',outcomes);
 if result->0->>'afhandeling' is distinct from 'vervuld' then raise exception 'Wrong exact condition outcome';end if;
 if seller_v3_review.project_conditions(raw,'in_behandeling',outcomes)->0->>'afhandeling' is not null then raise exception 'Premature condition outcome';end if;
 if seller_v3_review.project_conditions(raw,'geaccepteerd','{}'::jsonb)->0->>'afhandeling' is not null then raise exception 'Invented condition outcome';end if;
end $$;
grant execute on function seller_v3_review.read_photo(text,uuid,text,uuid,uuid) to seller_v3_ci_reader;
grant execute on function seller_v3_review.request_access(text,uuid,text) to seller_v3_ci_reader;
grant execute on function seller_v3_review.share_update(uuid,uuid,uuid,text,text),seller_v3_review.withdraw_update(uuid,uuid,uuid,uuid) to seller_v3_ci_admin;
grant execute on function seller_v3_review.approve_application(uuid,text,uuid,uuid,uuid,text),seller_v3_review.source_directory(uuid),seller_v3_review.release_source(uuid,uuid,uuid,integer,jsonb) to seller_v3_ci_admin;
revoke execute on function seller_v3_review.approve(uuid,text,uuid,uuid,uuid,text,boolean,boolean),seller_v3_review.release(uuid,uuid,uuid,integer,jsonb) from seller_v3_ci_admin;
set local role seller_v3_ci_reader;
select seller_v3_review.request_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000003','a@example.invalid');
reset role;
set local role seller_v3_ci_admin;
do $$
declare actor constant uuid:='40000000-0000-4000-8000-000000000001';a uuid;d jsonb;p jsonb;
begin
 d:=seller_v3_review.source_directory(actor);
 if jsonb_array_length(d->'applicants')<>1 or d->'applicants'->0->'relaties'->0->'contacts'->0->>'id'<>'20000000-0000-4000-8000-000000000001' then raise exception 'Applicant contact source mismatch';end if;
 a:=seller_v3_review.approve_application(actor,'https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a@example.invalid');
 d:=seller_v3_review.source_directory(actor);
 select v->'projectie' into p from jsonb_array_elements(d->'releaseChoices') v where v->>'accountId'=a::text;
 if jsonb_array_length(p->'fotos') is distinct from 1 or p->'fotos'->0->>'id'<>'73000000-0000-4000-8000-000000000001' then raise exception 'Wrong photo manifest';end if;
 if p->'biedingen'->0->'details'->>'financiering' is distinct from 'ja' or p->'biedingen'->0->'details'->>'geldigTotTijd' is distinct from '17:00' then raise exception 'Wrong structured bid facts';end if;
 if p is null or p->>'interesse'<>'1' or p->>'bezichtigingen'<>'1' or jsonb_array_length(p->'biedingen')<>1 or p::text like '%DO NOT SHARE%' or p::text like '%80000000-%' then raise exception 'Bad scoped source projection';end if;
 begin perform seller_v3_review.release_source(actor,a,'30000000-0000-4000-8000-000000000001',1,p||'{"interesse":99}');raise exception 'unexpected';exception when raise_exception then if sqlerrm<>'source_preview_conflict' then raise;end if;end;
 perform seller_v3_review.release_source(actor,a,'30000000-0000-4000-8000-000000000001',1,p);
end $$;
reset role;
set local role seller_v3_ci_reader;
do $$ declare d jsonb;begin
 d:=seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000003','a@example.invalid');
 if jsonb_array_length(d->'items') is distinct from 1 or d->'items'->0->>'titel' is distinct from 'Bron A' then raise exception 'Source journey failed';end if;
end $$;
reset role;
select 'PASS: verified request, CRM contact choices, exact publication projection, cross-object bid exclusion, preview conflict, source release and seller read' as result;
