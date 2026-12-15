-- SEALED STAGING ONLY. Validated rollback proof 57ca9f81834c335b62dc41bbf5b8da6a64bc2b40.
-- No Storage policy changes, credentials, worker identity, job data or runtime activation.
do $install$
declare
 w constant uuid:='de000000-0000-4000-8000-000000008201';
 s constant uuid:='de000000-0000-4000-8000-000000008202';
 f constant uuid:='de000000-0000-4000-8000-000000008203';
 old_def text; new_def text;
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled and external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1')
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from seller_v3_review.storage_worker_jobs)
 or exists(select 1 from seller_v3_review.file_transfers)
 or exists(select 1 from storage.objects)
 or exists(select 1 from bito_v3_session_review.participants)
 or not exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and polname='bito_v3_sealed_objects' and not polpermissive)
 or to_regclass('seller_v3_review.storage_worker_identity') is not null
 or to_regprocedure('seller_v3_review.storage_worker_subject(uuid)') is not null
 or to_regprocedure('seller_v3_review.issue_storage_worker_job(uuid,uuid)') is not null
 or to_regprocedure('seller_v3_review.revoke_storage_worker_job(uuid,uuid)') is not null
 or exists(select 1 from pg_trigger where tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass) and not tgisinternal)
 or exists(select 1 from auth.users where id=w or email='v3-issuance-proof@example.invalid')
 or exists(select 1 from auth.sessions where id=s or user_id=w)
 or not has_schema_privilege('bito_connect_v3_closed_owner','seller_v3_review','CREATE')
 or not has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')
 or seller_v3_review.pilot_open() then raise exception 'Sealed issuance prerequisites failed';end if;

 select pg_get_functiondef('seller_v3_review.storage_worker_job(text,text)'::regprocedure) into old_def;
 new_def:=replace(old_def,'if not bito_portal_private.runtime_internal_session_exists(v_subject,v_session) then return null;end if;',
 'if seller_v3_review.storage_worker_subject(v_session) is distinct from v_subject then return null;end if;');
 if new_def=old_def then raise exception 'Installed worker helper differs from reviewed source';end if;

 if md5(old_def)<>'dea2c4452a15f1399251f885f31670b1' then raise exception 'Installed worker helper fingerprint differs';end if;
  create table seller_v3_review.storage_worker_identity(
   singleton boolean primary key default true check(singleton),
   subject uuid not null unique, enabled boolean not null default false
  );
  alter table seller_v3_review.storage_worker_identity enable row level security;
  alter table seller_v3_review.storage_worker_identity owner to bito_connect_v3_closed_owner;
  revoke all on seller_v3_review.storage_worker_identity from public,anon,authenticated,service_role;
  create function seller_v3_review.storage_worker_subject(p_session uuid)
  returns uuid language sql stable security definer set search_path='' as $fn$
   select i.subject from seller_v3_review.storage_worker_identity i
   where i.singleton and i.enabled and p_session is not null
   and bito_portal_private.runtime_internal_session_exists(i.subject,p_session)
  $fn$;
  alter function seller_v3_review.storage_worker_subject(uuid) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.storage_worker_subject(uuid) from public,anon,authenticated,service_role;
  -- Bind existing access check to currently provisioned identity, including immediate disable.
  execute new_def;
  create function seller_v3_review.issue_storage_worker_job(p_file uuid,p_session uuid)
  returns boolean language plpgsql security definer set search_path='' as $fn$
  declare v_subject uuid; v_path text; old_job seller_v3_review.storage_worker_jobs%rowtype;
  begin
   if not seller_v3_review.runtime_connection_check('omdxaxicsolspjzbsjfb','transfer') or p_file is null or p_session is null then return false;end if;
   select i.subject into v_subject from seller_v3_review.storage_worker_identity i where i.singleton and i.enabled for update;
   if v_subject is null or seller_v3_review.storage_worker_subject(p_session) is distinct from v_subject then return false;end if;
   select t.path into v_path from seller_v3_review.file_transfers t
    join seller_v3_review.intake_files fi on fi.id=t.file_id
    where t.file_id=p_file and t.document_id is null and t.digest=fi.digest
    and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor);
   if v_path is null then return false;end if;
   select * into old_job from seller_v3_review.storage_worker_jobs j where j.subject=v_subject for update;
   if found and old_job.enabled and old_job.valid_until>statement_timestamp() then
    return old_job.file_id=p_file and old_job.session_id=p_session and old_job.path=v_path;
   end if;
   if exists(select 1 from seller_v3_review.storage_worker_jobs j where (j.file_id=p_file or j.path=v_path) and j.subject<>v_subject) then return false;end if;
   insert into seller_v3_review.storage_worker_jobs(subject,session_id,file_id,path,valid_until,enabled)
    values(v_subject,p_session,p_file,v_path,statement_timestamp()+interval '5 minutes',true)
    on conflict(subject) do update set session_id=excluded.session_id,file_id=excluded.file_id,path=excluded.path,valid_until=excluded.valid_until,enabled=true;
   return true;
  end $fn$;
  alter function seller_v3_review.issue_storage_worker_job(uuid,uuid) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.issue_storage_worker_job(uuid,uuid) from public,anon,authenticated,service_role;
  create function seller_v3_review.revoke_storage_worker_job(p_file uuid,p_session uuid)
  returns boolean language plpgsql security definer set search_path='' as $fn$
  declare v_subject uuid;
  begin
   if not seller_v3_review.runtime_connection_check('omdxaxicsolspjzbsjfb','transfer') or p_file is null or p_session is null then return false;end if;
   select i.subject into v_subject from seller_v3_review.storage_worker_identity i where i.singleton for update;
   if v_subject is null then return false;end if;
   update seller_v3_review.storage_worker_jobs j set enabled=false
    where j.subject=v_subject and j.file_id=p_file and j.session_id=p_session;
   return found;
  end $fn$;
  alter function seller_v3_review.revoke_storage_worker_job(uuid,uuid) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.revoke_storage_worker_job(uuid,uuid) from public,anon,authenticated,service_role;
  grant execute on function seller_v3_review.issue_storage_worker_job(uuid,uuid),seller_v3_review.revoke_storage_worker_job(uuid,uuid) to bito_v3_transfer_exec;

  if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_admin_login','bito_v3_scan_login','bito_v3_transfer_login')
   and (has_function_privilege(r.oid,'seller_v3_review.storage_worker_subject(uuid)'::regprocedure,'EXECUTE')
   or has_function_privilege(r.oid,'seller_v3_review.storage_worker_job(text,text)'::regprocedure,'EXECUTE')
   or has_table_privilege(r.oid,'seller_v3_review.storage_worker_identity'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or has_table_privilege(r.oid,'seller_v3_review.storage_worker_jobs'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or has_function_privilege(r.oid,'seller_v3_review.issue_storage_worker_job(uuid,uuid)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_transfer_exec')
   or has_function_privilege(r.oid,'seller_v3_review.revoke_storage_worker_job(uuid,uuid)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_transfer_exec')))
   then raise exception 'Worker role boundary mismatch';end if;

 if exists(select 1 from seller_v3_review.storage_worker_identity)
 or exists(select 1 from seller_v3_review.storage_worker_jobs)
 or seller_v3_review.storage_worker_subject(s) is not null
 or seller_v3_review.issue_storage_worker_job(f,s) is distinct from false
 or seller_v3_review.revoke_storage_worker_job(f,s) is distinct from false
 or seller_v3_review.pilot_open() then raise exception 'Sealed installation validation failed';end if;
end $install$;
