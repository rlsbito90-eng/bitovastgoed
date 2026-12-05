\set ON_ERROR_STOP on
begin;
insert into public.relaties(id,label) values('30000000-0000-4000-8000-000000000171','Mandate seller fixture'),('30000000-0000-4000-8000-000000000172','Unrelated fixture');
insert into public.objecten(id,label,status,portal_ci_beschikbaar,portal_ci_toestemming,verkoper_relatie_id) values('20000000-0000-4000-8000-000000000171','Mandate fixture','beschikbaar',true,'00000000-0000-4000-8000-000000000088','30000000-0000-4000-8000-000000000171');
commit;
