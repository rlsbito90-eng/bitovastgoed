-- Exact inverse of closed installation 0c42e5cc47fef59c965699d2a4713c8f0f85ee56.
-- Execute only after closing all external roles and gates, with explicit restore approval.
-- Does not remove business records or change account data, login roles or hosting.
DO $restore$
DECLARE
 expected constant text:='0b0affd4fa1daee24995402b0e70404f';
 fp_sql constant text:=$fingerprint$SELECT md5(coalesce((SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polcmd,p.polpermissive,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) ORDER BY n.nspname,c.relname,p.polname)::text FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE p.polname LIKE 'bito_v3_sealed_%' OR p.polname LIKE 'bito_v3_operational_%'),'')||'|'||coalesce((SELECT jsonb_agg(jsonb_build_array(p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),p.proowner,p.proacl) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))::text FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='seller_v3_review' AND p.proname IN ('pilot_open','runtime_connection_check','internal_admin_open','own_intake_files','upload_intake_file','storage_worker_gateway_job','storage_worker_allowed')),'')||'|'||coalesce((SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid),convalidated) ORDER BY conname)::text FROM pg_constraint WHERE conrelid='seller_v3_review.pilot_control'::regclass),'')||'|'||(SELECT relacl::text FROM pg_class WHERE oid='seller_v3_review.pilot_control'::regclass))$fingerprint$;
 observed text; targets text[]; entry record;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres'
 OR current_setting('bito.v3_target_project',true) IS DISTINCT FROM 'vyjocdlwfxrblusfngfq'
 OR current_setting('bito.v3_seller_gate_mode',true) IS DISTINCT FROM 'restore-closed'
 THEN RAISE EXCEPTION 'Wrong review target, role or restore mode'; END IF;
 PERFORM set_config('search_path','pg_catalog',true);
 PERFORM set_config('lock_timeout','2s',true);
 EXECUTE fp_sql INTO observed;
 IF observed IS DISTINCT FROM '9161b467dd1ffc95241511a51e47f82e'
 OR NOT ((SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)=14
 AND NOT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login')))
 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND NOT enabled AND external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1')
 OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND NOT seller_portal_enabled AND NOT runtime_enabled AND internal_admin_enabled AND staging_ref='vyjocdlwfxrblusfngfq' AND external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1')
 THEN RAISE EXCEPTION 'Restore closed-state prerequisites failed'; END IF;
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

  -- Explicit inverse rehearsal, while all real external connections are closed.
  FOR entry IN SELECT ns.nspname,c.relname,p.polname,p.polcmd FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
   JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname||'.'||c.relname||'.'||p.polname=ANY(targets)
  LOOP
   EXECUTE format('ALTER POLICY %I ON %I.%I%s',entry.polname,entry.nspname,entry.relname,
    CASE entry.polcmd WHEN 'r' THEN ' USING (seller_v3_review.internal_admin_open())'
     WHEN 'a' THEN ' WITH CHECK (seller_v3_review.internal_admin_open())'
     WHEN 'w' THEN ' USING (seller_v3_review.internal_admin_open()) WITH CHECK (seller_v3_review.internal_admin_open())' END);
  END LOOP;
  EXECUTE $original_pilot$CREATE OR REPLACE FUNCTION seller_v3_review.pilot_open()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
   select coalesce((select runtime_enabled from seller_v3_review.pilot_control where singleton),false)
    or seller_v3_review.internal_admin_open()
  $function$
$original_pilot$;
  EXECUTE $original_gate$CREATE OR REPLACE FUNCTION seller_v3_review.runtime_connection_check(p_ref text, p_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
   select coalesce(p_ref='vyjocdlwfxrblusfngfq' and p_kind in ('seller','admin','scan','transfer')
    and session_user::text='bito_v3_'||p_kind||'_login'
    and current_setting('role',true)='bito_v3_'||p_kind||'_exec'
    and (exists(select 1 from seller_v3_review.pilot_control c where c.singleton
      and c.staging_ref=p_ref and c.external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and c.runtime_enabled)
      or (p_kind='admin' and seller_v3_review.internal_admin_open())),false)
  $function$
$original_gate$;
  EXECUTE 'SET LOCAL ROLE bito_connect_v3_closed_owner';
  GRANT EXECUTE ON FUNCTION seller_v3_review.upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea) TO bito_v3_seller_exec;
  GRANT EXECUTE ON FUNCTION seller_v3_review.own_intake_files(text,uuid,text,uuid) TO bito_v3_seller_exec;
  EXECUTE 'RESET ROLE';
  ALTER TABLE seller_v3_review.pilot_control DROP COLUMN seller_portal_enabled;
  EXECUTE fp_sql INTO observed;
  IF observed IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Explicit inverse fingerprint mismatch';END IF;

 IF NOT ((SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)=14
 AND NOT EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename IN ('bito_portal_production_gate','bito_portal_registration','bito_portal_live_access','bito_portal_budget_worker','bito_portal_offer_reader','bito_portal_action_worker','bito_portal_terms_worker','bito_portal_onboarding_worker','bito_portal_receipt_reader','bito_portal_seller_worker','bito_portal_preferences_worker','bito_v3_seller_login','bito_v3_scan_login','bito_v3_transfer_login')))
 OR NOT EXISTS(SELECT 1 FROM seller_v3_review.pilot_control WHERE singleton AND NOT runtime_enabled AND internal_admin_enabled)
 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='seller_v3_review.pilot_control'::regclass AND attname='seller_portal_enabled' AND NOT attisdropped)
 THEN RAISE EXCEPTION 'Restore boundary check failed'; END IF;
 PERFORM set_config('bito.v3_seller_gate_restore_result','PASS_RESTORED_CLOSED; original fingerprint='||observed,true);
END $restore$;
SELECT current_setting('bito.v3_seller_gate_restore_result',true) AS result;
