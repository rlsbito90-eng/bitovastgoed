-- Run after candidate migration, only in disposable CI database.
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
DO $$
DECLARE v_from text;v_to text;v_id uuid;v_result jsonb;v_row public.objecten%rowtype;v_count integer:=0;
BEGIN
 FOREACH v_from IN ARRAY ARRAY['intake','matching','information','indication_viewing','bidding','intent_dd','agreement','notary'] LOOP
 FOREACH v_to IN ARRAY ARRAY['intake','matching','information','indication_viewing','bidding','intent_dd','agreement','notary'] LOOP
  IF v_from=v_to THEN CONTINUE; END IF;
  INSERT INTO public.objecten(pipeline_id,pipeline_stage_id,commercial_pipeline_lane) VALUES('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011',v_from) RETURNING id INTO v_id;
  v_result:=public.bito_web_commercial_phase_move_v1(v_id,'2020-01-01',v_from,v_to);
  SELECT * INTO v_row FROM public.objecten WHERE id=v_id;
  IF v_result->>'outcome'<>'confirmed' OR v_row.commercial_pipeline_lane<>v_to OR v_row.pipeline_stage_id<>'00000000-0000-0000-0000-000000000011' OR v_row.status<>'beschikbaar' OR v_row.vraagprijs<>399000 OR v_row.fee<>7980 THEN RAISE EXCEPTION 'Invalid transition % -> %',v_from,v_to; END IF;
  IF public.bito_web_commercial_phase_move_v1(v_id,'2020-01-01',v_from,'intake')->>'outcome'<>'stale' THEN RAISE EXCEPTION 'Stale write accepted'; END IF;
  v_count:=v_count+1;
 END LOOP;END LOOP;
 IF v_count<>56 OR EXISTS(SELECT 1 FROM public.taken) THEN RAISE EXCEPTION 'Matrix or false scheduling'; END IF;
 RAISE NOTICE '56/56 directed moves, factual status/fee unaffected, no automatic task';
END $$;
INSERT INTO public.objecten(id,pipeline_id,pipeline_stage_id) VALUES('00000000-0000-0000-0000-000000000020','00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000011');
SELECT public.bito_web_commercial_phase_move_v1(id,updated_at,NULL,'notary') FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020';
SELECT public.bito_web_commercial_phase_plan_v1(id,updated_at,'notary','delivery',current_date+5,'10:00') FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020';
SELECT public.bito_web_commercial_phase_plan_v1(id,updated_at,'notary','delivery',current_date+6,'11:00') FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020';
INSERT INTO public.taken(titel,object_id,owner_user_id,deadline,deadline_tijd,reminder_policy) VALUES('Onafhankelijke taak','00000000-0000-0000-0000-000000000020',auth.uid(),current_date+6,'11:00','default');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.taken WHERE source_kind='commercial_pipeline_phase')<>1 THEN RAISE EXCEPTION 'duplicate phase task'; END IF;
 IF (SELECT count(*) FROM public.notification_events e JOIN public.taken t ON e.source_id=t.id::text WHERE t.source_kind='commercial_pipeline_phase' AND e.resolved_at IS NULL)<>1 THEN RAISE EXCEPTION 'missing/duplicate reminder'; END IF;
 IF (SELECT count(*) FROM public.notification_events e JOIN public.taken t ON e.source_id=t.id::text WHERE t.source_kind='commercial_pipeline_phase' AND e.resolved_at IS NOT NULL)<>1 THEN RAISE EXCEPTION 'old reminder not resolved'; END IF;
END $$;
SELECT public.bito_web_commercial_phase_move_v1(id,updated_at,commercial_pipeline_lane,'indication_viewing') FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.taken WHERE source_kind='commercial_pipeline_phase' AND status<>'geannuleerd')
 OR EXISTS(SELECT 1 FROM public.notification_events e JOIN public.taken t ON e.source_id=t.id::text WHERE t.source_kind='commercial_pipeline_phase' AND e.resolved_at IS NULL)
 OR (SELECT status FROM public.taken WHERE titel='Onafhankelijke taak')<>'open' THEN RAISE EXCEPTION 'incorrect phase cleanup'; END IF;
 BEGIN
  UPDATE public.taken SET status='open' WHERE source_kind='commercial_pipeline_phase';
  RAISE EXCEPTION 'old task reopened';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SELECT public.bito_web_commercial_phase_plan_v1(id,updated_at,'indication_viewing','viewing',current_date+5,'10:00') FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020';
UPDATE public.objecten SET is_archived=true WHERE id='00000000-0000-0000-0000-000000000020';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.taken WHERE source_kind='commercial_pipeline_phase' AND status<>'geannuleerd')
 OR EXISTS(SELECT 1 FROM public.notification_events e JOIN public.taken t ON e.source_id=t.id::text WHERE t.source_kind='commercial_pipeline_phase' AND e.resolved_at IS NULL) THEN RAISE EXCEPTION 'archive cleanup failed'; END IF;
 IF (SELECT public.bito_web_commercial_phase_move_v1(id,updated_at,commercial_pipeline_lane,'notary')->>'outcome' FROM public.objecten WHERE id='00000000-0000-0000-0000-000000000020')<>'unsupported' THEN RAISE EXCEPTION 'archive movable'; END IF;
 RAISE NOTICE 'Phase task reschedule, cancellation, stale reopening, and archive cleanup verified';
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 IF has_function_privilege(current_user,'public.bito_web_commercial_phase_move_v1(uuid,timestamptz,text,text)','EXECUTE') OR has_function_privilege(current_user,'public.bito_web_commercial_phase_plan_v1(uuid,timestamptz,text,text,date,time)','EXECUTE') THEN RAISE EXCEPTION 'anon execute granted'; END IF;
END $$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
DO $$ BEGIN
 BEGIN PERFORM public.bito_web_commercial_phase_move_v1('00000000-0000-0000-0000-000000000020','2020-01-01',null,'notary');RAISE EXCEPTION 'non-internal moved';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
