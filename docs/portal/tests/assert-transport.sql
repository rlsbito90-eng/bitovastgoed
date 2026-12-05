\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 if (select count(*) from bito_portal_private.accounts where identity_subject='transport-test')<>1 then raise exception 'Duplicate account';end if;
 if (select count(*) from bito_portal_private.access_events e join bito_portal_private.accounts a on a.id=e.account_id where a.identity_subject='transport-test')<>1 then raise exception 'Duplicate or missing registration audit';end if;
 if (select count(*) from bito_portal_private.accounts where identity_subject='test'' ; --')<>1 then raise exception 'Bound parameter not preserved';end if;
end $$;
select 'PASS: transport writes and audit confirmed' as result;
