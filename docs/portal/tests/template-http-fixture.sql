\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
alter role portal_ci_template_writer login password 'fixture_template_only';
commit;
