\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Isolated proof. The central task deadline is the adjustable internal target.
-- No update to the contract, publication, or seller permission is granted.
create policy mandate_preparation_task_read on public.taken for select to portal_ci_mandate_task_executor using(source_kind='connect_mandaat' and source_slot='mandaat_voorbereiding');
create policy mandate_preparation_task_insert on public.taken for insert to portal_ci_mandate_task_executor with check(source_kind='connect_mandaat' and source_slot='mandaat_voorbereiding');
create policy mandate_preparation_task_update on public.taken for update to portal_ci_mandate_task_executor using(source_kind='connect_mandaat' and source_slot='mandaat_voorbereiding') with check(source_kind='connect_mandaat' and source_slot='mandaat_voorbereiding');
create function bito_portal_private.sync_mandate_preparation_task(p_mandate uuid)
returns text language plpgsql security definer set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; obj uuid; t public.taken%rowtype; valid boolean; due date; today date; priority text; active_count integer;
begin
 select object_id into obj from bito_portal_private.exclusive_mandates where id=p_mandate;
 if not found then return 'missing';end if;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into strict m from bito_portal_private.exclusive_mandates where id=p_mandate;
 select exists(select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null join public.objecten o on o.id=m.object_id
 where s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(m.object_id) into valid;
 -- Publication completes preparation. Cancellation or loss of authority
 -- instead cancels the task. Already closed/manual history stays unchanged.
 if m.revoked_at is not null or not valid or (m.first_release_at is null and m.publish_by<=now()) then
  update public.taken set status='geannuleerd' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'closed';
 end if;
 if m.first_release_at is not null then
  update public.taken set status='afgerond' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'published';
 end if;
 today:=(now() at time zone 'Europe/Amsterdam')::date;
 select count(*) into active_count from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
 if active_count>1 then return 'scope_conflict';end if;
 select * into t from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_voorbereiding' order by case when soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') then 0 else 1 end,created_at,id limit 1;
 if found then
  if t.soft_deleted_at is not null or t.status not in ('open','in_uitvoering','wacht_op_reactie') then return 'history';end if;
  if t.object_id is distinct from m.object_id or t.relatie_id is distinct from m.party_id then return 'scope_conflict';end if;
  if not exists(select 1 from public.user_roles where user_id=t.owner_user_id and role in ('admin','medewerker')) then return 'owner_required';end if;
  -- Use the actual saved task date, not the original seven-day default.
  -- No escalation if the user explicitly removed the deadline.
  if t.deadline is not null and t.deadline<today then
   update public.taken set prioriteit='hoog' where id=t.id and deadline=t.deadline and prioriteit in ('laag','normaal') and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  end if;
  return 'existing';
 end if;
 if not exists(select 1 from public.user_roles where user_id=m.registered_by and role in ('admin','medewerker')) then return 'owner_required';end if;
 due:=(m.agreed_at at time zone 'Europe/Amsterdam')::date+7;
 priority:=case when due<today then 'hoog' else 'normaal' end;
 insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline)
 values(m.registered_by,'Bito Connect: publicatie voorbereiden','Follow-up',priority,'open',m.object_id,m.party_id,'connect_mandaat',m.id,'mandaat_voorbereiding',due)
 on conflict do nothing;
 return 'created_or_existing';
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_task_executor;
alter function bito_portal_private.sync_mandate_preparation_task(uuid) owner to portal_ci_mandate_task_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_task_executor;
revoke all on function bito_portal_private.sync_mandate_preparation_task(uuid) from public,anon,authenticated,service_role,portal_ci_internal_publication,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_mandate_writer;
grant execute on function bito_portal_private.sync_mandate_preparation_task(uuid) to portal_ci_mandate_task_worker;
commit;
