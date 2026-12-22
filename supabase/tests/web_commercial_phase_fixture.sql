-- Disposable CI database only. Minimal schema and exact existing scheduler functions,
-- copied from the verified deployed definitions, not a production data export.
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE FUNCTION public.is_intern_gebruiker(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT p='00000000-0000-0000-0000-000000000001'::uuid$$;
CREATE TYPE public.taak_status AS ENUM ('open','in_uitvoering','afgerond','wacht_op_reactie','geannuleerd');
CREATE TYPE public.object_status AS ENUM ('te_beoordelen','beschikbaar','on_hold','onder_optie','verkocht','ingetrokken','afgevallen');
CREATE TABLE public.pipelines(id uuid PRIMARY KEY, is_active boolean NOT NULL, entity_type text NOT NULL);
CREATE TABLE public.pipeline_stages(id uuid PRIMARY KEY,pipeline_id uuid NOT NULL REFERENCES pipelines(id),is_active boolean NOT NULL,is_won boolean NOT NULL,is_lost boolean NOT NULL);
CREATE TABLE public.objecten(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),pipeline_id uuid REFERENCES pipelines(id),pipeline_stage_id uuid REFERENCES pipeline_stages(id),status public.object_status NOT NULL DEFAULT 'beschikbaar',is_archived boolean NOT NULL DEFAULT false,archived_at timestamptz,soft_deleted_at timestamptz,updated_at timestamptz NOT NULL DEFAULT '2020-01-01',vraagprijs numeric NOT NULL DEFAULT 399000,fee numeric NOT NULL DEFAULT 7980);
CREATE TABLE public.taken(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),titel text NOT NULL,type_taak text NOT NULL DEFAULT 'Follow-up',object_id uuid REFERENCES objecten(id),owner_user_id uuid,aangemaakt_door uuid,source_kind text,source_id uuid,source_slot text,deadline date,deadline_tijd time,reminder_policy text DEFAULT 'none',reminder_offset_minutes integer,status public.taak_status NOT NULL DEFAULT 'open',prioriteit text NOT NULL DEFAULT 'normaal',soft_deleted_at timestamptz,plan_datum date,plan_tijd time,plan_reminder_mode text,reminder_version integer NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX uq_taken_active_source_slot_per_user ON public.taken(owner_user_id,source_kind,source_id,source_slot) WHERE soft_deleted_at IS NULL AND status IN ('open','in_uitvoering','wacht_op_reactie');
CREATE TABLE public.notification_preferences(user_id uuid PRIMARY KEY,timezone text,task_default_reminder_minutes integer);
CREATE TABLE public.notification_events(user_id uuid NOT NULL,event_type text,source_type text,source_id text,occurrence_key text NOT NULL,title text,body text,priority text,href text,scheduled_at timestamptz,metadata jsonb,updated_at timestamptz DEFAULT now(),resolved_at timestamptz,dismissed_at timestamptz,UNIQUE(user_id,occurrence_key));
CREATE SCHEMA bito_bid_deadline_private;
CREATE FUNCTION bito_bid_deadline_private.sync_events(uuid) RETURNS void LANGUAGE plpgsql AS $$BEGIN RETURN; END;$$;
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
GRANT SELECT ON public.pipelines,public.pipeline_stages,public.notification_preferences,public.notification_events TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.objecten,public.taken TO authenticated;
ALTER TABLE public.objecten ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.taken ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_object ON public.objecten TO authenticated USING(public.is_intern_gebruiker(auth.uid())) WITH CHECK(public.is_intern_gebruiker(auth.uid()));
CREATE POLICY internal_task ON public.taken TO authenticated USING(public.is_intern_gebruiker(auth.uid())) WITH CHECK(public.is_intern_gebruiker(auth.uid()));
CREATE OR REPLACE FUNCTION public.sync_task_plan_reminder_event(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.taken%rowtype;
  v_timezone text := 'Europe/Amsterdam';
  v_plan_at timestamptz;
  v_occurrence_key text;
  v_mode text;
  v_offset_minutes integer;
begin
  select * into t
  from public.taken
  where id = p_task_id;

  if not found then
    return;
  end if;
  if t.source_kind = 'bieding' and t.source_slot = 'geldigheid' then
    return;
  end if;

  select coalesce(p.timezone, 'Europe/Amsterdam')
    into v_timezone
    from public.notification_preferences p
   where p.user_id = t.owner_user_id;

  v_timezone := coalesce(v_timezone, 'Europe/Amsterdam');
  v_mode := coalesce(t.plan_reminder_mode, 'at_time');

  if t.owner_user_id is null
     or t.soft_deleted_at is not null
     or t.status in ('afgerond', 'geannuleerd')
     or t.plan_datum is null
     or v_mode = 'none'
     or (v_mode = 'at_time' and t.plan_tijd is null)
     or (v_mode like 'offset_%' and t.plan_tijd is null
         and substring(v_mode from 8)::integer < 1440) then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()),
           updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_plan_reminder'
       and resolved_at is null;
    return;
  end if;

  if v_mode like 'offset_%' then
    v_offset_minutes := substring(v_mode from 8)::integer;
    if v_offset_minutes >= 1440 then
      -- Kalenderdagen, niet UTC-uren, zodat 09:00 lokale tijd bij zomertijd
      -- ook echt 09:00 blijft. Zonder werktijd gebruiken we 09:00.
      v_plan_at := ((t.plan_datum - (v_offset_minutes / 1440)) +
                    coalesce(t.plan_tijd, time '09:00')) at time zone v_timezone;
    else
      -- Minuten/uren tellen vanaf het exact gekozen werkmoment.
      v_plan_at := ((t.plan_datum + t.plan_tijd) at time zone v_timezone)
                   - make_interval(mins => v_offset_minutes);
    end if;
  else
    v_plan_at := case v_mode
      when 'on_day' then (t.plan_datum + time '09:00') at time zone v_timezone
      when 'day_before' then ((t.plan_datum - 1) + time '09:00') at time zone v_timezone
      else (t.plan_datum + t.plan_tijd) at time zone v_timezone
    end;
  end if;

  if v_plan_at <= now() then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()),
           updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_plan_reminder'
       and resolved_at is null;
    return;
  end if;

  v_occurrence_key := 'task_plan_reminder:' || t.id::text || ':v' || t.reminder_version::text;

  update public.notification_events
     set resolved_at = coalesce(resolved_at, now()),
         updated_at = now()
   where source_type = 'taak'
     and source_id = t.id::text
     and event_type = 'task_plan_reminder'
     and occurrence_key <> v_occurrence_key
     and resolved_at is null;

  insert into public.notification_events (
    user_id,
    event_type,
    source_type,
    source_id,
    occurrence_key,
    title,
    body,
    priority,
    href,
    scheduled_at,
    metadata
  ) values (
    t.owner_user_id,
    'task_plan_reminder',
    'taak',
    t.id::text,
    v_occurrence_key,
    'Tijd voor je taak',
    t.titel,
    case when t.prioriteit in ('hoog', 'urgent') then 'hoog' else 'normaal' end,
    '/taken/' || t.id::text,
    v_plan_at,
    jsonb_build_object(
      'kind', 'work_plan',
      'plan_datum', t.plan_datum,
      'plan_tijd', t.plan_tijd,
      'reminder_mode', v_mode,
      'plan_at', v_plan_at,
      'timezone', v_timezone
    )
  )
  on conflict (user_id, occurrence_key) do update
    set title = excluded.title,
        body = excluded.body,
        priority = excluded.priority,
        href = excluded.href,
        scheduled_at = excluded.scheduled_at,
        metadata = excluded.metadata,
        updated_at = now()
  where public.notification_events.resolved_at is null
    and public.notification_events.dismissed_at is null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_task_reminder_event(p_task_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.taken%rowtype;
  v_timezone text := 'Europe/Amsterdam';
  v_default_minutes integer := 60;
  v_offset integer;
  v_deadline_at timestamptz;
  v_scheduled_at timestamptz;
  v_occurrence_key text;
begin
  select * into t from public.taken where id = p_task_id;
  if not found then return; end if;
  if t.source_kind = 'bieding' and t.source_slot = 'geldigheid' then
    perform bito_bid_deadline_private.sync_events(t.id);
    return;
  end if;

  select coalesce(p.timezone, 'Europe/Amsterdam'), p.task_default_reminder_minutes
    into v_timezone, v_default_minutes
    from public.notification_preferences p
   where p.user_id = t.owner_user_id;

  v_timezone := coalesce(v_timezone, 'Europe/Amsterdam');

  if t.reminder_policy = 'custom' then
    v_offset := t.reminder_offset_minutes;
  elsif t.reminder_policy = 'default' then
    v_offset := v_default_minutes;
  else
    v_offset := null;
  end if;

  if t.owner_user_id is null
     or t.soft_deleted_at is not null
     or t.status in ('afgerond', 'geannuleerd')
     or t.deadline is null
     or t.deadline_tijd is null
     or v_offset is null then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()), updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_reminder'
       and resolved_at is null;
    return;
  end if;

  v_deadline_at := (t.deadline + t.deadline_tijd) at time zone v_timezone;

  if v_deadline_at <= now() then
    update public.notification_events
       set resolved_at = coalesce(resolved_at, now()), updated_at = now()
     where source_type = 'taak'
       and source_id = t.id::text
       and event_type = 'task_reminder'
       and resolved_at is null;
    return;
  end if;

  v_scheduled_at := greatest(v_deadline_at - make_interval(mins => v_offset), now());
  v_occurrence_key := 'task_reminder:' || t.id::text || ':v' || t.reminder_version::text;

  update public.notification_events
     set resolved_at = coalesce(resolved_at, now()), updated_at = now()
   where source_type = 'taak'
     and source_id = t.id::text
     and event_type = 'task_reminder'
     and occurrence_key <> v_occurrence_key
     and resolved_at is null;

  insert into public.notification_events (
    user_id, event_type, source_type, source_id, occurrence_key,
    title, body, priority, href, scheduled_at, metadata
  ) values (
    t.owner_user_id,
    'task_reminder',
    'taak',
    t.id::text,
    v_occurrence_key,
    'Taakherinnering',
    t.titel || ' · deadline ' || to_char(v_deadline_at at time zone v_timezone, 'DD-MM-YYYY HH24:MI'),
    case when t.prioriteit in ('hoog', 'urgent') then 'hoog' else 'normaal' end,
    '/taken/' || t.id::text,
    v_scheduled_at,
    jsonb_build_object(
      'deadline', t.deadline,
      'deadline_tijd', t.deadline_tijd,
      'reminder_policy', t.reminder_policy,
      'reminder_offset_minutes', v_offset,
      'deadline_at', v_deadline_at,
      'timezone', v_timezone
    )
  )
  on conflict (user_id, occurrence_key) do update
    set title = excluded.title,
        body = excluded.body,
        priority = excluded.priority,
        href = excluded.href,
        scheduled_at = excluded.scheduled_at,
        metadata = excluded.metadata,
        updated_at = now()
  where public.notification_events.resolved_at is null
    and public.notification_events.dismissed_at is null;
