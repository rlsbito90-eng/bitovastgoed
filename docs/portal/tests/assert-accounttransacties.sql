\set ON_ERROR_STOP on
begin;
do $$
declare
 a uuid;
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 staff constant uuid:='00000000-0000-4000-8000-000000000002';
 relation constant uuid:='00000000-0000-4000-8000-000000000010';
 contact constant uuid:='00000000-0000-4000-8000-000000000010';
 other_relation constant uuid:='00000000-0000-4000-8000-000000000099';
begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
 begin
  perform bito_portal_private.registreer_account('https://portal.example.invalid','test');
  raise exception 'Kill switch failed';
 exception when insufficient_privilege then null; end;
 update bito_portal_private.settings set enabled=true;
 update public.relatie_contactpersonen set relatie_id=relation where id=contact;
 a:=bito_portal_private.registreer_account('https://portal.example.invalid','test');
 if bito_portal_private.registreer_account('https://portal.example.invalid','test') is distinct from a then raise exception 'Duplicate registration';end if;
 if (select count(*) from bito_portal_private.access_events where account_id=a)<>1 then raise exception 'Duplicate audit';end if;
 begin
  perform bito_portal_private.beoordeel_account(staff,a,0,'goedkeuren',relation,contact,true);
  raise exception 'Non-admin allowed';
 exception when insufficient_privilege then null; end;
 if bito_portal_private.beoordeel_account(admin,a,0,'goedkeuren',other_relation,contact,true) then raise exception 'Wrong relation allowed';end if;
 if bito_portal_private.beoordeel_account(admin,a,0,'goedkeuren',relation,contact,false) then raise exception 'Unverified allowed';end if;
 if not bito_portal_private.beoordeel_account(admin,a,0,'goedkeuren',relation,contact,true) then raise exception 'Approval failed';end if;
 if bito_portal_private.beoordeel_account(admin,a,0,'opschorten') then raise exception 'Stale revision allowed';end if;
 -- Simulate audit conflict to prove the status update rolls back with audit failure.
 insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status) values(a,'opgeschort',2,'opgeschort');
 begin
  perform bito_portal_private.beoordeel_account(admin,a,1,'opschorten');
  raise exception 'Expected audit failure';
 exception when unique_violation then null; end;
 if not exists(select 1 from bito_portal_private.accounts where id=a and status='goedgekeurd' and revision=1) then raise exception 'Atomicity failed';end if;
 delete from bito_portal_private.access_events where account_id=a and account_revision=2;
 if not bito_portal_private.beoordeel_account(admin,a,1,'opschorten') then raise exception 'Suspension failed';end if;
 if not bito_portal_private.beoordeel_account(admin,a,2,'herbeoordelen') then raise exception 'Review failed';end if;
 if not bito_portal_private.beoordeel_account(admin,a,3,'intrekken') then raise exception 'Revocation failed';end if;
 if bito_portal_private.beoordeel_account(admin,a,4,'herbeoordelen') then raise exception 'Revocation reset';end if;
 if bito_portal_private.registreer_account('https://portal.example.invalid','test') is distinct from a then raise exception 'Revoked account replaced';end if;
 if not exists(select 1 from bito_portal_private.accounts where id=a and status='ingetrokken' and revision=4) then raise exception 'Revocation lost';end if;
 if (select count(*) from bito_portal_private.access_events where account_id=a)<>5 then raise exception 'Audit chain incomplete';end if;
end $$;
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(r,'bito_portal_private.registreer_account(text,text)','EXECUTE') or
     has_function_privilege(r,'bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean)','EXECUTE') then
   raise exception 'Unexpected execution grant: %',r;
  end if;
 end loop;
end $$;
rollback;
select 'PASS: account transactions, revision, role, permission, audit rollback and revocation' as result;
