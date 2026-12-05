\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Disposable proof only. No production schedule or migration.
create role portal_ci_mandate_task_executor nologin noinherit nobypassrls;
create role portal_ci_mandate_task_worker nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_mandate_task_executor;
grant usage on schema bito_portal_private to portal_ci_mandate_task_worker;
grant select on bito_portal_private.exclusive_mandates,bito_portal_private.seller_permissions to portal_ci_mandate_task_executor;
grant select(user_id,role) on public.user_roles to portal_ci_mandate_task_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_mandate_task_executor;
grant select(id,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_mandate_task_executor;
grant execute on function bito_portal_private.crm_object_available(uuid) to portal_ci_mandate_task_executor;
create policy mandate_task_mandates on bito_portal_private.exclusive_mandates for select to portal_ci_mandate_task_executor using(true);
create policy mandate_task_permissions on bito_portal_private.seller_permissions for select to portal_ci_mandate_task_executor using(true);
create policy mandate_task_relations on public.relaties for select to portal_ci_mandate_task_executor using(true);
create policy mandate_task_objects on public.objecten for select to portal_ci_mandate_task_executor using(true);
grant select on public.taken to portal_ci_mandate_task_executor;
grant insert(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline) on public.taken to portal_ci_mandate_task_executor;
grant update(prioriteit,status) on public.taken to portal_ci_mandate_task_executor;
create policy mandate_task_read on public.taken for select to portal_ci_mandate_task_executor using(source_kind='connect_mandaat' and source_slot='mandaat_verlenging');
create policy mandate_task_insert on public.taken for insert to portal_ci_mandate_task_executor with check(source_kind='connect_mandaat' and source_slot='mandaat_verlenging');
create policy mandate_task_update on public.taken for update to portal_ci_mandate_task_executor using(source_kind='connect_mandaat' and source_slot='mandaat_verlenging') with check(source_kind='connect_mandaat' and source_slot='mandaat_verlenging');
-- Serialize against mandate registration, release and revocation. No caller
-- supplied owner, deadlines, priorities or time. Never rewrite manual deadlines.
create function bito_portal_private.sync_mandate_renewal_task(p_mandate uuid)
returns text language plpgsql security definer set search_path='' as $$
declare m bito_portal_private.exclusive_mandates%rowtype; obj uuid; remaining integer; due date; priority text; t public.taken%rowtype; valid boolean;
begin
 select object_id into obj from bito_portal_private.exclusive_mandates where id=p_mandate;
 if not found then return 'missing';end if;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into strict m from bito_portal_private.exclusive_mandates where id=p_mandate;
 select exists(select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null join public.objecten o on o.id=m.object_id
 where s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) and bito_portal_private.crm_object_available(m.object_id) into valid;
 if m.revoked_at is not null or m.ends_at<=now() or not valid then
  update public.taken set status='geannuleerd' where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_verlenging' and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie');
  return 'closed';
 end if;
 if m.first_release_at is null or m.first_release_at>now() or m.ends_at is null then return 'not_started';end if;
 due:=(m.ends_at at time zone 'Europe/Amsterdam')::date-14;
 remaining:=(m.ends_at at time zone 'Europe/Amsterdam')::date-(now() at time zone 'Europe/Amsterdam')::date;
 if remaining>14 then return 'not_due';end if;
 priority:=case when remaining<=3 then 'urgent' when remaining<=7 then 'hoog' else 'normaal' end;
 select * into t from public.taken where source_kind='connect_mandaat' and source_id=m.id and source_slot='mandaat_verlenging' order by case when soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') then 0 else 1 end,created_at,id limit 1;
 if found then
  if t.soft_deleted_at is not null or t.status not in ('open','in_uitvoering','wacht_op_reactie') then return 'history';end if;
  if t.object_id is distinct from m.object_id or t.relatie_id is distinct from m.party_id then return 'scope_conflict';end if;
  if not exists(select 1 from public.user_roles where user_id=t.owner_user_id and role in ('admin','medewerker')) then return 'owner_required';end if;
  update public.taken set prioriteit=priority where id=t.id and soft_deleted_at is null and status in ('open','in_uitvoering','wacht_op_reactie') and (case prioriteit when 'urgent' then 3 when 'hoog' then 2 when 'normaal' then 1 else 0 end)<(case priority when 'urgent' then 3 when 'hoog' then 2 else 1 end);
  return 'existing';
 end if;
 -- Registration actor is the temporary owner until dossier ownership is defined.
 if not exists(select 1 from public.user_roles where user_id=m.registered_by and role in ('admin','medewerker')) then return 'owner_required';end if;
 insert into public.taken(owner_user_id,titel,type_taak,prioriteit,status,object_id,relatie_id,source_kind,source_id,source_slot,deadline)
 values(m.registered_by,'Bito Connect: mandaatverlenging opvolgen','Follow-up',priority,'open',m.object_id,m.party_id,'connect_mandaat',m.id,'mandaat_verlenging',due)
 on conflict do nothing;
 return 'created_or_existing';
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_task_executor;
alter function bito_portal_private.sync_mandate_renewal_task(uuid) owner to portal_ci_mandate_task_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_task_executor;
revoke all on function bito_portal_private.sync_mandate_renewal_task(uuid) from public,anon,authenticated,service_role,portal_ci_internal_publication,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_mandate_writer;
grant execute on function bito_portal_private.sync_mandate_renewal_task(uuid) to portal_ci_mandate_task_worker;
commit;
