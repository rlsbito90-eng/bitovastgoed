-- SEALED STAGING ONLY. Exact function definitions from validated f390bb4aae32f3a2dd4978cb28a62b9266039fa5.
-- Existing owner already has CREATE and administrator SET membership; preserve both unchanged.
-- No live credentials, Storage API grants, participant or job rows, upload, or runtime activation.
do $install$
declare
 u constant uuid:='de000000-0000-4000-8000-000000008101';
 s constant uuid:='de000000-0000-4000-8000-000000008102';
 iss constant text:='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and external_issuer=iss and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from seller_v3_review.file_transfers)
 or exists(select 1 from bito_v3_session_review.participants)
 or exists(select 1 from storage.objects)
 or not exists(select 1 from storage.buckets where id='bito-objecten' and public=false)
 or (select count(*) from pg_policy where polrelid='storage.objects'::regclass)<>1
 or not exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and polname='bito_v3_sealed_objects' and not polpermissive)
 or to_regclass('seller_v3_review.storage_worker_jobs') is not null
 or to_regprocedure('seller_v3_review.storage_worker_job(text,text)') is not null
 or to_regprocedure('seller_v3_review.storage_worker_allowed(text,text)') is not null
 or exists(select 1 from pg_trigger where tgrelid in ('auth.users'::regclass,'auth.sessions'::regclass) and not tgisinternal)
 or exists(select 1 from auth.users where id=u or email='v3-storage-proof@example.invalid')
 or exists(select 1 from auth.sessions where id=s or user_id=u)
 or seller_v3_review.pilot_open() then raise exception 'Sealed worker prerequisite failed';end if;

 if not has_schema_privilege('bito_connect_v3_closed_owner','seller_v3_review','CREATE')
 or exists(select 1 from pg_roles where rolname='bito_connect_v3_closed_owner' and (rolcanlogin or rolbypassrls or rolsuper or rolinherit))
 or has_schema_privilege('bito_connect_v3_closed_owner','auth','USAGE')
 or has_schema_privilege('bito_connect_v3_closed_owner','bito_portal_private','USAGE')
 or has_function_privilege('bito_connect_v3_closed_owner','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')
 then raise exception 'Unexpected owner rights';end if;
  grant usage on schema bito_portal_private to bito_connect_v3_closed_owner;
  grant execute on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) to bito_connect_v3_closed_owner;
  create table seller_v3_review.storage_worker_jobs(
   subject uuid primary key, session_id uuid not null, file_id uuid not null unique,
   path text not null unique, valid_until timestamptz not null, enabled boolean not null default false
  );
  alter table seller_v3_review.storage_worker_jobs enable row level security;
  alter table seller_v3_review.storage_worker_jobs owner to bito_connect_v3_closed_owner;
  revoke all on seller_v3_review.storage_worker_jobs from public,anon,authenticated,service_role;
  -- Returns only the assigned file identifier, never file bytes or the allowlist.
  create function seller_v3_review.storage_worker_job(p_bucket text,p_path text)
  returns uuid language plpgsql stable security definer set search_path='' as $fn$
  declare claims jsonb; v_subject uuid; v_session uuid; result uuid;
  begin
   if p_bucket is distinct from 'bito-objecten' or p_path is null or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/documenten/connect_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](pdf|jpg|png)$' then return null;end if;
   -- Same claim extraction as the installed auth.jwt(), without auth schema grants.
   -- Trust ONLY a verified Storage gateway context, never a caller-controlled SQL connection.
   -- This candidate is not executable by application roles; future gateway binding is mandatory.
   begin claims:=coalesce(nullif(current_setting('request.jwt.claim',true),''),nullif(current_setting('request.jwt.claims',true),''))::jsonb;
   exception when invalid_text_representation then return null;end;
   if claims is null or claims->>'iss' is distinct from 'https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1'
    or claims->>'aud' is distinct from 'authenticated' or claims->>'role' is distinct from 'authenticated'
    or claims->>'is_anonymous' is distinct from 'false' or claims->>'sub' is null or claims->>'session_id' is null
    or jsonb_typeof(claims->'exp') is distinct from 'number' then return null;end if;
   if (claims->>'exp')::numeric<=extract(epoch from statement_timestamp()) then return null;end if;
   begin v_subject:=(claims->>'sub')::uuid;v_session:=(claims->>'session_id')::uuid;
   exception when invalid_text_representation then return null;end;
   if not bito_portal_private.runtime_internal_session_exists(v_subject,v_session) then return null;end if;
   select w.file_id into result from seller_v3_review.storage_worker_jobs w
    where w.subject=v_subject and w.session_id=v_session
    and w.path=p_path and w.enabled and w.valid_until>statement_timestamp()
    and w.valid_until<=statement_timestamp()+interval '15 minutes';
   return result;
  end $fn$;
  alter function seller_v3_review.storage_worker_job(text,text) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.storage_worker_job(text,text) from public,anon,authenticated,service_role;
  create function seller_v3_review.storage_worker_allowed(p_bucket text,p_path text)
  returns boolean language plpgsql stable security definer set search_path='' as $fn$
  declare assigned uuid;
  begin
   if not seller_v3_review.pilot_open() then return false;end if;
   assigned:=seller_v3_review.storage_worker_job(p_bucket,p_path);
   if assigned is null then return false;end if;
   return exists(select 1 from seller_v3_review.file_transfers t join seller_v3_review.intake_files i on i.id=t.file_id
     where t.file_id=assigned and t.path=p_path and t.document_id is null and t.digest=i.digest
     and seller_v3_review.transfer_scope(t.file_id,t.object_id,t.actor));
  end $fn$;
  alter function seller_v3_review.storage_worker_allowed(text,text) owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.storage_worker_allowed(text,text) from public,anon,authenticated,service_role;

 if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_admin_login','bito_v3_scan_login','bito_v3_transfer_login') and
  (has_function_privilege(r.oid,'seller_v3_review.storage_worker_job(text,text)'::regprocedure,'EXECUTE')
  or has_function_privilege(r.oid,'seller_v3_review.storage_worker_allowed(text,text)'::regprocedure,'EXECUTE')
  or has_table_privilege(r.oid,'seller_v3_review.storage_worker_jobs'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
 or exists(select 1 from seller_v3_review.storage_worker_jobs)
 or seller_v3_review.storage_worker_allowed('bito-objecten','de000000-0000-4000-8000-000000008103/documenten/connect_de000000-0000-4000-8000-000000008104.pdf') is distinct from false
 or seller_v3_review.pilot_open() then raise exception 'Sealed worker installation validation failed';end if;
end $install$;
