\set ON_ERROR_STOP on
-- Run only against synthetic-crm.sql plus the tested guard and portal schema.
do $$ begin
 if current_database() <> 'portal_ci' then raise exception 'Wrong database'; end if;
end $$;
create schema test_assert;
grant usage on schema test_assert to anon,authenticated;
create function test_assert.check_tables(expect_access boolean) returns void
language plpgsql security invoker set search_path='' as $$
declare n text; seen bigint; changed bigint; denied boolean;
begin
 foreach n in array array['objecten','relaties','relatie_contactpersonen','object_pipeline','object_documenten','object_fotos','referentie_objecten','object_referenties','deal_referenties','acquisitie_checkins','acquisitie_copy_varianten','kadaster_producten','kadaster_budgetten','kadaster_kosten_events','crm_objectregistraties','crm_objectbronkoppelingen','vastgoedrekenen_bronimport_mapping_profielen','vastgoedrekenen_bronimport_runs','vastgoedrekenen_bronpakketten'] loop
  execute format('select count(*) from public.%I',n) into seen;
  if seen <> (case when expect_access then 1 else 0 end) then raise exception 'SELECT failed: %',n; end if;
  execute format('update public.%I set label=label',n);
  get diagnostics changed=row_count;
  if changed <> (case when expect_access then 1 else 0 end) then raise exception 'UPDATE failed: %',n; end if;
  denied:=false;
  begin
   execute format('insert into public.%I(id,label) values ($1,$2)',n) using '00000000-0000-4000-8000-000000000011'::uuid,'synthetic insert';
  exception when insufficient_privilege then denied:=true;
  end;
  if denied=expect_access then raise exception 'INSERT failed: %',n; end if;
  execute format('delete from public.%I where id=$1',n) using '00000000-0000-4000-8000-000000000011'::uuid;
  get diagnostics changed=row_count;
  if changed <> (case when expect_access then 1 else 0 end) then raise exception 'DELETE failed: %',n; end if;
 end loop;
end $$;
revoke all on function test_assert.check_tables(boolean) from public;
grant execute on function test_assert.check_tables(boolean) to anon,authenticated;
begin;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select test_assert.check_tables(false);
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select test_assert.check_tables(false);
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select test_assert.check_tables(true);
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select test_assert.check_tables(true);
rollback;
do $$
declare r text; t text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'bito_portal_private','USAGE') then raise exception 'Unexpected schema privilege: %',r; end if;
  foreach t in array array['accounts','settings','access_events'] loop
   if has_table_privilege(r,'bito_portal_private.'||t,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'Unexpected table privilege: % %',r,t; end if;
  end loop;
 end loop;
 if (select enabled from bito_portal_private.settings where singleton) is distinct from false then raise exception 'Portal not disabled by default'; end if;
end $$;
select 'PASS: 19 tables x 4 actors x 4 operations; private schema and kill switch' as result;
