-- REVIEW ONLY. Reuse taken and existing notification engine, no independent scheduler.
BEGIN;
CREATE TABLE bito_pipeline_v2_private.delivery_plans(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), object_id uuid NOT NULL, deal_id uuid NOT NULL,
 owner_id uuid NOT NULL, request_id uuid NOT NULL, request jsonb NOT NULL,
 phase_rank integer NOT NULL CHECK(phase_rank BETWEEN 6 AND 8),
 delivery_date date NOT NULL, delivery_time time NOT NULL,
 certainty text NOT NULL CHECK(certainty IN ('internal','confirmed')),
 state text NOT NULL DEFAULT 'planned' CHECK(state IN ('planned','superseded','cancelled','review')),
 stop_reason text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), stopped_at timestamptz,
 UNIQUE(owner_id,request_id)
);
CREATE UNIQUE INDEX pipeline_v2_one_delivery_plan ON bito_pipeline_v2_private.delivery_plans(deal_id) WHERE state='planned';
ALTER TABLE bito_pipeline_v2_private.delivery_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bito_pipeline_v2_private.delivery_plans FROM PUBLIC,anon,authenticated;

CREATE FUNCTION bito_pipeline_v2_private.delivery_rank(p_slug text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_slug IN ('preferred_bidder','loi','due_diligence') THEN 6
  WHEN p_slug='koopovereenkomst' THEN 7 WHEN p_slug='closing' THEN 8 ELSE 0 END
$$;

CREATE FUNCTION bito_pipeline_v2_private.stop_delivery_plan(p_id uuid,p_reason text,p_state text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE bito_pipeline_v2_private.delivery_plans SET state=p_state,stop_reason=p_reason,stopped_at=clock_timestamp()
 WHERE id=p_id AND state='planned';
 IF FOUND THEN
  UPDATE public.taken SET status='geannuleerd' WHERE source_kind='pipeline_v2_delivery' AND source_id=p_id
   AND status::text IN ('open','in_uitvoering','wacht_op_reactie') AND soft_deleted_at IS NULL;
 END IF;
END $$;
CREATE FUNCTION bito_pipeline_v2_private.plan_delivery(p_object uuid,p_deal uuid,p_revision bigint,p_previous uuid,
 p_day date,p_time time,p_certainty text,p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); o public.objecten%ROWTYPE; d public.deals%ROWTYPE;
 prior bito_pipeline_v2_private.delivery_plans%ROWTYPE; saved bito_pipeline_v2_private.delivery_plans%ROWTYPE;
 r integer; at_time timestamptz; payload jsonb; slot record;
BEGIN
 IF actor IS NULL OR NOT public.is_intern_gebruiker(actor) THEN RAISE EXCEPTION 'Geen interne CRM-toegang' USING ERRCODE='42501'; END IF;
 -- The closed transaction module already owns legal delivery dates and the financial ledger.
 IF to_regnamespace('bito_transaction_private') IS NOT NULL THEN RAISE EXCEPTION 'Gebruik de canonieke transactieplanning; integratie vereist' USING ERRCODE='23514'; END IF;
 IF p_object IS NULL OR p_deal IS NULL OR p_revision IS NULL OR p_request IS NULL OR p_day IS NULL OR p_time IS NULL OR p_certainty IS NULL OR p_certainty NOT IN ('internal','confirmed') THEN
  RAISE EXCEPTION 'Datum, tijd, zekerheid en dossier vereist' USING ERRCODE='22023'; END IF;
 payload:=jsonb_build_object('object',p_object,'deal',p_deal,'revision',p_revision,'previous',p_previous,'day',p_day,'time',p_time,'certainty',p_certainty);
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text||':delivery:'||p_request::text,0));
 SELECT * INTO saved FROM bito_pipeline_v2_private.delivery_plans WHERE owner_id=actor AND request_id=p_request;
 IF FOUND THEN
  IF saved.request IS DISTINCT FROM payload THEN RAISE EXCEPTION 'Verzoek eerder met andere gegevens gebruikt' USING ERRCODE='22023'; END IF;
  RETURN to_jsonb(saved)-'request';
 END IF;
 SELECT * INTO o FROM public.objecten WHERE id=p_object FOR UPDATE;
 IF NOT FOUND OR o.soft_deleted_at IS NOT NULL OR o.is_archived OR o.archived_at IS NOT NULL OR o.status::text NOT IN ('beschikbaar','onder_optie','te_beoordelen','verkocht') THEN RAISE EXCEPTION 'Object niet actief' USING ERRCODE='23514'; END IF;
 IF o.pipeline_revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Object is tussentijds gewijzigd' USING ERRCODE='40001'; END IF;
 SELECT * INTO d FROM public.deals WHERE id=p_deal AND object_id=o.id FOR UPDATE;
 IF NOT FOUND OR d.is_archived OR d.archived_at IS NOT NULL OR d.soft_deleted_at IS NOT NULL OR d.fase::text NOT IN ('onderhandeling','closing') THEN RAISE EXCEPTION 'Geen actieve gekoppelde transactie' USING ERRCODE='23514'; END IF;
 -- An agreement is not inferred from a legacy phase alone: exact accepted formal buyer/deal is required.
 IF NOT EXISTS(SELECT 1 FROM public.biedingen b WHERE b.deal_id=d.id AND b.object_id=o.id AND b.relatie_id=d.relatie_id AND b.status='geaccepteerd' AND b.richting='van_koper' AND b.bod_karakter='formeel' AND b.offer_type<>'indicatief' AND b.bedrag>0) OR
    (SELECT count(*) FROM public.biedingen b WHERE b.object_id=o.id AND b.status='geaccepteerd')<>1 THEN
   RAISE EXCEPTION 'Geen eenduidig formeel geaccepteerd bod' USING ERRCODE='23514';
 END IF;
 SELECT bito_pipeline_v2_private.delivery_rank(ps.slug) INTO r FROM public.pipeline_stages ps WHERE ps.id=o.pipeline_stage_id AND ps.pipeline_id=o.pipeline_id AND ps.is_active AND NOT ps.is_lost AND NOT ps.is_won;
 IF coalesce(r,0)<6 OR (p_certainty='confirmed' AND r<7) THEN RAISE EXCEPTION 'Plan levering vanaf intentie; bevestigde afspraak vanaf koopovereenkomst' USING ERRCODE='23514'; END IF;
 at_time:=(p_day+p_time) AT TIME ZONE 'Europe/Amsterdam';
 IF at_time<=clock_timestamp() OR ((at_time AT TIME ZONE 'Europe/Amsterdam')<>(p_day+p_time)) THEN RAISE EXCEPTION 'Kies geldige toekomstige leveringsdatum en tijd' USING ERRCODE='22023'; END IF;
 SELECT * INTO prior FROM bito_pipeline_v2_private.delivery_plans WHERE deal_id=d.id AND state='planned' FOR UPDATE;
 IF prior.id IS DISTINCT FROM p_previous THEN RAISE EXCEPTION 'Planning tussentijds gewijzigd' USING ERRCODE='40001'; END IF;
 IF prior.id IS NOT NULL THEN PERFORM bito_pipeline_v2_private.stop_delivery_plan(prior.id,'Nieuwe planning','superseded'); END IF;
 INSERT INTO bito_pipeline_v2_private.delivery_plans(object_id,deal_id,owner_id,request_id,request,phase_rank,delivery_date,delivery_time,certainty)
 VALUES(o.id,d.id,actor,p_request,payload,r,p_day,p_time,p_certainty) RETURNING * INTO saved;
 -- Three unique source slots; all normal priority, exact local time and datum, explicit reminder at time.
 -- Do not backfill already expired preparation windows. The normal notification engine creates push events.
 FOR slot IN SELECT * FROM (VALUES ('check_7d',7,'Levering: openstaande actiepunten controleren'),('check_1d',1,'Levering morgen controleren'),('confirm_delivery',0,'Is de notariële levering geslaagd?')) s(key,days,title) LOOP
  IF ((p_day-slot.days+p_time) AT TIME ZONE 'Europe/Amsterdam')>clock_timestamp() THEN
   INSERT INTO public.taken(titel,type_taak,owner_user_id,object_id,deal_id,relatie_id,deadline,deadline_tijd,source_kind,source_id,source_slot,status,prioriteit,reminder_policy,reminder_offset_minutes,plan_reminder_mode)
   VALUES(slot.title,'Follow-up',actor,o.id,d.id,d.relatie_id,p_day-slot.days,p_time,'pipeline_v2_delivery',saved.id,slot.key,'open','normaal','custom',0,'none');
  END IF;
 END LOOP;
 RETURN to_jsonb(saved)-'request';
