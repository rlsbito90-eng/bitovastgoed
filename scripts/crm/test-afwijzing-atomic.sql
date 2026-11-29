-- Disposable PostgreSQL fixture ONLY. Never run against the CRM database.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create function public.is_intern_gebruiker(uuid) returns boolean language sql stable as $$
  select $1='00000000-0000-0000-0000-000000000001'::uuid
$$;
grant usage on schema auth to authenticated;
create type public.contact_moment_type as enum ('email','whatsapp','telefoon','linkedin','afspraak','notitie','status_gewijzigd');
create type public.object_status as enum ('te_beoordelen','beschikbaar','on_hold','onder_optie','verkocht','ingetrokken','afgevallen');
create type public.pipeline_fase as enum ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest','indicatieve_bieding','onderhandeling','loi_ontvangen','due_diligence','koopovereenkomst_concept','koopovereenkomst_getekend','transport_closing','afgerond','afgevallen');
create type public.interesse_niveau as enum ('koud','lauw','warm','zeer_warm');
create type public.volgende_actie_type as enum ('bellen','mailen','whatsapp','nda_sturen','stukken_delen','bezichtiging_plannen','bieding_opvolgen','onderhandelen','overig');
create type public.biedingstatus as enum ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen');
create type public.deal_fase as enum ('lead','introductie','interesse','bezichtiging','bieding','onderhandeling','closing','afgerond','afgevallen');
create type public.taak_status as enum ('open','in_uitvoering','afgerond','wacht_op_reactie','geannuleerd');
create type public.contact_moment_direction as enum ('inkomend','uitgaand','intern','n_v_t');
create table public.objecten(id uuid primary key,objectnaam text not null,status public.object_status not null,is_archived boolean default false,
  soft_deleted_at timestamptz,pipeline_stage_id uuid,pipeline_stage_locked boolean default false,pipeline_updated_at timestamptz);
create table public.relaties(id uuid primary key,soft_deleted_at timestamptz);
create table public.pipeline_stages(id uuid primary key,pipeline_id uuid,slug text,sort_order int,is_active boolean default true,is_won boolean default false,is_lost boolean default false);
create table public.object_pipeline(id uuid primary key default gen_random_uuid(),object_id uuid,relatie_id uuid,
  pipeline_fase public.pipeline_fase,interesse_niveau public.interesse_niveau,laatste_contactdatum date,reden_afgevallen text,
  volgende_actie public.volgende_actie_type,volgende_actie_datum date,volgende_actie_omschrijving text,aangemaakt_door uuid,soft_deleted_at timestamptz,
  unique(object_id,relatie_id));
create table public.biedingen(id uuid primary key default gen_random_uuid(),object_id uuid,relatie_id uuid,status public.biedingstatus);
create table public.deals(id uuid primary key default gen_random_uuid(),object_id uuid,relatie_id uuid,fase public.deal_fase,soft_deleted_at timestamptz,is_archived boolean default false);
create table public.contact_moments(id uuid primary key,object_id uuid,relatie_id uuid,type public.contact_moment_type,
  direction public.contact_moment_direction,title text,description text check(description<>'forced_fail'),outcome text,moment_date date,
  follow_up_required boolean,is_system boolean,aangemaakt_door uuid);
create table public.taken(id uuid primary key default gen_random_uuid(),owner_user_id uuid,source_kind text,source_id uuid,source_slot text,
  soft_deleted_at timestamptz,status public.taak_status,created_at timestamptz default now(),titel text,type_taak text,deadline date,
  deadline_tijd time,prioriteit text,relatie_id uuid,object_id uuid,deal_id uuid);
grant select,insert,update,delete on all tables in schema public to authenticated;
-- Mirror production internal-user RLS for the affected tables.
do $$ declare tab text; begin
  foreach tab in array array['objecten','relaties','pipeline_stages','object_pipeline','biedingen','deals','contact_moments','taken'] loop
    execute format('alter table public.%I enable row level security',tab);
    execute format('create policy internal_access on public.%I for all to authenticated using (public.is_intern_gebruiker(auth.uid())) with check (public.is_intern_gebruiker(auth.uid()))',tab);
  end loop;
