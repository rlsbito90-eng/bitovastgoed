\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 if (select count(*) from bito_portal_private.accounts where identity_subject='http-pending' and status='in_beoordeling')<>1 then raise exception 'Missing or duplicated HTTP account';end if;
 if (select count(*) from bito_portal_private.access_events e join bito_portal_private.accounts a on a.id=e.account_id where a.identity_subject='http-pending')<>1 then raise exception 'Missing or duplicated HTTP audit';end if;
 if exists(select 1 from bito_portal_private.accounts where identity_subject='http-crm') then raise exception 'CRM identity registered';end if;
end $$;
select 'PASS: HTTP registration and audit persisted, wrong issuer denied' as result;
