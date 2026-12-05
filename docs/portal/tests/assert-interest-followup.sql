\set ON_ERROR_STOP on
begin;
do $$
declare e bito_portal_private.interest_events%rowtype; task uuid; owner uuid; obj uuid; other uuid; next_event uuid; h jsonb;
begin
 select * into strict e from bito_portal_private.interest_events where publication_id=(select id from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000161');
 obj:='20000000-0000-4000-8000-000000000161';owner:='00000000-0000-4000-8000-000000000001';
 task:=bito_portal_private.link_interest_followup(e.id,null);
 if task is null or not exists(select 1 from public.taken where id=task and owner_user_id=owner and object_id=obj and relatie_id=e.relation_id and source_id=e.candidate_id and source_slot='connect_interesse' and prioriteit='hoog' and deadline is null) then raise exception 'Task missing';end if;
 if bito_portal_private.link_interest_followup(e.id,null) is distinct from task or (select count(*) from public.taken where source_id=e.candidate_id)<>1 then raise exception 'Duplicate task';end if;
 h:=bito_portal_private.runtime_interest_followups(owner,jsonb_build_object('actie','interesse_historie','objectId',obj,'relatieId',e.relation_id,'cursor',null));
 if h->'items'->0->>'taakId' is distinct from task::text then raise exception 'Internal projection failed';end if;
 if has_function_privilege('portal_ci_agreement_user','bito_portal_private.runtime_interest_followups(uuid,jsonb)','EXECUTE') then raise exception 'External history access';end if;
 begin
  perform bito_portal_private.runtime_interest_followups('00000000-0000-4000-8000-000000000003',jsonb_build_object('actie','interesse_historie','objectId',obj));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then null;end;
 -- Reuse the existing canonical action unchanged.
 update public.taken set status='afgerond' where id=task;
 insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline)
 values('00000000-0000-4000-8000-000000000002','Existing action','Follow-up','normaal','open',obj,e.relation_id,'object_pipeline',e.candidate_id,'volgende_actie','2030-01-01') returning id into other;
 delete from bito_portal_private.interest_events where id=e.id;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome) values(e.publication_id,e.revision,e.account_id,e.relation_id,e.contact_id,e.candidate_id,'bestaand') returning id into next_event;
 if not exists(select 1 from bito_portal_private.interest_followups where event_id=next_event and task_id=other) or not exists(select 1 from public.taken where id=other and titel='Existing action' and deadline='2030-01-01' and prioriteit='normaal') then raise exception 'Existing action overwritten';end if;
 update public.taken set status='afgerond' where id=other;
 delete from bito_portal_private.interest_events where id=next_event;
 delete from public.user_roles where user_id=owner;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome) values(e.publication_id,e.revision,e.account_id,e.relation_id,e.contact_id,e.candidate_id,'herbeoordelen') returning id into next_event;
 if not exists(select 1 from bito_portal_private.interest_followups where event_id=next_event and task_id is null) then raise exception 'Missing owner not pending';end if;
 h:=bito_portal_private.runtime_interest_followups('00000000-0000-4000-8000-000000000002',jsonb_build_object('actie','interesse_toewijzen','objectId',obj,'relatieId',e.relation_id,'eventId',next_event));
 if not exists(select 1 from bito_portal_private.interest_followups f join public.taken t on t.id=f.task_id where f.event_id=next_event and t.owner_user_id='00000000-0000-4000-8000-000000000002' and t.titel='Bito Connect: hernieuwde interesse beoordelen') then raise exception 'Manual assignment failed';end if;
end $$;
rollback;
-- Persist the one real CI receipt for the HTTP test; no production backfill.
select bito_portal_private.link_interest_followup(id,null) from bito_portal_private.interest_events;
select 'PASS: canonical followup reuse, idempotency, missing owner and staff assignment' as result;
