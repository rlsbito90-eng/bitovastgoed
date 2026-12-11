-- Rehearse minimum source access with RLS enabled, actual enum and bigint.
do $test$
begin
 if (select count(*) from pg_class where oid in ('public.objecten'::regclass,'public.relaties'::regclass,'public.deals'::regclass,'public.biedingen'::regclass,'public.user_roles'::regclass) and relrowsecurity and not relforcerowsecurity)<>5 then raise exception 'Source RLS configuration mismatch';end if;
 if (select count(*) from pg_policies where schemaname='public' and policyname like 'brokerage_review_%_source')<>5 then raise exception 'Source policies missing';end if;
 if (select count(*) from pg_policies where schemaname='public' and policyname like 'review_existing_%_policy')<>4 then raise exception 'Existing policies lost';end if;
 if exists(select 1 from pg_roles r cross join (values('public.objecten'),('public.relaties'),('public.deals'),('public.biedingen'),('public.user_roles')) t(tbl) where r.rolname in ('bito_review_brokerage_reader','bito_review_brokerage_writer','bito_review_brokerage_read_transport','bito_review_brokerage_write_transport') and (has_table_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or (r.rolname like '%transport' and has_any_column_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,REFERENCES')))) then raise exception 'Unexpected broad source rights';end if;
 if exists(select 1 from pg_roles r cross join (values('public.objecten'),('public.relaties'),('public.deals'),('public.biedingen')) t(tbl) where r.rolname in ('bito_review_brokerage_reader','bito_review_brokerage_writer') and has_column_privilege(r.oid,t.tbl,'review_unrelated_private','SELECT')) then raise exception 'Unrelated source column exposed';end if;
 if exists(select 1 from pg_roles r where r.rolname in ('bito_review_brokerage_reader','bito_review_brokerage_writer') and has_column_privilege(r.oid,'public.user_roles','id','SELECT')) then raise exception 'Unneeded role ID exposed';end if;
end $test$;
set local role bito_review_brokerage_reader;
do $test$ begin
 if (select count(user_id) from public.user_roles)<>1 then raise exception 'Nonadmin role visible';end if;
 if (select count(id) from public.objecten)<>2 then raise exception 'Expected source rows missing';end if;
 begin perform review_unrelated_private from public.relaties;raise exception 'Unrelated data visible';exception when insufficient_privilege then null;end;
end $test$;
reset role;
-- Simulate loss of a source role after an earlier successful request.
delete from public.user_roles where user_id='00000000-0000-4000-8000-000000000001';
set local role bito_review_brokerage_read_transport;
do $test$ begin
 begin perform bito_portal_private.review_brokerage_list('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010',null);raise exception 'Revoked admin can read';exception when insufficient_privilege then null;end;
end $test$;
reset role;
set local role bito_review_brokerage_write_transport;
do $test$ begin
 begin perform bito_portal_private.review_brokerage_append('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010',null,'00000000-0000-4000-8000-000000000022','verkoper',0,'{}');raise exception 'Revoked admin can write';exception when insufficient_privilege then null;end;
end $test$;
reset role;
select 'BROKERAGE_PRODUCTION_SHAPED_SOURCE_RLS_PASS' as result;
