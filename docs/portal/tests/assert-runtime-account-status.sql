\set ON_ERROR_STOP on
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 if has_function_privilege('portal_ci_registration','bito_portal_private.runtime_registreer(text,text)','EXECUTE') then raise exception 'Raw registration still accessible';end if;
 if has_function_privilege('portal_ci_review','bito_portal_private.runtime_account_status(text,text)','EXECUTE') or has_function_privilege('authenticated','bito_portal_private.runtime_account_status(text,text)','EXECUTE') then raise exception 'Wrong role can read status';end if;
end $$;
set local role portal_ci_registration;
do $$ begin
 begin
  perform bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test');
  raise exception 'Disabled portal exposed status';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
update bito_portal_private.settings set enabled=true;
update public.relatie_contactpersonen set relatie_id='00000000-0000-4000-8000-000000000010' where id='00000000-0000-4000-8000-000000000010';
set local role portal_ci_registration;
do $$ begin
 begin
  perform bito_portal_private.runtime_account_status('https://crm.example.invalid','status-test');
  raise exception 'Wrong issuer accepted';
 exception when insufficient_privilege then null;end;
 if not exists(select 1 from bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test') s where s.status='in_beoordeling' and s.toegang=false) then raise exception 'Pending account has access';end if;
end $$;
reset role;
select id as account_id from bito_portal_private.accounts where identity_subject='status-test' \gset
set local role portal_ci_review;
select bito_portal_private.runtime_beoordeel('00000000-0000-4000-8000-000000000001',:'account_id'::uuid,0,'goedkeuren','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000010',true) as approved \gset
\if :approved
\else
 select 1/0;
\endif
set local role portal_ci_registration;
do $$ begin
 if not exists(select 1 from bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test') s where s.status='goedgekeurd' and s.toegang=true) then raise exception 'Approved access missing';end if;
end $$;
reset role;
update public.relatie_contactpersonen set portal_ci_actief=false where id='00000000-0000-4000-8000-000000000010';
set local role portal_ci_registration;
do $$ begin
 if not exists(select 1 from bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test') s where s.status='goedgekeurd' and s.toegang=false) then raise exception 'Inactive contact allowed';end if;
end $$;
reset role;
update public.relatie_contactpersonen set portal_ci_actief=true,relatie_id=null where id='00000000-0000-4000-8000-000000000010';
set local role portal_ci_registration;
do $$ begin
 if not exists(select 1 from bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test') s where s.status='goedgekeurd' and s.toegang=false) then raise exception 'Missing contact membership allowed';end if;
end $$;
set local role portal_ci_review;
select bito_portal_private.runtime_beoordeel('00000000-0000-4000-8000-000000000001',:'account_id'::uuid,1,'intrekken',null,null,false) as revoked \gset
\if :revoked
\else
 select 1/0;
\endif
set local role portal_ci_registration;
do $$ begin
 if not exists(select 1 from bito_portal_private.runtime_account_status('https://portal.example.invalid','status-test') s where s.status='ingetrokken' and s.toegang=false) then raise exception 'Revoked access returned';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from bito_portal_private.accounts where identity_subject='status-test')<>1 then raise exception 'Duplicate account';end if;
 if (select count(*) from bito_portal_private.access_events e join bito_portal_private.accounts a on a.id=e.account_id where a.identity_subject='status-test')<>3 then raise exception 'Duplicate or missing audit';end if;
end $$;
rollback;
select 'PASS: narrow account-status projection and live contact/revocation checks' as result;
