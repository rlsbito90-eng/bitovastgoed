-- REVIEW ONLY, apply after 01_schema.sql in isolated PostgreSQL.
BEGIN;
ALTER TABLE public.biedingen ADD CONSTRAINT pipeline_v2_archive_closure_consistent CHECK (
  (status::text = 'afgesloten_archief' AND archive_previous_status IS NOT NULL
    AND archive_previous_status::text IN ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd')
    AND archive_closed_at IS NOT NULL)
  OR (status::text <> 'afgesloten_archief' AND archive_previous_status IS NULL AND archive_closed_at IS NULL)
);
CREATE FUNCTION bito_pipeline_v2_private.bump_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN NEW.pipeline_revision:=0;
 ELSE NEW.pipeline_revision:=OLD.pipeline_revision+1; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_revision BEFORE INSERT OR UPDATE ON public.objecten
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.bump_revision();
CREATE TRIGGER pipeline_v2_revision BEFORE INSERT OR UPDATE ON public.object_pipeline
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.bump_revision();

CREATE FUNCTION bito_pipeline_v2_private.offer_kind(p_character text,p_type text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_character='formeel' AND p_type<>'indicatief' THEN 'formeel'
 WHEN p_character='indicatief' OR (p_character IS NULL AND p_type='indicatief') THEN 'indicatief'
 ELSE 'onbekend' END
$$;

-- Guard existing writers too. Direct legacy UPDATE locks the bid first, then parent;
-- if it races a parent-first command PostgreSQL may abort one transaction, never commit drift.
-- Invoker for normal users; a narrowly scoped definer trigger is needed because Connect
-- roles have bid write privileges but intentionally limited parent-row lock privileges.
-- Checks use the actual parent only; no data is returned and no grants widened.
CREATE FUNCTION bito_pipeline_v2_private.guard_bid() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.objecten%ROWTYPE; v_open boolean;
BEGIN
 IF TG_OP='DELETE' THEN
   IF OLD.status::text='afgesloten_archief' THEN RAISE EXCEPTION 'Archiefbieding behouden' USING ERRCODE='23514'; END IF;
   RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='afgesloten_archief' THEN
   IF (to_jsonb(NEW)-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'updated_at') THEN
     RAISE EXCEPTION 'Archiefbieding is afgesloten; registreer een nieuw voorstel' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
 END IF;
 SELECT * INTO o FROM public.objecten WHERE id=NEW.object_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Object niet beschikbaar' USING ERRCODE='23514'; END IF;
 v_open:=NEW.status::text IN ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd');
 IF v_open AND (o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL OR o.status::text IN ('verkocht','ingetrokken','afgevallen')) THEN
   RAISE EXCEPTION 'Geen open bieding op afgesloten object' USING ERRCODE='23514';
 END IF;
 IF NEW.status::text='afgesloten_archief' THEN
   IF TG_OP<>'UPDATE' OR pg_trigger_depth()<2 THEN RAISE EXCEPTION 'Afsluiting vereist de expliciete archiefactie' USING ERRCODE='23514'; END IF;
   IF NOT (o.is_archived OR o.archived_at IS NOT NULL) OR OLD.object_id<>NEW.object_id
      OR OLD.status::text NOT IN ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd') THEN
     RAISE EXCEPTION 'Ongeldige archiefafsluiting' USING ERRCODE='23514';
   END IF;
   -- Freeze original payload at closure; do not allow edits disguised as archive closure.
   IF (to_jsonb(NEW)-ARRAY['status','archive_previous_status','archive_closed_at','updated_at']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['status','archive_previous_status','archive_closed_at','updated_at']) THEN
     RAISE EXCEPTION 'Wijzig het bod niet bij afsluiting' USING ERRCODE='23514';
   END IF;
   NEW.archive_previous_status:=OLD.status;
   NEW.archive_closed_at:=clock_timestamp();
 ELSE
   IF NEW.archive_previous_status IS NOT NULL OR NEW.archive_closed_at IS NOT NULL THEN
     RAISE EXCEPTION 'Archiefmetadata alleen bij afsluiting' USING ERRCODE='23514';
   END IF;
 END IF;
 IF NEW.status::text='geaccepteerd' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.object_id IS DISTINCT FROM NEW.object_id OR OLD.relatie_id IS DISTINCT FROM NEW.relatie_id
    OR OLD.bod_karakter IS DISTINCT FROM NEW.bod_karakter OR OLD.offer_type IS DISTINCT FROM NEW.offer_type
    OR OLD.richting IS DISTINCT FROM NEW.richting OR OLD.bedrag IS DISTINCT FROM NEW.bedrag) THEN
   IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Accepteer een geregistreerd formeel bod via de acceptatieactie' USING ERRCODE='23514'; END IF;
   IF OLD.status::text NOT IN ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd')
      OR o.is_archived OR o.archived_at IS NOT NULL OR o.soft_deleted_at IS NOT NULL
      OR o.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie')
      OR NEW.richting::text<>'van_koper' OR coalesce(NEW.bedrag,0)<=0
      OR bito_pipeline_v2_private.offer_kind(NEW.bod_karakter,NEW.offer_type::text)<>'formeel' THEN
     RAISE EXCEPTION 'Alleen een actief, positief, expliciet formeel kopersbod kan worden geaccepteerd' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_guard_bid BEFORE INSERT OR UPDATE OR DELETE ON public.biedingen
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.guard_bid();

