-- REVIEW PACKAGE ONLY. Do not execute against production without approval.
-- A separate versioned source; v1 is unchanged. No table or role changes.
-- This candidate is deliberately NOT executable by authenticated/anon.
-- Future reviewed installation must explicitly grant only authenticated EXECUTE
-- after rollback-only validation of session checks, RLS, completeness and ACLs.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
DO $preflight$
DECLARE v1 oid := to_regprocedure('public.bito_matching_https_source_v1(uuid)');
BEGIN
 IF to_regprocedure('public.bito_matching_https_source_v2(uuid)') IS NOT NULL
 OR v1 IS NULL OR session_user::text='authenticator'
 THEN RAISE EXCEPTION 'Preflight: unexpected existing function or session'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=v1
   AND NOT p.prosecdef AND p.provolatile='s'
   AND md5(pg_get_functiondef(p.oid))='c075b937ea53664ec019f7818c20d2c1'
   AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 THEN RAISE EXCEPTION 'Preflight: V1 contract drift'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relrowsecurity AND c.relname IN
   ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline',
   'relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten'))<>8
 THEN RAISE EXCEPTION 'Preflight: RLS drift'; END IF;
 -- Resolve every new column and its expression without returning customer data.
 PERFORM jsonb_build_array(o.id,o.bouwjaar,o.oppervlakte,o.oppervlakte_gbo,
  o.oppervlakte_bvo,o.oppervlakte_vvo,o.energielabel_v2,o.verhuurstatus,o.leegstand_pct)
 FROM public.objecten o WHERE false;
 PERFORM jsonb_build_array(p.id,p.relatie_id,p.status,p.bouwjaar_min,p.bouwjaar_max,
  p.oppervlakte_min,p.oppervlakte_max,p.energielabel_min,p.verhuur_voorkeur,
  p.leegstand_max_pct,p.walt_min)
 FROM public.zoekprofielen p WHERE false;
END;
$preflight$;
CREATE FUNCTION public.bito_matching_https_source_v2(p_object_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  base jsonb;
  object_extra jsonb;
  profile_extra jsonb;
  result jsonb;
BEGIN
  -- Same transaction snapshot (STABLE), same caller, same v1 authorization.
  -- No direct supplemental reads before v1 has authenticated this session.
  base := public.bito_matching_https_source_v1(p_object_id);
  IF base->>'schema' IS DISTINCT FROM 'bito-matching-source-v1'
    OR base->>'complete' IS DISTINCT FROM 'true'
    OR base->>'actor' IS DISTINCT FROM auth.uid()::text
    OR base->>'object_id' IS DISTINCT FROM p_object_id::text
  THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='22023'; END IF;

  SELECT jsonb_build_object(
    'id',o.id,'bouwjaar',o.bouwjaar,'oppervlakte',o.oppervlakte,
    'oppervlakte_gbo',o.oppervlakte_gbo,'oppervlakte_bvo',o.oppervlakte_bvo,
    'oppervlakte_vvo',o.oppervlakte_vvo,'energielabel_v2',o.energielabel_v2,
    'verhuurstatus',o.verhuurstatus,'leegstand_pct',o.leegstand_pct
  ) INTO STRICT object_extra
  FROM public.objecten o
  WHERE o.id=p_object_id AND o.soft_deleted_at IS NULL;
  IF object_extra->'leegstand_pct' IS DISTINCT FROM base->'object'->0->'leegstand_pct'
  THEN RAISE EXCEPTION 'Source changed' USING ERRCODE='22023'; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',p.id,'relatie_id',p.relatie_id,'status',p.status,
    'bouwjaar_min',p.bouwjaar_min,'bouwjaar_max',p.bouwjaar_max,
    'oppervlakte_min',p.oppervlakte_min,'oppervlakte_max',p.oppervlakte_max,
    'energielabel_min',p.energielabel_min,'verhuur_voorkeur',p.verhuur_voorkeur,
    'leegstand_max_pct',p.leegstand_max_pct,'walt_min',p.walt_min
  ) ORDER BY v.ord),'[]'::jsonb) INTO profile_extra
  FROM jsonb_array_elements(base->'profiles') WITH ORDINALITY AS v(item,ord)
  JOIN public.zoekprofielen p ON p.id=(v.item->>'id')::uuid
    AND p.relatie_id=(v.item->>'relatie_id')::uuid
    AND p.status::text=v.item->>'status';
  IF jsonb_array_length(profile_extra) IS DISTINCT FROM jsonb_array_length(base->'profiles')
  THEN RAISE EXCEPTION 'Incomplete supplemental source' USING ERRCODE='22023'; END IF;

  -- Surface basis and hard/soft rule confirmation are not established by
  -- these columns. No inference and no new scoring authorization here.
  result := jsonb_build_object(
    'schema','bito-matching-extended-source-v2','base',base,
    'object_extra',object_extra,'profile_extra',profile_extra,
    'area_basis',NULL,'criteria_confirmation',NULL
  );
  IF octet_length(result::text)>8388608 THEN
    RAISE EXCEPTION 'Source exceeds limits' USING ERRCODE='22023';
  END IF;
  RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION public.bito_matching_https_source_v2(uuid) FROM PUBLIC, anon, authenticated, service_role;
-- Intentionally no GRANT. No persistent installation in this review package.
DO $checks$
DECLARE v2 oid := to_regprocedure('public.bito_matching_https_source_v2(uuid)');
BEGIN
 IF v2 IS NULL OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=v2
   AND NOT p.prosecdef AND p.provolatile='s'
   AND p.prorettype='jsonb'::regtype
   AND 'search_path=""'=ANY(p.proconfig))
 THEN RAISE EXCEPTION 'V2 properties invalid'; END IF;
 IF has_function_privilege('anon',v2,'EXECUTE')
 OR has_function_privilege('authenticated',v2,'EXECUTE')
 OR has_function_privilege('service_role',v2,'EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   WHERE p.oid=v2 AND a.grantee=0 AND a.privilege_type='EXECUTE')
 THEN RAISE EXCEPTION 'V2 unexpected execute grant'; END IF;
 -- As database owner, without a verified HTTP session, the wrapper must
 -- reject before doing any supplemental read. No impersonation or JWT fabrication.
 BEGIN
   PERFORM public.bito_matching_https_source_v2(NULL::uuid);
   RAISE EXCEPTION 'Unexpected success without authorized HTTP session';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p
 WHERE p.oid=to_regprocedure('public.bito_matching_https_source_v1(uuid)'))
 IS DISTINCT FROM 'c075b937ea53664ec019f7818c20d2c1'
 THEN RAISE EXCEPTION 'V1 changed'; END IF;
END;
$checks$;
SELECT 'rollback_trial_assertions_passed_not_authenticated_runtime' AS result;
ROLLBACK;
