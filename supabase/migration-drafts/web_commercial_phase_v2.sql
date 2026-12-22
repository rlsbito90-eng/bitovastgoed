-- Additive web commercial work phase. The existing technical trajectory, availability,
-- acceptance, legal/financial evidence and native RPC are deliberately untouched.
ALTER TABLE public.objecten ADD COLUMN commercial_pipeline_lane text,
 ADD COLUMN commercial_pipeline_changed_at timestamptz,
 ADD CONSTRAINT objecten_commercial_pipeline_lane_check CHECK (commercial_pipeline_lane IS NULL OR commercial_pipeline_lane IN
 ('intake','matching','information','indication_viewing','bidding','intent_dd','agreement','notary'));

CREATE FUNCTION public.bito_web_commercial_phase_move_v1(p_id uuid,p_expected_updated_at timestamptz,p_expected_lane text,p_target_lane text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE o public.objecten%rowtype; v_updated timestamptz;
BEGIN
 IF current_user <> 'authenticated' OR auth.uid() IS NULL OR public.is_intern_gebruiker(auth.uid()) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Not authorized' USING errcode='42501';
 END IF;
 IF p_target_lane IS NULL OR p_target_lane NOT IN ('intake','matching','information','indication_viewing','bidding','intent_dd','agreement','notary') OR p_expected_updated_at IS NULL THEN
  RETURN jsonb_build_object('outcome','unsupported');
 END IF;
 SELECT * INTO o FROM public.objecten WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR o.updated_at IS DISTINCT FROM p_expected_updated_at OR o.commercial_pipeline_lane IS DISTINCT FROM p_expected_lane THEN RETURN jsonb_build_object('outcome','stale'); END IF;
 IF o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie','verkocht')
 OR NOT EXISTS(SELECT 1 FROM public.pipeline_stages s JOIN public.pipelines p ON p.id=s.pipeline_id WHERE s.id=o.pipeline_stage_id AND s.pipeline_id=o.pipeline_id AND s.is_active AND NOT s.is_won AND NOT s.is_lost AND p.is_active AND p.entity_type='object')
 THEN RETURN jsonb_build_object('outcome','unsupported'); END IF;
 IF o.commercial_pipeline_lane=p_target_lane THEN
  RETURN jsonb_build_object('outcome','confirmed','id',o.id,'lane',o.commercial_pipeline_lane,'updated_at',o.updated_at);
 END IF;
 UPDATE public.objecten SET commercial_pipeline_lane=p_target_lane,commercial_pipeline_changed_at=clock_timestamp()
 WHERE id=o.id AND updated_at=o.updated_at RETURNING updated_at INTO v_updated;
 IF NOT FOUND OR v_updated IS NULL OR v_updated<=o.updated_at THEN RAISE EXCEPTION 'Unconfirmed object version' USING errcode='40001'; END IF;
 RETURN jsonb_build_object('outcome','confirmed','id',o.id,'lane',p_target_lane,'updated_at',v_updated);
END;
$$;
REVOKE ALL ON FUNCTION public.bito_web_commercial_phase_move_v1(uuid,timestamptz,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bito_web_commercial_phase_move_v1(uuid,timestamptz,text,text) TO authenticated;

-- Cancellation is performed in the same transaction as the phase/terminal change.
-- Only phase-owned tasks: no genuine viewing, bid deadline, independent task or completed history.
CREATE FUNCTION public.bito_web_commercial_phase_reconcile_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_inactive boolean;
BEGIN
 v_inactive:=NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL
 OR NEW.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie','verkocht')
 OR EXISTS(SELECT 1 FROM public.pipeline_stages s WHERE s.id=NEW.pipeline_stage_id AND (s.is_won OR s.is_lost OR NOT s.is_active));
 IF NEW.commercial_pipeline_lane IS DISTINCT FROM OLD.commercial_pipeline_lane OR (v_inactive AND OLD.commercial_pipeline_lane IS NOT NULL) THEN
  UPDATE public.taken SET status='geannuleerd'
  WHERE object_id=NEW.id AND source_kind='commercial_pipeline_phase' AND source_id=NEW.id
   AND soft_deleted_at IS NULL AND status IN ('open','in_uitvoering','wacht_op_reactie')
   AND (v_inactive OR NEW.commercial_pipeline_lane IS NULL OR split_part(source_slot,':',1)<>NEW.commercial_pipeline_lane);
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bito_web_commercial_phase_reconcile_v1() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER trg_web_commercial_phase_reconcile AFTER UPDATE OF commercial_pipeline_lane,is_archived,archived_at,soft_deleted_at,status,pipeline_stage_id ON public.objecten
FOR EACH ROW EXECUTE FUNCTION public.bito_web_commercial_phase_reconcile_v1();

-- A cancelled old phase task cannot be generically reopened after leaving that phase.
-- NOWAIT avoids opposing lock order (object move takes object lock before touching tasks).
-- Cancelling/completing a task remains allowed; no fact is inferred from task completion.
CREATE FUNCTION public.bito_web_commercial_phase_task_guard_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE o public.objecten%rowtype;
BEGIN
 IF TG_OP='UPDATE' AND OLD.source_kind='commercial_pipeline_phase' AND
  (NEW.source_kind IS DISTINCT FROM OLD.source_kind OR NEW.source_id IS DISTINCT FROM OLD.source_id OR NEW.source_slot IS DISTINCT FROM OLD.source_slot OR NEW.object_id IS DISTINCT FROM OLD.object_id)
 THEN RAISE EXCEPTION 'Phase task identity cannot be changed' USING errcode='23514'; END IF;
 IF NEW.source_kind IS DISTINCT FROM 'commercial_pipeline_phase' OR NEW.soft_deleted_at IS NOT NULL OR NEW.status NOT IN ('open','in_uitvoering','wacht_op_reactie') THEN RETURN NEW; END IF;
 IF NEW.object_id IS NULL OR NEW.source_id IS DISTINCT FROM NEW.object_id OR NEW.source_slot IS NULL OR NEW.source_slot NOT IN
 ('intake:prepare','matching:contact','information:information','indication_viewing:indication','indication_viewing:viewing','bidding:bid','intent_dd:intent','intent_dd:dd','agreement:agreement','notary:delivery','notary:payment')
 THEN RAISE EXCEPTION 'Invalid phase task identity' USING errcode='23514'; END IF;
 SELECT * INTO o FROM public.objecten WHERE id=NEW.object_id FOR SHARE NOWAIT;
 IF NOT FOUND OR o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie','verkocht')
 OR o.commercial_pipeline_lane IS DISTINCT FROM split_part(NEW.source_slot,':',1)
 OR NOT EXISTS(SELECT 1 FROM public.pipeline_stages s WHERE s.id=o.pipeline_stage_id AND s.is_active AND NOT s.is_won AND NOT s.is_lost)
 THEN RAISE EXCEPTION 'Phase task no longer applicable' USING errcode='23514'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bito_web_commercial_phase_task_guard_v1() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER trg_web_commercial_phase_task_guard BEFORE INSERT OR UPDATE ON public.taken
FOR EACH ROW EXECUTE FUNCTION public.bito_web_commercial_phase_task_guard_v1();

CREATE FUNCTION public.bito_web_commercial_phase_plan_v1(p_id uuid,p_expected_updated_at timestamptz,p_lane text,p_action text,p_date date,p_time time)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE o public.objecten%rowtype; v_task uuid; v_title text; v_slot text; v_when timestamptz; v_timezone text;
BEGIN
 IF current_user<>'authenticated' OR auth.uid() IS NULL OR public.is_intern_gebruiker(auth.uid()) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Not authorized' USING errcode='42501'; END IF;
 IF p_expected_updated_at IS NULL OR p_lane IS NULL OR p_action IS NULL OR p_date IS NULL OR p_time IS NULL OR NOT isfinite(p_date) OR p_time>=time '24:00' THEN RETURN jsonb_build_object('outcome','unsupported'); END IF;
 v_slot:=p_lane||':'||p_action;
 v_title:=CASE v_slot
  WHEN 'intake:prepare' THEN 'Voorbereiding opvolgen'
  WHEN 'matching:contact' THEN 'Matching en benadering opvolgen'
  WHEN 'information:information' THEN 'Informatie of NDA opvolgen'
  WHEN 'indication_viewing:indication' THEN 'Indicatie opvolgen'
  WHEN 'indication_viewing:viewing' THEN 'Bezichtiging plannen'
  WHEN 'bidding:bid' THEN 'Bieding of onderhandeling opvolgen'
  WHEN 'intent_dd:intent' THEN 'Intentie opvolgen'
  WHEN 'intent_dd:dd' THEN 'Due diligence opvolgen'
  WHEN 'agreement:agreement' THEN 'Koopovereenkomst opvolgen'
  WHEN 'notary:delivery' THEN 'Controleren of notariële levering is geslaagd'
  WHEN 'notary:payment' THEN 'Controleren of courtage is ontvangen'
  ELSE NULL END;
 IF v_title IS NULL THEN RETURN jsonb_build_object('outcome','unsupported'); END IF;
 -- Use the same timezone as the existing scheduler. Reject nonexistent local DST times.
 SELECT COALESCE(timezone,'Europe/Amsterdam') INTO v_timezone FROM public.notification_preferences WHERE user_id=auth.uid();
 v_timezone:=COALESCE(v_timezone,'Europe/Amsterdam');
 v_when:=(p_date+p_time) AT TIME ZONE v_timezone;
 IF (v_when AT TIME ZONE v_timezone)<>p_date+p_time OR v_when<=clock_timestamp() THEN RETURN jsonb_build_object('outcome','unsupported'); END IF;
 SELECT * INTO o FROM public.objecten WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR o.updated_at IS DISTINCT FROM p_expected_updated_at OR o.commercial_pipeline_lane IS DISTINCT FROM p_lane THEN RETURN jsonb_build_object('outcome','stale'); END IF;
 IF o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie','verkocht')
 OR NOT EXISTS(SELECT 1 FROM public.pipeline_stages s WHERE s.id=o.pipeline_stage_id AND s.is_active AND NOT s.is_won AND NOT s.is_lost) THEN RETURN jsonb_build_object('outcome','unsupported'); END IF;
 -- The actual task scheduler supplies reminder versioning, events, delivery and cancellation.
 -- Replanning an existing live slot updates it; leaving and re-entering creates a new task.
 SELECT id INTO v_task FROM public.taken WHERE source_kind='commercial_pipeline_phase' AND source_id=o.id AND source_slot=v_slot
 AND owner_user_id=auth.uid() AND soft_deleted_at IS NULL AND status IN ('open','in_uitvoering','wacht_op_reactie') FOR UPDATE;
 IF FOUND THEN
  UPDATE public.taken SET deadline=p_date,deadline_tijd=p_time,reminder_policy='default',reminder_offset_minutes=NULL
  WHERE id=v_task;
 ELSE
  INSERT INTO public.taken(titel,type_taak,object_id,owner_user_id,aangemaakt_door,source_kind,source_id,source_slot,deadline,deadline_tijd,reminder_policy,status)
  VALUES(v_title,'Follow-up',o.id,auth.uid(),auth.uid(),'commercial_pipeline_phase',o.id,v_slot,p_date,p_time,'default','open') RETURNING id INTO v_task;
 END IF;
 RETURN jsonb_build_object('outcome','confirmed','task_id',v_task);
END;
$$;
REVOKE ALL ON FUNCTION public.bito_web_commercial_phase_plan_v1(uuid,timestamptz,text,text,date,time) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bito_web_commercial_phase_plan_v1(uuid,timestamptz,text,text,date,time) TO authenticated;

NOTIFY pgrst,'reload schema';
