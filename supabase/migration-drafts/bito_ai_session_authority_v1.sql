-- PREPARED ONLY. Do not apply without reviewing the exact target project and
-- owner/grants. No changes to auth.sessions, auth.users or public.user_roles.
-- SECURE boundary: authenticated callers may ask only about their own verified
-- PostgREST JWT/session. No parameters, no arbitrary identity lookup.
do $$
begin
  if current_user <> 'postgres'
     or not has_table_privilege(current_user,'auth.sessions','SELECT')
     or not has_table_privilege(current_user,'public.user_roles','SELECT') then
    raise exception 'Bito AI session authority requires a reviewed postgres owner with existing read rights';
  end if;
end $$;

create schema bito_ai_auth_private;
revoke all on schema bito_ai_auth_private from public, anon, authenticated, service_role;
grant usage on schema bito_ai_auth_private to authenticated;

-- The existing service_role cannot select auth.sessions, intentionally.
-- Keep SECURITY DEFINER in the unexposed private schema. This one-bit check
-- derives the actor and session solely from the validated caller JWT.
create function bito_ai_auth_private.current_admin_session()
returns boolean language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  session_text text;
begin
  if actor is null or claims is null or claims->>'role' is distinct from 'authenticated'
     or claims->>'sub' is distinct from actor::text
     or claims->>'is_anonymous' is distinct from 'false' then return false; end if;
  session_text := claims->>'session_id';
  if session_text is null or session_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return exists (
    select 1 from auth.sessions s
    where s.id = session_text::uuid and s.user_id = actor
      and (s.not_after is null or s.not_after > statement_timestamp())
  ) and exists (
    select 1 from public.user_roles r where r.user_id = actor and r.role::text = 'admin'
  );
end $$;
revoke all on function bito_ai_auth_private.current_admin_session() from public, anon, authenticated, service_role;
grant execute on function bito_ai_auth_private.current_admin_session() to authenticated;

-- Exposed RPC is invoker, read-only and parameterless, never a service-role
-- grant to the sessions table. PostgREST verifies the incoming user JWT.
create function public.bito_ai_session_authorized()
returns boolean language sql stable security invoker set search_path = pg_catalog as $$
  select bito_ai_auth_private.current_admin_session();
$$;
revoke all on function public.bito_ai_session_authorized() from public, anon, authenticated, service_role;
grant execute on function public.bito_ai_session_authorized() to authenticated;
