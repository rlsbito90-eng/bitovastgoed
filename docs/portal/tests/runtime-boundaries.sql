\set ON_ERROR_STOP on
-- TEST ONLY. This creates roles and grants in the disposable PostgreSQL fixture.
-- A real deployment needs independent review of every existing grant, RLS policy,
-- issuer, active-contact predicate, caller identity, credential and audit boundary.
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
end $$;
create role portal_ci_executor nologin noinherit nobypassrls;
create role portal_ci_registration nologin noinherit nobypassrls;
create role portal_ci_review nologin noinherit nobypassrls;

-- Runtime roles never become members of executor. The executor is not a login.
grant usage on schema bito_portal_private to portal_ci_executor,portal_ci_registration,portal_ci_review;
grant usage on schema public to portal_ci_executor;
grant select on bito_portal_private.settings to portal_ci_executor;
grant select,insert,update on bito_portal_private.accounts to portal_ci_executor;
grant insert on bito_portal_private.access_events to portal_ci_executor;
create policy portal_ci_executor_settings on bito_portal_private.settings for select to portal_ci_executor using(true);
create policy portal_ci_executor_accounts on bito_portal_private.accounts for all to portal_ci_executor using(true) with check(true);
create policy portal_ci_executor_audit on bito_portal_private.access_events for insert to portal_ci_executor with check(true);
grant select(user_id,role) on public.user_roles to portal_ci_executor;
grant select(id,relatie_id) on public.relatie_contactpersonen to portal_ci_executor;
create policy portal_ci_executor_contact on public.relatie_contactpersonen for select to portal_ci_executor using(true);
grant execute on function bito_portal_private.registreer_account(text,text) to portal_ci_executor;
grant execute on function bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean) to portal_ci_executor;

-- Fixed test issuer. Never trust an issuer selected by a browser.
alter table bito_portal_private.settings add column test_issuer text;
update bito_portal_private.settings set test_issuer='https://portal.example.invalid' where singleton;

-- Private, narrow definer wrappers. Owner is the dedicated NOLOGIN role,
-- not postgres or any bypass-RLS role. Invoked only after trusted backend auth.
-- SECURITY DEFINER here is an explicit privilege boundary, not an RLS workaround.
create function bito_portal_private.runtime_registreer(p_issuer text,p_subject text)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from bito_portal_private.settings where singleton and enabled and test_issuer=p_issuer) then
  raise exception 'issuer_or_portal_denied' using errcode='42501';
 end if;
 return bito_portal_private.registreer_account(p_issuer,p_subject);
end $$;
create function bito_portal_private.runtime_beoordeel(p_actor uuid,p_account uuid,p_revision integer,p_action text,p_relation uuid,p_contact uuid,p_verified boolean)
returns boolean language sql security definer set search_path='' as $$
 select bito_portal_private.beoordeel_account(p_actor,p_account,p_revision,p_action,p_relation,p_contact,p_verified)
$$;
-- Grant CREATE temporarily for ownership transfer only; runtime never gets CREATE.
grant create on schema bito_portal_private to portal_ci_executor;
alter function bito_portal_private.runtime_registreer(text,text) owner to portal_ci_executor;
alter function bito_portal_private.runtime_beoordeel(uuid,uuid,integer,text,uuid,uuid,boolean) owner to portal_ci_executor;
revoke create on schema bito_portal_private from portal_ci_executor;
revoke all on function bito_portal_private.runtime_registreer(text,text) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.runtime_beoordeel(uuid,uuid,integer,text,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.runtime_registreer(text,text) to portal_ci_registration;
grant execute on function bito_portal_private.runtime_beoordeel(uuid,uuid,integer,text,uuid,uuid,boolean) to portal_ci_review;
commit;
