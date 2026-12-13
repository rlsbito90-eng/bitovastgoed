-- Runs inside existing rollback-only fixture, no real records.
alter table public.relaties add column bedrijfsnaam text not null default 'Fictieve relatie';
create schema bito_portal_private;
create table bito_portal_private.publications(id uuid primary key,object_id uuid,status text,released_revision integer);
create table bito_portal_private.publication_versions(publication_id uuid,revision integer,titel text,regio text,vraagprijs numeric,primary key(publication_id,revision));
create table bito_portal_private.interest_events(publication_id uuid,revision integer,kind text);
create table public.biedingen(id uuid primary key,object_id uuid,bedrag numeric,status text,bod_karakter text,richting text,currency text,interne_notities text);
create table bito_portal_private.bid_receipts(id uuid primary key,publication_id uuid,revision integer,bid_id uuid,received_at timestamptz);
insert into bito_portal_private.publications values('70000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','gepubliceerd',1);
insert into bito_portal_private.publication_versions values('70000000-0000-4000-8000-000000000001',1,'Bron A','Brabant',1250000);
insert into bito_portal_private.interest_events values('70000000-0000-4000-8000-000000000001',1,'interesse'),('70000000-0000-4000-8000-000000000001',1,'bezichtiging'),('70000000-0000-4000-8000-000000000001',2,'interesse');
insert into public.biedingen values('80000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',1180000,'ontvangen','indicatief','van_koper','EUR','DO NOT SHARE'),('80000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',999999,'ontvangen','indicatief','van_koper','EUR','DO NOT SHARE');
insert into bito_portal_private.bid_receipts values('90000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',1,'80000000-0000-4000-8000-000000000001',now()),('90000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001',1,'80000000-0000-4000-8000-000000000002',now());
\ir seller-sources-rehearsal.sql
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
