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
create table public.relatie_contactpersonen(id uuid primary key,relatie_id uuid not null references public.relaties(id));
create table public.object_pipeline(id uuid primary key, object_id uuid not null, relatie_id uuid not null references public.relaties(id), pipeline_fase text not null,soft_deleted_at timestamptz);
create table public.contact_moments(id uuid primary key default gen_random_uuid(),moment_date date not null,moment_time time,type text not null,direction text not null,title text not null,description text,outcome text,relatie_id uuid,object_id uuid,is_system boolean,system_key text,aangemaakt_door uuid);
create unique index on public.contact_moments(system_key) where system_key is not null;
alter table public.object_pipeline add column volgende_actie text, add column volgende_actie_omschrijving text, add column volgende_actie_datum date;
create table public.taken(id uuid primary key default gen_random_uuid(), owner_user_id uuid, titel text, type_taak text, deadline date, deadline_tijd time, prioriteit text, status text, relatie_id uuid, object_id uuid, deal_id uuid, source_kind text, source_id uuid, source_slot text, soft_deleted_at timestamptz, created_at timestamptz default now());
create unique index on public.taken(owner_user_id,source_kind,source_id,source_slot) where soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
grant select on public.taken to authenticated;
grant select,update on public.object_pipeline to authenticated;

grant select,insert,update,delete on public.contact_moments to authenticated;
alter table public.object_pipeline enable row level security;
alter table public.contact_moments enable row level security;
create policy fixture_pipeline on public.object_pipeline for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy fixture_pipeline_update on public.object_pipeline for update to authenticated using (public.is_intern_gebruiker(auth.uid())) with check (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_select on public.contact_moments for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_insert on public.contact_moments for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_update on public.contact_moments for update to authenticated using (public.is_intern_gebruiker(auth.uid())) with check (public.is_intern_gebruiker(auth.uid()));
create policy fixture_contact_delete on public.contact_moments for delete to authenticated using (public.is_intern_gebruiker(auth.uid()));
insert into public.relaties values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into public.relatie_contactpersonen values ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
insert into public.object_pipeline(id,object_id,relatie_id,pipeline_fase,soft_deleted_at) values ('20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','onderhandeling',null),('20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','afgevallen',null);
commit;
\ir ../../supabase/migrations/20260821192500_pipeline_next_action_enum_comparison_fix.sql
create trigger fixture_sync_pipeline after insert or update of volgende_actie,volgende_actie_omschrijving,volgende_actie_datum,pipeline_fase,soft_deleted_at,relatie_id,object_id on public.object_pipeline for each row execute function public.sync_pipeline_next_action_task();
\ir ../../supabase/migration-drafts/bezichtigingsbegeleiding_v1.sql
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
insert into public.bezichtigingen(id,object_pipeline_id,gepland_op,vastgoedtype,checklist_snapshot) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2026-12-05 10:00+01','transformatie','[{"key":"doel","label":"Doel"}]'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2026-12-06 10:00+01','transformatie','[]'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','2026-12-07 10:00+01','transformatie','[]');
insert into public.bezichtiging_aanwezigen values ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
insert into public.bezichtiging_contactpersonen values ('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001');
update public.bezichtigingen set checklist_antwoorden='{"doel":"besproken"}',observaties='Synthetische test',vervolgactie='Koopvoorstel opvragen',vervolgdatum='2026-12-09' where id='40000000-0000-0000-0000-000000000001';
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
 begin
  update public.contact_moments set description='Tampered history' where id=c1;
  raise exception 'generated contact history was editable';
 exception when check_violation then null;end;
 begin
  delete from public.contact_moments where id=c1;
  raise exception 'generated contact history was deletable';
 exception when check_violation then null;end;
 -- The new trigger must not prevent ordinary contact edits or removals.
 insert into public.contact_moments(moment_date,type,direction,title,is_system) values (current_date,'notitie','n_v_t','Ordinary fixture',false) returning id into c2;
 update public.contact_moments set title='Ordinary edited' where id=c2;
 if not exists(select 1 from public.contact_moments where id=c2 and title='Ordinary edited') then raise exception 'ordinary contact edit blocked';end if;
 delete from public.contact_moments where id=c2;
 if exists(select 1 from public.contact_moments where id=c2) then raise exception 'ordinary contact deletion blocked';end if;
 if (select count(*) from public.contact_moments where type='bezichtiging')<>1 then raise exception 'duplicate contact';end if;
 if (select count(*) from public.taken where source_kind='object_pipeline' and status='open' and titel='Koopvoorstel opvragen' and deadline='2026-12-09')<>1 then raise exception 'canonical task missing or duplicated';end if;
 begin
  update public.bezichtigingen set status='afgerond',vervolgactie='Andere actie',vervolgdatum='2026-12-10' where id='40000000-0000-0000-0000-000000000002';
  raise exception 'conflicting follow-up accepted';
 exception when check_violation then null;end;
 if (select count(*) from public.taken)<>1 or (select count(*) from public.contact_moments)<>1 then raise exception 'conflict not atomic';end if;
 if (select status from public.bezichtigingen where id='40000000-0000-0000-0000-000000000002')<>'gepland' then raise exception 'conflict closed viewing';end if;
 if not exists(select 1 from public.contact_moments where id=c1 and object_id='30000000-0000-0000-0000-000000000001' and relatie_id='10000000-0000-0000-0000-000000000001') then raise exception 'wrong contact linkage';end if;
 if (select pipeline_fase from public.object_pipeline where id='20000000-0000-0000-0000-000000000001')<>'onderhandeling' then raise exception 'pipeline changed';end if;
 begin
  update public.bezichtigingen set status='gepland' where id='40000000-0000-0000-0000-000000000001';
  raise exception 'terminal update allowed';
 exception when check_violation then null;end;
 begin
  delete from public.bezichtiging_contactpersonen where bezichtiging_id='40000000-0000-0000-0000-000000000001';
  raise exception 'terminal contact edit allowed';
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
 if exists(select 1 from public.bezichtigingen) or exists(select 1 from public.bezichtiging_aanwezigen) or exists(select 1 from public.bezichtiging_contactpersonen) then raise exception 'external account saw data';end if;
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

-- Synthetic Storage catalog: validates SQL policy behavior only, not the Storage HTTP API.
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text not null,name text not null);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated,anon;
grant select,insert,update,delete on storage.objects to authenticated,anon;
-- Adversarial broad permissive policy: bucket fences must still hold.
create policy fixture_broad on storage.objects for all to authenticated,anon using(true) with check(true);
\ir ../../supabase/migration-drafts/bezichtigingen_storage_v1.sql
insert into storage.objects(bucket_id,name) values
 ('bito-bezichtigingen','40000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000001.pdf'),
 ('unrelated','existing.pdf');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
