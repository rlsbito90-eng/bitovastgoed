-- REVIEW ONLY. Integrate with the existing central task notification engine.
BEGIN;
CREATE TABLE bito_pipeline_v2_private.suppressed_tasks(
 task_id uuid PRIMARY KEY, reason text NOT NULL, suppressed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE bito_pipeline_v2_private.suppressed_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bito_pipeline_v2_private.suppressed_tasks FROM PUBLIC,anon,authenticated;

CREATE FUNCTION bito_pipeline_v2_private.task_parent_closed(t public.taken) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=t.object_id AND (o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text IN ('ingetrokken','afgevallen')))
 OR EXISTS(SELECT 1 FROM public.deals d LEFT JOIN public.objecten o ON o.id=d.object_id WHERE d.id=t.deal_id AND (d.is_archived OR d.archived_at IS NOT NULL OR d.soft_deleted_at IS NOT NULL OR d.fase::text='afgevallen' OR o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text IN ('ingetrokken','afgevallen')))
$$;
CREATE FUNCTION bito_pipeline_v2_private.resolve_task_notifications(p_task uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.notification_events SET resolved_at=coalesce(resolved_at,clock_timestamp()),updated_at=clock_timestamp()
 WHERE source_type='taak' AND source_id=p_task::text AND resolved_at IS NULL;
 UPDATE public.notification_deliveries d SET failed_at=clock_timestamp(),failure_code=p_reason,updated_at=clock_timestamp()
 FROM public.notification_events e WHERE d.notification_event_id=e.id AND e.source_type='taak' AND e.source_id=p_task::text AND d.sent_at IS NULL AND d.failed_at IS NULL;
END $$;
CREATE FUNCTION bito_pipeline_v2_private.suppress_task(p_task uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO bito_pipeline_v2_private.suppressed_tasks(task_id,reason) VALUES(p_task,p_reason) ON CONFLICT(task_id) DO NOTHING;
 PERFORM bito_pipeline_v2_private.resolve_task_notifications(p_task,'pipeline_v2_suppressed');
END $$;

-- Existing draft or manual tasks are not deleted. Explicit rescheduling after reactivation
-- is the only way to clear suppression; phase-only updates and restore never revive old alerts.
CREATE FUNCTION bito_pipeline_v2_private.task_notification_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' THEN PERFORM bito_pipeline_v2_private.resolve_task_notifications(OLD.id,'task_deleted'); RETURN OLD; END IF;
 IF bito_pipeline_v2_private.task_parent_closed(NEW) THEN
  PERFORM bito_pipeline_v2_private.suppress_task(NEW.id,'Dossier afgesloten');
 ELSIF NEW.status::text IN ('geannuleerd','afgerond') OR NEW.soft_deleted_at IS NOT NULL THEN
  PERFORM bito_pipeline_v2_private.resolve_task_notifications(NEW.id,'task_inactive');
 ELSIF TG_OP='UPDATE' AND (EXISTS(SELECT 1 FROM bito_pipeline_v2_private.suppressed_tasks WHERE task_id=NEW.id) OR NEW.source_kind='pipeline_v2_delivery') AND (NEW.deadline IS DISTINCT FROM OLD.deadline OR NEW.deadline_tijd IS DISTINCT FROM OLD.deadline_tijd OR NEW.plan_datum IS DISTINCT FROM OLD.plan_datum OR NEW.plan_tijd IS DISTINCT FROM OLD.plan_tijd) THEN
  DELETE FROM bito_pipeline_v2_private.suppressed_tasks WHERE task_id=NEW.id;
  -- Remove old queued notifications before the existing scheduler creates the new occurrence.
  PERFORM bito_pipeline_v2_private.resolve_task_notifications(NEW.id,'task_rescheduled');
 END IF;
 RETURN NEW;
END $$;
-- Before scheduling triggers on taken; the existing reminder-version trigger remains authoritative.
CREATE TRIGGER a_pipeline_v2_task_notification_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON public.taken
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.task_notification_lifecycle();

-- Guard periodic refresh as well as direct task sync. Do not generate any new active event for
-- a stopped/archived task, without mutating unrelated event kinds or external Connect messages.
CREATE FUNCTION bito_pipeline_v2_private.guard_task_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.taken%ROWTYPE;
BEGIN
 IF NEW.source_type<>'taak' OR NEW.resolved_at IS NOT NULL THEN RETURN NEW; END IF;
 SELECT * INTO t FROM public.taken WHERE id::text=NEW.source_id;
 IF NOT FOUND OR t.owner_user_id IS DISTINCT FROM NEW.user_id OR t.soft_deleted_at IS NOT NULL OR t.status::text IN ('geannuleerd','afgerond') OR
    bito_pipeline_v2_private.task_parent_closed(t) OR (t.source_kind='pipeline_v2_delivery' AND NOT EXISTS(SELECT 1 FROM bito_pipeline_v2_private.delivery_plans p WHERE p.id=t.source_id AND p.state='planned')) OR EXISTS(SELECT 1 FROM bito_pipeline_v2_private.suppressed_tasks s WHERE task_id=t.id) THEN
  IF TG_OP='INSERT' THEN RETURN NULL; END IF;
  NEW.resolved_at:=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_guard_task_notification BEFORE INSERT OR UPDATE ON public.notification_events
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.guard_task_notification();

CREATE FUNCTION bito_pipeline_v2_private.suppress_object_alerts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t record;
BEGIN
 IF NOT (NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL OR NEW.status::text IN ('ingetrokken','afgevallen')) THEN RETURN NEW; END IF;
 IF (OLD.is_archived OR OLD.archived_at IS NOT NULL OR OLD.soft_deleted_at IS NOT NULL OR OLD.status::text IN ('ingetrokken','afgevallen')) THEN RETURN NEW; END IF;
 FOR t IN SELECT id,source_kind,source_id FROM public.taken WHERE (object_id=NEW.id OR deal_id IN (SELECT id FROM public.deals WHERE object_id=NEW.id)) AND status::text IN ('open','in_uitvoering','wacht_op_reactie') AND soft_deleted_at IS NULL ORDER BY id FOR UPDATE LOOP
  PERFORM bito_pipeline_v2_private.suppress_task(t.id,'Object afgesloten');
  IF t.source_kind IS NOT NULL AND t.source_id IS NOT NULL THEN UPDATE public.taken SET status='geannuleerd' WHERE id=t.id; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_suppress_object_alerts AFTER UPDATE OF is_archived,archived_at,soft_deleted_at,status ON public.objecten
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.suppress_object_alerts();
CREATE FUNCTION bito_pipeline_v2_private.suppress_deal_alerts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t record;
BEGIN
 IF NOT (NEW.is_archived OR NEW.archived_at IS NOT NULL OR NEW.soft_deleted_at IS NOT NULL OR NEW.fase::text='afgevallen') THEN RETURN NEW; END IF;
 IF (OLD.is_archived OR OLD.archived_at IS NOT NULL OR OLD.soft_deleted_at IS NOT NULL OR OLD.fase::text='afgevallen') THEN RETURN NEW; END IF;
 FOR t IN SELECT id,source_kind,source_id FROM public.taken WHERE deal_id=NEW.id AND status::text IN ('open','in_uitvoering','wacht_op_reactie') AND soft_deleted_at IS NULL ORDER BY id FOR UPDATE LOOP
  PERFORM bito_pipeline_v2_private.suppress_task(t.id,'Deal afgesloten');
  IF t.source_kind IS NOT NULL AND t.source_id IS NOT NULL THEN UPDATE public.taken SET status='geannuleerd' WHERE id=t.id; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_suppress_deal_alerts AFTER UPDATE OF is_archived,archived_at,soft_deleted_at,fase ON public.deals
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.suppress_deal_alerts();

REVOKE ALL ON FUNCTION bito_pipeline_v2_private.task_parent_closed(public.taken),bito_pipeline_v2_private.resolve_task_notifications(uuid,text),bito_pipeline_v2_private.suppress_task(uuid,text),bito_pipeline_v2_private.task_notification_lifecycle(),bito_pipeline_v2_private.guard_task_notification(),bito_pipeline_v2_private.suppress_object_alerts(),bito_pipeline_v2_private.suppress_deal_alerts() FROM PUBLIC,anon,authenticated;
COMMIT;
