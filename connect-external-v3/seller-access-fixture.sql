\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('seller_v3_fixture') is not null or to_regclass('public.objecten') is not null then raise exception 'Disposable empty DB required';end if;end $$;
create schema seller_v3_fixture;
create table public.relaties(id uuid primary key,soft_deleted_at timestamptz);
create table public.relatie_contactpersonen(id uuid primary key,relatie_id uuid references public.relaties(id),email text,naam text);
create table public.objecten(id uuid primary key,eigenaar_relatie_id uuid,verkoper_relatie_id uuid,aanbieder_relatie_id uuid,soft_deleted_at timestamptz,is_archived boolean not null default false,intern_vertrouwelijk boolean);
create table public.user_roles(user_id uuid,role text);
insert into public.relaties values('10000000-0000-4000-8000-000000000001',null),('10000000-0000-4000-8000-000000000002',null);
insert into public.relatie_contactpersonen values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','a@example.invalid','Demo A'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','b@example.invalid','Demo B');
insert into public.objecten(id,eigenaar_relatie_id) values('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.user_roles values('40000000-0000-4000-8000-000000000001','admin'),('40000000-0000-4000-8000-000000000002','medewerker');
\ir seller-access-rehearsal.sql
create role seller_v3_ci_reader nologin;
create role seller_v3_ci_admin nologin;
grant usage on schema seller_v3_review to seller_v3_ci_reader,seller_v3_ci_admin;
grant execute on function seller_v3_review.read_dashboard(text,uuid,text) to seller_v3_ci_reader;
grant execute on function seller_v3_review.admin_state(uuid),seller_v3_review.approve(uuid,text,uuid,uuid,uuid,text,boolean,boolean),seller_v3_review.release(uuid,uuid,uuid,integer,jsonb),seller_v3_review.withdraw(uuid,uuid,uuid),seller_v3_review.close_account(uuid,uuid,integer,text) to seller_v3_ci_admin;
do $$ begin
 if has_table_privilege('seller_v3_ci_reader','seller_v3_review.accounts','SELECT') or has_table_privilege('seller_v3_ci_admin','seller_v3_review.releases','UPDATE') or has_function_privilege('seller_v3_ci_reader','seller_v3_review.approve(uuid,text,uuid,uuid,uuid,text,boolean,boolean)','EXECUTE') or has_function_privilege('seller_v3_ci_admin','seller_v3_review.read_dashboard(text,uuid,text)','EXECUTE') then raise exception 'Role boundary failed';end if;
end $$;
set local role seller_v3_ci_admin;
do $$
declare admin constant uuid:='40000000-0000-4000-8000-000000000001';employee constant uuid:='40000000-0000-4000-8000-000000000002';iss constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 a uuid;b uuid;ra uuid;rb uuid;
 projection jsonb:='{"titel":"Demo A","regio":"Brabant","vraagprijs":1250000,"status":"gepubliceerd","interesse":4,"bezichtigingen":2,"biedingen":[],"documenten":[]}';
begin
 begin perform seller_v3_review.approve(employee,iss,'50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a@example.invalid',true,true);raise exception 'unexpected';exception when insufficient_privilege then null;end;
 begin perform seller_v3_review.approve(admin,iss,'50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a@example.invalid',false,true);raise exception 'unexpected';exception when insufficient_privilege then null;end;
 a:=seller_v3_review.approve(admin,iss,'50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a@example.invalid',true,true);
 b:=seller_v3_review.approve(admin,iss,'50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','b@example.invalid',true,true);
 begin perform seller_v3_review.release(admin,a,'30000000-0000-4000-8000-000000000002',1,projection);raise exception 'unexpected';exception when insufficient_privilege then null;end;
 begin perform seller_v3_review.release(admin,a,'30000000-0000-4000-8000-000000000001',2,projection);raise exception 'unexpected';exception when insufficient_privilege then null;end;
 ra:=seller_v3_review.release(admin,a,'30000000-0000-4000-8000-000000000001',1,projection);
 rb:=seller_v3_review.release(admin,b,'30000000-0000-4000-8000-000000000002',1,projection||'{"titel":"Demo B"}');
 perform set_config('seller_v3.account_a',a::text,true);perform set_config('seller_v3.account_b',b::text,true);perform set_config('seller_v3.release_a',ra::text,true);
end $$;
do $$ declare state jsonb;begin
 state:=seller_v3_review.admin_state('40000000-0000-4000-8000-000000000001');
 if jsonb_array_length(state->'accounts') is distinct from 2 then raise exception 'Admin inventory incomplete';end if;
 begin perform seller_v3_review.admin_state('40000000-0000-4000-8000-000000000002');raise exception 'unexpected';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role seller_v3_ci_reader;
do $$
declare iss constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';a jsonb;b jsonb;
begin
 a:=seller_v3_review.read_dashboard(iss,'50000000-0000-4000-8000-000000000001','a@example.invalid');
 b:=seller_v3_review.read_dashboard(iss,'50000000-0000-4000-8000-000000000002','b@example.invalid');
 if jsonb_array_length(a->'items') is distinct from 1 or a->'items'->0->>'titel' is distinct from 'Demo A' or b->'items'->0->>'titel' is distinct from 'Demo B' or a::text like '%30000000-%' then raise exception 'Cross-account/identifier leak';end if;
 if seller_v3_review.read_dashboard(iss,'50000000-0000-4000-8000-000000000001','b@example.invalid') is not null or seller_v3_review.read_dashboard('https://wrong.invalid','50000000-0000-4000-8000-000000000001','a@example.invalid') is not null or seller_v3_review.read_dashboard(iss,'50000000-0000-4000-8000-000000000003','a@example.invalid') is not null then raise exception 'Identity bypass';end if;
end $$;
reset role;
update public.objecten set eigenaar_relatie_id='10000000-0000-4000-8000-000000000002' where id='30000000-0000-4000-8000-000000000001';
set local role seller_v3_ci_reader;
do $$ begin if seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000001','a@example.invalid') is distinct from '{"items":[]}'::jsonb then raise exception 'Changed owner still visible';end if;end $$;
reset role;
update public.objecten set eigenaar_relatie_id='10000000-0000-4000-8000-000000000001' where id='30000000-0000-4000-8000-000000000001';
update public.relatie_contactpersonen set email='new@example.invalid' where id='20000000-0000-4000-8000-000000000001';
set local role seller_v3_ci_reader;
do $$ begin if seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000001','a@example.invalid') is not null then raise exception 'Changed contact still authorized';end if;end $$;
reset role;
update public.relatie_contactpersonen set email='a@example.invalid' where id='20000000-0000-4000-8000-000000000001';
set local role seller_v3_ci_admin;
select seller_v3_review.withdraw('40000000-0000-4000-8000-000000000001',current_setting('seller_v3.account_a')::uuid,current_setting('seller_v3.release_a')::uuid);
select seller_v3_review.close_account('40000000-0000-4000-8000-000000000001',current_setting('seller_v3.account_b')::uuid,1,'suspended');
reset role;
set local role seller_v3_ci_reader;
do $$ begin
 if seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000001','a@example.invalid') is distinct from '{"items":[]}'::jsonb then raise exception 'Withdrawn release visible';end if;
 if seller_v3_review.read_dashboard('https://abcdefghijklmnopqrst.supabase.co/auth/v1','50000000-0000-4000-8000-000000000002','b@example.invalid') is not null then raise exception 'Suspended account visible';end if;
end $$;
reset role;
do $$ begin if (select count(*) from seller_v3_review.audit)<>6 then raise exception 'Audit incomplete';end if;end $$;
\ir seller-sources-fixture.sql
rollback;
do $$ begin if to_regnamespace('seller_v3_review') is not null or to_regnamespace('seller_v3_fixture') is not null or exists(select 1 from pg_roles where rolname in ('seller_v3_ci_admin','seller_v3_ci_reader')) then raise exception 'Rollback incomplete';end if;end $$;
select 'PASS: seller role boundary, separate identities, owner scope, withdrawal, suspension and audit; rollback complete' as result;
