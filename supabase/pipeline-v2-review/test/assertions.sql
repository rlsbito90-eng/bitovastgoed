-- Isolated synthetic assertions; this must never be run against production.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',fixture_id(1)::text,false);
DO $$
DECLARE r jsonb; h jsonb; x uuid; y uuid;
BEGIN
 ASSERT (SELECT status='ontvangen' FROM public.biedingen WHERE id=fixture_id(302)), 'no historical backfill';
 ASSERT (SELECT pipeline_fee=0 AND NOT has_transaction_position FROM object_fee_reporting WHERE object_id=fixture_id(105)), 'lost stage forecast excluded';
 ASSERT (SELECT pipeline_fee=0 FROM object_fee_reporting WHERE object_id=fixture_id(102)), 'archived forecast excluded';
 r:=pipeline_v2_transition('object',fixture_id(100),fixture_id(100),0,'gekwalificeerd','Dossier beoordeeld',fixture_id(900));
 ASSERT (r->>'revision')::int=1 AND NOT (r->>'replayed')::boolean;
 r:=pipeline_v2_transition('object',fixture_id(100),fixture_id(100),0,'gekwalificeerd','Dossier beoordeeld',fixture_id(900));
 ASSERT (r->>'replayed')::boolean, 'idempotent replay';
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(100),fixture_id(100),0,'gekwalificeerd','Andere reden',fixture_id(900));
  RAISE EXCEPTION 'expected conflicting request rejection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(100),fixture_id(100),0,'lead','Verouderde versie',fixture_id(901));
  RAISE EXCEPTION 'expected stale revision rejection';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(100),fixture_id(100),1,'onderhandeling','Nog geen bod',fixture_id(902));
  RAISE EXCEPTION 'expected formal evidence rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('candidate',fixture_id(100),fixture_id(201),0,'interesse_ontvangen','Verkeerde koppeling',fixture_id(903));
  RAISE EXCEPTION 'expected cross-object rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(104),fixture_id(104),0,'gekwalificeerd','Object on hold',fixture_id(904));
  RAISE EXCEPTION 'expected hold rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(103),fixture_id(103),0,'gekwalificeerd','Object is verwijderd',fixture_id(905));
  RAISE EXCEPTION 'expected soft-delete rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('candidate',fixture_id(100),fixture_id(200),0,'nda_getekend','NDA ontbreekt',fixture_id(906));
  RAISE EXCEPTION 'expected NDA evidence rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.biedingen(id,object_id,relatie_id,object_pipeline_id,bedrag,status,offer_type,bod_karakter) VALUES
 (fixture_id(300),fixture_id(100),fixture_id(500),fixture_id(200),100000,'ontvangen','indicatief','indicatief');
 r:=pipeline_v2_transition('candidate',fixture_id(100),fixture_id(200),0,'indicatieve_bieding','Indicatie voor bezichtiging',fixture_id(907));
 ASSERT r->>'to_phase'='indicatieve_bieding';
 BEGIN
  PERFORM pipeline_v2_transition('candidate',fixture_id(100),fixture_id(200),1,'onderhandeling','Indicatie is niet formeel',fixture_id(908));
  RAISE EXCEPTION 'expected formal bid rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM accept_bieding_en_start_deal(fixture_id(300),false);
  RAISE EXCEPTION 'expected indicative acceptance rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.bezichtigingen(id,object_pipeline_id,status) VALUES(fixture_id(401),fixture_id(200),'gepland');
 r:=pipeline_v2_transition('candidate',fixture_id(100),fixture_id(200),1,'bezichtiging_gepland','Afspraak geregistreerd',fixture_id(909));
 ASSERT r->>'to_phase'='bezichtiging_gepland';
 BEGIN
  PERFORM pipeline_v2_transition('candidate',fixture_id(100),fixture_id(200),2,'bezichtiging_geweest','Nog niet afgerond',fixture_id(910));
  RAISE EXCEPTION 'expected viewing completion rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.biedingen(id,object_id,relatie_id,object_pipeline_id,bedrag,status,offer_type,bod_karakter,geldig_tot,bieddatum,created_at,richting) VALUES
 (fixture_id(301),fixture_id(101),fixture_id(501),fixture_id(201),200000,'ontvangen','schriftelijk','formeel',current_date+10,current_date-2,now()-interval '2 days','van_koper'),
 (fixture_id(303),fixture_id(101),fixture_id(503),null,250000,'concept','schriftelijk','formeel',null,current_date,now(),'van_koper'),
 (fixture_id(304),fixture_id(101),fixture_id(501),fixture_id(201),225000,'tegenvoorstel_gedaan','tegenvoorstel','formeel',current_date+3,current_date-1,now()-interval '1 day','van_verkoper'),
 (fixture_id(306),fixture_id(106),fixture_id(502),fixture_id(202),500000,'ontvangen','schriftelijk','formeel',null,current_date,now(),'van_koper'),
 (fixture_id(307),fixture_id(106),fixture_id(503),null,510000,'concept','schriftelijk','formeel',null,current_date,now(),'van_koper');
 INSERT INTO public.taken(id,object_id,titel,status,owner_user_id) VALUES(fixture_id(700),fixture_id(101),'Manual','open',fixture_id(1));
 BEGIN
  PERFORM accept_bieding_en_start_deal(fixture_id(307),false);
  RAISE EXCEPTION 'expected draft rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 SELECT a.deal_id INTO x FROM accept_bieding_en_start_deal(fixture_id(306),false) a;
 SELECT a.deal_id INTO y FROM accept_bieding_en_start_deal(fixture_id(306),false) a;
 ASSERT x IS NOT NULL AND y=x, 'same deal on replay';
 ASSERT (SELECT count(*)=1 FROM public.deals WHERE object_id=fixture_id(106));
 ASSERT (SELECT has_transaction_position AND deal_id=x FROM object_fee_reporting WHERE object_id=fixture_id(106));
 UPDATE public.objecten SET is_archived=true,archived_at=now(),archived_reason='Testarchief' WHERE id=fixture_id(101);
 ASSERT (SELECT count(*)=3 FROM public.biedingen WHERE object_id=fixture_id(101) AND status='afgesloten_archief');
 ASSERT (SELECT archive_previous_status='ontvangen' AND bedrag=200000 AND archive_closed_at IS NOT NULL FROM public.biedingen WHERE id=fixture_id(301));
 ASSERT (SELECT archive_previous_status='concept' FROM public.biedingen WHERE id=fixture_id(303));
 ASSERT (SELECT status='geannuleerd' FROM taken WHERE source_kind='bieding' AND source_id=fixture_id(301));
 ASSERT (SELECT status='geannuleerd' FROM taken WHERE source_kind='object_pipeline' AND source_id=fixture_id(201));
 ASSERT (SELECT status='open' FROM taken WHERE id=fixture_id(700)), 'manual tasks preserved';
 ASSERT (SELECT count(*)>0 FROM bieding_audit_events WHERE bieding_id=fixture_id(301) AND new_snapshot->>'status'='afgesloten_archief');
 h:=pipeline_v2_archive_history(fixture_id(101));
 ASSERT jsonb_array_length(h)=1 AND jsonb_array_length(h->0->'closed_offers')=3;
 ASSERT h->0->'last_buyer'->>'id'=fixture_id(301)::text AND h->0->'last_external'->>'id'=fixture_id(304)::text;
 BEGIN
  PERFORM accept_bieding_en_start_deal(fixture_id(301),false);
  RAISE EXCEPTION 'expected archived acceptance rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.biedingen SET status='ontvangen' WHERE id=fixture_id(301);
  RAISE EXCEPTION 'expected reopen rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  DELETE FROM public.biedingen WHERE id=fixture_id(301);
  RAISE EXCEPTION 'expected history deletion rejection';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.objecten SET is_archived=false,archived_at=NULL WHERE id=fixture_id(101);
 UPDATE public.object_pipeline SET pipeline_fase='interesse_ontvangen' WHERE id=fixture_id(201);
 ASSERT (SELECT count(*)=0 FROM taken WHERE source_kind='object_pipeline' AND source_id=fixture_id(201) AND status='open'), 'no old task revival';
 INSERT INTO public.biedingen(id,object_id,relatie_id,object_pipeline_id,bedrag,status,offer_type,bod_karakter) VALUES(fixture_id(308),fixture_id(101),fixture_id(501),fixture_id(201),210000,'ontvangen','schriftelijk','formeel');
 ASSERT (SELECT status='ontvangen' FROM biedingen WHERE id=fixture_id(308)), 'new bid after restore';
 UPDATE public.objecten SET is_archived=true,archived_at=now() WHERE id=fixture_id(106);
 ASSERT (SELECT status='geaccepteerd' AND deal_id=x FROM biedingen WHERE id=fixture_id(306)), 'accepted history untouched';
 ASSERT (SELECT NOT has_transaction_position AND pipeline_fee=0 FROM object_fee_reporting WHERE object_id=fixture_id(106));
 BEGIN
  PERFORM 1 FROM bito_pipeline_v2_private.transition_events;
  RAISE EXCEPTION 'expected private event access rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',fixture_id(2)::text,false);
 BEGIN
  PERFORM pipeline_v2_archive_history(fixture_id(101));
  RAISE EXCEPTION 'expected external role rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM pipeline_v2_transition('object',fixture_id(107),fixture_id(107),0,'gekwalificeerd','Geen toegang',fixture_id(933));
  RAISE EXCEPTION 'expected external transition rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN
  PERFORM public.pipeline_v2_archive_history(public.fixture_id(101));
  RAISE EXCEPTION 'expected anonymous rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'PASS: revision, replay, milestone evidence, archive, tasks, audit, access, acceptance, fee reporting' AS result;