end;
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

CREATE OR REPLACE FUNCTION public.bump_task_reminder_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if old.deadline is distinct from new.deadline
     or old.deadline_tijd is distinct from new.deadline_tijd
     or old.reminder_policy is distinct from new.reminder_policy
     or old.reminder_offset_minutes is distinct from new.reminder_offset_minutes
     or old.prioriteit is distinct from new.prioriteit
     or old.status is distinct from new.status
     or old.soft_deleted_at is distinct from new.soft_deleted_at
     or old.owner_user_id is distinct from new.owner_user_id
     or old.plan_datum is distinct from new.plan_datum
     or old.plan_tijd is distinct from new.plan_tijd
     or old.plan_reminder_mode is distinct from new.plan_reminder_mode then
    new.reminder_version := old.reminder_version + 1;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.initialize_source_task_reminder_policy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.source_kind is not null
     and new.reminder_policy = 'none'
     and new.reminder_offset_minutes is null then
    new.reminder_policy := 'default';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_taak_owner_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.owner_user_id is null and auth.uid() is not null then
    new.owner_user_id := auth.uid();
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trigger_sync_task_reminder_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.sync_task_reminder_event(new.id);
  perform public.sync_task_plan_reminder_event(new.id);
  return new;
end;
$function$;
CREATE TRIGGER update_object_timestamp BEFORE UPDATE ON public.objecten FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER initialize_task_reminder BEFORE INSERT ON public.taken FOR EACH ROW EXECUTE FUNCTION public.initialize_source_task_reminder_policy();
CREATE TRIGGER set_owner BEFORE INSERT ON public.taken FOR EACH ROW EXECUTE FUNCTION public.set_taak_owner_user();
CREATE TRIGGER bump_task_reminder_version BEFORE UPDATE ON public.taken FOR EACH ROW EXECUTE FUNCTION public.bump_task_reminder_version();
CREATE TRIGGER sync_reminder AFTER INSERT OR UPDATE ON public.taken FOR EACH ROW EXECUTE FUNCTION public.trigger_sync_task_reminder_event();
INSERT INTO public.notification_preferences VALUES ('00000000-0000-0000-0000-000000000001','Europe/Amsterdam',60);
INSERT INTO public.pipelines VALUES ('00000000-0000-0000-0000-000000000010',true,'object');
INSERT INTO public.pipeline_stages VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000010',true,false,false);
