\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Fixture credentials only, no production or external DB login.
alter role portal_ci_terms_worker login password 'fixture_terms_only';
alter role portal_ci_receipt_internal_worker login password 'fixture_receipts_only';
insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
values('platform_nda',1,'Synthetic HTTP platform terms',encode(sha256(convert_to('Synthetic HTTP platform terms','UTF8')),'hex'),'00000000-0000-4000-8000-000000000001');
commit;
