\set ON_ERROR_STOP on
begin;
do $$
declare r text; t text;
begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 foreach r in array array['portal_ci_registration','portal_ci_review'] loop
  if pg_has_role(r,'portal_ci_executor','MEMBER') then raise exception 'Executor membership';end if;
  if has_schema_privilege(r,'bito_portal_private','CREATE') then raise exception 'Schema create allowed';end if;
  foreach t in array array['objecten','relaties','relatie_contactpersonen','object_pipeline','user_roles'] loop
   if has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE') or has_any_column_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE') then
    raise exception 'CRM access: % %',r,t;
   end if;
  end loop;
  foreach t in array array['accounts','settings','access_events'] loop
   if has_table_privilege(r,'bito_portal_private.'||t,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Direct portal access: % %',r,t;end if;
  end loop;
  if has_function_privilege(r,'bito_portal_private.registreer_account(text,text)','EXECUTE') or has_function_privilege(r,'bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean)','EXECUTE') then raise exception 'Direct function access';end if;
 end loop;
 if has_function_privilege('portal_ci_registration','bito_portal_private.runtime_beoordeel(uuid,uuid,integer,text,uuid,uuid,boolean)','EXECUTE') or has_function_privilege('portal_ci_review','bito_portal_private.runtime_registreer(text,text)','EXECUTE') then raise exception 'Cross-service access';end if;
end $$;
set local role portal_ci_registration;
do $$ begin
 begin
  perform bito_portal_private.runtime_registreer('https://portal.example.invalid','runtime-test');
  raise exception 'Kill switch failed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
update bito_portal_private.settings set enabled=true;
update public.relatie_contactpersonen set relatie_id='00000000-0000-4000-8000-000000000010' where id='00000000-0000-4000-8000-000000000010';
set local role portal_ci_registration;
do $$ begin
 begin
  perform bito_portal_private.runtime_registreer('https://crm.example.invalid','runtime-test');
  raise exception 'Issuer separation failed';
 exception when insufficient_privilege then null;end;
end $$;
select bito_portal_private.runtime_registreer('https://portal.example.invalid','runtime-test') as account_id \gset
reset role;
set local role portal_ci_review;
select bito_portal_private.runtime_beoordeel('00000000-0000-4000-8000-000000000001',:'account_id'::uuid,0,'goedkeuren','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000010',true) as approved \gset
\if :approved
\else
 select 1/0;
\endif
select bito_portal_private.runtime_beoordeel('00000000-0000-4000-8000-000000000001',:'account_id'::uuid,1,'intrekken',null,null,false) as revoked \gset
\if :revoked
\else
 select 1/0;
\endif
reset role;
do $$ begin
 if not exists(select 1 from bito_portal_private.accounts where identity_subject='runtime-test' and status='ingetrokken' and revision=2) then raise exception 'Runtime state incorrect';end if;
 if (select count(*) from bito_portal_private.access_events e join bito_portal_private.accounts a on a.id=e.account_id where a.identity_subject='runtime-test')<>3 then raise exception 'Runtime audit incomplete';end if;
end $$;
rollback;
select 'PASS: split runtime roles, issuer, kill switch, approval and revocation' as result;
