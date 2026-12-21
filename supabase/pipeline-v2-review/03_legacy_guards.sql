-- REVIEW ONLY: narrowly adapt existing production function definitions; no backfill.
BEGIN;
CREATE OR REPLACE FUNCTION public.accept_bieding_en_start_deal(p_bieding_id uuid, p_wijs_andere_af boolean DEFAULT false)
 RETURNS TABLE(deal_id uuid, object_id uuid, relatie_id uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_bieding public.biedingen%rowtype;
  v_deal_id uuid;
  v_pipeline_id uuid;
  v_stage_id uuid;
  v_object_id uuid;
  v_deal_count integer;
  v_object public.objecten%rowtype;
begin
  if auth.uid() is null or not public.is_intern_gebruiker(auth.uid()) then
    raise exception 'Geen interne CRM-toegang' using errcode='42501';
  end if;
  -- Serialize acceptances per object, before locking the individual bid.
  select b.object_id into v_object_id from public.biedingen b where b.id = p_bieding_id;
  if v_object_id is null then raise exception 'Bieding niet gevonden of mist object'; end if;
  select * into v_object from public.objecten o where o.id = v_object_id for update;
  if not found or v_object.soft_deleted_at is not null or v_object.is_archived or v_object.archived_at is not null
    or v_object.status::text not in ('te_beoordelen','beschikbaar','onder_optie') then
    raise exception 'Object niet actief' using errcode='23514';
  end if;
  select *
    into v_bieding
  from public.biedingen
  where id = p_bieding_id
  for update;

  if not found then
    raise exception 'Bieding niet gevonden';
  end if;

  if v_bieding.object_id is null or v_bieding.relatie_id is null then
    raise exception 'Bieding mist object of relatie';
  end if;

  if v_bieding.object_id <> v_object_id then
    raise exception 'Bieding is tussentijds gewijzigd. Laad opnieuw.';
  end if;
  if v_bieding.richting <> 'van_koper' or v_bieding.bedrag is null or v_bieding.bedrag <= 0 then
    raise exception 'Alleen een positief kopersbod kan worden geaccepteerd';
  end if;
  -- A legacy accepted bid is not silently rewritten or replayed into another deal.
  if v_bieding.status = 'geaccepteerd' then
    select d.id into v_deal_id from public.deals d where d.id=v_bieding.deal_id and d.object_id=v_bieding.object_id and d.relatie_id=v_bieding.relatie_id and d.soft_deleted_at is null and not d.is_archived and d.fase not in ('afgerond','afgevallen') for update;
    if v_deal_id is null then raise exception 'Geaccepteerd bod mist een eenduidige actieve deal; herstel via dossier'; end if;
    return query select v_deal_id,v_bieding.object_id,v_bieding.relatie_id;return;
  end if;
  if v_bieding.status::text not in ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd')
   or v_bieding.bod_karakter is distinct from 'formeel' or v_bieding.offer_type::text='indicatief' then
    raise exception 'Alleen een uitgebracht expliciet formeel kopersbod kan worden geaccepteerd' using errcode='23514';
  end if;
  if exists(select 1 from public.biedingen b where b.object_id=v_object_id and b.id<>p_bieding_id and b.status='geaccepteerd') then
    raise exception 'Object heeft al een geaccepteerd bod; gebruik de afzonderlijke herstelactie' using errcode='23514';
  end if;
  if exists(select 1 from public.pipeline_stages ps where ps.id=v_object.pipeline_stage_id and (ps.is_won or ps.is_lost or ps.slug in ('preferred_bidder','loi','due_diligence','koopovereenkomst','closing','afgerond','afgevallen'))) then
    raise exception 'Object heeft al een transactiefase; gebruik het transactiedossier' using errcode='23514';
  end if;

  update public.biedingen
  set status = 'geaccepteerd',
      accepted_at = coalesce(accepted_at, now()),
      updated_at = now()
  where id = p_bieding_id;

  if p_wijs_andere_af then
    update public.biedingen
    set status = 'afgewezen',
        rejected_at = coalesce(rejected_at, now()),
        rejected_reason = coalesce(rejected_reason, 'Niet gekozen — ander bod geaccepteerd'),
        updated_at = now()
    where biedingen.object_id = v_bieding.object_id
      and biedingen.id <> p_bieding_id
      and status in (
        'concept',
        'ontvangen',
        'in_behandeling',
        'tegenvoorstel_gedaan',
        'aangepast_bod_gevraagd'
      );
  end if;

  -- Preserve an explicitly selected valid deal. Never reuse a closed deal.
  if v_bieding.deal_id is not null then
    select d.id into v_deal_id from public.deals d
    where d.id = v_bieding.deal_id and d.object_id = v_bieding.object_id
      and d.relatie_id = v_bieding.relatie_id and d.soft_deleted_at is null
      and d.is_archived = false and d.fase not in ('afgerond','afgevallen')
    for update;
    if v_deal_id is null then
      raise exception 'De gekoppelde deal is niet actief of hoort bij een ander object of koper';
    end if;
  else
    select count(*) into v_deal_count from public.deals d
    where d.object_id = v_bieding.object_id and d.relatie_id = v_bieding.relatie_id
      and d.soft_deleted_at is null and d.is_archived = false and d.fase not in ('afgerond','afgevallen');
    if v_deal_count > 1 then raise exception 'Meerdere actieve deals gevonden; kies de juiste deal'; end if;
    select d.id into v_deal_id from public.deals d
    where d.object_id = v_bieding.object_id and d.relatie_id = v_bieding.relatie_id
      and d.soft_deleted_at is null and d.is_archived = false and d.fase not in ('afgerond','afgevallen')
    limit 1 for update;
  end if;

  if v_deal_id is null then
    insert into public.deals (
      object_id,
      relatie_id,
      fase,
      interessegraad,
      datum_eerste_contact,
      indicatief_bod
    ) values (
      v_bieding.object_id,
      v_bieding.relatie_id,
      'onderhandeling',
      5,
      coalesce(v_bieding.bieddatum, current_date),
      v_bieding.bedrag
    )
    returning id into v_deal_id;
  else
    update public.deals
    set fase = case
          when fase in ('lead', 'introductie', 'interesse', 'bezichtiging', 'bieding')
            then 'onderhandeling'::public.deal_fase
          else fase
        end,
        indicatief_bod = coalesce(v_bieding.bedrag, indicatief_bod),
        updated_at = now()
    where id = v_deal_id;
  end if;

  update public.biedingen
  set deal_id = v_deal_id,
      updated_at = now()
  where id = p_bieding_id;

  select p.id
    into v_pipeline_id
  from public.pipelines p
  where p.entity_type = 'object'
    and p.is_active = true
  order by p.is_default desc, p.created_at asc
  limit 1;

  if v_pipeline_id is not null then
    select ps.id
      into v_stage_id
    from public.pipeline_stages ps
    where ps.pipeline_id = v_pipeline_id
      and ps.slug = 'preferred_bidder'
      and ps.is_active = true
    limit 1;
  end if;

  if v_stage_id is not null then
    update public.objecten
    set pipeline_id = v_pipeline_id,
        pipeline_stage_id = v_stage_id,
        pipeline_updated_at = now(),
        pipeline_stage_locked = false,
        updated_at = now()
    where id = v_bieding.object_id;
  end if;

  return query
  select v_deal_id, v_bieding.object_id, v_bieding.relatie_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.sync_pipeline_next_action_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid;
  v_task_id uuid;
  v_active boolean;
  v_title text;
  v_type text;
begin
  v_active := new.soft_deleted_at is null
    and new.pipeline_fase::text not in ('afgerond', 'afgevallen', 'afgehaakt', 'afgewezen_door_ons', 'gewonnen')
    and new.volgende_actie_datum is not null
    and exists(select 1 from public.objecten o where o.id=new.object_id and o.soft_deleted_at is null and not o.is_archived and o.archived_at is null and o.status::text in ('te_beoordelen','beschikbaar','on_hold','onder_optie'));

  select t.id, t.owner_user_id
    into v_task_id, v_user_id
  from public.taken t
  where t.source_kind = 'object_pipeline'
    and t.source_id = new.id
    and t.source_slot = 'volgende_actie'
    and t.soft_deleted_at is null
    and t.status in ('open', 'in_uitvoering', 'wacht_op_reactie')
  order by t.created_at asc, t.id asc
  limit 1;

  v_user_id := coalesce(v_user_id, auth.uid());

  if not v_active then
    update public.taken set status='geannuleerd' where source_kind='object_pipeline' and source_id=new.id and source_slot='volgende_actie'
      and soft_deleted_at is null and status::text in ('open','in_uitvoering','wacht_op_reactie');
    return new;
  end if;

  -- Restore alone or a later phase-only change must not revive an old cancelled follow-up.
  if v_task_id is null and tg_op='UPDATE' and new.volgende_actie is not distinct from old.volgende_actie
    and new.volgende_actie_omschrijving is not distinct from old.volgende_actie_omschrijving
    and new.volgende_actie_datum is not distinct from old.volgende_actie_datum
    and exists(select 1 from public.taken t where t.source_kind='object_pipeline' and t.source_id=new.id and t.source_slot='volgende_actie' and t.status='geannuleerd') then
    return new;
  end if;

  if v_user_id is null then
    return new;
  end if;

  v_title := coalesce(nullif(btrim(new.volgende_actie_omschrijving), ''), 'Volgende actie kandidaat');

  v_type := case new.volgende_actie::text
    when 'bellen' then 'Bellen'
    when 'mailen' then 'E-mailen'
    when 'whatsapp' then 'WhatsApp'
    when 'nda_opvolgen' then 'NDA opvolgen'
    when 'bieding_opvolgen' then 'Bieding opvolgen'
    when 'bod_opvolgen' then 'Bieding opvolgen'
    when 'bezichtiging_plannen' then 'Bezichtiging plannen'
    when 'bezichtiging_inplannen' then 'Bezichtiging plannen'
    else 'Follow-up'
  end;

  if v_task_id is not null then
    update public.taken
    set owner_user_id = v_user_id,
        titel = v_title,
        type_taak = v_type,
        deadline = new.volgende_actie_datum,
        deadline_tijd = null,
        prioriteit = coalesce(prioriteit, 'normaal'),
        relatie_id = new.relatie_id,
        object_id = new.object_id,
        deal_id = null,
        source_kind = 'object_pipeline',
        source_id = new.id,
        source_slot = 'volgende_actie'
    where id = v_task_id;
    return new;
  end if;

  insert into public.taken (
    owner_user_id, titel, type_taak, deadline, deadline_tijd,
    prioriteit, status, relatie_id, object_id,
    source_kind, source_id, source_slot
  ) values (
    v_user_id, v_title, v_type, new.volgende_actie_datum, null,
    'normaal', 'open', new.relatie_id, new.object_id,
    'object_pipeline', new.id, 'volgende_actie'
  )
  on conflict do nothing;

  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.sync_deals_from_object_terminal_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_now timestamptz := now();
  v_winner_deal_id uuid;
  v_active_count integer := 0;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'ingetrokken' then
    update public.deals
    set fase = 'afgevallen'::public.deal_fase,
        is_archived = true,
        archived_at = coalesce(archived_at, v_now),
        archived_reason = coalesce(archived_reason, 'Object ingetrokken door eigenaar'),
        afwijzingsreden = coalesce(afwijzingsreden, 'Verkoper heeft object ingetrokken'),
        closed_at = null,
        updated_at = v_now
    where object_id = new.id
      and soft_deleted_at is null
      and is_archived = false;
    return new;
  end if;

  if new.status <> 'verkocht' then
    return new;
  end if;

  if new.archived_reason_code = 'sold_external' then
    update public.deals
    set fase = 'afgevallen'::public.deal_fase,
        is_archived = true,
        archived_at = coalesce(archived_at, v_now),
        archived_reason = coalesce(archived_reason, 'Object verkocht aan andere partij'),
        afwijzingsreden = coalesce(afwijzingsreden, 'Object extern / aan andere partij verkocht'),
        closed_at = null,
        updated_at = v_now
    where object_id = new.id
      and soft_deleted_at is null
      and is_archived = false;
    return new;
  end if;

  if new.archived_reason_code is distinct from 'won' then
    return new;
  end if;

  -- Explicit sold/won disposition is necessary, but a legacy phase/rank alone
  -- cannot prove which buyer transacted. A later manual transaction action can
  -- resolve older ambiguous records. Require exactly one formal linked winner.
  select count(distinct d.id)::integer into v_active_count
  from public.biedingen b join public.deals d on d.id=b.deal_id
  where b.object_id=new.id and d.object_id=new.id and d.relatie_id=b.relatie_id
    and d.soft_deleted_at is null and not d.is_archived and d.fase not in ('afgerond','afgevallen')
    and b.status='geaccepteerd' and b.richting='van_koper' and b.bod_karakter='formeel' and b.offer_type<>'indicatief';
  if v_active_count=1 then
    select d.id into v_winner_deal_id from public.biedingen b join public.deals d on d.id=b.deal_id
    where b.object_id=new.id and d.object_id=new.id and d.relatie_id=b.relatie_id
      and d.soft_deleted_at is null and not d.is_archived and d.fase not in ('afgerond','afgevallen')
      and b.status='geaccepteerd' and b.richting='van_koper' and b.bod_karakter='formeel' and b.offer_type<>'indicatief' limit 1;
  end if;

  if v_winner_deal_id is null then
    return new;
  end if;

  update public.deals
  set fase = 'afgerond'::public.deal_fase,
      is_archived = true,
      archived_at = coalesce(archived_at, v_now),
      archived_reason = coalesce(archived_reason, 'Succesvol afgerond'),
      closed_at = coalesce(closed_at, v_now),
      updated_at = v_now
  where id = v_winner_deal_id
    and soft_deleted_at is null;

  update public.deals
  set fase = 'afgevallen'::public.deal_fase,
      is_archived = true,
      archived_at = coalesce(archived_at, v_now),
      archived_reason = coalesce(archived_reason, 'Object verkocht aan andere partij'),
      afwijzingsreden = coalesce(afwijzingsreden, 'Andere koper / transactiepartij gekozen'),
      closed_at = null,
      updated_at = v_now
  where object_id = new.id
    and id <> v_winner_deal_id
    and soft_deleted_at is null
    and is_archived = false;

  return new;
end;
$function$;
-- Preserve existing ten-column financial reporting contract, but transaction position is
-- an explicit active transaction stage, never a lost or archived rank. Realized remains
-- closed deal fee (NOT receipt/payment evidence); no historical data rewritten.
CREATE OR REPLACE VIEW public.object_fee_reporting WITH (security_invoker=true) AS
WITH object_context AS (
 SELECT o.id,o.verwachte_fee_bedrag,o.is_archived,o.archived_at,o.status,
  coalesce(ps.is_active AND NOT ps.is_lost AND ps.slug IN ('preferred_bidder','loi','due_diligence','koopovereenkomst','closing','afgerond')
    AND ps.pipeline_id=o.pipeline_id AND NOT o.is_archived AND o.archived_at IS NULL
    AND o.status::text NOT IN ('ingetrokken','afgevallen'),false) AS has_transaction_position,
  coalesce(NOT ps.is_lost AND ps.slug<>'afgevallen',true) AND o.status::text NOT IN ('ingetrokken','afgevallen') AS not_lost
 FROM public.objecten o LEFT JOIN public.pipeline_stages ps ON ps.id=o.pipeline_stage_id
 WHERE o.soft_deleted_at IS NULL
), active_deals AS (
 SELECT d.* FROM public.deals d WHERE d.soft_deleted_at IS NULL AND NOT d.is_archived AND d.fase NOT IN ('afgerond','afgevallen')
), active_counts AS (
 SELECT object_id,count(*) AS n FROM active_deals GROUP BY object_id
), accepted_deals AS (
 SELECT DISTINCT b.object_id,d.id AS deal_id,d.commissie_bedrag
 FROM public.biedingen b JOIN active_deals d ON d.id=b.deal_id AND d.object_id=b.object_id AND d.relatie_id=b.relatie_id
 WHERE b.status='geaccepteerd' AND b.richting='van_koper' AND b.bod_karakter='formeel' AND b.offer_type<>'indicatief'
), accepted_unique AS (
 SELECT object_id FROM accepted_deals GROUP BY object_id HAVING count(*)=1
), context AS (
 SELECT o.*,cw.id AS realized_deal_id,cw.commissie_bedrag AS realized_deal_fee,cw.closed_at AS realized_at_value,
  coalesce(aad.deal_id,sad.id) AS concrete_deal_id,coalesce(aad.commissie_bedrag,sad.commissie_bedrag) AS concrete_deal_fee
 FROM object_context o
 LEFT JOIN accepted_unique au ON au.object_id=o.id AND o.has_transaction_position
 LEFT JOIN accepted_deals aad ON aad.object_id=au.object_id
 LEFT JOIN active_counts ac ON ac.object_id=o.id AND ac.n=1 AND o.has_transaction_position
 LEFT JOIN active_deals sad ON sad.object_id=ac.object_id AND NOT EXISTS(SELECT 1 FROM accepted_deals a WHERE a.object_id=o.id)
 LEFT JOIN LATERAL (
   SELECT d.id,d.commissie_bedrag,d.closed_at FROM public.deals d
   WHERE d.object_id=o.id AND d.soft_deleted_at IS NULL AND d.closed_at IS NOT NULL AND d.fase='afgerond'
   ORDER BY d.closed_at DESC,d.updated_at DESC,d.created_at DESC,d.id LIMIT 1
 ) cw ON true
)
SELECT id AS object_id,coalesce(realized_deal_id,concrete_deal_id) AS deal_id,
 CASE WHEN realized_deal_id IS NOT NULL OR (has_transaction_position AND concrete_deal_id IS NOT NULL) THEN 'deal'::text ELSE 'object'::text END AS fee_source,
 CASE WHEN realized_deal_id IS NOT NULL THEN 0::numeric WHEN is_archived OR archived_at IS NOT NULL OR NOT not_lost THEN 0::numeric
 WHEN has_transaction_position AND concrete_deal_id IS NOT NULL THEN coalesce(concrete_deal_fee,0::bigint)::numeric ELSE coalesce(verwachte_fee_bedrag,0::numeric) END AS pipeline_fee,
 CASE WHEN realized_deal_id IS NOT NULL THEN coalesce(realized_deal_fee,0::bigint)::numeric ELSE 0::numeric END AS realized_fee,
 realized_at_value AS realized_at,has_transaction_position,verwachte_fee_bedrag AS object_forecast_fee_reference,
 CASE WHEN realized_deal_id IS NOT NULL THEN realized_deal_fee ELSE concrete_deal_fee END AS deal_fee_reference,
 CASE WHEN realized_deal_id IS NOT NULL THEN true WHEN concrete_deal_id IS NOT NULL THEN false ELSE NULL::boolean END AS deal_is_archived
FROM context;
COMMIT;
