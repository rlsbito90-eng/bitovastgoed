\set ON_ERROR_STOP on
-- ONLY for a disposable database. Do not execute against any CRM environment.
-- Synthetic compatibility fixture, not evidence of live production schema.
begin;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
create function public.is_intern_gebruiker(p_id uuid) returns boolean language sql stable as $$
 select p_id='00000000-0000-0000-0000-000000000001'::uuid
$$;
create function public.update_updated_at_column() returns trigger language plpgsql as $$
begin new.updated_at=now();return new;end $$;
create table public.relaties(id uuid primary key);
create table public.object_pipeline(id uuid primary key, object_id uuid not null, relatie_id uuid not null references public.relaties(id), pipeline_fase text not null,soft_deleted_at timestamptz);
create table public.contact_moments(id uuid primary key default gen_random_uuid(),moment_date date not null,moment_time time,type text not null,direction text not null,title text not null,description text,outcome text,relatie_id uuid,object_id uuid,is_system boolean,system_key text,aangemaakt_door uuid);
create unique index on public.contact_moments(system_key) where system_key is not null;
grant select on public.object_pipeline to authenticated;
grant select,insert on public.contact_moments to authenticated;
alter table public.object_pipeline enable row level security;
alter table public.contact_moments enable row level security;
create policy fixture_pipeline on public.object_pipeline for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_select on public.contact_moments for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_insert on public.contact_moments for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()));
insert into public.relaties values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into public.object_pipeline values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','onderhandeling',null),('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','afgevallen',null);
commit;
\ir ../../supabase/migration-drafts/bezichtigingsbegeleiding_v1.sql
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
insert into public.bezichtigingen(id,object_pipeline_id,gepland_op,vastgoedtype,checklist_snapshot) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2026-12-05 10:00+01','transformatie','[{"key":"doel","label":"Doel"}]'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2026-12-06 10:00+01','transformatie','[]'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','2026-12-07 10:00+01','transformatie','[]');
insert into public.bezichtiging_aanwezigen values ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
update public.bezichtigingen set checklist_antwoorden='{"doel":"besproken"}',observaties='Synthetische test' where id='40000000-0000-0000-0000-000000000001';
do $$
declare c1 uuid;c2 uuid; affected integer;
begin
 if (select revisie from public.bezichtigingen where id='40000000-0000-0000-0000-000000000001')<>1 then raise exception 'revision not incremented';end if;
 update public.bezichtigingen set observaties='stale writer' where id='40000000-0000-0000-0000-000000000001' and revisie=0;
 get diagnostics affected=row_count;
 if affected<>0 then raise exception 'stale write accepted';end if;
 c1=public.bezichtiging_afronden('40000000-0000-0000-0000-000000000001');
 c2=public.bezichtiging_afronden('40000000-0000-0000-0000-000000000001');
 if c1 is null or c1 is distinct from c2 then raise exception 'retry returned different contact';end if;
 if (select count(*) from public.contact_moments where type='bezichtiging')<>1 then raise exception 'duplicate contact';end if;
 if not exists(select 1 from public.contact_moments where id=c1 and object_id='30000000-0000-0000-0000-000000000001' and relatie_id='10000000-0000-0000-0000-000000000001') then raise exception 'wrong contact linkage';end if;
 if (select pipeline_fase from public.object_pipeline where id='20000000-0000-0000-0000-000000000001')<>'onderhandeling' then raise exception 'pipeline changed';end if;
 begin
  update public.bezichtigingen set status='gepland' where id='40000000-0000-0000-0000-000000000001';
  raise exception 'terminal update allowed';
 exception when check_violation then null;end;
 begin
  delete from public.bezichtiging_aanwezigen where bezichtiging_id='40000000-0000-0000-0000-000000000001';
  raise exception 'terminal participant edit allowed';
 exception when check_violation then null;end;
 begin
  update public.bezichtigingen set checklist_antwoorden='{"fake":"besproken"}' where id='40000000-0000-0000-0000-000000000002';
  raise exception 'invalid checklist accepted';
 exception when check_violation then null;end;
 begin
  insert into public.bezichtigingen(object_pipeline_id,gepland_op,vastgoedtype) values ('20000000-0000-0000-0000-000000000002',now(),'transformatie');
  raise exception 'closed pipeline accepted';
 exception when insufficient_privilege then null;end;
 update public.bezichtigingen set status='geannuleerd' where id='40000000-0000-0000-0000-000000000002';
 update public.bezichtigingen set status='niet_verschenen' where id='40000000-0000-0000-0000-000000000003';
 if (select count(*) from public.contact_moments)<>1 then raise exception 'cancellation/no-show contact created';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$
begin
 if exists(select 1 from public.bezichtigingen) or exists(select 1 from public.bezichtiging_aanwezigen) then raise exception 'external account saw data';end if;
 begin
  perform public.bezichtiging_afronden('40000000-0000-0000-0000-000000000001');
  raise exception 'external completion allowed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
set role anon;
do $$
begin
 begin
  perform 1 from public.bezichtigingen;
  raise exception 'anonymous select allowed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'synthetic viewing proof passed' as result;