end $$;
\ir ../../supabase/migrations/20260821192500_pipeline_next_action_enum_comparison_fix.sql
create trigger trg_sync_pipeline_next_action_task after insert or update of volgende_actie,volgende_actie_omschrijving,volgende_actie_datum,pipeline_fase,soft_deleted_at,relatie_id,object_id
on public.object_pipeline for each row execute function public.sync_pipeline_next_action_task();
\ir ../../supabase/migrations/20261129123000_contactmoment_afwijzing_v2.sql
\ir ../../supabase/migrations/20261129143000_crm_heractivatie_reden_optioneel.sql

insert into public.pipeline_stages(id,pipeline_id,slug,sort_order) values
('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000010','in_verkoop',40),
('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000010','bezichtigingen',70),
('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000010','onderhandeling',90),
('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000010','preferred_bidder',95);
insert into public.objecten(id,objectnaam,status,pipeline_stage_id) values
('20000000-0000-0000-0000-000000000001','Testpand','beschikbaar','10000000-0000-0000-0000-000000000003');
insert into public.relaties values
('30000000-0000-0000-0000-000000000001',null),('30000000-0000-0000-0000-000000000002',null);
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
insert into public.object_pipeline(id,object_id,relatie_id,pipeline_fase,interesse_niveau,laatste_contactdatum,volgende_actie,volgende_actie_datum)
values
('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','onderhandeling','warm',current_date-1,'bellen',current_date),
('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','bezichtiging_gepland','warm',current_date-1,'bellen',current_date);
insert into public.taken(status,object_id,relatie_id,titel) values ('open','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Handmatige taak');

do $$
declare
  oid uuid:='20000000-0000-0000-0000-000000000001';
  rid uuid:='30000000-0000-0000-0000-000000000001';
  rid2 uuid:='30000000-0000-0000-0000-000000000002';
  k1 uuid:='40000000-0000-0000-0000-000000000001';
  k2 uuid:='40000000-0000-0000-0000-000000000002';
  req uuid:='50000000-0000-0000-0000-000000000001';
  feedback jsonb:='{"versie":"1","status":"afgewezen","redenen":["prijs"],"duiding":"beide","kanaal":"email"}';
  result text;