do $body$
declare affected integer;
begin
 if (select count(*) from storage.objects where bucket_id='bito-bezichtigingen')<>1 then raise exception 'internal download denied';end if;
 begin
  insert into storage.objects(bucket_id,name) values ('bito-bezichtigingen','40000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000002.pdf');
  raise exception 'historical upload allowed';
 exception when insufficient_privilege then null;end;
 delete from storage.objects where bucket_id='bito-bezichtigingen';
 get diagnostics affected=row_count;
 if affected<>0 then raise exception 'historical deletion allowed';end if;
 update storage.objects set name='changed.pdf' where bucket_id='bito-bezichtigingen';
 get diagnostics affected=row_count;
 if affected<>0 then raise exception 'overwrite allowed';end if;
 if not exists(select 1 from storage.objects where bucket_id='unrelated') then raise exception 'unrelated bucket blocked';end if;
 insert into public.bezichtigingen(id,object_pipeline_id,gepland_op,vastgoedtype) values ('40000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001',now(),'transformatie');
 insert into storage.objects(bucket_id,name) values ('bito-bezichtigingen','40000000-0000-0000-0000-000000000004/60000000-0000-0000-0000-000000000003.jpg');
 begin
  insert into storage.objects(bucket_id,name) values ('bito-bezichtigingen','40000000-0000-0000-0000-000000000004/evil.html');
  raise exception 'unsafe file path accepted';
 exception when insufficient_privilege then null;end;
end $body$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $body$
begin
 if exists(select 1 from storage.objects where bucket_id='bito-bezichtigingen') then raise exception 'external storage access';end if;
end $body$;
reset role;
set role anon;
do $body$
begin
 if exists(select 1 from storage.objects where bucket_id='bito-bezichtigingen') then raise exception 'anon storage access';end if;
end $body$;
reset role;
select 'synthetic storage RLS proof passed' as result;
