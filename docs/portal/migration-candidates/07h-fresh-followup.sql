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
