\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
set local role portal_ci_rate_worker;
do $test$
declare k text:=repeat('a',64); n int;
begin
 if bito_portal_private.consume_request_budget('invalid',k) or bito_portal_private.consume_request_budget('seller','raw IP') then raise exception 'Invalid rate key accepted';end if;
 -- All tests execute in a single short transaction. Reject beyond client cap.
 for n in 1..12 loop
  if not bito_portal_private.consume_request_budget('seller',k) then raise exception 'Client budget exhausted too early';end if;
 end loop;
 for n in 1..100 loop
  if bito_portal_private.consume_request_budget('seller',k) then raise exception 'Client cap exceeded';end if;
 end loop;
 if not bito_portal_private.consume_request_budget('portal',k) then raise exception 'Surface isolation failed';end if;
 for n in 1..48 loop
  if not bito_portal_private.consume_request_budget('seller',lpad(to_hex(n),64,'0')) then raise exception 'Aggregate budget exhausted too early';end if;
 end loop;
 if bito_portal_private.consume_request_budget('seller',repeat('b',64)) then raise exception 'Aggregate cap exceeded';end if;
end $test$;
reset role;
do $acl$
begin
 if has_table_privilege('portal_ci_rate_worker','bito_portal_private.request_budgets','SELECT,INSERT,UPDATE,DELETE') or has_function_privilege('authenticated','bito_portal_private.consume_request_budget(text,text)','EXECUTE') then raise exception 'Rate boundary exposed';end if;
end $acl$;
rollback;
select 'PASS: shared rate budget, client and surface cap, malformed input and worker permissions' as result;
