-- PRODUCTION SEALED DOCUMENT QUEUE: exact installed staging definitions.
-- No data changes; the only new grants are two fixed worker entrypoints.
do $queue$
declare mode constant text:=coalesce(nullif(current_setting('bito.v3_queue_mode',true),''),'rollback'); item record; checks int:=0; status text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or not (select count(*)=1 and bool_and(enabled=false and external_issuer is null) from bito_portal_private.settings)
 or (select count(*) from pg_roles where rolname like 'bito_v3_%')<>8
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review')<>63
 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_%')<>50
 or exists(select 1 from seller_v3_review.intake_files) or exists(select 1 from seller_v3_review.file_transfers)
 then raise exception 'Sealed production queue prerequisites failed';end if;
 begin
 CREATE FUNCTION seller_v3_review.pending_scan_jobs()
 RETURNS TABLE(file_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select f.id from seller_v3_review.intake_files f
 join seller_v3_review.intakes i on i.id=f.intake_id
 left join seller_v3_review.file_scans s on s.file_id=f.id
 left join seller_v3_review.file_transfers t on t.file_id=f.id
 where seller_v3_review.pilot_open()
 and i.status in ('ontvangen','verwerkt') and t.document_id is null
 and (s.file_id is null or (s.verdict='error' and s.scanned_at<statement_timestamp()-interval '15 minutes')
 or (s.verdict='clean' and s.scanned_at<statement_timestamp()-interval '24 hours' and t.file_id is not null))
 order by coalesce(s.scanned_at,f.received_at),f.id limit 10
$function$;
 alter function seller_v3_review.pending_scan_jobs() owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.pending_scan_jobs() from public,anon,authenticated,service_role;
 grant execute on function seller_v3_review.pending_scan_jobs() to bito_v3_scan_exec;
CREATE FUNCTION seller_v3_review.pending_transfer_jobs()
 RETURNS TABLE(file_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select t.file_id from seller_v3_review.file_transfers t
 join seller_v3_review.intake_files f on f.id=t.file_id
 join seller_v3_review.file_scans s on s.file_id=t.file_id
 where seller_v3_review.pilot_open() and t.document_id is null and t.digest=f.digest
 and s.digest=f.digest and s.verdict='clean' and s.scanned_at>=statement_timestamp()-interval '24 hours'
 and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor)
 order by t.requested_at,t.file_id limit 10
$function$;
 alter function seller_v3_review.pending_transfer_jobs() owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.pending_transfer_jobs() from public,anon,authenticated,service_role;
 grant execute on function seller_v3_review.pending_transfer_jobs() to bito_v3_transfer_exec;
 for item in select r.oid,r.rolname,p.oid fn,p.proname from pg_roles r cross join pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and p.proname in ('pending_scan_jobs','pending_transfer_jobs') and not r.rolsuper and r.rolname not in ('postgres','bito_connect_v3_closed_owner') loop
 if has_function_privilege(item.oid,item.fn,'EXECUTE') is distinct from ((item.rolname='bito_v3_scan_exec' and item.proname='pending_scan_jobs') or (item.rolname='bito_v3_transfer_exec' and item.proname='pending_transfer_jobs')) then raise exception 'Queue permission mismatch: %, %',item.rolname,item.proname;end if;
 checks:=checks+1;
 end loop;
 if exists(select 1 from seller_v3_review.pending_scan_jobs()) or exists(select 1 from seller_v3_review.pending_transfer_jobs()) or seller_v3_review.pilot_open() then raise exception 'Queue not closed';end if;
 if mode='rollback' then raise exception using errcode='PZ014',message='Intentional document queue rollback';end if;
 status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ014' then status:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and (to_regprocedure('seller_v3_review.pending_scan_jobs()') is not null or to_regprocedure('seller_v3_review.pending_transfer_jobs()') is not null) then raise exception 'Rollback incomplete';end if;
 perform set_config('bito.v3_queue_result',jsonb_build_object('status',status,'permission_checks',checks,'queues',2,'runtime',false)::text,true);
end $queue$;
select current_setting('bito.v3_queue_result',true) result;
