-- Synthetic contract fixture only; no production rows, credentials or application services.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION public.fixture_id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.is_intern_gebruiker(u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(u=public.fixture_id(1),false) $$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE TYPE public.bieding_richting AS ENUM ('van_koper','van_verkoper','namens_verkoper','intern');
CREATE TYPE public.biedingstatus AS ENUM ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen');
CREATE TYPE public.biedingtype AS ENUM ('indicatief','openingsbod','voorwaardelijk','onvoorwaardelijk','eindbod','tegenvoorstel','verhoogd_bod','schriftelijk','mondeling');
CREATE TYPE public.deal_fase AS ENUM ('lead','introductie','interesse','bezichtiging','bieding','onderhandeling','closing','afgerond','afgevallen');
CREATE TYPE public.object_status AS ENUM ('te_beoordelen','beschikbaar','on_hold','onder_optie','verkocht','ingetrokken','afgevallen');
CREATE TYPE public.pipeline_fase AS ENUM ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest','indicatieve_bieding','onderhandeling','loi_ontvangen','due_diligence','koopovereenkomst_concept','koopovereenkomst_getekend','transport_closing','afgerond','afgevallen');
CREATE TYPE public.taak_status AS ENUM ('open','in_uitvoering','afgerond','wacht_op_reactie','geannuleerd');
CREATE TABLE public.objecten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status object_status DEFAULT 'te_beoordelen'::object_status NOT NULL,
  is_archived boolean DEFAULT false NOT NULL,
  archived_at timestamptz,
  archived_reason text,
  archived_reason_code text,
  soft_deleted_at timestamptz,
  pipeline_id uuid,
  pipeline_stage_id uuid,
  pipeline_stage_locked boolean DEFAULT false NOT NULL,
  pipeline_updated_at timestamptz,
  updated_at timestamptz DEFAULT now() NOT NULL,
  verwachte_fee_bedrag numeric
);
CREATE TABLE public.object_pipeline (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL,
  relatie_id uuid NOT NULL,
  pipeline_fase pipeline_fase DEFAULT 'match_gevonden'::pipeline_fase NOT NULL,
  soft_deleted_at timestamptz,
  teaser_verstuurd boolean DEFAULT false NOT NULL,
  teaser_verstuurd_op date,
  nda_verstuurd boolean DEFAULT false NOT NULL,
  nda_verstuurd_op date,
  nda_getekend boolean DEFAULT false NOT NULL,
  nda_getekend_op date,
  informatie_gedeeld boolean DEFAULT false NOT NULL,
  informatie_gedeeld_op date,
  volgende_actie text,
  volgende_actie_omschrijving text,
  volgende_actie_datum date,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);
CREATE TABLE public.biedingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL,
  relatie_id uuid NOT NULL,
  deal_id uuid,
  object_pipeline_id uuid,
  counter_offer_to_id uuid,
  bedrag bigint,
  currency text DEFAULT 'EUR'::text NOT NULL,
  bieddatum date DEFAULT CURRENT_DATE NOT NULL,
  geldig_tot date,
  geldig_tot_tijd time,
  status biedingstatus DEFAULT 'concept'::biedingstatus NOT NULL,
  offer_type biedingtype DEFAULT 'indicatief'::biedingtype NOT NULL,
  bod_karakter text,
  richting bieding_richting DEFAULT 'van_koper'::bieding_richting NOT NULL,
  voorwaarden text,
  accepted_at timestamptz,
  rejected_at timestamptz,
  withdrawn_at timestamptz,
  expired_at timestamptz,
  rejected_reason text,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);
