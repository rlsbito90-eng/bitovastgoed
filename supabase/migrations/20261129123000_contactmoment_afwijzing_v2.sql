-- Matching 3.0 — structured feedback on offers, on the EXISTING contact
-- timeline record. No parallel match/pipeline table is introduced.
-- Inherits contact_moments RLS (including internal user authorization).
alter table public.contact_moments
  add column if not exists aanbieding_reactie jsonb;

alter table public.contact_moments drop constraint if exists contact_moments_aanbieding_reactie_shape_check;

do $$
begin
  if not exists (select 1 from pg_constraint
      where conrelid='public.contact_moments'::regclass
        and conname='contact_moments_aanbieding_reactie_shape_check') then
    alter table public.contact_moments
      add constraint contact_moments_aanbieding_reactie_shape_check
      check (
        aanbieding_reactie is null or (
          jsonb_typeof(aanbieding_reactie)='object'
          and aanbieding_reactie->>'versie'='1'
          and aanbieding_reactie->>'status' in (
            'interesse','informatie_gevraagd','afgewezen','geen_reactie'
          )
          and aanbieding_reactie->>'duiding' in ('koper','object','beide','onbekend')
          and jsonb_typeof(aanbieding_reactie->'redenen')='array'
          and jsonb_array_length(aanbieding_reactie->'redenen') <= 5
          -- Alleen erkende codes, zodat dashboards één stabiele taxonomie gebruiken.
          and (aanbieding_reactie->'redenen') <@
            '["prijs","rendement","locatie","vastgoedtype","oppervlakte",
               "verhuur","onderhoud","financiering","vergunningen","risico",
               "timing","documentatie","voorwaarden","anders","niet_opgegeven"]'::jsonb
          -- Een afwijzing moet altijd een categorie hebben voor latere analyse.
          and (aanbieding_reactie->>'status'<>'afgewezen'
            or jsonb_array_length(aanbieding_reactie->'redenen')>0)
          and (not coalesce(aanbieding_reactie->'redenen' ? 'niet_opgegeven',false)
            or (aanbieding_reactie->>'status'='afgewezen' and jsonb_array_length(aanbieding_reactie->'redenen')=1))
          -- 'Anders' mag niet in een vrije, ongestructureerde categorie verdwijnen.
          -- Een toelichting is verplicht, maar telt nooit als automatisch
          -- nieuwe categorie in dashboards.
          and (not coalesce(aanbieding_reactie->'redenen' ? 'anders',false)
            or (
              jsonb_typeof(aanbieding_reactie->'andereReden')='string'
              and length(btrim(aanbieding_reactie->>'andereReden')) between 1 and 500
            ))
          and (aanbieding_reactie->>'status'<>'geen_reactie'
            or (
              jsonb_array_length(aanbieding_reactie->'redenen')=0
              and aanbieding_reactie->>'duiding'='onbekend'
            ))
          and (aanbieding_reactie->>'kanaal') in (
            'email','whatsapp','telefoon','linkedin','persoonlijk','anders'
          )
        )
      );
  end if;
end $$;

comment on column public.contact_moments.aanbieding_reactie is
  'Gestructureerde, handmatig vastgelegde koperfeedback op een aanbieding; versie 1. Geen automatisch profielwijzigingsbesluit.';