-- The latest actual buyer uses bid date, then registration time; simultaneous
-- top records are deliberately not presented as a verified winner.
CREATE FUNCTION bito_pipeline_v2_private.last_offer(p_object uuid,p_buyer boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH facts AS (
  SELECT b.id,b.relatie_id,b.bedrag,b.currency,b.bieddatum,b.created_at,b.richting,b.bod_karakter,b.offer_type,b.voorwaarden,
         coalesce(b.archive_previous_status,b.status) AS original_status
  FROM public.biedingen b WHERE b.object_id=p_object AND b.richting::text<>'intern'
  AND coalesce(b.archive_previous_status,b.status)::text<>'concept'
  AND (NOT p_buyer OR b.richting::text='van_koper')
 ), ranked AS (
  SELECT f.*,count(*) OVER(PARTITION BY bieddatum) AS same_day,
      count(*) OVER(PARTITION BY bieddatum,created_at) AS same_moment FROM facts f
 ), latest AS (SELECT * FROM ranked ORDER BY bieddatum DESC,created_at DESC,id LIMIT 1)
 SELECT coalesce((SELECT CASE WHEN same_moment>1 THEN jsonb_build_object('order','unknown','bid',NULL)
   ELSE jsonb_build_object('order',CASE WHEN same_day>1 THEN 'registration' ELSE 'bid-date' END,
      'bid',to_jsonb(latest)-ARRAY['same_day','same_moment']) END FROM latest),
   jsonb_build_object('order','none','bid',NULL))
$$;

-- Applies only on a newly archived object, never backfills historical archives.
-- Existing bid audit and deadline triggers fire in the SAME transaction.
CREATE FUNCTION bito_pipeline_v2_private.archive_object() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE buyer jsonb; external_offer jsonb; closures jsonb;
BEGIN
 IF NOT (NEW.is_archived OR NEW.archived_at IS NOT NULL)
   OR (OLD.is_archived OR OLD.archived_at IS NOT NULL) THEN RETURN NEW; END IF;
 IF auth.uid() IS NULL OR NOT public.is_intern_gebruiker(auth.uid()) THEN
   RAISE EXCEPTION 'Alleen intern archiveren' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM public.biedingen WHERE object_id=NEW.id ORDER BY id FOR UPDATE;
 buyer:=bito_pipeline_v2_private.last_offer(NEW.id,true);
 external_offer:=bito_pipeline_v2_private.last_offer(NEW.id,false);
 WITH closing AS (
  UPDATE public.biedingen SET status='afgesloten_archief' WHERE object_id=NEW.id
   AND status::text IN ('concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd')
  RETURNING id,relatie_id,archive_previous_status,archive_closed_at
 ) SELECT coalesce(jsonb_agg(to_jsonb(closing) ORDER BY id),'[]'::jsonb) INTO closures FROM closing;
 -- Only source-linked candidate tasks; manual, deal and unrelated tasks remain untouched.
 UPDATE public.taken t SET status='geannuleerd'
 FROM public.object_pipeline k
 WHERE k.object_id=NEW.id AND t.source_kind='object_pipeline' AND t.source_id=k.id
 AND t.source_slot IN ('volgende_actie','connect_interesse','connect_bezichtiging','connect_bod')
 AND t.soft_deleted_at IS NULL AND t.status::text IN ('open','in_uitvoering','wacht_op_reactie');
 INSERT INTO bito_pipeline_v2_private.archive_events(object_id,actor_id,object_revision,reason,closed_offers,last_buyer,last_external,last_buyer_order,last_external_order)
 VALUES(NEW.id,auth.uid(),NEW.pipeline_revision,NEW.archived_reason,closures,buyer->'bid',external_offer->'bid',buyer->>'order',external_offer->>'order');
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_v2_archive_object AFTER UPDATE OF is_archived,archived_at ON public.objecten
FOR EACH ROW EXECUTE FUNCTION bito_pipeline_v2_private.archive_object();

-- Read-only archived snapshot for internal CRM. A wrapper is exposed, private function
-- contains its own authorization check; directly granted table access is not needed.
CREATE FUNCTION bito_pipeline_v2_private.archive_history(p_object_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_intern_gebruiker(auth.uid()) THEN
   RAISE EXCEPTION 'Geen interne CRM-toegang' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object_id AND soft_deleted_at IS NULL) THEN
   RAISE EXCEPTION 'Object niet beschikbaar' USING ERRCODE='P0002';
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY recorded_at DESC,id),'[]'::jsonb) INTO result
 FROM bito_pipeline_v2_private.archive_events e WHERE e.object_id=p_object_id;
 RETURN result;
