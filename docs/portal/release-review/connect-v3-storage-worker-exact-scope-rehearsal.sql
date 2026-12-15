-- ROLLBACK ONLY. Exact one-job worker authorization candidate for isolated staging.
-- No Storage API policies opened, no file metadata mutations, no real accounts or credentials.
do $probe$
declare
 u constant uuid:='de000000-0000-4000-8000-000000008101';
 s constant uuid:='de000000-0000-4000-8000-000000008102';
 f constant uuid:='de000000-0000-4000-8000-000000008104';
 p constant text:='de000000-0000-4000-8000-000000008103/documenten/connect_de000000-0000-4000-8000-000000008104.pdf';
 iss constant text:='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
 j jsonb; positive int:=0; negative int:=0;
 before_users bigint; before_sessions bigint; before_acl text; after_acl text;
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
 select count(*) into before_users from auth.users;
 select count(*) into before_sessions from auth.sessions;
 select md5(string_agg(x,'|' order by x)) into before_acl from (
 select pr.oid::text||':'||coalesce(pr.proacl::text,'')||':'||pr.proowner::text||':'||pg_get_functiondef(pr.oid) x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','auth','bito_portal_private')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname in ('seller_v3_review','auth','bito_portal_private')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','auth','storage','bito_portal_private')
 union all select polname||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 begin
  grant bito_connect_v3_closed_owner to postgres with set true, inherit true;
  grant create on schema seller_v3_review to bito_connect_v3_closed_owner;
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
  revoke create on schema seller_v3_review from bito_connect_v3_closed_owner;
  insert into auth.users(id,aud,role,email,email_confirmed_at,created_at,updated_at,is_anonymous)
   values(u,'authenticated','authenticated','v3-storage-proof@example.invalid',now(),now(),now(),false);
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after) values(s,u,now(),now(),now()+interval '10 minutes');
  insert into seller_v3_review.storage_worker_jobs(subject,session_id,file_id,path,valid_until,enabled) values(u,s,f,p,now()+interval '5 minutes',true);
  j:=jsonb_build_object('iss',iss,'aud','authenticated','role','authenticated','is_anonymous',false,'sub',u,'session_id',s,'exp',extract(epoch from now()+interval '10 minutes'));
  perform set_config('request.jwt.claim','',true);
  perform set_config('request.jwt.claims',j::text,true);
  if seller_v3_review.storage_worker_job('bito-objecten',p) is distinct from f then raise exception 'Valid exact job denied';end if;positive:=positive+1;
  if seller_v3_review.storage_worker_job('other',p) is not null then raise exception 'Wrong bucket allowed';end if;negative:=negative+1;
  if seller_v3_review.storage_worker_job('bito-objecten',replace(p,'8104.pdf','8105.pdf')) is not null then raise exception 'Wrong path allowed';end if;negative:=negative+1;
  if seller_v3_review.storage_worker_allowed('bito-objecten',p) is distinct from false then raise exception 'Sealed runtime allowed';end if;negative:=negative+1;
  perform set_config('request.jwt.claims',(j||jsonb_build_object('iss','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'))::text,true);
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Wrong issuer allowed';end if;negative:=negative+1;
  perform set_config('request.jwt.claims',(j||jsonb_build_object('exp',extract(epoch from now()-interval '1 second')))::text,true);
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Expired token allowed';end if;negative:=negative+1;
  perform set_config('request.jwt.claims',(j||jsonb_build_object('session_id','de000000-0000-4000-8000-000000008105'))::text,true);
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Wrong session allowed';end if;negative:=negative+1;
  perform set_config('request.jwt.claims',j::text,true);
  update seller_v3_review.storage_worker_jobs set valid_until=now()-interval '1 second' where subject=u;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Expired job allowed';end if;negative:=negative+1;
  update seller_v3_review.storage_worker_jobs set valid_until=now()+interval '5 minutes',enabled=false where subject=u;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Disabled job allowed';end if;negative:=negative+1;
  update seller_v3_review.storage_worker_jobs set enabled=true where subject=u;
  update auth.sessions set not_after=now()-interval '1 second' where id=s and user_id=u;
  if seller_v3_review.storage_worker_job('bito-objecten',p) is not null then raise exception 'Expired session allowed';end if;negative:=negative+1;
  if exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec') and
     (has_function_privilege(r.oid,'seller_v3_review.storage_worker_job(text,text)'::regprocedure,'EXECUTE') or has_function_privilege(r.oid,'seller_v3_review.storage_worker_allowed(text,text)'::regprocedure,'EXECUTE') or has_table_privilege(r.oid,'seller_v3_review.storage_worker_jobs'::regclass,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))) then raise exception 'Unexpected worker privileges';end if;
  if positive<>1 or negative<>9 or seller_v3_review.pilot_open() then raise exception 'Incomplete worker proof';end if;
  raise exception using errcode='PZ012',message='Intentional worker scope rollback';
 exception when sqlstate 'PZ012' then null;
 end;
 select md5(string_agg(x,'|' order by x)) into after_acl from (
 select pr.oid::text||':'||coalesce(pr.proacl::text,'')||':'||pr.proowner::text||':'||pg_get_functiondef(pr.oid) x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','auth','bito_portal_private')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname in ('seller_v3_review','auth','bito_portal_private')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','auth','storage','bito_portal_private')
 union all select polname||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 if before_acl is distinct from after_acl or before_users<>(select count(*) from auth.users) or before_sessions<>(select count(*) from auth.sessions)
 or to_regclass('seller_v3_review.storage_worker_jobs') is not null or to_regprocedure('seller_v3_review.storage_worker_job(text,text)') is not null or to_regprocedure('seller_v3_review.storage_worker_allowed(text,text)') is not null
 or exists(select 1 from auth.users where id=u) or exists(select 1 from auth.sessions where id=s) or seller_v3_review.pilot_open() then raise exception 'Worker rollback mismatch';end if;
 perform set_config('bito.v3_worker_scope',jsonb_build_object('status','PASS_ROLLED_BACK','positive',positive,'negative',negative,'fingerprint_match',true,'storage_api_tested',false,'positive_transfer_tested',false)::text,true);
end $probe$;
select current_setting('bito.v3_worker_scope',true) result;
