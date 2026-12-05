\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'portal_ci' or not exists(select 1 from pg_roles where rolname='portal_ci_registration' and not rolcanlogin) then raise exception 'Not disposable fixture';end if;
end $$;
-- Only this throwaway CI service gets this synthetic password.
alter role portal_ci_registration login password 'fixture_registration_only';
update bito_portal_private.settings set enabled=true where singleton;
