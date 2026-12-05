\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000192','Sweep seller fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,verkoper_relatie_id) values
 ('20000000-0000-4000-8000-000000000192','Sweep fixture A','beschikbaar',true,'30000000-0000-4000-8000-000000000192'),
 ('20000000-0000-4000-8000-000000000193','Sweep fixture B','beschikbaar',true,'30000000-0000-4000-8000-000000000192');
do $$
declare a constant uuid:='00000000-0000-4000-8000-000000000001';
 r constant uuid:='30000000-0000-4000-8000-000000000192';
 o uuid; s uuid; m uuid; result jsonb;
 ids uuid[]:=array['ffffffff-ffff-4fff-bfff-fffffffffff1'::uuid,'ffffffff-ffff-4fff-bfff-fffffffffff2'::uuid];
 objs uuid[]:=array['20000000-0000-4000-8000-000000000192'::uuid,'20000000-0000-4000-8000-000000000193'::uuid];
 cursor_id constant uuid:='ffffffff-ffff-4fff-bfff-fffffffffff0';
 i integer;
begin
 for i in 1..2 loop
  o:=objs[i];
  s:=bito_portal_private.register_seller_permission(a,o,null,r,'overeenkomst','fixture permission',now(),'besloten','regio',false,false,null,true);
  m:=bito_portal_private.register_exclusive_mandate(a,o,null,s,'publicatie',45,12,now(),now()+interval '14 days','fixture exact terms','','fixture proof',true);
  update bito_portal_private.exclusive_mandates set id=ids[i],first_release_at=now()-interval '42 days',ends_at=now()+interval '3 days' where id=m;
 end loop;
 result:=bito_portal_private.sweep_mandate_renewal_tasks(cursor_id,1);
 if result->>'status' is distinct from 'ok' or (result->>'processed')::integer<>1 or (result->>'errors')::integer<>0 or result->>'nextCursor' is distinct from ids[1]::text then raise exception 'Invalid first batch: %',result;end if;
 result:=bito_portal_private.sweep_mandate_renewal_tasks(ids[1],1);
 if (result->>'processed')::integer<>1 or (result->>'errors')::integer<>0 or result->>'nextCursor' is not null then raise exception 'Invalid final batch: %',result;end if;
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_slot='mandaat_verlenging' and source_id=any(ids) and prioriteit='urgent')<>2 then raise exception 'Sweep failed to create tasks';end if;
 result:=bito_portal_private.sweep_mandate_renewal_tasks(cursor_id,100);
 if (result->>'processed')::integer<>2 or (result->>'errors')::integer<>0 then raise exception 'Repeat sweep failed: %',result;end if;
 if (select count(*) from public.taken where source_kind='connect_mandaat' and source_id=any(ids))<>2 then raise exception 'Repeated sweep created duplicate';end if;
 update bito_portal_private.exclusive_mandates set ends_at=now()-interval '1 second' where id=ids[1];
 result:=bito_portal_private.sweep_mandate_renewal_tasks(cursor_id,100);
 if (result->'outcomes'->>'closed')::integer is distinct from 1 or not exists(select 1 from public.taken where source_kind='connect_mandaat' and source_id=ids[1] and status='geannuleerd') then raise exception 'Sweep did not close expired task: %',result;end if;
 if has_function_privilege('authenticated','bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer)','EXECUTE') or has_function_privilege('portal_ci_offer_reader','bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer)','EXECUTE') or not has_function_privilege('portal_ci_mandate_task_worker','bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer)','EXECUTE') then raise exception 'Sweep role boundary';end if;
 begin
  perform bito_portal_private.sweep_mandate_renewal_tasks(null,101);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'invalid_batch_size' then raise;end if;end;
end $$;
rollback;
select 'PASS: recurring mandate sweep pagination, escalation, idempotency, closure and permissions' as result;
