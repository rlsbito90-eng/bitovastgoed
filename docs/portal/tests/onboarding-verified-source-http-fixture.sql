\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
insert into bito_portal_private.accounts(id,identity_issuer,identity_subject) values('20000000-0000-4000-8000-000000000196','https://abcdefghijklmnopqrst.supabase.co/auth/v1','synthetic-verified-source-http');
insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status) values('20000000-0000-4000-8000-000000000196','aanvraag',0,'in_beoordeling');
alter role portal_ci_live_access_worker login password 'fixture_live_access_only';
commit;