-- Both actions use the existing contact timeline, candidate and task trigger.
-- Lock object first, matching the lock order of accept_bieding_en_start_deal.
create or replace function public.crm_kandidaat_afwijzing_actie(
  p_request_id uuid, p_object_id uuid, p_relatie_id uuid, p_action text,
  p_datum date, p_details jsonb, p_description text, p_reason text
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  o public.objecten%rowtype;
  k public.object_pipeline%rowtype;
  cm public.contact_moments%rowtype;
  huidige public.pipeline_stages%rowtype;
  grens integer;
  doel uuid;
  slugs text[];
  allowed constant text[] := array['in_verkoop','kandidaten_benaderd','nda_dataroom','bezichtigingen','biedingen_ontvangen','onderhandeling'];
  v_type public.contact_moment_type;
  historisch boolean;
  v_result text;
begin
  if auth.uid() is null or not coalesce(public.is_intern_gebruiker(auth.uid()),false) then
    raise exception 'Geen toegang' using errcode='42501';
  end if;
  if p_request_id is null or p_action is null or p_action not in ('afwijzen','heractiveren') then
    raise exception 'Ongeldige registratie';
  end if;
  select * into o from public.objecten where id=p_object_id and soft_deleted_at is null for update;
  if not found then raise exception 'Object niet gevonden'; end if;
  perform 1 from public.relaties where id=p_relatie_id and soft_deleted_at is null;
  if not found then raise exception 'Relatie niet gevonden'; end if;

  -- Retry after a lost network response is not a second contact event.
  select * into cm from public.contact_moments where id=p_request_id;
  if found then
    if cm.object_id is distinct from p_object_id or cm.relatie_id is distinct from p_relatie_id
       or cm.aangemaakt_door is distinct from auth.uid()
       or cm.aanbieding_reactie is distinct from p_details
       or cm.description is distinct from p_description
       or cm.moment_date is distinct from p_datum
       or cm.outcome is null
       or (p_action='afwijzen' and cm.outcome not in ('afwijzing_actueel','afwijzing_historisch'))
       or (p_action='heractiveren' and cm.outcome<>'heractivatie') then
      raise exception 'Registratie-ID is al gebruikt met andere gegevens';
    end if;
    return cm.outcome;
  end if;

  if p_datum is null or p_datum>(now() at time zone 'Europe/Amsterdam')::date then
    raise exception 'Ongeldige datum';
  end if;
  select * into k from public.object_pipeline where object_id=p_object_id and relatie_id=p_relatie_id for update;
  if k.id is not null and k.soft_deleted_at is not null then
    raise exception 'Kandidaat is verwijderd. Herstel de koppeling eerst.';
  end if;

  if p_action='afwijzen' then
    if p_details is null or jsonb_typeof(p_details) is distinct from 'object'
       or p_details->>'versie' is distinct from '1'
       or p_details->>'status' is distinct from 'afgewezen'
       or not coalesce(p_details->>'duiding' in ('koper','object','beide','onbekend'),false)
       or jsonb_typeof(p_details->'redenen') is distinct from 'array'
       or not coalesce(p_details->>'kanaal' in ('email','whatsapp','telefoon','linkedin','persoonlijk','anders'),false)
       or nullif(btrim(p_reason),'') is null
       or nullif(btrim(p_description),'') is null then
      raise exception 'Ongeldige afwijzingsgegevens';
    end if;
    if jsonb_array_length(p_details->'redenen') not between 1 and 5
       or (select count(distinct x) from jsonb_array_elements_text(p_details->'redenen') x)
          <> jsonb_array_length(p_details->'redenen') then
      raise exception 'Kies één tot vijf verschillende redenen';
    end if;
    if not ((p_details->'redenen') <@ '["prijs","rendement","locatie","vastgoedtype","oppervlakte","verhuur","onderhoud","financiering","vergunningen","risico","timing","documentatie","voorwaarden","anders","niet_opgegeven"]'::jsonb)
       or ((p_details->'redenen') ? 'niet_opgegeven' and jsonb_array_length(p_details->'redenen')<>1)
       or ((p_details->'redenen') ? 'anders' and (jsonb_typeof(p_details->'andereReden') is distinct from 'string' or coalesce(length(btrim(p_details->>'andereReden')),0) not between 1 and 500)) then
      raise exception 'Ongeldige reden of toelichting';
    end if;
    historisch := (k.laatste_contactdatum is not null and p_datum<k.laatste_contactdatum)
      or exists(select 1 from public.contact_moments c where c.object_id=p_object_id and c.relatie_id=p_relatie_id
        and c.outcome='heractivatie' and c.moment_date>p_datum);
    if not historisch then
      if k.pipeline_fase::text in ('koopovereenkomst_getekend','transport_closing','afgerond')
         or exists(select 1 from public.biedingen b where b.object_id=p_object_id
           and b.relatie_id=p_relatie_id and b.status='geaccepteerd') then
        raise exception 'Behandel deze afwijzing eerst in het transactiedossier';
      end if;
      -- A concrete active deal in the exclusive phase is also protected.
      if exists(select 1 from public.deals d join public.pipeline_stages s on s.id=o.pipeline_stage_id
        join public.pipeline_stages t on t.pipeline_id=s.pipeline_id and t.slug='preferred_bidder' and t.is_active
        where d.object_id=p_object_id and d.relatie_id=p_relatie_id and d.soft_deleted_at is null
          and not d.is_archived and d.fase::text not in ('afgevallen','afgerond')
          and s.sort_order>=t.sort_order) then
        raise exception 'Behandel deze exclusieve koperpositie eerst in het transactiedossier';
      end if;
      if k.id is null then
        insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau,laatste_contactdatum,reden_afgevallen,aangemaakt_door)
          values(p_object_id,p_relatie_id,'afgevallen','koud',p_datum,p_reason,auth.uid())
          returning * into k;
      else
        update public.object_pipeline set pipeline_fase='afgevallen',interesse_niveau='koud',
          laatste_contactdatum=p_datum,reden_afgevallen=p_reason,
          volgende_actie=null,volgende_actie_datum=null,volgende_actie_omschrijving=null
          where id=k.id;
      end if;
      -- Existing task trigger cancels the candidate's exact canonical task
      -- inside this transaction. Never modify manually created tasks.
      if o.status='beschikbaar' and not o.is_archived and not o.pipeline_stage_locked
         and not exists(select 1 from public.biedingen b where b.object_id=p_object_id and b.status='geaccepteerd') then
        select * into huidige from public.pipeline_stages where id=o.pipeline_stage_id and is_active;
        select sort_order into grens from public.pipeline_stages where pipeline_id=huidige.pipeline_id and slug='preferred_bidder' and is_active;
        if huidige.slug=any(allowed) and grens is not null and huidige.sort_order<grens
           and not huidige.is_won and not huidige.is_lost then
          select coalesce(array_agg(distinct case c.pipeline_fase::text
            when 'match_gevonden' then 'in_verkoop'
            when 'teaser_verstuurd' then 'kandidaten_benaderd'
            when 'interesse_ontvangen' then 'kandidaten_benaderd'
            when 'nda_verstuurd' then 'nda_dataroom'
            when 'nda_getekend' then 'nda_dataroom'
            when 'informatie_gedeeld' then 'nda_dataroom'
            when 'bezichtiging_gepland' then 'bezichtigingen'
            when 'bezichtiging_geweest' then 'bezichtigingen'
            when 'indicatieve_bieding' then 'biedingen_ontvangen'
            when 'onderhandeling' then 'onderhandeling'
            else 'onbekend' end),array['in_verkoop']) into slugs
          from public.object_pipeline c where c.object_id=p_object_id and c.soft_deleted_at is null
            and c.pipeline_fase::text not in ('afgevallen','afgerond');
          if slugs <@ allowed and not exists(
            select 1 from unnest(slugs) x where not exists(
              select 1 from public.pipeline_stages s where s.pipeline_id=huidige.pipeline_id
                and s.slug=x and s.is_active and not s.is_won and not s.is_lost and s.sort_order<grens)
          ) then
            select s.id into doel from public.pipeline_stages s where s.pipeline_id=huidige.pipeline_id
              and s.slug=any(slugs) and s.is_active order by s.sort_order desc limit 1;
            if exists(select 1 from public.pipeline_stages where id=doel and sort_order<huidige.sort_order) then
              update public.objecten set pipeline_stage_id=doel,pipeline_updated_at=now() where id=p_object_id;
            end if;
          end if;
        end if;
      end if;
    end if;
    v_type := (case p_details->>'kanaal' when 'persoonlijk' then 'afspraak' when 'anders' then 'notitie' else p_details->>'kanaal' end)::public.contact_moment_type;
    v_result := case when historisch then 'afwijzing_historisch' else 'afwijzing_actueel' end;
    insert into public.contact_moments(id,object_id,relatie_id,type,direction,title,description,outcome,moment_date,aanbieding_reactie,follow_up_required,is_system,aangemaakt_door)
      values(p_request_id,p_object_id,p_relatie_id,v_type,'inkomend','Aanbiedingsreactie: Afgewezen — '||o.objectnaam,p_description,v_result,p_datum,p_details,false,false,auth.uid());
  else
    if p_details is not null or nullif(btrim(p_description),'') is null then raise exception 'Geef een reden voor heractivatie'; end if;
    if k.id is null or k.pipeline_fase::text<>'afgevallen' or o.status<>'beschikbaar' or o.is_archived then
      raise exception 'Alleen een afgevallen kandidaat bij een beschikbaar object kan worden geactiveerd';
    end if;
    if exists(select 1 from public.biedingen b where b.object_id=p_object_id and b.relatie_id=p_relatie_id and b.status='geaccepteerd') then
      raise exception 'Er bestaat al een geaccepteerd bod';
    end if;
    update public.object_pipeline set pipeline_fase='match_gevonden',interesse_niveau='lauw',
      volgende_actie=null,volgende_actie_datum=null,volgende_actie_omschrijving=null
      where id=k.id;
    v_result:='heractivatie';
    insert into public.contact_moments(id,object_id,relatie_id,type,direction,title,description,outcome,moment_date,follow_up_required,is_system,aangemaakt_door)
      values(p_request_id,p_object_id,p_relatie_id,'status_gewijzigd','intern','Kandidaat opnieuw geactiveerd',p_description,v_result,p_datum,false,false,auth.uid());
  end if;
  return v_result;
end;
$$;
revoke all on function public.crm_kandidaat_afwijzing_actie(uuid,uuid,uuid,text,date,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.crm_kandidaat_afwijzing_actie(uuid,uuid,uuid,text,date,jsonb,text,text) to authenticated;
