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
  vervolgactie text,
  vervolgdatum date,
  check ((vervolgactie is null and vervolgdatum is null) or (vervolgactie is not null and length(btrim(vervolgactie)) between 1 and 300 and vervolgdatum is not null)),
  contactmoment_id uuid unique references public.contact_moments(id) on delete restrict,
  afgerond_op timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  revisie bigint not null default 0,
  check ((status='afgerond') = (afgerond_op is not null)),
  check ((status='afgerond') = (contactmoment_id is not null))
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
grant select on public.bezichtigingen to authenticated;
-- The calendar edge uses a service-role read client; do not rely on project default grants.
-- Synthetic plain-Postgres fixture may not define service_role.
do $grant$ begin if exists(select 1 from pg_roles where rolname='service_role') then grant select on public.bezichtigingen to service_role; end if; end $grant$;
grant insert (id,object_pipeline_id,gepland_op,vastgoedtype,doel,checklist_snapshot) on public.bezichtigingen to authenticated;
grant update (gepland_op,status,doel,checklist_antwoorden,observaties,interesse,prijsverwachting_eur,bezwaren,aankoopvoorwaarden,vervolgactie,vervolgdatum) on public.bezichtigingen to authenticated;
grant select,insert,delete on public.bezichtiging_aanwezigen to authenticated;
create policy bezichtiging_lezen on public.bezichtigingen for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_toevoegen on public.bezichtigingen for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()) and status='gepland' and exists(select 1 from public.object_pipeline p where p.id=object_pipeline_id and p.soft_deleted_at is null and p.pipeline_fase not in ('afgevallen','afgerond')));
create policy bezichtiging_bewerken on public.bezichtigingen for update to authenticated using (public.is_intern_gebruiker(auth.uid())) with check (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_lezen on public.bezichtiging_aanwezigen for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_toevoegen on public.bezichtiging_aanwezigen for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_aanwezigen_verwijderen on public.bezichtiging_aanwezigen for delete to authenticated using (public.is_intern_gebruiker(auth.uid()));
-- State and contact creation are enforced inside the same database transaction.
create function public.bezichtiging_bewaak_update() returns trigger
language plpgsql security invoker set search_path = '' as $body$
declare
  p public.object_pipeline%rowtype;
  contact_id uuid;
begin
  if not coalesce(public.is_intern_gebruiker(auth.uid()),false) then
    raise exception 'Geen interne CRM-toegang' using errcode='42501';
  end if;
  if old.status in ('afgerond','geannuleerd','niet_verschenen') then
    raise exception 'Historische bezichtiging is gesloten' using errcode='23514';
  end if;
  if new.id is distinct from old.id or new.object_pipeline_id is distinct from old.object_pipeline_id
     or new.vastgoedtype is distinct from old.vastgoedtype or new.checklist_snapshot is distinct from old.checklist_snapshot
     or new.contactmoment_id is distinct from old.contactmoment_id or new.afgerond_op is distinct from old.afgerond_op then
    raise exception 'Onveranderlijke bezichtigingsgegevens' using errcode='23514';
  end if;
  if new.gepland_op is distinct from old.gepland_op and (old.status <> 'gepland' or new.status <> 'gepland') then
    raise exception 'Herplannen kan alleen bij gepland bezoek' using errcode='23514';
  end if;
  if new.status <> old.status and not (
    (old.status='gepland' and new.status in ('in_uitvoering','afgerond','geannuleerd','niet_verschenen'))
    or (old.status='in_uitvoering' and new.status in ('afgerond','geannuleerd'))
  ) then raise exception 'Ongeldige statusovergang' using errcode='23514'; end if;
  if exists (
    select 1 from jsonb_each(new.checklist_antwoorden) a
    where a.value not in ('"open"'::jsonb,'"besproken"'::jsonb,'"niet_van_toepassing"'::jsonb)
      or not exists(select 1 from jsonb_array_elements(new.checklist_snapshot) i where i->>'key'=a.key)
  ) then raise exception 'Ongeldig checklistantwoord' using errcode='23514'; end if;
  if new.status='afgerond' then
    select * into strict p from public.object_pipeline where id=old.object_pipeline_id for update;
    if new.vervolgdatum is not null then
      if p.soft_deleted_at is not null or p.pipeline_fase::text in ('afgerond','afgevallen','afgehaakt','afgewezen_door_ons','gewonnen') then
        raise exception 'Kandidaat is afgesloten; verwijder de vervolgactie of heropen het traject bewust' using errcode='23514';
      end if;
      -- Preserve any current action. Exact same action/date is reused, not re-triggered.
      if p.volgende_actie_datum is not null or p.volgende_actie is not null or nullif(btrim(p.volgende_actie_omschrijving),'') is not null then
        if p.volgende_actie_datum is distinct from new.vervolgdatum or btrim(coalesce(p.volgende_actie_omschrijving,'')) is distinct from btrim(new.vervolgactie) then
          raise exception 'Er bestaat al een andere vervolgactie. Behoud die of pas deze bewust aan in het kandidaatdossier.' using errcode='23514';
        end if;
      else
        -- Existing CRM trigger sync_pipeline_next_action_task creates the canonical task.
        update public.object_pipeline set volgende_actie='overig',volgende_actie_omschrijving=btrim(new.vervolgactie),volgende_actie_datum=new.vervolgdatum where id=p.id;
      end if;
    end if;
    -- Record actual completion date/time, not the scheduled time. Never mutate pipeline stage or offer.
    insert into public.contact_moments (moment_date,moment_time,type,direction,title,description,outcome,relatie_id,object_id,is_system,system_key,aangemaakt_door)
    values ((now() at time zone 'Europe/Amsterdam')::date,(now() at time zone 'Europe/Amsterdam')::time,
      'bezichtiging','n_v_t','Bezichtiging afgerond',nullif(concat_ws(E'\n\n',nullif(btrim(new.observaties),''),
       case when nullif(btrim(new.bezwaren),'') is not null then 'Bezwaren: '||new.bezwaren end,
       case when nullif(btrim(new.aankoopvoorwaarden),'') is not null then 'Aankoopvoorwaarden: '||new.aankoopvoorwaarden end,
       case when new.prijsverwachting_eur is not null then 'Prijsverwachting (geen bod): EUR '||new.prijsverwachting_eur::text end,
       case when new.vervolgdatum is not null then 'Afgesproken vervolg: '||new.vervolgactie||' ('||new.vervolgdatum::text||')' end),''),
      new.interesse,p.relatie_id,p.object_id,true,'bezichtiging:'||old.id::text,auth.uid())
    returning id into contact_id;
    new.contactmoment_id=contact_id;
    new.afgerond_op=now();
  end if;
  new.revisie=old.revisie+1;
  new.updated_at=clock_timestamp();
  return new;
end $body$;
revoke all on function public.bezichtiging_bewaak_update() from public,anon,authenticated;
create trigger bezichtiging_status_guard before update on public.bezichtigingen for each row execute function public.bezichtiging_bewaak_update();

-- Serialise participant edits against completion.
create function public.bezichtiging_bewaak_aanwezigen() returns trigger
language plpgsql security invoker set search_path = '' as $body$
declare v_status text;
begin
  if not coalesce(public.is_intern_gebruiker(auth.uid()),false) then
    raise exception 'Geen interne CRM-toegang' using errcode='42501';
  end if;
  select status into strict v_status from public.bezichtigingen
    where id=case when tg_op='DELETE' then old.bezichtiging_id else new.bezichtiging_id end for update;
  if v_status not in ('gepland','in_uitvoering') then
    raise exception 'Historische aanwezigheidslijst is gesloten' using errcode='23514';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $body$;
revoke all on function public.bezichtiging_bewaak_aanwezigen() from public,anon,authenticated;
create trigger bezichtiging_aanwezigen_guard before insert or delete on public.bezichtiging_aanwezigen for each row execute function public.bezichtiging_bewaak_aanwezigen();

-- Idempotent completion with a row lock; caller saves draft observations first.
create function public.bezichtiging_afronden(p_id uuid) returns uuid
language plpgsql security invoker set search_path='' as $body$
declare v public.bezichtigingen%rowtype;
begin
  if not coalesce(public.is_intern_gebruiker(auth.uid()),false) then
    raise exception 'Geen interne CRM-toegang' using errcode='42501';
  end if;
  select * into strict v from public.bezichtigingen where id=p_id for update;
  if v.status='afgerond' then return v.contactmoment_id; end if;
  update public.bezichtigingen set status='afgerond' where id=p_id returning contactmoment_id into v.contactmoment_id;
  return v.contactmoment_id;
end $body$;
revoke all on function public.bezichtiging_afronden(uuid) from public,anon,authenticated;
grant execute on function public.bezichtiging_afronden(uuid) to authenticated;
-- Individual contacts have a separate, deduplicated association.
create table public.bezichtiging_contactpersonen (
 bezichtiging_id uuid not null references public.bezichtigingen(id) on delete restrict,
 contactpersoon_id uuid not null references public.relatie_contactpersonen(id) on delete restrict,
 primary key(bezichtiging_id,contactpersoon_id)
);
alter table public.bezichtiging_contactpersonen enable row level security;
revoke all on public.bezichtiging_contactpersonen from public,anon,authenticated;
grant select,insert,delete on public.bezichtiging_contactpersonen to authenticated;
create policy bezichtiging_cp_lezen on public.bezichtiging_contactpersonen for select to authenticated using (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_cp_toevoegen on public.bezichtiging_contactpersonen for insert to authenticated with check (public.is_intern_gebruiker(auth.uid()));
create policy bezichtiging_cp_verwijderen on public.bezichtiging_contactpersonen for delete to authenticated using (public.is_intern_gebruiker(auth.uid()));
create trigger bezichtiging_cp_guard before insert or delete on public.bezichtiging_contactpersonen for each row execute function public.bezichtiging_bewaak_aanwezigen();
-- Preserve the generated contact history even if another internal API caller
-- bypasses the CRM's existing is_system UI guard. Scope only the viewing records.
create function public.bezichtiging_bewaak_contactmoment() returns trigger
language plpgsql security invoker set search_path='' as $body$
begin
  if old.system_key like 'bezichtiging:%' and old.is_system is true then
    raise exception 'Dit systeemcontactmoment hoort bij een afgeronde bezichtiging en kan niet worden gewijzigd of verwijderd.' using errcode='23514';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $body$;
revoke all on function public.bezichtiging_bewaak_contactmoment() from public,anon,authenticated;
create trigger bezichtiging_contactmoment_guard before update or delete on public.contact_moments
for each row execute function public.bezichtiging_bewaak_contactmoment();

-- Still a draft: check live schema parity, contact history editing semantics,
-- contact-person links, agenda and task integration, isolated DB proof.
commit;
