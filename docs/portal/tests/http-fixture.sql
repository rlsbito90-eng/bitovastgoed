\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
end $$;
update bito_portal_private.settings set enabled=true,test_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
update public.relatie_contactpersonen set relatie_id='00000000-0000-4000-8000-000000000010',portal_ci_actief=true where id='00000000-0000-4000-8000-000000000010';
do $$
declare a uuid; admin constant uuid:='00000000-0000-4000-8000-000000000001'; contact constant uuid:='00000000-0000-4000-8000-000000000010';
begin
 a:=bito_portal_private.registreer_account('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved');
 if not bito_portal_private.beoordeel_account(admin,a,0,'goedkeuren',contact,contact,true) then raise exception 'Approval fixture failed';end if;
 a:=bito_portal_private.registreer_account('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-revoked');
 if not bito_portal_private.beoordeel_account(admin,a,0,'intrekken') then raise exception 'Revocation fixture failed';end if;
end $$;
