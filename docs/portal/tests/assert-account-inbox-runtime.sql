\set ON_ERROR_STOP on
begin;
do $test$
declare admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; a uuid; result jsonb;
begin
 a:=bito_portal_private.runtime_registreer('https://abcdefghijklmnopqrst.supabase.co/auth/v1','synthetic-inbox-sql');
 begin perform bito_portal_private.runtime_inbox_rows(employee,null);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_inbox_contacts(employee,a,0,'synthetic-inbox@example.invalid');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_inbox_transition(employee,a,0,'afwijzen');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 if jsonb_array_length(bito_portal_private.runtime_inbox_contacts(admin,a,0,'synthetic-inbox@example.invalid'))<>1 or jsonb_array_length(bito_portal_private.runtime_inbox_contacts(admin,a,0,'different@example.invalid'))<>0 then raise exception 'Contact scope wrong';end if;
 begin perform bito_portal_private.runtime_inbox_transition(admin,a,0,'goedkeuren');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_review' then raise;end if;end;
 result:=bito_portal_private.runtime_inbox_transition(admin,a,0,'afwijzen');
 if result->>'status' is distinct from 'afgewezen' or result->>'revision' is distinct from '1' then raise exception 'Transition wrong';end if;
 begin perform bito_portal_private.runtime_inbox_transition(admin,a,0,'intrekken');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_inbox_transition(admin,a,1,'herbeoordelen');
 if result->>'status' is distinct from 'in_beoordeling' then raise exception 'Review reopening wrong';end if;
 result:=bito_portal_private.runtime_inbox_transition(admin,a,2,'intrekken');
 if result->>'status' is distinct from 'ingetrokken' then raise exception 'Revocation wrong';end if;
 begin perform bito_portal_private.runtime_inbox_transition(admin,a,3,'herbeoordelen');raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 if has_function_privilege('authenticated','bito_portal_private.runtime_inbox_rows(uuid,uuid)','EXECUTE') or has_table_privilege('portal_ci_inbox_worker','bito_portal_private.accounts','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Inbox boundary exposed';end if;
end $test$;
rollback;
select 'PASS: internal inbox restricted listing, exact email match and non-approval lifecycle commands' as result;
