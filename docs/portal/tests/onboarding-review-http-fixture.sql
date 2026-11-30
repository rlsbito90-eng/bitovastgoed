\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
alter role portal_ci_onboarding_review_worker login password 'fixture_onboarding_review_only';
insert into bito_portal_private.accounts(id,identity_issuer,identity_subject) values('20000000-0000-4000-8000-000000000191','https://abcdefghijklmnopqrst.supabase.co/auth/v1','synthetic-review-http');
insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status) values('20000000-0000-4000-8000-000000000191','aanvraag',0,'in_beoordeling');
commit;
