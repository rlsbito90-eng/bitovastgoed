\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Bounded, restartable sweep. Only the isolated worker may invoke it.
-- A scheduler must start a fresh scan each run and continue until nextCursor=null.
-- No seller messages, publication changes, or production scheduling here.
create function bito_portal_private.sweep_mandate_renewal_tasks(p_after uuid default null,p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rec record; n integer:=0; errors integer:=0; last_id uuid; next_id uuid; outcomes jsonb:='{}'::jsonb; outcome text; preparation text;
begin
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'invalid_batch_size';end if;
 if not pg_try_advisory_xact_lock(739127,3901) then
  return jsonb_build_object('status','busy','processed',0,'errors',0,'nextCursor',p_after,'outcomes','{}'::jsonb);
 end if;
 for rec in
  select m.id from bito_portal_private.exclusive_mandates m
  where (p_after is null or m.id>p_after) and (
   (m.revoked_at is null and m.first_release_at is null and (m.publish_by is null or m.publish_by>now()) and not exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_voorbereiding' and t.source_id=m.id))
   or exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_voorbereiding' and t.source_id=m.id and t.soft_deleted_at is null and t.status in ('open','in_uitvoering','wacht_op_reactie'))
   or 
   (m.revoked_at is null and m.first_release_at<=now() and m.ends_at>now()
    and (m.ends_at at time zone 'Europe/Amsterdam')::date<=(now() at time zone 'Europe/Amsterdam')::date+14
    and not exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_verlenging' and t.source_id=m.id))
   or exists(select 1 from public.taken t where t.source_kind='connect_mandaat' and t.source_slot='mandaat_verlenging' and t.source_id=m.id and t.soft_deleted_at is null and t.status in ('open','in_uitvoering','wacht_op_reactie'))
  ) order by m.id limit p_limit+1
 loop
  if n=p_limit then next_id:=last_id;exit;end if;
  begin
   preparation:=bito_portal_private.sync_mandate_preparation_task(rec.id);
   outcome:=bito_portal_private.sync_mandate_renewal_task(rec.id);
   if preparation in ('scope_conflict','owner_required') or outcome in ('scope_conflict','owner_required') then errors:=errors+1;end if;
   outcomes:=jsonb_set(outcomes,array['voorbereiding_'||preparation],to_jsonb(coalesce((outcomes->>('voorbereiding_'||preparation))::integer,0)+1),true);
  exception when others then
   -- Isolate a failed dossier. Return only a count, never private exception data.
   outcome:='error';errors:=errors+1;
  end;
  outcomes:=jsonb_set(outcomes,array[outcome],to_jsonb(coalesce((outcomes->>outcome)::integer,0)+1),true);
  n:=n+1;last_id:=rec.id;
 end loop;
 return jsonb_build_object('status','ok','processed',n,'errors',errors,'nextCursor',next_id,'outcomes',outcomes);
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_task_executor;
alter function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) owner to portal_ci_mandate_task_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_task_executor;
revoke all on function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) from public,anon,authenticated,service_role,portal_ci_internal_publication,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_mandate_writer;
grant execute on function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) to portal_ci_mandate_task_worker;
commit;
