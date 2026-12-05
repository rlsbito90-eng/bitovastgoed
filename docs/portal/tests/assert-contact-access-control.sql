\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $flow$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002';
 a uuid; rel uuid; c uuid; v integer; w jsonb; party jsonb; account_status text;
begin
 select id,relatie_id,contactpersoon_id,revision into strict a,rel,c,v from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 if not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Expected baseline access';end if;
 w:=bito_portal_private.runtime_contact_control_read(admin,rel,c);
 if w->>'revision' is distinct from '0' or w->>'geblokkeerd' is distinct from 'false' or (w->>'goedgekeurd')::integer<1 then raise exception 'Contact state baseline incorrect';end if;
 begin perform bito_portal_private.runtime_contact_control_read(employee,rel,c);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_contact_control_read(admin,rel,gen_random_uuid());raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'contact_scope_conflict' then raise;end if;end;
 select verified_party into strict party from bito_portal_private.onboarding_nda_bindings where account_id=a order by approved_revision desc limit 1;
 begin perform bito_portal_private.runtime_contact_control(employee,rel,c,0,true,'Unauthorized');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_contact_control(admin,rel,gen_random_uuid(),0,true,'Wrong scope');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'contact_scope_conflict' then raise;end if;end;
 w:=bito_portal_private.runtime_contact_control(admin,rel,c,0,true,'Synthetic authority withdrawal');
 if w->>'geblokkeerd' is distinct from 'true' or (w->>'opgeschort')::integer<1 then raise exception 'Contact block did not suspend linked accounts';end if;
 if bito_portal_private.runtime_live_access(issuer,sub,email) or not bito_portal_private.contact_is_blocked(rel,c) then raise exception 'Blocked contact has access';end if;
 if (select status from bito_portal_private.accounts where id=a)<>'opgeschort' then raise exception 'Suspension missing';end if;
 w:=bito_portal_private.runtime_contact_control_read(admin,rel,c);
 if w->>'revision' is distinct from '1' or w->>'geblokkeerd' is distinct from 'true' or w->>'goedgekeurd' is distinct from '0' then raise exception 'Contact state after block incorrect';end if;
 if exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_contacts(admin,a,v+1,email)) x where x->>'contactpersoonId'=c::text) then raise exception 'Blocked contact selectable';end if;
 begin
  perform bito_portal_private.assert_legal_source(rel,c,party,email);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_contact_control(admin,rel,c,0,false,'Stale request');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'contact_control_conflict' then raise;end if;end;
 w:=bito_portal_private.runtime_contact_control(admin,rel,c,1,false,'Synthetic authority reviewed');
 if w->>'geblokkeerd' is distinct from 'false' or bito_portal_private.contact_is_blocked(rel,c) then raise exception 'Contact block not lifted';end if;
 if bito_portal_private.runtime_live_access(issuer,sub,email) or (select status from bito_portal_private.accounts where id=a)<>'opgeschort' then raise exception 'Unblock improperly reactivated account';end if;
 w:=bito_portal_private.runtime_contact_control_read(admin,rel,c);
 if w->>'revision' is distinct from '2' or w->>'geblokkeerd' is distinct from 'false' or w->>'goedgekeurd' is distinct from '0' then raise exception 'Contact state after unblock incorrect';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid)','EXECUTE') then raise exception 'Contact read privilege bypass';end if;
 if (select count(*) from bito_portal_private.contact_access_events where relation_id=rel and contact_id=c)<>2 then raise exception 'Missing contact audit history';end if;
 if has_function_privilege('authenticated','bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text)','EXECUTE') or has_table_privilege('portal_ci_contact_control_worker','bito_portal_private.contact_access_events','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('portal_ci_contact_control_executor','bito_portal_private.contact_access_events','UPDATE,DELETE') then raise exception 'Contact access audit role bypass';end if;
end $flow$;
rollback;
select 'PASS: audited contact block, account suspension, restricted matching, no automatic reactivation' as result;
