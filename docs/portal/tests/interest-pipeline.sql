\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Schema-aligned fixture: real migration has UNIQUE(object_id,relatie_id)
-- and soft delete. No real CRM triggers are executed here.
alter table public.object_pipeline add column object_id uuid references public.objecten(id),add column relatie_id uuid references public.relaties(id),add column pipeline_fase text not null default 'match_gevonden',add column interesse_niveau text not null default 'lauw',add column soft_deleted_at timestamptz,add column updated_at timestamptz not null default now(),add column notities text,add column fee_akkoord boolean not null default false,add column nda_getekend boolean not null default false;
alter table public.object_pipeline alter column id set default gen_random_uuid();
alter table public.object_pipeline add unique(object_id,relatie_id);
create role portal_ci_interest_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_interest_executor;
grant select(id,object_id,relatie_id,pipeline_fase,interesse_niveau,soft_deleted_at) on public.object_pipeline to portal_ci_interest_executor;
grant insert(object_id,relatie_id,pipeline_fase,interesse_niveau) on public.object_pipeline to portal_ci_interest_executor;
grant update(pipeline_fase,interesse_niveau,updated_at) on public.object_pipeline to portal_ci_interest_executor;
create policy interest_pipeline_read on public.object_pipeline for select to portal_ci_interest_executor using(true);
create policy interest_pipeline_insert on public.object_pipeline for insert to portal_ci_interest_executor with check(true);
create policy interest_pipeline_update on public.object_pipeline for update to portal_ci_interest_executor using(true) with check(true);
grant select on bito_portal_private.accounts,bito_portal_private.publications to portal_ci_interest_executor;
create policy interest_account_read on bito_portal_private.accounts for select to portal_ci_interest_executor using(true);
create policy interest_publication_read on bito_portal_private.publications for select to portal_ci_interest_executor using(true);
grant execute on function bito_portal_private.agreement_status(text,text,uuid,integer,text) to portal_ci_interest_executor;
create table bito_portal_private.interest_events(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null,revision integer not null,
 account_id uuid not null references bito_portal_private.accounts(id),relation_id uuid not null references public.relaties(id),contact_id uuid not null references public.relatie_contactpersonen(id),
 candidate_id uuid not null references public.object_pipeline(id),
 kind text not null default 'interesse' check(kind in ('interesse','bezichtiging','bod')),
 viewing_moments jsonb not null default '[]'::jsonb check(jsonb_typeof(viewing_moments)='array' and ((kind in ('interesse','bod') and jsonb_array_length(viewing_moments)=0) or (kind='bezichtiging' and jsonb_array_length(viewing_moments) between 1 and 5))),
 viewing_note text check(viewing_note is null or (kind='bezichtiging' and length(viewing_note)<=300)),
 outcome text not null check(outcome in ('toegevoegd','fase_bijgewerkt','bestaand','herbeoordelen')),
 received_at timestamptz not null default now(),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 bid_request_id uuid unique,
 check((kind='bod')=(bid_request_id is not null))
);
create unique index interest_event_once on bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,kind) where kind<>'bod';
alter table bito_portal_private.interest_events enable row level security;
revoke all on bito_portal_private.interest_events from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant select,insert on bito_portal_private.interest_events to portal_ci_interest_executor;
create policy interest_event_read on bito_portal_private.interest_events for select to portal_ci_interest_executor using(true);
create policy interest_event_insert on bito_portal_private.interest_events for insert to portal_ci_interest_executor with check(true);
-- No fee gate for interest. NDA and current release still enforced. Neither
-- object nor relation nor candidate IDs are accepted from the external caller.
create function bito_portal_private.runtime_interest_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; rev integer; act text; obj uuid; a bito_portal_private.accounts%rowtype; receipt uuid; candidate uuid; phase text; deleted timestamptz; outcome text; action_kind text; gate text; note text; submit boolean; moments jsonb:='[]'::jsonb; moment jsonb; d date; today date:=(now() at time zone 'Europe/Amsterdam')::date; window_start date:=today+1; window_end date:=today+90; received_moments jsonb:='[]'::jsonb; received_note text;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('interesse','interesse_status','bezichtiging','bezichtiging_status') then raise exception 'invalid_command';end if;
 if not(p_cmd ?& array['actie','id','revision']) or (select count(*) from jsonb_object_keys(p_cmd))<>(case when act='bezichtiging' then 5 else 3 end) then raise exception 'invalid_command';end if;
 if act='bezichtiging' then
  if jsonb_typeof(p_cmd->'voorkeur') is distinct from 'string' or length(p_cmd->>'voorkeur')>300 then raise exception 'invalid_command';end if;
  note:=nullif(trim(p_cmd->>'voorkeur'),'');
  moments:=p_cmd->'momenten';
  if jsonb_typeof(moments) is distinct from 'array' then raise exception 'invalid_viewing_moments';end if;
  if jsonb_array_length(moments) not between 1 and 5 then raise exception 'invalid_viewing_moments';end if;
  for moment in select value from jsonb_array_elements(moments) loop
   if jsonb_typeof(moment) is distinct from 'object' then raise exception 'invalid_viewing_moments';end if;
   if (select count(*) from jsonb_object_keys(moment))<>2 or jsonb_typeof(moment->'datum') is distinct from 'string' or jsonb_typeof(moment->'tijd') is distinct from 'string' or moment->>'datum' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or moment->>'tijd' !~ '^(09|1[0-6]):(00|30)$' then raise exception 'invalid_viewing_moments';end if;
   begin d:=(moment->>'datum')::date;exception when others then raise exception 'invalid_viewing_moments';end;
   if to_char(d,'YYYY-MM-DD')<>moment->>'datum' or d<window_start or d>window_end then raise exception 'invalid_viewing_moments';end if;
  end loop;
  if (select count(distinct x) from jsonb_array_elements(moments) x)<>jsonb_array_length(moments) then raise exception 'invalid_viewing_moments';end if;
  select jsonb_agg(x order by x->>'datum',x->>'tijd') into moments from jsonb_array_elements(moments) x;
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 action_kind:=case when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 submit:=act in ('interesse','bezichtiging');
 gate:=bito_portal_private.agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate='fee_verplicht' and action_kind='bezichtiging' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','fee_verplicht','bewijs',null,'venster',jsonb_build_object('vanaf',window_start,'tot',window_end),'momenten','[]'::jsonb,'voorkeur',null);end if;
 if gate is distinct from 'toegestaan' then raise exception 'interest_not_available';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;
 if submit then
  -- Serialize all portal submissions for this object/relation, including
  -- different approved contacts. Existing unique key handles manual inserts.
  perform pg_advisory_xact_lock(hashtextextended(obj::text||':'||a.relatie_id::text,739128));
  if bito_portal_private.agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from 'toegestaan' then raise exception 'interest_not_available';end if;
 end if;
 select id,viewing_moments,viewing_note into receipt,received_moments,received_note from bito_portal_private.interest_events where publication_id=p and revision=rev and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id and kind=action_kind;
 if submit and receipt is null then
  insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau)
  values(obj,a.relatie_id,'interesse_ontvangen','warm') on conflict(object_id,relatie_id) do nothing returning id into candidate;
  if candidate is not null then outcome:='toegevoegd';
  else
   select id,pipeline_fase::text,soft_deleted_at into strict candidate,phase,deleted from public.object_pipeline where object_id=obj and relatie_id=a.relatie_id for update;
   if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
   elsif phase in ('match_gevonden','teaser_verstuurd') then
    update public.object_pipeline set pipeline_fase='interesse_ontvangen',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=candidate;
    outcome:='fase_bijgewerkt';
   else outcome:='bestaand';end if;
  end if;
  insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,viewing_note,viewing_moments)
  values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,candidate,outcome,action_kind,note,moments) returning id,viewing_moments,viewing_note into receipt,received_moments,received_note;
 end if;
 if action_kind='bezichtiging' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','bewijs',receipt,'venster',jsonb_build_object('vanaf',window_start,'tot',window_end),'momenten',coalesce(received_moments,'[]'::jsonb),'voorkeur',received_note);end if;
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'bewijs',receipt);
end $$;
grant create on schema bito_portal_private to portal_ci_interest_executor;
alter function bito_portal_private.runtime_interest_api(text,text,jsonb) owner to portal_ci_interest_executor;
revoke create on schema bito_portal_private from portal_ci_interest_executor;
revoke all on function bito_portal_private.runtime_interest_api(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_interest_api(text,text,jsonb) to portal_ci_agreement_user;
commit;