CREATE TABLE public.deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL,
  relatie_id uuid NOT NULL,
  fase deal_fase DEFAULT 'lead'::deal_fase NOT NULL,
  is_archived boolean DEFAULT false NOT NULL,
  soft_deleted_at timestamptz,
  archived_at timestamptz,
  archived_reason text,
  afwijzingsreden text,
  closed_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  interessegraad smallint DEFAULT 3,
  datum_eerste_contact date DEFAULT CURRENT_DATE NOT NULL,
  indicatief_bod bigint,
  commissie_bedrag bigint
);
CREATE TABLE public.pipeline_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id uuid NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  is_won boolean DEFAULT false NOT NULL,
  is_lost boolean DEFAULT false NOT NULL
);
CREATE TABLE public.taken (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titel text NOT NULL,
  type_taak text,
  owner_user_id uuid,
  object_id uuid,
  relatie_id uuid,
  deal_id uuid,
  deadline date,
  deadline_tijd time,
  source_kind text,
  source_id uuid,
  source_slot text,
  status taak_status DEFAULT 'open'::taak_status NOT NULL,
  prioriteit text DEFAULT 'normaal'::text NOT NULL,
  reminder_policy text DEFAULT 'none'::text NOT NULL,
  plan_reminder_mode text DEFAULT 'at_time'::text NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  soft_deleted_at timestamptz
);
CREATE TABLE public.bieding_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bieding_id uuid NOT NULL,
  object_id uuid NOT NULL,
  relatie_id uuid NOT NULL,
  deal_id uuid,
  operation text NOT NULL,
  changed_fields text[] DEFAULT '{}'::text[] NOT NULL,
  old_snapshot jsonb,
  new_snapshot jsonb,
  actor_id uuid,
  created_at timestamptz DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE public.pipelines(id uuid PRIMARY KEY,entity_type text,is_active boolean,is_default boolean,created_at timestamptz DEFAULT now());