END $$;
CREATE FUNCTION bito_pipeline_v2_private.delivery_history(p_deal uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_intern_gebruiker(auth.uid()) THEN RAISE EXCEPTION 'Geen interne CRM-toegang' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.deals WHERE id=p_deal AND soft_deleted_at IS NULL) THEN RAISE EXCEPTION 'Deal niet beschikbaar' USING ERRCODE='P0002'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(p)-'request' ORDER BY created_at DESC,id),'[]'::jsonb) FROM bito_pipeline_v2_private.delivery_plans p WHERE deal_id=p_deal);
END $$;

-- Before any old calculation can send a stale task, keep cancelled plan facts while stopping its source tasks.
CREATE FUNCTION bito_pipeline_v2_private.reconcile_object_plans() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record; rank_now integer; archived boolean;
BEGIN
 archived:=NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL OR NEW.status::text IN ('ingetrokken','afgevallen');
 SELECT bito_pipeline_v2_private.delivery_rank(slug) INTO rank_now FROM public.pipeline_stages WHERE id=NEW.pipeline_stage_id AND pipeline_id=NEW.pipeline_id AND is_active AND NOT is_lost AND NOT is_won;
 FOR p IN SELECT * FROM bito_pipeline_v2_private.delivery_plans WHERE object_id=NEW.id AND state='planned' ORDER BY id FOR UPDATE LOOP
  IF archived OR NEW.status::text='on_hold' OR coalesce(rank_now,0)<p.phase_rank THEN
   PERFORM bito_pipeline_v2_private.stop_delivery_plan(p.id,CASE WHEN archived THEN 'Object afgesloten' WHEN NEW.status::text='on_hold' THEN 'Object on hold' ELSE 'Objectfase teruggezet of verlaten' END,
      CASE WHEN NOT archived AND p.certainty='confirmed' THEN 'review' ELSE 'cancelled' END);
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_reconcile_object_plans AFTER UPDATE OF pipeline_stage_id,status,is_archived,archived_at,soft_deleted_at ON public.objecten
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.reconcile_object_plans();
CREATE FUNCTION bito_pipeline_v2_private.reconcile_deal_plans() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record; stop boolean;
BEGIN
 stop:=NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL OR NEW.fase::text IN ('afgerond','afgevallen','lead','introductie','interesse','bezichtiging','bieding') OR NEW.object_id IS DISTINCT FROM OLD.object_id OR NEW.relatie_id IS DISTINCT FROM OLD.relatie_id OR (OLD.fase::text='closing' AND NEW.fase::text='onderhandeling');
 IF stop THEN
  FOR p IN SELECT id,certainty FROM bito_pipeline_v2_private.delivery_plans WHERE deal_id=NEW.id AND state='planned' ORDER BY id FOR UPDATE LOOP
   PERFORM bito_pipeline_v2_private.stop_delivery_plan(p.id,'Deal afgesloten of commerciële positie vervallen',CASE WHEN NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL OR NEW.fase::text IN ('afgerond','afgevallen') OR p.certainty='internal' THEN 'cancelled' ELSE 'review' END);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_reconcile_deal_plans AFTER UPDATE OF fase,is_archived,archived_at,soft_deleted_at,object_id,relatie_id ON public.deals
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.reconcile_deal_plans();

