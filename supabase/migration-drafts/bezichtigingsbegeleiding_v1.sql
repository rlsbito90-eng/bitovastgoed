-- DESIGN DRAFT ONLY. Not an active migration; validate against target DB first.
-- Pipeline is authoritative for primary object and buyer.
begin;
create table public.bezichtigingen (
  id uuid primary key default gen_random_uuid(),
  object_pipeline_id uuid not null references public.object_pipeline(id) on delete restrict,
  gepland_op timestamptz not null,
  status text not null default 'gepland' check (status in ('gepland','in_uitvoering','afgerond','geannuleerd','niet_verschenen')),
  vastgoedtype text not null check (vastgoedtype in ('residentieel','commercieel','transformatie','ontwikkeling','bedrijfspand','zorg','kamerverhuur','portefeuille')),
  doel text,
  checklist_snapshot jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist_snapshot)='array'),
  checklist_antwoorden jsonb not null default '{}'::jsonb check (jsonb_typeof(checklist_antwoorden)='object'),
  observaties text,
  interesse text not null default 'onbekend' check (interesse in ('onbekend','geen','twijfel','serieus','koopvoorstel')),
  prijsverwachting_eur numeric(14,2) check (prijsverwachting_eur>=0),
  bezwaren text,
  aankoopvoorwaarden text,
  contactmoment_id uuid unique references public.contact_moments(id) on delete restrict,
  afgerond_op timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status='afgerond') = (afgerond_op is not null)),
  check (status<>'afgerond' or contactmoment_id is not null)
);
create index bezichtigingen_pipeline_idx on public.bezichtigingen(object_pipeline_id,gepland_op desc);
create index bezichtigingen_planning_idx on public.bezichtigingen(status,gepland_op);
create table public.bezichtiging_aanwezigen (
  bezichtiging_id uuid not null references public.bezichtigingen(id) on delete restrict,
  relatie_id uuid not null references public.relaties(id) on delete restrict,
  primary key (bezichtiging_id,relatie_id)
);
alter table public.bezichtigingen enable row level security;
alter table public.bezichtiging_aanwezigen enable row level security;
revoke all on public.bezichtigingen,public.bezichtiging_aanwezigen from public,anon,authenticated;
grant select,insert,update on public.bezichtigingen to authenticated;
grant select,insert,delete on public.bezichtiging_aanwezigen to authenticated;
create policy bezichtiging_lezen on public.bezichtigingen for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_toevoegen on public.bezichtigingen for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()) and status='gepland' and exists(select 1 from public.object_pipeline p where p.id=object_pipeline_id and p.soft_deleted_at is null));
create policy bezichtiging_bewerken on public.bezichtigingen for update to authenticated using (public.is_intern_gebruiker(auth.uid())) with check (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_lezen on public.bezichtiging_aanwezigen for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_toevoegen on public.bezichtiging_aanwezigen for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_verwijderen on public.bezichtiging_aanwezigen for delete to authenticated using (public.is_intern_gebruiker(auth.uid()));
create trigger bezichtigingen_updated_at before update on public.bezichtigingen for each row execute function public.update_updated_at_column();
-- Release blockers: enforce state transitions and immutable pipeline binding server-side;
-- enforce contactmoment identity/type/pipeline consistency and atomic idempotent finish;
-- restrict historical writes and attendee changes; add contact-person links, grants tests;
-- establish agenda and task source integration. DO NOT apply this draft to production.
commit;
