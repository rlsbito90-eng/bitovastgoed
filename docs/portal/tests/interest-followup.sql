\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Schema-aligned subset of central tasks; canonical active-source uniqueness
-- matches 20260818032344. No actual CRM task/push delivery in this fixture.
create table public.taken(
 id uuid primary key default gen_random_uuid(),owner_user_id uuid references auth.users(id),
 titel text not null,type_taak text not null,prioriteit text not null,status text not null,
 object_id uuid references public.objecten(id),relatie_id uuid references public.relaties(id),
 source_kind text,source_id uuid,source_slot text,deadline date,deadline_tijd time,
 soft_deleted_at timestamptz,created_at timestamptz not null default now(),
 check((source_kind is null and source_id is null and source_slot is null) or (source_kind is not null and source_id is not null and source_slot is not null))
);
create unique index uq_taken_active_source_slot_per_user on public.taken(owner_user_id,source_kind,source_id,source_slot)
 where owner_user_id is not null and source_kind is not null and source_id is not null and source_slot is not null and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
alter table public.taken enable row level security;
create role portal_ci_followup_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_followup_executor;
grant select(user_id,role) on public.user_roles to portal_ci_followup_executor;
grant select(id,label) on public.relaties,public.relatie_contactpersonen to portal_ci_followup_executor;
grant select(id) on public.objecten to portal_ci_followup_executor;
grant select on bito_portal_private.interest_events,bito_portal_private.publications,bito_portal_private.publication_versions to portal_ci_followup_executor;
grant select on public.taken to portal_ci_followup_executor;
grant insert(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot) on public.taken to portal_ci_followup_executor;
create policy followup_task_select on public.taken for select to portal_ci_followup_executor using(true);
create policy followup_task_insert on public.taken for insert to portal_ci_followup_executor with check(true);
create policy followup_relation_read on public.relaties for select to portal_ci_followup_executor using(true);
create policy followup_contact_read on public.relatie_contactpersonen for select to portal_ci_followup_executor using(true);
create policy followup_object_read on public.objecten for select to portal_ci_followup_executor using(true);
create policy followup_events_read on bito_portal_private.interest_events for select to portal_ci_followup_executor using(true);
create policy followup_publication_read on bito_portal_private.publications for select to portal_ci_followup_executor using(true);
create policy followup_version_read on bito_portal_private.publication_versions for select to portal_ci_followup_executor using(true);
create table bito_portal_private.interest_followups(
 event_id uuid primary key references bito_portal_private.interest_events(id) on delete cascade,
 task_id uuid references public.taken(id) on delete set null,
 created_at timestamptz not null default now(),
 assigned_at timestamptz,
 check(task_id is null or assigned_at is not null)
);
alter table bito_portal_private.interest_followups enable row level security;
revoke all on bito_portal_private.interest_followups,public.taken from public,anon,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant select,insert on bito_portal_private.interest_followups to portal_ci_followup_executor;
grant update(task_id,assigned_at) on bito_portal_private.interest_followups to portal_ci_followup_executor;
create policy followup_link on bito_portal_private.interest_followups for all to portal_ci_followup_executor using(true) with check(true);
-- Caller never supplies object, relation, task or candidate IDs. Prefer an
-- existing active canonical candidate task; never change its owner/deadline.
-- Serialize portal followups for the same candidate; task index is last guard.
create function bito_portal_private.link_interest_followup(p_event uuid,p_explicit_owner uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare e bito_portal_private.interest_events%rowtype; obj uuid; owner uuid; task uuid; existing uuid; slot text;
begin
 select * into strict e from bito_portal_private.interest_events where id=p_event;
 slot:=case when e.kind='bod' then 'connect_bod' when e.kind='bezichtiging' then 'connect_bezichtiging' else 'connect_interesse' end;
 select p.object_id,v.released_by into strict obj,owner from bito_portal_private.publications p join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=e.revision where p.id=e.publication_id;
 perform pg_advisory_xact_lock(hashtextextended(e.candidate_id::text,739129));
 insert into bito_portal_private.interest_followups(event_id) values(e.id) on conflict do nothing;
 select task_id into existing from bito_portal_private.interest_followups where event_id=e.id for update;
 if existing is not null then return existing;end if;
 select t.id into task from public.taken t where t.object_id=obj and t.relatie_id=e.relation_id and t.source_kind='object_pipeline' and t.source_id=e.candidate_id and t.source_slot in ('volgende_actie','connect_interesse','connect_bezichtiging','connect_bod') and t.status in ('open','in_uitvoering','wacht_op_reactie') and t.soft_deleted_at is null
 and exists(select 1 from public.user_roles where user_id=t.owner_user_id and role in ('admin','medewerker'))
 order by case when t.source_slot='volgende_actie' then 0 else 1 end,t.created_at,t.id limit 1;
 if task is null then
  owner:=coalesce(p_explicit_owner,owner);
  if owner is null or not exists(select 1 from public.user_roles where user_id=owner and role in ('admin','medewerker')) then return null;end if;
  insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot)
  values(owner,case when e.kind='bod' then 'Bito Connect: bieding beoordelen' when e.kind='bezichtiging' and e.outcome='herbeoordelen' then 'Bito Connect: bezichtigingsverzoek beoordelen' when e.kind='bezichtiging' then 'Bito Connect: bezichtiging afstemmen' when e.outcome='herbeoordelen' then 'Bito Connect: hernieuwde interesse beoordelen' else 'Bito Connect: interesse opvolgen' end,'Follow-up','hoog','open',obj,e.relation_id,'object_pipeline',e.candidate_id,slot)
  on conflict do nothing returning id into task;
  if task is null then
   select id into strict task from public.taken where owner_user_id=owner and source_kind='object_pipeline' and source_id=e.candidate_id and source_slot=slot and status in ('open','in_uitvoering','wacht_op_reactie') and soft_deleted_at is null and object_id=obj and relatie_id=e.relation_id;
  end if;
 end if;
 update bito_portal_private.interest_followups set task_id=task,assigned_at=now() where event_id=e.id;
 return task;