CREATE FUNCTION bito_pipeline_v2_private.candidate_delivery_rank(p_phase text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_phase IN ('loi_ontvangen','due_diligence') THEN 6 WHEN p_phase IN ('koopovereenkomst_concept','koopovereenkomst_getekend') THEN 7 WHEN p_phase='transport_closing' THEN 8 ELSE 0 END
$$;
CREATE FUNCTION bito_pipeline_v2_private.reconcile_candidate_plans() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record; old_rank integer:=bito_pipeline_v2_private.candidate_delivery_rank(OLD.pipeline_fase::text); new_rank integer:=bito_pipeline_v2_private.candidate_delivery_rank(NEW.pipeline_fase::text);
BEGIN
 IF NEW.soft_deleted_at IS NOT NULL OR NEW.pipeline_fase::text IN ('afgevallen','afgerond') OR NEW.object_id IS DISTINCT FROM OLD.object_id OR NEW.relatie_id IS DISTINCT FROM OLD.relatie_id OR new_rank<old_rank THEN
  FOR p IN SELECT dp.id,dp.certainty FROM bito_pipeline_v2_private.delivery_plans dp JOIN public.deals d ON d.id=dp.deal_id WHERE d.object_id=OLD.object_id AND d.relatie_id=OLD.relatie_id AND dp.state='planned' ORDER BY dp.id FOR UPDATE OF dp LOOP
   PERFORM bito_pipeline_v2_private.stop_delivery_plan(p.id,'Kandidaatfase verlaten',CASE WHEN p.certainty='confirmed' AND NEW.soft_deleted_at IS NULL AND NEW.pipeline_fase::text NOT IN ('afgevallen','afgerond') THEN 'review' ELSE 'cancelled' END);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_reconcile_candidate_plans AFTER UPDATE OF pipeline_fase,soft_deleted_at,object_id,relatie_id ON public.object_pipeline
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.reconcile_candidate_plans();
REVOKE ALL ON FUNCTION bito_pipeline_v2_private.candidate_delivery_rank(text),bito_pipeline_v2_private.reconcile_candidate_plans() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.pipeline_v2_plan_delivery(p_object uuid,p_deal uuid,p_revision bigint,p_previous uuid,p_day date,p_time time,p_certainty text,p_request uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT bito_pipeline_v2_private.plan_delivery(p_object,p_deal,p_revision,p_previous,p_day,p_time,p_certainty,p_request) $$;
CREATE FUNCTION public.pipeline_v2_delivery_history(p_deal uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT bito_pipeline_v2_private.delivery_history(p_deal) $$;
REVOKE ALL ON FUNCTION bito_pipeline_v2_private.delivery_rank(text),bito_pipeline_v2_private.stop_delivery_plan(uuid,text,text),bito_pipeline_v2_private.reconcile_object_plans(),bito_pipeline_v2_private.reconcile_deal_plans(),bito_pipeline_v2_private.plan_delivery(uuid,uuid,bigint,uuid,date,time,text,uuid),bito_pipeline_v2_private.delivery_history(uuid),public.pipeline_v2_plan_delivery(uuid,uuid,bigint,uuid,date,time,text,uuid),public.pipeline_v2_delivery_history(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION bito_pipeline_v2_private.plan_delivery(uuid,uuid,bigint,uuid,date,time,text,uuid),bito_pipeline_v2_private.delivery_history(uuid),public.pipeline_v2_plan_delivery(uuid,uuid,bigint,uuid,date,time,text,uuid),public.pipeline_v2_delivery_history(uuid) TO authenticated;
COMMIT;
