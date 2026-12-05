-- Review-only fresh follow-up runtime; no worker grants or real task delivery.
create function bito_portal_private.link_interest_followup(p_event uuid,p_explicit_owner uuid default null)
returns uuid language plpgsql set search_path='' as $$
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
create function bito_portal_private.enqueue_interest_followup() returns trigger language plpgsql set search_path='' as $$
begin
 -- Keep receipt + task atomic. Missing owner is an explicit pending state;
 -- unexpected database errors roll back rather than silently lose followup.
 perform bito_portal_private.link_interest_followup(new.id,null);
 return new;
end $$;
revoke all on function bito_portal_private.link_interest_followup(uuid,uuid),bito_portal_private.enqueue_interest_followup() from public,anon,authenticated,service_role;
create trigger fresh_interest_followup after insert on bito_portal_private.interest_events for each row execute function bito_portal_private.enqueue_interest_followup();

-- Internal explicit progress sharing; no automatic exposure of internal tasks.
create function bito_portal_private.runtime_interest_followups(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare obj uuid; rel uuid; ev uuid; act text; cur uuid; items jsonb; n integer; cursor_date timestamptz; expected integer; latest integer; shared text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 obj:=(p_cmd->>'objectId')::uuid;rel:=(p_cmd->>'relatieId')::uuid;act:=p_cmd->>'actie';
 if obj is null or not exists(select 1 from public.objecten where id=obj) then raise exception 'object_scope_denied';end if;
 if act='interesse_toewijzen' then
  ev:=(p_cmd->>'eventId')::uuid;
  if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=ev and p.object_id=obj and (rel is null or e.relation_id=rel)) then raise exception 'object_scope_denied';end if;
  perform bito_portal_private.link_interest_followup(ev,p_actor);
 elsif act='voortgang_delen' then
  ev:=(p_cmd->>'eventId')::uuid;expected:=(p_cmd->>'verwachteVersie')::integer;shared:=p_cmd->>'status';
  if expected is null or expected<0 or shared is null or shared not in ('ontvangen','in_behandeling','contact_volgt','afgesloten') then raise exception 'invalid_command';end if;
  if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=ev and p.object_id=obj and (rel is null or e.relation_id=rel)) then raise exception 'object_scope_denied';end if;
  perform pg_advisory_xact_lock(hashtextextended(ev::text,739131));
  select coalesce(max(version),0) into latest from bito_portal_private.activity_progress where event_id=ev;
  if latest<>expected then raise exception 'publication_revision_conflict';end if;
  insert into bito_portal_private.activity_progress(event_id,version,status,actor_id) values(ev,latest+1,shared,p_actor);
 elsif act<>'interesse_historie' or act is null then raise exception 'invalid_command';end if;
 cur:=(p_cmd->>'cursor')::uuid;
 if cur is not null then
  select e.received_at into cursor_date from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id where e.id=cur and p.object_id=obj and (rel is null or e.relation_id=rel);
  if not found then raise exception 'object_scope_denied';end if;
 end if;
 select coalesce(jsonb_agg(x.row order by x.received_at desc,x.id desc),'[]'::jsonb) into items from (
  select e.id,e.received_at,jsonb_build_object('eventId',e.id,'relatieId',e.relation_id,'candidateId',e.candidate_id,'relatie',coalesce(nullif(trim(r.bedrijfsnaam),''),'Relatie'),'contact',coalesce(nullif(trim(c.naam),''),'Contactpersoon'),'revision',e.revision,'datum',to_char(e.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'uitkomst',e.outcome,'type',e.kind,'voorkeur',e.viewing_note,'momenten',e.viewing_moments,'gedeeldeStatus',coalesce(g.status,'ontvangen'),'voortgangVersie',coalesce(g.version,0),'taakId',t.id,'taakStatus',case when t.soft_deleted_at is not null then 'verwijderd' else t.status::text end) row
  from bito_portal_private.interest_events e join bito_portal_private.publications p on p.id=e.publication_id
  left join public.relaties r on r.id=e.relation_id left join public.relatie_contactpersonen c on c.id=e.contact_id
  left join bito_portal_private.interest_followups f on f.event_id=e.id left join public.taken t on t.id=f.task_id
  left join lateral (select version,status from bito_portal_private.activity_progress where event_id=e.id order by version desc limit 1) g on true
  where p.object_id=obj and (rel is null or e.relation_id=rel) and (cur is null or (e.received_at,e.id)<(cursor_date,cur))
  order by e.received_at desc,e.id desc limit 26
 ) x;
 n:=jsonb_array_length(items);cur:=null;if n=26 then cur:=(items->24->>'eventId')::uuid;items:=items-25;end if;
 return jsonb_build_object('ok',true,'objectId',obj,'relatieId',rel,'items',items,'nextCursor',cur);
end $$;
revoke all on function bito_portal_private.runtime_interest_followups(uuid,jsonb) from public,anon,authenticated,service_role;