CREATE TABLE public.bezichtigingen(id uuid PRIMARY KEY,object_pipeline_id uuid,status text,afgerond_op timestamptz,contactmoment_id uuid);
CREATE SCHEMA bito_bid_deadline_private;
CREATE FUNCTION bito_bid_deadline_private.owner_for(b public.biedingen) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT auth.uid() $$;
CREATE OR REPLACE FUNCTION bito_bid_deadline_private.is_active(p_status text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(p_status IN ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd'),false);
$function$;
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.log_bieding_audit_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  old_row jsonb := NULL;
  new_row jsonb := NULL;
  fields text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_row := to_jsonb(OLD);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_row := to_jsonb(NEW);
  END IF;

  SELECT coalesce(array_agg(k.key ORDER BY k.key), ARRAY[]::text[])
    INTO fields
  FROM jsonb_object_keys(coalesce(old_row, '{}'::jsonb) || coalesce(new_row, '{}'::jsonb)) AS k(key)
  WHERE (old_row -> k.key) IS DISTINCT FROM (new_row -> k.key)
    AND k.key <> 'updated_at';

  -- Ignore mechanical updated_at-only changes.
  IF TG_OP = 'UPDATE' AND cardinality(fields) = 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.bieding_audit_events (
    bieding_id, object_id, relatie_id, deal_id, operation, changed_fields,
    old_snapshot, new_snapshot, actor_id
  ) VALUES (
    CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
    CASE WHEN TG_OP = 'DELETE' THEN OLD.object_id ELSE NEW.object_id END,
    CASE WHEN TG_OP = 'DELETE' THEN OLD.relatie_id ELSE NEW.relatie_id END,
    CASE WHEN TG_OP = 'DELETE' THEN OLD.deal_id ELSE NEW.deal_id END,
    TG_OP, fields, old_row, new_row, auth.uid()
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION bito_bid_deadline_private.sync_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.taken%ROWTYPE; owner_id uuid; active_now boolean; was_active boolean:=false;
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE public.taken SET status='geannuleerd'
  WHERE source_kind='bieding' AND source_slot='geldigheid' AND source_id=OLD.id AND status NOT IN ('afgerond','geannuleerd');
  RETURN OLD;
 END IF;
 active_now := bito_bid_deadline_private.is_active(NEW.status::text) AND NEW.geldig_tot IS NOT NULL;
 IF TG_OP='UPDATE' THEN
  was_active:=bito_bid_deadline_private.is_active(OLD.status::text) AND OLD.geldig_tot IS NOT NULL;
 END IF;
 SELECT * INTO t FROM public.taken WHERE source_kind='bieding' AND source_slot='geldigheid' AND source_id=NEW.id FOR UPDATE;
 IF FOUND THEN
  UPDATE public.taken SET
   deadline=NEW.geldig_tot,deadline_tijd=NEW.geldig_tot_tijd,
   object_id=NEW.object_id,relatie_id=NEW.relatie_id,deal_id=NEW.deal_id,
   status=CASE
    WHEN NOT active_now AND t.status NOT IN ('afgerond','geannuleerd') THEN 'geannuleerd'::public.taak_status
    WHEN active_now AND NOT was_active AND t.status='geannuleerd' THEN 'open'::public.taak_status
    ELSE t.status END
  WHERE id=t.id;
 ELSIF active_now THEN
  owner_id:=bito_bid_deadline_private.owner_for(NEW);
  IF owner_id IS NULL THEN
   RAISE EXCEPTION 'Biedingsdeadline heeft geen eenduidige interne taakeigenaar: %',NEW.id USING ERRCODE='23514';
  END IF;
  INSERT INTO public.taken(titel,type_taak,owner_user_id,object_id,relatie_id,deal_id,deadline,deadline_tijd,
   source_kind,source_id,source_slot,status,prioriteit,reminder_policy,plan_reminder_mode)
  VALUES('Biedingsdeadline opvolgen','Bieding opvolgen',owner_id,NEW.object_id,NEW.relatie_id,NEW.deal_id,
   NEW.geldig_tot,NEW.geldig_tot_tijd,'bieding',NEW.id,'geldigheid','open','hoog','default','none');
 END IF;
 RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.sync_pipeline_next_action_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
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
    and new.volgende_actie_datum is not null;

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
    if v_task_id is not null then
      update public.taken set status = 'geannuleerd' where id = v_task_id;
    end if;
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
CREATE OR REPLACE FUNCTION public.accept_bieding_en_start_deal(p_bieding_id uuid, p_wijs_andere_af boolean DEFAULT false)
 RETURNS TABLE(deal_id uuid, object_id uuid, relatie_id uuid)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_bieding public.biedingen%rowtype;
  v_deal_id uuid;
  v_pipeline_id uuid;
  v_stage_id uuid;
  v_object_id uuid;
  v_deal_count integer;
begin
  -- Serialize acceptances per object, before locking the individual bid.
  select b.object_id into v_object_id from public.biedingen b where b.id = p_bieding_id;
  if v_object_id is null then raise exception 'Bieding niet gevonden of mist object'; end if;
  perform 1 from public.objecten o where o.id = v_object_id for update;
  if not found then raise exception 'Object niet gevonden'; end if;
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
  if v_bieding.status in ('afgewezen','ingetrokken','verlopen') then
    raise exception 'Dit bod is afgesloten; registreer een nieuw voorstel';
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
CREATE OR REPLACE FUNCTION public.sync_deals_from_object_terminal_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_now timestamptz := now();
  v_winner_deal_id uuid;
  v_active_count integer := 0;
  v_has_transaction_position boolean := false;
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

  select b.deal_id
    into v_winner_deal_id
  from public.biedingen b
  where b.object_id = new.id
    and b.status = 'geaccepteerd'
    and b.deal_id is not null
  order by b.accepted_at desc nulls last, b.updated_at desc, b.created_at desc
  limit 1;

  select coalesce(current_stage.sort_order >= preferred_stage.sort_order, false)
    into v_has_transaction_position
  from public.objecten o
  left join public.pipeline_stages current_stage
    on current_stage.id = o.pipeline_stage_id
  left join lateral (
    select ps.sort_order
    from public.pipeline_stages ps
    where ps.pipeline_id = coalesce(o.pipeline_id, current_stage.pipeline_id)
      and ps.slug = 'preferred_bidder'
      and ps.is_active = true
    order by ps.sort_order asc
    limit 1
  ) preferred_stage on true
  where o.id = new.id;

  if v_winner_deal_id is null and v_has_transaction_position then
    select count(*)::integer
      into v_active_count
    from public.deals d
    where d.object_id = new.id
      and d.soft_deleted_at is null
      and d.is_archived = false;

    if v_active_count = 1 then
      select d.id
        into v_winner_deal_id
      from public.deals d
      where d.object_id = new.id
        and d.soft_deleted_at is null
        and d.is_archived = false
      limit 1;
    end if;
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
CREATE TRIGGER log_biedingen_audit AFTER INSERT OR DELETE OR UPDATE ON public.biedingen FOR EACH ROW EXECUTE FUNCTION log_bieding_audit_event();
CREATE TRIGGER trg_sync_bid_deadline AFTER INSERT OR DELETE OR UPDATE OF geldig_tot, geldig_tot_tijd, status, object_id, relatie_id, deal_id ON public.biedingen FOR EACH ROW EXECUTE FUNCTION bito_bid_deadline_private.sync_bid();
CREATE TRIGGER update_biedingen_updated_at BEFORE UPDATE ON public.biedingen FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_object_pipeline_updated BEFORE UPDATE ON public.object_pipeline FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_sync_pipeline_next_action_task AFTER INSERT OR UPDATE OF volgende_actie, volgende_actie_omschrijving, volgende_actie_datum, pipeline_fase, soft_deleted_at, relatie_id, object_id ON public.object_pipeline FOR EACH ROW EXECUTE FUNCTION sync_pipeline_next_action_task();
CREATE TRIGGER trg_object_terminal_status_sync_deals AFTER UPDATE OF status ON public.objecten FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION sync_deals_from_object_terminal_status();
CREATE TRIGGER trg_objecten_updated BEFORE UPDATE ON public.objecten FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE UNIQUE INDEX object_pipeline_object_id_relatie_id_key ON public.object_pipeline USING btree (object_id, relatie_id);
CREATE UNIQUE INDEX uq_taken_active_source_slot_per_user ON public.taken USING btree (owner_user_id, source_kind, source_id, source_slot) WHERE ((owner_user_id IS NOT NULL) AND (source_kind IS NOT NULL) AND (source_id IS NOT NULL) AND (source_slot IS NOT NULL) AND (soft_deleted_at IS NULL) AND (status = ANY (ARRAY['open'::taak_status, 'in_uitvoering'::taak_status, 'wacht_op_reactie'::taak_status])));
CREATE UNIQUE INDEX uq_taken_bid_deadline_single ON public.taken USING btree (source_id) WHERE ((source_kind = 'bieding'::text) AND (source_slot = 'geldigheid'::text));
CREATE VIEW public.object_fee_reporting WITH (security_invoker=true) AS SELECT id AS object_id,NULL::uuid AS deal_id,'object'::text as fee_source,0::numeric AS pipeline_fee,0::numeric AS realized_fee,NULL::timestamptz AS realized_at,false AS has_transaction_position,verwachte_fee_bedrag AS object_forecast_fee_reference,NULL::bigint AS deal_fee_reference,NULL::boolean AS deal_is_archived FROM public.objecten;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
ALTER TABLE public.objecten ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.objecten TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.object_pipeline ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.object_pipeline TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.biedingen ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.biedingen TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.deals TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.pipeline_stages TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.taken ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.taken TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.bieding_audit_events ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.bieding_audit_events TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.pipelines ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.pipelines TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
ALTER TABLE public.bezichtigingen ENABLE ROW LEVEL SECURITY; CREATE POLICY fixture_internal ON public.bezichtigingen TO authenticated USING (public.is_intern_gebruiker(auth.uid())) WITH CHECK (public.is_intern_gebruiker(auth.uid()));
SELECT set_config('request.jwt.claim.sub',public.fixture_id(1)::text,false);
INSERT INTO public.pipelines(id,entity_type,is_active,is_default) VALUES(fixture_id(9),'object',true,true);
INSERT INTO public.pipeline_stages(id,pipeline_id,name,slug,sort_order,is_active,is_won,is_lost)
SELECT fixture_id(i),fixture_id(9),slug,slug,i,true,slug='afgerond',slug='afgevallen'
FROM (VALUES (10,'lead'),(11,'gekwalificeerd'),(12,'kandidaten_benaderd'),(13,'biedingen_ontvangen'),(14,'onderhandeling'),(15,'preferred_bidder'),(16,'bezichtigingen'),(17,'nda_dataroom'),(18,'afgerond'),(19,'afgevallen')) s(i,slug);
INSERT INTO public.objecten(id,status,pipeline_id,pipeline_stage_id,verwachte_fee_bedrag,is_archived,archived_at,soft_deleted_at)
SELECT fixture_id(i),CASE WHEN i=104 THEN 'on_hold'::object_status ELSE 'beschikbaar'::object_status END,fixture_id(9),fixture_id(CASE WHEN i=105 THEN 19 ELSE 10 END),10000,i=102,CASE WHEN i=102 THEN now() END,CASE WHEN i=103 THEN now() END FROM generate_series(100,107) i;
INSERT INTO public.object_pipeline(id,object_id,relatie_id,volgende_actie,volgende_actie_datum)
VALUES(fixture_id(200),fixture_id(100),fixture_id(500),'bellen',current_date+3),
(fixture_id(201),fixture_id(101),fixture_id(501),'bellen',current_date+3),
(fixture_id(202),fixture_id(106),fixture_id(502),null,null);
-- Pre-existing inconsistency deliberately retained (no retroactive cleanup).
INSERT INTO public.biedingen(id,object_id,relatie_id,bedrag,status,offer_type,bod_karakter,geldig_tot) VALUES
(fixture_id(302),fixture_id(102),fixture_id(502),100000,'ontvangen','schriftelijk','formeel',current_date+5);
