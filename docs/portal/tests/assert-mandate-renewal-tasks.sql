\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000191','Renewal seller fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values('20000000-0000-4000-8000-000000000191','Renewal fixture','beschikbaar',true,'30000000-0000-4000-8000-000000000191');
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000191';r constant uuid:='30000000-0000-4000-8000-000000000191';s uuid;m uuid;t uuid;due date;
begin
 s:=bito_portal_private.register_seller_permission(a,o,null,r,'overeenkomst','fixture permission',now(),'besloten','regio',false,false,null,true);
 m:=bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now(),now()+interval '14 days','fixture exact terms','','fixture proof',true);
 if bito_portal_private.sync_mandate_renewal_task(m)<>'not_started' then raise exception 'Premature task';end if;
 update bito_portal_private.exclusive_mandates set first_release_at=now()-interval '30 days',ends_at=now()+interval '15 days' where id=m;
 if bito_portal_private.sync_mandate_renewal_task(m)<>'not_due' then raise exception 'Early task';end if;
 update bito_portal_private.exclusive_mandates set ends_at=now()+interval '14 days' where id=m;
 due:=((now()+interval '14 days') at time zone 'Europe/Amsterdam')::date-14;
 if bito_portal_private.sync_mandate_renewal_task(m)<>'created_or_existing' then raise exception 'Task missing';end if;
 select id into strict t from public.taken where source_kind='connect_mandaat' and source_id=m and source_slot='mandaat_verlenging' and object_id=o and relatie_id=r and owner_user_id=a and deadline=due and prioriteit='normaal' and status='open';
 perform bito_portal_private.sync_mandate_renewal_task(m);
 update bito_portal_private.exclusive_mandates set ends_at=now()+interval '7 days' where id=m;
 perform bito_portal_private.sync_mandate_renewal_task(m);
 if not exists(select 1 from public.taken where id=t and prioriteit='hoog' and deadline=due) then raise exception 'Escalation changed deadline';end if;
 update public.taken set status='wacht_op_reactie',deadline=due-1 where id=t;
 update bito_portal_private.exclusive_mandates set ends_at=now()+interval '3 days' where id=m;
 perform bito_portal_private.sync_mandate_renewal_task(m);
 if not exists(select 1 from public.taken where id=t and prioriteit='urgent' and status='wacht_op_reactie' and deadline=due-1) then raise exception 'Escalation changed manual planning';end if;
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=m)<>1 then raise exception 'Duplicate task';end if;
 update bito_portal_private.exclusive_mandates set ends_at=now()-interval '1 second' where id=m;
 -- Read the task in a new SQL statement after the volatile state-changing call.
 if bito_portal_private.sync_mandate_renewal_task(m)<>'closed' then raise exception 'Expiry did not return closed';end if;
 if not exists(select 1 from public.taken where id=t and status='geannuleerd') then raise exception 'Expired task was not cancelled';end if;
 if has_function_privilege('authenticated','bito_portal_private.sync_mandate_renewal_task(uuid)','EXECUTE') or has_function_privilege('portal_ci_offer_reader','bito_portal_private.sync_mandate_renewal_task(uuid)','EXECUTE') or has_table_privilege('portal_ci_mandate_task_worker','public.taken','INSERT,UPDATE') then raise exception 'Worker boundary';end if;
end $$;
rollback;
select 'PASS: renewal task dates, idempotency, escalation, closure and worker scope' as result;
