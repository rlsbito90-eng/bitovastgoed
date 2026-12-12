-- PERMANENT READ ACTIVATION CANDIDATE. Separate explicit execution approval required.
-- Only V2 EXECUTE for authenticated; V1's internal user and session checks remain mandatory.
-- This is a database-wide function grant, not a Vercel-preview-only grant.
-- No DML, new function definitions, policy changes, or production deployment.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
DO $pre$
DECLARE v1 oid := to_regprocedure('public.bito_matching_https_source_v1(uuid)');
        v2 oid := to_regprocedure('public.bito_matching_https_source_v2(uuid)');
BEGIN
 IF v1 IS NULL OR v2 IS NULL OR session_user::text='authenticator' THEN RAISE EXCEPTION 'Invalid preflight'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=v1 AND NOT p.prosecdef AND p.provolatile='s' AND md5(pg_get_functiondef(p.oid))='c075b937ea53664ec019f7818c20d2c1' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=v2 AND NOT p.prosecdef AND p.provolatile='s' AND md5(pg_get_functiondef(p.oid))='a73a8cb261c92acc7e890a7072bfb6b0' AND p.proacl::text='{postgres=X/postgres}')
 THEN RAISE EXCEPTION 'Function contract drift'; END IF;
 IF has_function_privilege('authenticated',v2,'EXECUTE') OR has_function_privilege('anon',v2,'EXECUTE') OR has_function_privilege('service_role',v2,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected existing grant'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity AND c.relname IN ('objecten','zoekprofielen','relaties','relatie_contactpersonen','object_pipeline','relatie_rendementscriteria','relatie_risicovoorkeuren','relatie_object_matchbesluiten'))<>8 THEN RAISE EXCEPTION 'RLS drift'; END IF;
END;
$pre$;
GRANT EXECUTE ON FUNCTION public.bito_matching_https_source_v2(uuid) TO authenticated;
DO $post$
DECLARE v2 oid := to_regprocedure('public.bito_matching_https_source_v2(uuid)');
BEGIN
 IF NOT has_function_privilege('authenticated',v2,'EXECUTE')
 OR has_function_privilege('authenticated',v2,'EXECUTE WITH GRANT OPTION')
 OR has_function_privilege('anon',v2,'EXECUTE')
 OR has_function_privilege('service_role',v2,'EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=v2 AND (a.grantee=0 OR a.is_grantable AND a.grantee<>p.proowner))
 THEN RAISE EXCEPTION 'Unexpected grant'; END IF;
END;
$post$;
-- Actual session_user is still the operator, not PostgREST authenticator.
-- Role simulation only verifies denial, never impersonates an actual user.
SET LOCAL ROLE authenticated;
DO $deny$
BEGIN
 BEGIN
  PERFORM public.bito_matching_https_source_v2(NULL::uuid);
  RAISE EXCEPTION 'Unexpected success without valid HTTP session';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END;
$deny$;
RESET ROLE;
SELECT 'v2_permanent_read_grant_assertions_passed_not_authenticated_runtime' AS result;
COMMIT;
