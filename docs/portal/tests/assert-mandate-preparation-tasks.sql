\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000196','Preparation seller fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values('20000000-0000-4000-8000-000000000196','Preparation fixture','beschikbaar',true,'30000000-0000-4000-8000-000000000196');
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';o constant uuid:='20000000-0000-4000-8000-000000000196';r constant uuid:='30000000-0000-4000-8000-000000000196';s uuid;m uuid;t uuid;today date:=(now() at time zone 'Europe/Amsterdam')::date;result jsonb;
begin
 s:=bito_portal_private.register_seller_permission(a,o,null,r,'overeenkomst','fixture permission',now(),'besloten','regio',false,false,null,true);
 m:=bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now(),null,'fixture exact terms','','fixture proof',true);
 update bito_portal_private.exclusive_mandates set id='ffffffff-ffff-4fff-bfff-fffffffffff6' where id=m;
 m:='ffffffff-ffff-4fff-bfff-fffffffffff6';
 result:=bito_portal_private.sweep_mandate_renewal_tasks('ffffffff-ffff-4fff-bfff-fffffffffff5',100);
 if (result->>'errors')::integer<>0 or (result->'outcomes'->>'voorbereiding_created_or_existing')::integer is distinct from 1 then raise exception 'Preparation sweep failed: %',result;end if;
 select id into strict t from public.taken where source_kind='connect_mandaat' and source_id=m and source_slot='mandaat_voorbereiding' and object_id=o and relatie_id=r and owner_user_id=a and deadline=today+7 and prioriteit='normaal' and status='open';
 update public.taken set deadline=today+14,status='wacht_op_reactie' where id=t;
 perform bito_portal_private.sync_mandate_preparation_task(m);
 if not exists(select 1 from public.taken where id=t and deadline=today+14 and status='wacht_op_reactie' and prioriteit='normaal') then raise exception 'Manual deadline overwritten';end if;
 update public.taken set deadline=today-1 where id=t;
 perform bito_portal_private.sync_mandate_preparation_task(m);
 if not exists(select 1 from public.taken where id=t and deadline=today-1 and prioriteit='hoog') then raise exception 'Missed target not escalated';end if;
 if bito_portal_private.exclusive_mandate_status(o)->>'status' is distinct from 'akkoord' or exists(select 1 from bito_portal_private.exclusive_mandates where id=m and (publish_by is not null or ends_at is not null)) then raise exception 'Internal deadline changed contract';end if;
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=m)<>1 then raise exception 'Duplicate preparation task';end if;
 update bito_portal_private.exclusive_mandates set first_release_at=now(),ends_at=((now() at time zone 'Europe/Amsterdam')+interval '45 days') at time zone 'Europe/Amsterdam' where id=m;
 result:=bito_portal_private.sweep_mandate_renewal_tasks('ffffffff-ffff-4fff-bfff-fffffffffff5',100);
 if (result->>'errors')::integer<>0 or not exists(select 1 from public.taken where id=t and status='afgerond' and deadline=today-1) then raise exception 'Publication did not complete preparation: %',result;end if;
 perform bito_portal_private.sync_mandate_preparation_task(m);
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=m)<>1 then raise exception 'Closed task recreated';end if;
 if has_function_privilege('authenticated','bito_portal_private.sync_mandate_preparation_task(uuid)','EXECUTE') or has_table_privilege('portal_ci_mandate_task_worker','public.taken','UPDATE') then raise exception 'Preparation task boundary';end if;
end $$;
rollback;
select 'PASS: preparation task, editable internal target, no publication penalty, automatic completion and worker boundaries' as result;