end $$;
create function bito_portal_private.enqueue_interest_followup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- Keep receipt + task atomic. Missing owner is an explicit pending state;
 -- unexpected database errors roll back rather than silently lose followup.
 perform bito_portal_private.link_interest_followup(new.id,null);
 return new;
end $$;
create function bito_portal_private.runtime_interest_followups(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare obj uuid; rel uuid; ev uuid; act text; cur uuid; items jsonb; n integer; cursor_date timestamptz;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 obj:=(p_cmd->>'objectId')::uuid;rel:=(p_cmd->>'relatieId')::uuid;act:=p_cmd->>'actie';
 if obj is null or not exists(select 1 from public.objecten where id=obj) then raise exception 'object_scope_denied';end if;
 if act='interesse_toewijzen' then
  ev:=(p_cmd->>'eventId')::uuid;
  if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=ev and p.object_id=obj and (rel is null or e.relation_id=rel)) then raise exception 'object_scope_denied';end if;
  perform bito_portal_private.link_interest_followup(ev,p_actor);
 elsif act<>'interesse_historie' or act is null then raise exception 'invalid_command';end if;
 cur:=(p_cmd->>'cursor')::uuid;
 if cur is not null then
  select e.received_at into cursor_date from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=cur and p.object_id=obj and (rel is null or e.relation_id=rel);
  if not found then raise exception 'object_scope_denied';end if;
 end if;
 select coalesce(jsonb_agg(x.row order by x.received_at desc,x.id desc),'[]'::jsonb) into items from (
  select e.id,e.received_at,jsonb_build_object('eventId',e.id,'relatieId',e.relation_id,'candidateId',e.candidate_id,'relatie',coalesce(r.label,'Relatie'),'contact',coalesce(c.label,'Contactpersoon'),'revision',e.revision,'datum',to_char(e.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'uitkomst',e.outcome,'type',e.kind,'voorkeur',e.viewing_note,'momenten',e.viewing_moments,'taakId',t.id,'taakStatus',case when t.soft_deleted_at is not null then 'verwijderd' else t.status end) row
  from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id
  left join public.relaties r on r.id=e.relation_id left join public.relatie_contactpersonen c on c.id=e.contact_id
  left join bito_portal_private.interest_followups f on f.event_id=e.id left join public.taken t on t.id=f.task_id
  where p.object_id=obj and (rel is null or e.relation_id=rel) and (cur is null or (e.received_at,e.id)<(cursor_date,cur))
  order by e.received_at desc,e.id desc limit 26
 ) x;
 n:=jsonb_array_length(items);cur:=null;if n=26 then cur:=(items->24->>'eventId')::uuid;items:=items-25;end if;
 return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'items',items,'nextCursor',cur);
end $$;
grant create on schema bito_portal_private to portal_ci_followup_executor;
alter function bito_portal_private.link_interest_followup(uuid,uuid) owner to portal_ci_followup_executor;
alter function bito_portal_private.enqueue_interest_followup() owner to portal_ci_followup_executor;
alter function bito_portal_private.runtime_interest_followups(uuid,jsonb) owner to portal_ci_followup_executor;
revoke create on schema bito_portal_private from portal_ci_followup_executor;
revoke all on function bito_portal_private.link_interest_followup(uuid,uuid),bito_portal_private.enqueue_interest_followup(),bito_portal_private.runtime_interest_followups(uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication,portal_ci_interest_executor;
grant execute on function bito_portal_private.runtime_interest_followups(uuid,jsonb) to portal_ci_internal_publication;
create trigger enqueue_interest_followup after insert on bito_portal_private.interest_events for each row execute function bito_portal_private.enqueue_interest_followup();
commit;