begin
  -- Forced failure after candidate/task changes must roll back all effects.
  begin
    perform public.crm_kandidaat_afwijzing_actie(req,oid,rid,'afwijzen',current_date,feedback,'forced_fail','Vraagprijs');
    raise exception 'Expected insert failure';
  exception when check_violation then null;
  end;
  if (select pipeline_fase from public.object_pipeline where id=k1)<>'onderhandeling'
    or (select pipeline_stage_id from public.objecten where id=oid)<>'10000000-0000-0000-0000-000000000003'::uuid
    or not exists(select 1 from public.taken where source_id=k1 and status='open')
    or exists(select 1 from public.contact_moments where id=req)
    then raise exception 'Partial write survived rollback'; end if;

  -- Reject one buyer, retain the other and the manual task.
  result:=public.crm_kandidaat_afwijzing_actie(req,oid,rid,'afwijzen',current_date,feedback,'Prijs te hoog','Vraagprijs');
  if result<>'afwijzing_actueel'
    or not exists(select 1 from public.object_pipeline where id=k1 and pipeline_fase='afgevallen' and interesse_niveau='koud' and volgende_actie is null)
    or (select pipeline_stage_id from public.objecten where id=oid)<>'10000000-0000-0000-0000-000000000002'::uuid
    or not exists(select 1 from public.taken where source_id=k1 and status='geannuleerd')
    or not exists(select 1 from public.taken where source_id=k2 and status='open')
    or not exists(select 1 from public.taken where source_id is null and status='open')
    then raise exception 'Rejection transition failed'; end if;
  perform public.crm_kandidaat_afwijzing_actie(req,oid,rid,'afwijzen',current_date,feedback,'Prijs te hoog','Vraagprijs');
  if (select count(*) from public.contact_moments where object_id=oid)<>1 then raise exception 'Duplicate retry'; end if;

  -- Historical feedback does not change active candidate status.
  result:=public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid2,'afwijzen',current_date-2,feedback,'Oude reactie','Vraagprijs');
  if result<>'afwijzing_historisch' or (select pipeline_fase from public.object_pipeline where id=k2)<>'bezichtiging_gepland'
    then raise exception 'Historical feedback changed current state'; end if;

  -- Explicit rejection without a reason is valid; mixing it with a reason is not.
  begin
    perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid2,'afwijzen',current_date,
      '{"versie":"1","status":"afgewezen","redenen":["niet_opgegeven","prijs"],"duiding":"onbekend","kanaal":"email"}','Onbekend','Onbekend');
    raise exception 'Expected invalid mixed reason' using errcode='XX000';
  exception when raise_exception then null;
  end;

  -- Reactivation preserves historical feedback and creates an internal audit entry.
  result:=public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid,'heractiveren',current_date,null,'Nieuwe prijs',null);
  if result<>'heractivatie' or not exists(select 1 from public.object_pipeline where id=k1 and pipeline_fase='match_gevonden' and interesse_niveau='lauw')
    or not exists(select 1 from public.contact_moments where id=req and aanbieding_reactie=feedback)
    or not exists(select 1 from public.contact_moments where object_id=oid and relatie_id=rid and outcome='heractivatie')
    then raise exception 'Reactivation failed'; end if;

  -- Accepted bidder cannot be rejected through the candidate action.
  insert into public.biedingen(object_id,relatie_id,status) values(oid,rid2,'geaccepteerd');
  begin
    perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid2,'afwijzen',current_date,feedback,'Niet meer geïnteresseerd','Vraagprijs');
    raise exception 'Expected protected-bid error' using errcode='XX000';
  exception when raise_exception then null;
  end;
  if (select pipeline_fase from public.object_pipeline where id=k2)<>'bezichtiging_gepland' then raise exception 'Accepted candidate changed'; end if;
  delete from public.biedingen where object_id=oid;
  -- A protected object phase is not rolled back on a different buyer's rejection.
  update public.objecten set pipeline_stage_id='10000000-0000-0000-0000-000000000004' where id=oid;
  perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid,'afwijzen',current_date,feedback,'Geen interesse','Vraagprijs');
  if (select pipeline_stage_id from public.objecten where id=oid)<>'10000000-0000-0000-0000-000000000004'::uuid then raise exception 'Protected phase changed'; end if;
  -- Manual lock also prevents fallback, even if all candidates reject.
  update public.objecten set pipeline_stage_id='10000000-0000-0000-0000-000000000003',pipeline_stage_locked=true where id=oid;
  perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid2,'afwijzen',current_date,
    '{"versie":"1","status":"afgewezen","redenen":["niet_opgegeven"],"duiding":"onbekend","kanaal":"email"}','Onbekend','Reden niet opgegeven');
  if (select pipeline_stage_id from public.objecten where id=oid)<>'10000000-0000-0000-0000-000000000003'::uuid then raise exception 'Manual phase lock ignored'; end if;
  update public.objecten set pipeline_stage_locked=false where id=oid;
  perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),oid,rid2,'afwijzen',current_date,feedback,'Bevestigde afwijzing','Vraagprijs');
  if (select pipeline_stage_id from public.objecten where id=oid)<>'10000000-0000-0000-0000-000000000001'::uuid then raise exception 'No-candidate fallback failed'; end if;
  -- An optional note may be omitted, and still records the actor, object, buyer and date.
  req:=gen_random_uuid();
  result:=public.crm_kandidaat_afwijzing_actie(req,oid,rid,'heractiveren',current_date,null,null,null);
  if result<>'heractivatie'
    or not exists(select 1 from public.object_pipeline where id=k1 and pipeline_fase='match_gevonden')
    or not exists(select 1 from public.contact_moments where id=req and outcome='heractivatie'
       and object_id=oid and relatie_id=rid and moment_date=current_date
       and aangemaakt_door=auth.uid() and description is null)
    then raise exception 'Reactivation without note failed'; end if;
  -- Whitespace on a retry is the same absent note.
  perform public.crm_kandidaat_afwijzing_actie(req,oid,rid,'heractiveren',current_date,null,'   ',null);
  if (select count(*) from public.contact_moments where id=req)<>1 then raise exception 'Duplicate reactivation'; end if;
end
$$;
-- Non-internal users cannot execute the workflow even with authenticated role.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
  begin
    perform public.crm_kandidaat_afwijzing_actie(gen_random_uuid(),'20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','heractiveren',current_date,null,'Test',null);
    raise exception 'Expected permission denied' using errcode='XX000';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select 'Atomic rejection fixture passed' as result;
