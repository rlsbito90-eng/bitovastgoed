-- SEALED PRODUCTION ONLY. Exact installed staging definitions with target pins changed.
-- CRM-auth issuer intentionally equals the CRM production project, NOT the external investor issuer.
-- No Storage policies, Auth accounts, login passwords, or runtime activation.
do $worker$
declare mode constant text:=coalesce(nullif(current_setting('bito.v3_worker_mode',true),''),'rollback'); item record; checks int:=0; status text;
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or not (select count(*)=1 and bool_and(enabled=false and external_issuer is null) from bito_portal_private.settings)
 or (select count(*) from pg_roles where rolname like 'bito_v3_%')<>8
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review')<>65
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind='r')<>13
 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_%')<>50
 or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.intake_files) or exists(select 1 from seller_v3_review.file_transfers)
 or to_regclass('seller_v3_review.storage_worker_jobs') is not null or to_regclass('seller_v3_review.storage_worker_identity') is not null
 or not exists(select 1 from storage.buckets where id='bito-objecten' and public=false)
 or md5(pg_get_functiondef('bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure))<>'252d5e7d42ddbfd234299483b695bb6f'
 or has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')
 or not exists(select 1 from pg_roles where rolname='bito_connect_v3_closed_owner' and not rolcanlogin and not rolbypassrls and not rolsuper)
 or seller_v3_review.pilot_open() then raise exception 'Sealed production storage prerequisites failed';end if;
 begin
 create table seller_v3_review.storage_worker_jobs(
  subject uuid primary key,session_id uuid not null,file_id uuid not null unique,path text not null unique,valid_until timestamptz not null,enabled boolean not null default false
 );
 create table seller_v3_review.storage_worker_identity(
  singleton boolean primary key default true check(singleton),subject uuid not null unique,enabled boolean not null default false
 );
 alter table seller_v3_review.storage_worker_jobs enable row level security;
 alter table seller_v3_review.storage_worker_identity enable row level security;
 alter table seller_v3_review.storage_worker_jobs owner to bito_connect_v3_closed_owner;
 alter table seller_v3_review.storage_worker_identity owner to bito_connect_v3_closed_owner;
 revoke all on seller_v3_review.storage_worker_jobs,seller_v3_review.storage_worker_identity from public,anon,authenticated,service_role;
 grant execute on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) to bito_connect_v3_closed_owner;
CREATE FUNCTION seller_v3_review.storage_worker_subject(p_session uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
   select i.subject from seller_v3_review.storage_worker_identity i
   where i.singleton and i.enabled and p_session is not null
   and bito_portal_private.runtime_internal_session_exists(i.subject,p_session)
  $function$;
 alter function seller_v3_review.storage_worker_subject(uuid) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.storage_worker_subject(uuid) from public,anon,authenticated,service_role;

CREATE FUNCTION seller_v3_review.storage_worker_job(p_bucket text, p_path text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  declare claims jsonb; v_subject uuid; v_session uuid; result uuid;
  begin
   if p_bucket is distinct from 'bito-objecten' or p_path is null or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/documenten/connect_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](pdf|jpg|png)$' then return null;end if;
   -- Same claim extraction as the installed auth.jwt(), without auth schema grants.
   -- Trust ONLY a verified Storage gateway context, never a caller-controlled SQL connection.
   -- This candidate is not executable by application roles; future gateway binding is mandatory.
   begin claims:=coalesce(nullif(current_setting('request.jwt.claim',true),''),nullif(current_setting('request.jwt.claims',true),''))::jsonb;
   exception when invalid_text_representation then return null;end;
   if claims is null or claims->>'iss' is distinct from 'https://vyjocdlwfxrblusfngfq.supabase.co/auth/v1'
    or claims->>'aud' is distinct from 'authenticated' or claims->>'role' is distinct from 'authenticated'
    or claims->>'is_anonymous' is distinct from 'false' or claims->>'sub' is null or claims->>'session_id' is null
    or jsonb_typeof(claims->'exp') is distinct from 'number' then return null;end if;
   if (claims->>'exp')::numeric<=extract(epoch from statement_timestamp()) then return null;end if;
   begin v_subject:=(claims->>'sub')::uuid;v_session:=(claims->>'session_id')::uuid;
   exception when invalid_text_representation then return null;end;
   if seller_v3_review.storage_worker_subject(v_session) is distinct from v_subject then return null;end if;
   select w.file_id into result from seller_v3_review.storage_worker_jobs w
    where w.subject=v_subject and w.session_id=v_session
    and w.path=p_path and w.enabled and w.valid_until>statement_timestamp()
    and w.valid_until<=statement_timestamp()+interval '15 minutes';
   return result;
  end $function$;
 alter function seller_v3_review.storage_worker_job(text,text) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.storage_worker_job(text,text) from public,anon,authenticated,service_role;

CREATE FUNCTION seller_v3_review.storage_worker_allowed(p_bucket text, p_path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  declare assigned uuid;
  begin
   if not seller_v3_review.pilot_open() then return false;end if;
   assigned:=seller_v3_review.storage_worker_job(p_bucket,p_path);
   if assigned is null then return false;end if;
   return exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files i on i.id=t.file_id
     where t.file_id=assigned and t.path=p_path and t.document_id is null and t.digest=i.digest
     and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor));
  end $function$;
 alter function seller_v3_review.storage_worker_allowed(text,text) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.storage_worker_allowed(text,text) from public,anon,authenticated,service_role;

CREATE FUNCTION seller_v3_review.issue_storage_worker_job(p_file uuid, p_session uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  declare v_subject uuid; v_path text; old_job seller_v3_review.storage_worker_jobs%rowtype;
  begin
   if not seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','transfer') or p_file is null or p_session is null then return false;end if;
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
  end $function$;
 alter function seller_v3_review.issue_storage_worker_job(uuid,uuid) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.issue_storage_worker_job(uuid,uuid) from public,anon,authenticated,service_role;

CREATE FUNCTION seller_v3_review.revoke_storage_worker_job(p_file uuid, p_session uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  declare v_subject uuid;
  begin
   if not seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','transfer') or p_file is null or p_session is null then return false;end if;
   select i.subject into v_subject from seller_v3_review.storage_worker_identity i where i.singleton for update;
   if v_subject is null then return false;end if;
   update seller_v3_review.storage_worker_jobs j set enabled=false
    where j.subject=v_subject and j.file_id=p_file and j.session_id=p_session;
   return found;
  end $function$;
 alter function seller_v3_review.revoke_storage_worker_job(uuid,uuid) owner to bito_connect_v3_closed_owner;
 revoke all on function seller_v3_review.revoke_storage_worker_job(uuid,uuid) from public,anon,authenticated,service_role;

 grant execute on function seller_v3_review.issue_storage_worker_job(uuid,uuid),seller_v3_review.revoke_storage_worker_job(uuid,uuid) to bito_v3_transfer_exec;
 for item in select r.oid,r.rolname,p.oid fn,p.proname from pg_roles r cross join pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and p.proname in ('storage_worker_subject','storage_worker_job','storage_worker_allowed','issue_storage_worker_job','revoke_storage_worker_job') and not r.rolsuper and r.rolname not in ('postgres','bito_connect_v3_closed_owner') loop
  if has_function_privilege(item.oid,item.fn,'EXECUTE') is distinct from (item.rolname='bito_v3_transfer_exec' and item.proname in ('issue_storage_worker_job','revoke_storage_worker_job')) then raise exception 'Worker permission mismatch: %, %',item.rolname,item.proname;end if;
  checks:=checks+1;
 end loop;
 if exists(select 1 from pg_roles r cross join pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relname in ('storage_worker_jobs','storage_worker_identity') and r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_admin_login','bito_v3_scan_login','bito_v3_transfer_login') and (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) then raise exception 'Unexpected worker table access';end if;
 if exists(select 1 from seller_v3_review.storage_worker_jobs) or exists(select 1 from seller_v3_review.storage_worker_identity)
 or seller_v3_review.storage_worker_subject(null) is not null
 or seller_v3_review.storage_worker_allowed('bito-objecten','invalid') is distinct from false
 or seller_v3_review.issue_storage_worker_job(null,null) is distinct from false
 or seller_v3_review.revoke_storage_worker_job(null,null) is distinct from false
 or seller_v3_review.pilot_open() then raise exception 'Worker runtime not closed';end if;
 if mode='rollback' then raise exception using errcode='PZ015',message='Intentional production storage foundation rollback';end if;
 status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ015' then status:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and (to_regclass('seller_v3_review.storage_worker_identity') is not null or to_regprocedure('seller_v3_review.issue_storage_worker_job(uuid,uuid)') is not null or has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')) then raise exception 'Rollback incomplete';end if;
 perform set_config('bito.v3_worker_result',jsonb_build_object('status',status,'permission_checks',checks,'tables',2,'functions',5,'runtime',false)::text,true);
end $worker$;
select current_setting('bito.v3_worker_result',true) result;
