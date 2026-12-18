do $$
begin
  if has_table_privilege('authenticated','auth.sessions','SELECT')
     or has_table_privilege('service_role','auth.sessions','SELECT')
     or has_schema_privilege('service_role','bito_ai_auth_private','USAGE')
     or has_function_privilege('anon','public.bito_ai_session_authorized()','EXECUTE')
     or has_function_privilege('service_role','public.bito_ai_session_authorized()','EXECUTE')
     or not has_function_privilege('authenticated','public.bito_ai_session_authorized()','EXECUTE')
     or (select prosecdef from pg_proc where oid='public.bito_ai_session_authorized()'::regprocedure)
     or not (select prosecdef from pg_proc where oid='bito_ai_auth_private.current_admin_session()'::regprocedure)
     then raise exception 'Unexpected session authority grants'; end if;
end $$;

set local role authenticated;
do $$
declare
  admin_id text := '00000000-0000-4000-8000-000000000001';
  admin_sid text := '00000000-0000-4000-8000-000000000101';
  employee text := '00000000-0000-4000-8000-000000000002';
  employee_sid text := '00000000-0000-4000-8000-000000000102';
  expired_sid text := '00000000-0000-4000-8000-000000000103';
  claims jsonb;
begin
  claims := jsonb_build_object('sub',admin_id,'session_id',admin_sid,'role','authenticated','is_anonymous',false);
  perform set_config('request.jwt.claims',claims::text,true);
  if public.bito_ai_session_authorized() is distinct from true then raise exception 'Admin current session denied'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('session_id',employee_sid))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Another user session accepted'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('session_id',expired_sid))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Expired session accepted'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('session_id','malformed'))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Malformed session accepted'; end if;
  perform set_config('request.jwt.claims',(claims-'session_id')::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Missing session accepted'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('is_anonymous',true))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Anonymous session accepted'; end if;
  perform set_config('request.jwt.claims',(claims-'is_anonymous')::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Unknown anonymous claim accepted'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('role','service_role'))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Non-user JWT accepted'; end if;
  perform set_config('request.jwt.claims',(claims||jsonb_build_object('sub',employee,'session_id',employee_sid,
    'user_metadata',jsonb_build_object('role','admin')))::text,true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Employee/user metadata elevated'; end if;
end $$;
reset role;

-- Role revocation with otherwise valid session.
delete from public.user_roles where user_id='00000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","session_id":"00000000-0000-4000-8000-000000000101","role":"authenticated","is_anonymous":false}',true);
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Revoked admin role accepted'; end if;
end $$;
reset role;
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001','admin');
-- Logout: session row gone, access token not yet expired.
delete from auth.sessions where id='00000000-0000-4000-8000-000000000101';
set local role authenticated;
do $$
begin
  if public.bito_ai_session_authorized() is distinct from false then raise exception 'Revoked session accepted'; end if;
end $$;
reset role;
select 'PASS: private session authority, live admin role, caller binding, expired/revoked session, no auth.sessions grants' as bito_ai_auth_proof;
