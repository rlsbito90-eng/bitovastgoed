-- STAGING ONLY. Review against the confirmed deployment/database before use.
-- This is not a migration. Default outcome is ROLLBACK.
-- Defense in depth: restrictive policies AND existing permissive policies.
-- Never grant access or change existing business permissions in this script.
begin;

-- Explicit, reviewed internal-only scope. Extend only after verifying all consumers.
create temporary table crm_guard_scope(name text primary key) on commit drop;
insert into crm_guard_scope values
 ('objecten'), ('relaties'), ('relatie_contactpersonen'),
 ('object_pipeline'), ('object_documenten'), ('object_fotos'),
 ('referentie_objecten'), ('object_referenties'), ('deal_referenties'),
 ('acquisitie_checkins'), ('acquisitie_copy_varianten'),
 ('kadaster_producten'), ('kadaster_budgetten'), ('kadaster_kosten_events'),
 ('crm_objectregistraties'), ('crm_objectbronkoppelingen'),
 ('vastgoedrekenen_bronimport_mapping_profielen'),
 ('vastgoedrekenen_bronimport_runs'), ('vastgoedrekenen_bronpakketten');

do $$
declare item record;
begin
  if to_regprocedure('public.is_intern_gebruiker(uuid)') is null then
    raise exception 'Internal role predicate missing';
  end if;
  if not exists (select 1 from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'admin') then
    raise exception 'No existing internal administrator; abort before hardening';
  end if;
  for item in select name from crm_guard_scope order by name loop
    if not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname='public' and c.relname=item.name
        and c.relkind in ('r','p') and c.relrowsecurity
    ) then
      raise exception 'Scope mismatch or RLS missing: %', item.name;
    end if;
    execute format('drop policy if exists bito_crm_internal_guard on public.%I',item.name);
    execute format('create policy bito_crm_internal_guard on public.%I as restrictive for all to authenticated using ((select public.is_intern_gebruiker(auth.uid()))) with check ((select public.is_intern_gebruiker(auth.uid())))',item.name);
    execute format('drop policy if exists bito_crm_anonymous_guard on public.%I',item.name);
    execute format('create policy bito_crm_anonymous_guard on public.%I as restrictive for all to anon using (false) with check (false)',item.name);
  end loop;
end $$;

-- Assert catalog invariants without exposing rows or personal data.
do $$
begin
  if exists (
    select 1 from crm_guard_scope s
    where not exists (
      select 1 from pg_policies p where p.schemaname='public' and p.tablename=s.name
        and p.policyname='bito_crm_internal_guard' and p.permissive='RESTRICTIVE'
        and p.cmd='ALL' and p.roles=array['authenticated'::name]
        and p.qual like '%is_intern_gebruiker%' and p.with_check like '%is_intern_gebruiker%'
    ) or not exists (
      select 1 from pg_policies p where p.schemaname='public' and p.tablename=s.name
        and p.policyname='bito_crm_anonymous_guard' and p.permissive='RESTRICTIVE'
        and p.cmd='ALL' and p.roles=array['anon'::name]
        and p.qual='false' and p.with_check='false'
    )
  ) then raise exception 'Guard invariant failed'; end if;
end $$;

-- No commit in this artifact. Before migration generation, run synthetic actor
-- read/write tests for all scoped tables and smoke-test all internal workflows.
-- Review remaining tables, RPCs, views, edge functions, storage and Realtime
-- independently. Restrictive RLS does not constrain bypass-RLS service actors.
rollback;
