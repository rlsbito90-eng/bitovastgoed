-- Connect V3 document dispatch package. Review before installing on any target.
-- Existing business functions still enforce scan freshness, access and transfer scope.
-- No data writes, new login, or runtime activation. Only worker roles see job IDs.
-- Must run transactionally with the existing V3 roles and schema present.
do $queue$
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or to_regprocedure('seller_v3_review.scan_work(uuid)') is null
 or to_regprocedure('seller_v3_review.transfer_work(uuid)') is null
 or to_regprocedure('seller_v3_review.runtime_connection_check(text,text)') is null
 or not exists(select 1 from pg_roles where rolname='bito_connect_v3_closed_owner' and not rolcanlogin and not rolbypassrls and not rolsuper)
 or not exists(select 1 from pg_roles where rolname='bito_v3_scan_exec' and not rolcanlogin and not rolbypassrls and not rolsuper)
 or not exists(select 1 from pg_roles where rolname='bito_v3_transfer_exec' and not rolcanlogin and not rolbypassrls and not rolsuper)
 or to_regprocedure('seller_v3_review.pending_scan_jobs()') is not null
 or to_regprocedure('seller_v3_review.pending_transfer_jobs()') is not null
 then raise exception 'V3 worker queue prerequisites not satisfied';end if;
end $queue$;
create function seller_v3_review.pending_scan_jobs()
returns table(file_id uuid) language sql stable security definer set search_path='' as $fn$
 select f.id from seller_v3_review.intake_files f
 join seller_v3_review.intakes i on i.id=f.intake_id
 left join seller_v3_review.file_scans s on s.file_id=f.id
 left join seller_v3_review.file_transfers t on t.file_id=f.id
 where seller_v3_review.pilot_open()
 and i.status in ('ontvangen','verwerkt') and t.document_id is null
 and (s.file_id is null or (s.verdict='error' and s.scanned_at<statement_timestamp()-interval '15 minutes')
 or (s.verdict='clean' and s.scanned_at<statement_timestamp()-interval '24 hours' and t.file_id is not null))
 order by coalesce(s.scanned_at,f.received_at),f.id limit 10
$fn$;
create function seller_v3_review.pending_transfer_jobs()
returns table(file_id uuid) language sql stable security definer set search_path='' as $fn$
 select t.file_id from seller_v3_review.file_transfers t
 join seller_v3_review.intake_files f on f.id=t.file_id
 join seller_v3_review.file_scans s on s.file_id=t.file_id
 where seller_v3_review.pilot_open() and t.document_id is null and t.digest=f.digest
 and s.digest=f.digest and s.verdict='clean' and s.scanned_at>=statement_timestamp()-interval '24 hours'
 and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor)
 order by t.requested_at,t.file_id limit 10
$fn$;
alter function seller_v3_review.pending_scan_jobs() owner to bito_connect_v3_closed_owner;
alter function seller_v3_review.pending_transfer_jobs() owner to bito_connect_v3_closed_owner;
revoke all on function seller_v3_review.pending_scan_jobs() from public,anon,authenticated,service_role,bito_v3_seller_exec,bito_v3_admin_exec,bito_v3_transfer_exec;
revoke all on function seller_v3_review.pending_transfer_jobs() from public,anon,authenticated,service_role,bito_v3_seller_exec,bito_v3_admin_exec,bito_v3_scan_exec;
grant execute on function seller_v3_review.pending_scan_jobs() to bito_v3_scan_exec;
grant execute on function seller_v3_review.pending_transfer_jobs() to bito_v3_transfer_exec;
