-- ROLLBACK ONLY: staging worker identity and lease lifecycle.
-- No activation, permanent identities, credentials, file uploads or Storage policy changes.
do $proof$
declare
 w constant uuid:='de000000-0000-4000-8000-000000008201';
 s constant uuid:='de000000-0000-4000-8000-000000008202';
 f constant uuid:='de000000-0000-4000-8000-000000008203';
 p constant text:='de000000-0000-4000-8000-000000008204/documenten/connect_de000000-0000-4000-8000-000000008203.pdf';
 checks int:=0; before_hash text; after_hash text; old_def text; new_def text;
 before_users bigint; before_sessions bigint;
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
 select count(*) into before_users from auth.users;
 select count(*) into before_sessions from auth.sessions;
 select pg_get_functiondef('seller_v3_review.storage_worker_job(text,text)'::regprocedure) into old_def;
 new_def:=replace(old_def,'if not bito_portal_private.runtime_internal_session_exists(v_subject,v_session) then return null;end if;',
 'if seller_v3_review.storage_worker_subject(v_session) is distinct from v_subject then return null;end if;');
 if new_def=old_def then raise exception 'Installed worker helper differs from reviewed source';end if;
 select md5(string_agg(x,'|' order by x)) into before_hash from (
 select pr.oid::text||':'||pg_get_functiondef(pr.oid)||':'||pr.proowner::text||':'||coalesce(pr.proacl::text,'') x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','bito_portal_private')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','auth','storage','bito_portal_private')
 union all select polname||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 begin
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
  insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at,is_anonymous)
   values(w,'authenticated','authenticated','v3-issuance-proof@example.invalid',now(),now(),now(),false);
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after) values(s,w,now(),now(),now()+interval '10 minutes');
  insert into seller_v3_review.storage_worker_jobs(subject,session_id,file_id,path,valid_until,enabled) values(w,s,f,p,now()+interval '5 minutes',true);
  perform set_config('request.jwt.claim','',true);
  perform set_config('request.jwt.claims',jsonb_build_object('iss','https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1','aud','authenticated','role','authenticated','is_anonymous',false,'sub',w,'session_id',s,'exp',extract(epoch from now()+interval '10 minutes'))::text,true);
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Unprovisioned identity accepted';end if;checks:=checks+1;
  insert into seller_v3_review.storage_worker_identity(subject,enabled) values(w,true);
  if seller_v3_review.storage_worker_subject(s) is distinct from w then raise exception 'Provisioned worker denied';end if;checks:=checks+1;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is distinct from f then raise exception 'Bound job denied';end if;checks:=checks+1;
  if seller_v3_review.storage_worker_subject('de000000-0000-4000-8000-000000008205') is not null then raise exception 'Wrong session accepted';end if;checks:=checks+1;
  if seller_v3_review.issue_storage_worker_job(f,s) is distinct from false then raise exception 'Sealed issuance allowed';end if;checks:=checks+1;
  if seller_v3_review.revoke_storage_worker_job(f,s) is distinct from false then raise exception 'Sealed revocation allowed';end if;checks:=checks+1;
  if seller_v3_review.storage_worker_allowed('bito-objecten',p) is distinct from false then raise exception 'Sealed transfer allowed';end if;checks:=checks+1;
  update seller_v3_review.storage_worker_identity set enabled=false where singleton;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Disabled worker retained access';end if;checks:=checks+1;
  update seller_v3_review.storage_worker_identity set enabled=true where singleton;
  update auth.sessions set not_after=now()-interval '1 second' where id=s and user_id=w;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Expired session retained access';end if;checks:=checks+1;
  if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_admin_login','bito_v3_scan_login','bito_v3_transfer_login')
   and (has_function_privilege(r.oid,'seller_v3_review.storage_worker_subject(uuid)'::regprocedure,'EXECUTE')
   or has_function_privilege(r.oid,'seller_v3_review.storage_worker_job(text,text)'::regprocedure,'EXECUTE')
   or has_table_privilege(r.oid,'seller_v3_review.storage_worker_identity'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or has_table_privilege(r.oid,'seller_v3_review.storage_worker_jobs'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or has_function_privilege(r.oid,'seller_v3_review.issue_storage_worker_job(uuid,uuid)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_transfer_exec')
   or has_function_privilege(r.oid,'seller_v3_review.revoke_storage_worker_job(uuid,uuid)'::regprocedure,'EXECUTE') is distinct from (r.rolname='bito_v3_transfer_exec')))
   then raise exception 'Worker role boundary mismatch';end if;
  if checks<>9 or seller_v3_review.pilot_open() then raise exception 'Sealed proof failed';end if;
  raise exception using errcode='PZ013',message='Intentional issuance proof rollback';
 exception when sqlstate 'PZ013' then null;
 end;
 select md5(string_agg(x,'|' order by x)) into after_hash from (
 select pr.oid::text||':'||pg_get_functiondef(pr.oid)||':'||pr.proowner::text||':'||coalesce(pr.proacl::text,'') x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','bito_portal_private')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','auth','storage','bito_portal_private')
 union all select polname||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 if before_hash is distinct from after_hash or before_users<>(select count(*) from auth.users) or before_sessions<>(select count(*) from auth.sessions)
 or to_regclass('seller_v3_review.storage_worker_identity') is not null
 or to_regprocedure('seller_v3_review.issue_storage_worker_job(uuid,uuid)') is not null
 or to_regprocedure('seller_v3_review.revoke_storage_worker_job(uuid,uuid)') is not null
 or to_regprocedure('seller_v3_review.storage_worker_subject(uuid)') is not null
 or exists(select 1 from seller_v3_review.storage_worker_jobs) or seller_v3_review.pilot_open() then raise exception 'Issuance rollback mismatch';end if;
 perform set_config('bito.v3_issuance_result',jsonb_build_object('status','PASS_ROLLED_BACK','identity_and_closed_checks',checks,'reviewed_roles',11,'fingerprint_match',true,'live_issuance_tested',false,'storage_api_tested',false)::text,true);
end $proof$;
select current_setting('bito.v3_issuance_result',true) result;
