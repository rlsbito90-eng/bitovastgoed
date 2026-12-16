\set ON_ERROR_STOP on
-- Run ONLY against disposable PostgreSQL; never a CRM or Supabase project.
do $$ begin
 if current_database() <> 'attention_review_ci' or to_regclass('public.objecten') is not null then
  raise exception 'Wrong database or nonempty fixture database';
 end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
-- A/B are internal, C is external. Mock boundary; actual production helper not tested here.
create function public.is_intern_gebruiker(u uuid) returns boolean language sql stable as $$
 select u in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002')
$$;
create table public.objecten(id uuid primary key, soft_deleted_at timestamptz, visible_to uuid);
insert into public.objecten values
 ('10000000-0000-4000-8000-000000000001',null,null),
 ('10000000-0000-4000-8000-000000000002',null,'00000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000003',now(),null);
alter table public.objecten enable row level security;
grant select on public.objecten to authenticated;
create policy mock_objects on public.objecten for select to authenticated using(public.is_intern_gebruiker(auth.uid()) and (visible_to is null or visible_to=auth.uid()));
\ir ../../docs/dashboard-aandacht-review-closed.sql

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into public.dashboard_aandacht_review(object_id,sleutel,mode,review_on,reason) values ('10000000-0000-4000-8000-000000000001','v1','wachten',(now() at time zone 'Europe/Amsterdam')::date+7,'Verkoper');
do $$ begin
 if (select count(*) from public.dashboard_aandacht_review)<>1 then raise exception 'A own read failed';end if;
 begin
  insert into public.dashboard_aandacht_review(user_id,object_id,sleutel,mode,review_on,reason) values ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','v1','wachten',current_date+7,'spoof');
  raise exception 'Spoof accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.dashboard_aandacht_review(object_id,sleutel,mode,review_on,reason) values ('10000000-0000-4000-8000-000000000002','v1','wachten',current_date+7,'hidden object');
  raise exception 'Hidden object accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.dashboard_aandacht_review(object_id,sleutel,mode,review_on,reason) values ('10000000-0000-4000-8000-000000000003','v1','wachten',current_date+7,'deleted object');
  raise exception 'Deleted object accepted';
 exception when insufficient_privilege then null;end;
 begin
  update public.dashboard_aandacht_review set review_on=(now() at time zone 'Europe/Amsterdam')::date+91;
  raise exception 'Long postponement accepted';
 exception when insufficient_privilege then null;end;
 begin
  update public.dashboard_aandacht_review set reason='';
  raise exception 'Empty reason accepted';
 exception when check_violation then null;end;
 begin
  delete from public.dashboard_aandacht_review;
  raise exception 'Delete accepted';
 exception when insufficient_privilege then null;end;
end $$;
-- Match the app's upsert, including conflict path and readback.
insert into public.dashboard_aandacht_review(user_id,object_id,sleutel,mode,review_on,reason)
values(auth.uid(),'10000000-0000-4000-8000-000000000001','v1','heropenen',null,'')
on conflict(user_id,object_id) do update set sleutel=excluded.sleutel,mode=excluded.mode,review_on=excluded.review_on,reason=excluded.reason;
do $$ begin
 if (select count(*) from public.dashboard_aandacht_review where mode='heropenen' and review_on is null)<>1 then raise exception 'Reopen failed';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare n integer;begin
 if exists(select 1 from public.dashboard_aandacht_review) then raise exception 'B read A';end if;
 update public.dashboard_aandacht_review set sleutel='spoof';get diagnostics n=row_count;
 if n<>0 then raise exception 'B updated A';end if;
end $$;
insert into public.dashboard_aandacht_review(object_id,sleutel,mode,review_on,reason) values ('10000000-0000-4000-8000-000000000001','b','uitgesteld',(now() at time zone 'Europe/Amsterdam')::date+3,'B eigen beoordeling');
do $$ begin
 if (select count(*) from public.dashboard_aandacht_review)<>1 then raise exception 'B own isolation failed';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.dashboard_aandacht_review) then raise exception 'External read';end if;
 begin
  insert into public.dashboard_aandacht_review(object_id,sleutel,mode,review_on,reason) values ('10000000-0000-4000-8000-000000000001','c','wachten',current_date+7,'external');
  raise exception 'External write accepted';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform * from public.dashboard_aandacht_review;raise exception 'Anon read accepted';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
do $$ begin
 if exists(select 1 from public.dashboard_aandacht_review) then raise exception 'Test rows not rolled back';end if;
 if not (select relrowsecurity from pg_class where oid='public.dashboard_aandacht_review'::regclass) then raise exception 'RLS missing';end if;
end $$;
drop table public.dashboard_aandacht_review;
do $$ begin
 if to_regclass('public.dashboard_aandacht_review') is not null then raise exception 'Cleanup failed';end if;
end $$;
\echo PASS isolated attention review RLS, own-account upsert/readback, unauthorized access, rollback and cleanup