END $$;
CREATE FUNCTION public.pipeline_v2_archive_history(p_object_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT bito_pipeline_v2_private.archive_history(p_object_id)
$$;

-- Canonical command. Exact subphase, parent-first row locks, monotonic expected
-- revision, replay with same payload, atomic event. Terminal moves/transaction
-- milestones require their own dedicated evidence-bearing workflows.
CREATE FUNCTION bito_pipeline_v2_private.transition(
 p_kind text,p_object_id uuid,p_entity_id uuid,p_expected_revision bigint,p_target text,p_reason text,p_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); o public.objecten%ROWTYPE; k public.object_pipeline%ROWTYPE;
 current_stage public.pipeline_stages%ROWTYPE; target_stage public.pipeline_stages%ROWTYPE;
 old_event bito_pipeline_v2_private.transition_events%ROWTYPE; request jsonb; result jsonb;
 from_phase text; rev bigint; new_rev bigint; in_bid boolean; formal_bid boolean; ambiguous boolean;
BEGIN
 IF actor IS NULL OR NOT public.is_intern_gebruiker(actor) THEN RAISE EXCEPTION 'Geen interne CRM-toegang' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('object','candidate') OR p_object_id IS NULL OR p_entity_id IS NULL
    OR p_request_id IS NULL OR p_expected_revision IS NULL OR p_expected_revision<0
    OR p_target IS NULL OR length(p_target)>80 OR coalesce(length(btrim(p_reason)),0) NOT BETWEEN 3 AND 500 THEN
   RAISE EXCEPTION 'Concrete fase, revisie, verzoek-ID en reden vereist' USING ERRCODE='22023';
 END IF;
 IF p_kind='object' AND p_entity_id<>p_object_id THEN RAISE EXCEPTION 'Object-ID komt niet overeen' USING ERRCODE='22023'; END IF;
 request:=jsonb_build_object('kind',p_kind,'object_id',p_object_id,'entity_id',p_entity_id,'expected_revision',p_expected_revision,'target',p_target,'reason',btrim(p_reason));
 -- Serialize retries for the same actor/request even when erroneous callers change parent.
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text||':'||p_request_id::text,0));
 SELECT * INTO old_event FROM bito_pipeline_v2_private.transition_events WHERE actor_id=actor AND request_id=p_request_id;
 IF FOUND THEN
   IF old_event.request IS DISTINCT FROM request THEN RAISE EXCEPTION 'Verzoek-ID eerder met andere gegevens gebruikt' USING ERRCODE='22023'; END IF;
   RETURN old_event.result||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO o FROM public.objecten WHERE id=p_object_id FOR UPDATE;
 IF NOT FOUND OR o.soft_deleted_at IS NOT NULL OR o.is_archived OR o.archived_at IS NOT NULL
   OR o.status::text NOT IN ('te_beoordelen','beschikbaar','onder_optie') THEN
   RAISE EXCEPTION 'Object niet actief; gebruik de afzonderlijke herstelactie' USING ERRCODE='23514';
 END IF;
 IF p_kind='object' THEN
   rev:=o.pipeline_revision;
   SELECT * INTO current_stage FROM public.pipeline_stages WHERE id=o.pipeline_stage_id AND pipeline_id=o.pipeline_id AND is_active;
   IF NOT FOUND OR current_stage.is_won OR current_stage.is_lost OR current_stage.slug NOT IN ('lead','gekwalificeerd','in_voorbereiding','in_verkoop','kandidaten_benaderd','nda_dataroom','bezichtigingen','biedingen_ontvangen','onderhandeling') THEN
    RAISE EXCEPTION 'Gebruik herstel- of transactieworkflow voor deze fase' USING ERRCODE='23514';
   END IF;
   from_phase:=current_stage.slug;
   SELECT * INTO target_stage FROM public.pipeline_stages WHERE slug=p_target AND pipeline_id=o.pipeline_id AND is_active AND NOT is_won AND NOT is_lost;
   IF NOT FOUND OR p_target NOT IN ('lead','gekwalificeerd','in_voorbereiding','in_verkoop','kandidaten_benaderd','nda_dataroom','bezichtigingen','biedingen_ontvangen','onderhandeling') THEN
    RAISE EXCEPTION 'Gebruik een concrete toegestane subfase of afzonderlijke transactieactie' USING ERRCODE='23514';
   END IF;
 ELSE
   SELECT * INTO k FROM public.object_pipeline WHERE id=p_entity_id AND object_id=o.id FOR UPDATE;
   IF NOT FOUND OR k.soft_deleted_at IS NOT NULL OR k.pipeline_fase::text IN ('loi_ontvangen','due_diligence','koopovereenkomst_concept','koopovereenkomst_getekend','transport_closing','afgerond','afgevallen') THEN
    RAISE EXCEPTION 'Kandidaat niet actief of in transactietraject' USING ERRCODE='23514';
   END IF;
   from_phase:=k.pipeline_fase::text;rev:=k.pipeline_revision;
   IF p_target NOT IN ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest','indicatieve_bieding','onderhandeling') THEN
    RAISE EXCEPTION 'Gebruik een concrete toegestane subfase of afzonderlijke transactieactie' USING ERRCODE='23514';
   END IF;
 END IF;
 IF rev<>p_expected_revision THEN RAISE EXCEPTION 'Dossier is tussentijds gewijzigd; laad opnieuw' USING ERRCODE='40001'; END IF;
 IF from_phase=p_target THEN RAISE EXCEPTION 'Fase ongewijzigd' USING ERRCODE='22023'; END IF;

 -- Serialize evidence rows under the parent lock. Formal and indicative are distinct.
 PERFORM 1 FROM public.biedingen b WHERE b.object_id=o.id ORDER BY b.id FOR UPDATE;
 SELECT coalesce(bool_or(bito_pipeline_v2_private.offer_kind(b.bod_karakter,b.offer_type::text)='indicatief' AND b.status::text<>'geaccepteerd' AND b.counter_offer_to_id IS NULL),false),
        coalesce(bool_or(bito_pipeline_v2_private.offer_kind(b.bod_karakter,b.offer_type::text)='formeel'),false),
        coalesce(bool_or(bito_pipeline_v2_private.offer_kind(b.bod_karakter,b.offer_type::text)='onbekend'
          OR (b.status::text='geaccepteerd' AND bito_pipeline_v2_private.offer_kind(b.bod_karakter,b.offer_type::text)='indicatief')),false)
 INTO in_bid,formal_bid,ambiguous
 FROM public.biedingen b
 WHERE b.object_id=o.id AND b.richting::text='van_koper' AND b.bedrag>0
 AND b.status::text IN ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd')
 AND (p_kind='object' OR (b.object_pipeline_id=k.id AND b.relatie_id=k.relatie_id));
 IF p_kind='candidate' THEN
  IF (p_target='teaser_verstuurd' AND NOT (k.teaser_verstuurd AND k.teaser_verstuurd_op IS NOT NULL))
   OR (p_target='nda_verstuurd' AND NOT (k.nda_verstuurd AND k.nda_verstuurd_op IS NOT NULL))
   OR (p_target='nda_getekend' AND NOT (k.nda_getekend AND k.nda_getekend_op IS NOT NULL))
   OR (p_target='informatie_gedeeld' AND NOT (k.informatie_gedeeld AND k.informatie_gedeeld_op IS NOT NULL))
   OR (p_target='bezichtiging_gepland' AND NOT EXISTS(SELECT 1 FROM public.bezichtigingen b WHERE b.object_pipeline_id=k.id AND b.status IN ('gepland','in_uitvoering')))
   OR (p_target='bezichtiging_geweest' AND NOT EXISTS(SELECT 1 FROM public.bezichtigingen b WHERE b.object_pipeline_id=k.id AND b.status='afgerond' AND b.afgerond_op IS NOT NULL AND b.contactmoment_id IS NOT NULL))
   OR (p_target='indicatieve_bieding' AND (NOT in_bid OR formal_bid OR ambiguous OR EXISTS(SELECT 1 FROM public.biedingen b WHERE b.object_id=o.id AND b.relatie_id=k.relatie_id AND b.status::text IN ('ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd') AND ((b.richting::text='van_koper' AND b.object_pipeline_id IS DISTINCT FROM k.id) OR (b.object_pipeline_id=k.id AND (b.richting::text IN ('van_verkoper','namens_verkoper') OR b.counter_offer_to_id IS NOT NULL))))))
   OR (p_target='onderhandeling' AND (NOT formal_bid OR ambiguous)) THEN
     RAISE EXCEPTION 'Vereiste mijlpaal of biedingsbewijs ontbreekt' USING ERRCODE='23514';
  END IF;
  UPDATE public.object_pipeline SET pipeline_fase=p_target::public.pipeline_fase WHERE id=k.id RETURNING pipeline_revision INTO new_rev;
 ELSE
  IF (p_target='biedingen_ontvangen' AND (ambiguous OR NOT(formal_bid OR in_bid)))
   OR (p_target='onderhandeling' AND (NOT formal_bid OR ambiguous))
   OR (p_target='kandidaten_benaderd' AND NOT EXISTS(SELECT 1 FROM public.object_pipeline c WHERE c.object_id=o.id AND c.soft_deleted_at IS NULL AND c.pipeline_fase::text NOT IN ('afgerond','afgevallen') AND c.teaser_verstuurd AND c.teaser_verstuurd_op IS NOT NULL))
   OR (p_target='nda_dataroom' AND NOT EXISTS(SELECT 1 FROM public.object_pipeline c WHERE c.object_id=o.id AND c.soft_deleted_at IS NULL AND c.pipeline_fase::text NOT IN ('afgerond','afgevallen') AND ((c.nda_verstuurd AND c.nda_verstuurd_op IS NOT NULL) OR (c.informatie_gedeeld AND c.informatie_gedeeld_op IS NOT NULL))))
   OR (p_target='bezichtigingen' AND NOT EXISTS(SELECT 1 FROM public.bezichtigingen b JOIN public.object_pipeline c ON c.id=b.object_pipeline_id WHERE c.object_id=o.id AND c.soft_deleted_at IS NULL AND c.pipeline_fase::text NOT IN ('afgerond','afgevallen') AND b.status IN ('gepland','in_uitvoering','afgerond'))) THEN
     RAISE EXCEPTION 'Vereiste mijlpaal of biedingsbewijs ontbreekt' USING ERRCODE='23514';
  END IF;
  UPDATE public.objecten SET pipeline_stage_id=target_stage.id,pipeline_stage_locked=true,pipeline_updated_at=clock_timestamp()
  WHERE id=o.id RETURNING pipeline_revision INTO new_rev;
 END IF;
 result:=jsonb_build_object('kind',p_kind,'object_id',p_object_id,'entity_id',p_entity_id,'from_phase',from_phase,'to_phase',p_target,'revision',new_rev,'replayed',false);
 INSERT INTO bito_pipeline_v2_private.transition_events(actor_id,request_id,object_id,entity_id,kind,from_phase,to_phase,revision_before,revision_after,reason,request,result)
 VALUES(actor,p_request_id,p_object_id,p_entity_id,p_kind,from_phase,p_target,rev,new_rev,btrim(p_reason),request,result);
 RETURN result;
END $$;
CREATE FUNCTION public.pipeline_v2_transition(p_kind text,p_object_id uuid,p_entity_id uuid,p_expected_revision bigint,p_target text,p_reason text,p_request_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bito_pipeline_v2_private.transition(p_kind,p_object_id,p_entity_id,p_expected_revision,p_target,p_reason,p_request_id)
$$;
-- Non-exposed schema; only internal checks inside the two private entrypoints can use owner privileges.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA bito_pipeline_v2_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA bito_pipeline_v2_private TO authenticated;
GRANT EXECUTE ON FUNCTION bito_pipeline_v2_private.transition(text,uuid,uuid,bigint,text,text,uuid),bito_pipeline_v2_private.archive_history(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.pipeline_v2_transition(text,uuid,uuid,bigint,text,text,uuid),public.pipeline_v2_archive_history(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pipeline_v2_transition(text,uuid,uuid,bigint,text,text,uuid),public.pipeline_v2_archive_history(uuid) TO authenticated;
COMMIT;
