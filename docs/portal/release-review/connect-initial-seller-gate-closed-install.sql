-- CLOSED INSTALL CANDIDATE. Default mode is rehearsal. Permanent installation requires separate explicit owner approval and operator-set mode.
-- Run only against an independently confirmed target and after rehearsal approval.
-- No connection credentials, account creation, LOGIN change or portal activation.
-- Baseline fingerprint is production-specific (catalog OIDs), not a portable test.
-- Application baseline 3480e832ef5d86114e07adc5cd60d9bad9abd267.
DO $rehearsal$
DECLARE
 expected constant text:='0b0affd4fa1daee24995402b0e70404f';
 fp_sql constant text:=$fingerprint$SELECT md5(coalesce((SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY n.nspname,c.relname,p.polname)::text FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE p.polname LIKE 'bito_v3_sealed_%' OR p.polname LIKE 'bito_v3_operational_%'),'')||'|'||coalesce((SELECT jsonb_agg(jsonb_build_array(p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),p.proowner,p.proacl) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='seller_v3_review' AND p.proname IN ('pilot_open','runtime_connection_check','internal_admin_open','own_intake_files','upload_intake_file','storage_worker_gateway_job','storage_worker_allowed')),'')||'|'||coalesce((SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid),convalidated) ORDER BY conname)::text FROM pg_constraint WHERE conrelid='seller_v3_review.pilot_control'::regclass),'')||'|'||(SELECT relacl::text FROM pg_class WHERE oid='seller_v3_review.pilot_control'::regclass))$fingerprint$;
 observed text; original_pilot text; original_gate text;
 mode text:=coalesce(current_setting('bito.v3_seller_gate_mode',true),'rehearse');
 dormant_expected constant text:='9161b467dd1ffc95241511a51e47f82e';
 owner_oid oid:=(SELECT oid FROM pg_roles WHERE rolname='bito_connect_v3_closed_owner');
 targets text[]; actual text[]; entry record; n int:=0;
 predicate constant text:='(seller_v3_review.internal_admin_open() OR seller_v3_review.runtime_connection_check(''vyjocdlwfxrblusfngfq'',''seller''))';
 upload_fn constant text:='seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea)';
 list_fn constant text:='seller_v3_review.own_intake_files(text,uuid,text,uuid)';
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres'
 OR current_database()<>'postgres'
 OR current_setting('bito.v3_target_project',true) IS DISTINCT FROM 'vyjocdlwfxrblusfngfq'
 THEN RAISE EXCEPTION 'Wrong review target or role'; END IF;
 IF mode NOT IN ('rehearse','install-closed') THEN RAISE EXCEPTION 'Invalid execution mode'; END IF;
 PERFORM set_config('search_path','pg_catalog',true);
 PERFORM set_config('lock_timeout','2s',true);
 EXECUTE fp_sql INTO observed;
 IF observed IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Catalog baseline drift'; END IF;
 IF NOT ((SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)=14
 AND NOT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login')))
 OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND staging_ref='vyjocdlwfxrblusfngfq'
  AND external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' AND NOT runtime_enabled AND internal_admin_enabled)
 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND NOT enabled AND external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='seller_v3_review.pilot_control'::regclass AND conname='seller_v3_sealed_runtime' AND convalidated)
 OR EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='seller_v3_review.pilot_control'::regclass AND attname='seller_portal_enabled' AND NOT attisdropped)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)<>3
 OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login'))
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_v3_admin_login' AND rolcanlogin)
 OR (SELECT count(*) FROM pg_policy WHERE polname LIKE 'bito_v3_sealed_guard_%' AND NOT polpermissive AND polroles=ARRAY[owner_oid])<>25
 OR (SELECT count(*) FROM pg_policy WHERE polname LIKE 'bito_v3_sealed_allow_%' AND polpermissive)<>25
 OR (SELECT count(*) FROM pg_policy WHERE polname LIKE 'bito_v3_operational_%')<>50
 THEN RAISE EXCEPTION 'Closed-state prerequisites failed'; END IF;
 SELECT array_agg(v ORDER BY v) INTO targets FROM (VALUES
      ('bito_portal_private.exclusive_mandates.bito_v3_sealed_guard_select'),
      ('bito_portal_private.exclusive_release_pins.bito_v3_sealed_guard_select'),
      ('bito_portal_private.media_releases.bito_v3_sealed_guard_select'),
      ('bito_portal_private.prepared_media.bito_v3_sealed_guard_select'),
      ('bito_portal_private.prepared_media_source_bindings.bito_v3_sealed_guard_select'),
      ('bito_portal_private.publication_versions.bito_v3_sealed_guard_select'),
      ('bito_portal_private.publications.bito_v3_sealed_guard_select'),
      ('bito_portal_private.seller_permissions.bito_v3_sealed_guard_select'),
      ('public.notification_events.bito_v3_sealed_guard_insert'),
      ('public.notification_events.bito_v3_sealed_guard_select'),
      ('public.notification_events.bito_v3_sealed_guard_update'),
      ('public.notification_preferences.bito_v3_sealed_guard_select'),
      ('public.object_documenten.bito_v3_sealed_guard_select'),
      ('public.object_fotos.bito_v3_sealed_guard_select'),
      ('public.objecten.bito_v3_sealed_guard_select'),
      ('public.relatie_contactpersonen.bito_v3_sealed_guard_select'),
      ('public.relaties.bito_v3_sealed_guard_select'),
      ('public.user_roles.bito_v3_sealed_guard_select')
 ) AS t(v);
 SELECT array_agg(ns.nspname||'.'||c.relname||'.'||p.polname ORDER BY ns.nspname||'.'||c.relname||'.'||p.polname)
 INTO actual FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
 JOIN pg_policy o ON o.polrelid=p.polrelid AND o.polname=replace(p.polname,'sealed','operational')
 WHERE p.polname LIKE 'bito_v3_sealed_guard_%' AND NOT p.polpermissive
 AND position('''seller''::text' IN concat(pg_get_expr(o.polqual,o.polrelid),pg_get_expr(o.polwithcheck,o.polrelid)))>0;
 IF cardinality(actual) IS DISTINCT FROM 18 OR cardinality(targets)<>18 OR NOT (actual @> targets AND targets @> actual) THEN RAISE EXCEPTION 'Exact seller guard inventory mismatch';END IF;
 SELECT pg_get_functiondef('seller_v3_review.pilot_open()'::regprocedure) INTO original_pilot;
 SELECT pg_get_functiondef('seller_v3_review.runtime_connection_check(text,text)'::regprocedure) INTO original_gate;
 IF NOT has_function_privilege('bito_v3_seller_exec',upload_fn,'EXECUTE')
 OR NOT has_function_privilege('bito_v3_seller_exec',list_fn,'EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected baseline file grants';END IF;
 BEGIN
  ALTER TABLE seller_v3_review.pilot_control ADD COLUMN seller_portal_enabled boolean NOT NULL DEFAULT false;
  -- General immutable runtime seal stays untouched. Exact admin path stays intact.
  CREATE OR REPLACE FUNCTION seller_v3_review.runtime_connection_check(p_ref text,p_kind text)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $gate$
   SELECT coalesce(p_ref='vyjocdlwfxrblusfngfq'
    AND p_kind IN ('seller','admin','scan','transfer')
    AND session_user::text='bito_v3_'||p_kind||'_login'
    AND current_setting('role',true)='bito_v3_'||p_kind||'_exec'
    AND ((p_kind='admin' AND seller_v3_review.internal_admin_open())
      OR (p_kind='seller' AND EXISTS(SELECT 1 FROM seller_v3_review.pilot_control c
       WHERE c.singleton AND c.staging_ref=p_ref
        AND c.external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'
        AND c.seller_portal_enabled AND NOT c.runtime_enabled))),false)
  $gate$;
  CREATE OR REPLACE FUNCTION seller_v3_review.pilot_open()
  RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $pilot$
   SELECT coalesce((SELECT runtime_enabled FROM seller_v3_review.pilot_control WHERE singleton),false)
    OR seller_v3_review.internal_admin_open()
    OR seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq','seller')
  $pilot$;
  FOR entry IN SELECT ns.nspname,c.relname,p.polname,p.polcmd FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
   JOIN pg_namespace ns ON ns.oid=c.relnamespace
   WHERE ns.nspname||'.'||c.relname||'.'||p.polname=ANY(targets) ORDER BY ns.nspname,c.relname,p.polname
  LOOP
   EXECUTE format('ALTER POLICY %I ON %I.%I%s',entry.polname,entry.nspname,entry.relname,
    CASE entry.polcmd WHEN 'r' THEN ' USING ('||predicate||')'
     WHEN 'a' THEN ' WITH CHECK ('||predicate||')'
     WHEN 'w' THEN ' USING ('||predicate||') WITH CHECK ('||predicate||')' END);
   n:=n+1;
  END LOOP;
  IF n<>18 THEN RAISE EXCEPTION 'Wrong guard count';END IF;
  -- Use the original grantor; no new membership or table access.
  EXECUTE 'SET LOCAL ROLE bito_connect_v3_closed_owner';
  REVOKE EXECUTE ON FUNCTION seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea) FROM bito_v3_seller_exec;
  REVOKE EXECUTE ON FUNCTION seller_v3_review.own_intake_files(text,uuid,text,uuid) FROM bito_v3_seller_exec;
  EXECUTE 'RESET ROLE';
  IF EXISTS(SELECT 1 FROM unnest(ARRAY['bito_v3_seller_exec','bito_v3_seller_login','anon','authenticated','service_role']) r
   WHERE has_function_privilege(r,upload_fn,'EXECUTE') OR has_function_privilege(r,list_fn,'EXECUTE'))
  OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND NOT seller_portal_enabled AND NOT runtime_enabled AND internal_admin_enabled)
  OR seller_v3_review.pilot_open()
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['seller','admin','scan','transfer']) k WHERE seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq',k))
  THEN RAISE EXCEPTION 'Dormant state or file denial failed';END IF;
  EXECUTE fp_sql INTO observed;
  IF observed IS DISTINCT FROM dormant_expected
   OR NOT ((SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)=14
 AND NOT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login')))
   OR NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND NOT enabled)
   OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND NOT seller_portal_enabled AND NOT runtime_enabled AND internal_admin_enabled)
   THEN RAISE EXCEPTION 'Closed installation fingerprint or boundary mismatch'; END IF;
  IF mode='install-closed' THEN
   PERFORM set_config('bito.v3_seller_gate_rehearsal_result','PASS_INSTALLED_CLOSED; dormant fingerprint='||observed,true);
   RETURN;
  END IF;
  -- Negative flag-only probe; not a substitute for real authenticated sessions.
  UPDATE seller_v3_review.pilot_control SET seller_portal_enabled=true WHERE singleton;
  IF seller_v3_review.pilot_open()
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['seller','admin','scan','transfer']) k WHERE seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq',k))
  THEN RAISE EXCEPTION 'Flag-only authority detected'; END IF;
  UPDATE seller_v3_review.pilot_control SET seller_portal_enabled=false WHERE singleton;
  -- Explicit inverse rehearsal, while all real external connections are closed.
  FOR entry IN SELECT ns.nspname,c.relname,p.polname,p.polcmd FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
   JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname||'.'||c.relname||'.'||p.polname=ANY(targets)
  LOOP
   EXECUTE format('ALTER POLICY %I ON %I.%I%s',entry.polname,entry.nspname,entry.relname,
    CASE entry.polcmd WHEN 'r' THEN ' USING (seller_v3_review.internal_admin_open())'
     WHEN 'a' THEN ' WITH CHECK (seller_v3_review.internal_admin_open())'
     WHEN 'w' THEN ' USING (seller_v3_review.internal_admin_open()) WITH CHECK (seller_v3_review.internal_admin_open())' END);
  END LOOP;
  EXECUTE original_pilot;
  EXECUTE original_gate;
  EXECUTE 'SET LOCAL ROLE bito_connect_v3_closed_owner';
  GRANT EXECUTE ON FUNCTION seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea) TO bito_v3_seller_exec;
  GRANT EXECUTE ON FUNCTION seller_v3_review.own_intake_files(text,uuid,text,uuid) TO bito_v3_seller_exec;
  EXECUTE 'RESET ROLE';
  ALTER TABLE seller_v3_review.pilot_control DROP COLUMN seller_portal_enabled;
  EXECUTE fp_sql INTO observed;
  IF observed IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Explicit inverse fingerprint mismatch';END IF;
  -- Always unwind the entire subtransaction, including catalog metadata.
  RAISE EXCEPTION USING ERRCODE='PZ083',MESSAGE='Intentional rollback only';
 EXCEPTION WHEN SQLSTATE 'PZ083' THEN NULL;
 END;
 EXECUTE fp_sql INTO observed;
 IF observed IS DISTINCT FROM expected
 OR EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='seller_v3_review.pilot_control'::regclass AND attname='seller_portal_enabled' AND NOT attisdropped)
 OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND NOT runtime_enabled AND internal_admin_enabled)
 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND rolcanlogin)
 OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login'))
 THEN RAISE EXCEPTION 'Rollback verification failed';END IF;
 PERFORM set_config('bito.v3_seller_gate_rehearsal_result','PASS_ROLLED_BACK; 18 guards; original fingerprint restored; no activation',true);
END $rehearsal$;
SELECT current_setting('bito.v3_seller_gate_rehearsal_result',true) AS result;
