-- ROLLBACK ONLY. Exact CRM project connection must be independently verified by operator.
-- Never use for permanent installation. No synthetic rows, provider calls, live gate changes.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 OR to_regnamespace('bito_portal_private') IS NULL OR to_regnamespace('bito_connect_auth') IS NOT NULL
 OR (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='bito_portal_private') IS DISTINCT FROM 'postgres'
 THEN RAISE EXCEPTION 'Wrong target or installer'; END IF;
END $guard$;
LOCK TABLE bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.pilot_legal_evidence IN SHARE MODE;
DO $baseline$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%' AND rolcanlogin)<>7
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.pilot_legal_evidence'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.terms_versions'::regclass AND relrowsecurity)
 OR md5(pg_get_functiondef('bito_portal_private.pilot_legal_valid(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b15388f57b8e103d74de9ff269400b1f'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_live_access(text,text,text)'::regprocedure)) IS DISTINCT FROM '4810f606d4afa2b66a243c7851405235'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'c1c1da8dbaae6575b4971ff134009964'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b962de6f79799301029e082f08ff62e0'
 THEN RAISE EXCEPTION 'Closed production invariants changed'; END IF;
 IF to_regprocedure('bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND policyname='review_proof_nda_versions')
 OR has_table_privilege('bito_connect_exec_pilot_legal_reader','bito_portal_private.terms_versions','SELECT')
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND pg_has_role(current_user,oid,'SET') AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>3
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_receipt_reader','bito_portal_v2_history') AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>2
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_portal_receipt_reader' AND NOT rolcanlogin)
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_portal_v2_history' AND rolcanlogin)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_schema_privilege(oid,'bito_portal_private','USAGE'))
 THEN RAISE EXCEPTION 'Unexpected production baseline'; END IF;
END $baseline$;
-- BEGIN EXACT REVIEWED DDL
SET LOCAL createrole_self_grant='set,inherit';
-- Only the restricted historical projection executor gains a new table read,
-- limited by forced RLS to platform NDA versions. Existing reader/admin
-- executors retain their established scope, and transports get EXECUTE only.
GRANT SELECT ON bito_portal_private.terms_versions TO bito_connect_exec_pilot_legal_reader;
CREATE POLICY review_proof_nda_versions ON bito_portal_private.terms_versions FOR SELECT TO bito_connect_exec_pilot_legal_reader USING(kind='platform_nda' AND object_id IS NULL);
-- Projection is private to the two executor roles; never grant it to a transport.
CREATE FUNCTION bito_portal_private.review_pilot_proof_projection(p_registration uuid,p_account uuid,p_proof uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT jsonb_build_object('proof',jsonb_build_object(
 'nda',jsonb_build_object('status','registratieakkoord','accountRevision',n.account_revision,'versie',v.id,'nummer',v.version_no,'hash',n.terms_hash,'tekst',v.terms,'geldigTot',v.valid_until,'bewijs',n.id,'datum',n.accepted_at,'partij',n.party,'toegang',false),
 'legal',jsonb_build_object('bewijs',e.id,'ndaBewijs',n.id,'datum',e.accepted_at,'termsAccepted',true,'terms',jsonb_build_object('releaseId',tr.id,'hash',e.terms_hash),'privacy',jsonb_build_object('releaseId',pr.id,'hash',e.privacy_hash))),
 'documents',jsonb_build_object('terms',jsonb_build_object('releaseId',tr.id,'version',tr.official_version,'title',tv.title,'text',tv.body,'hash',tv.body_hash),'privacy',jsonb_build_object('releaseId',pr.id,'version',pr.official_version,'title',pv.title,'text',pv.body,'hash',pv.body_hash)))
 FROM bito_portal_private.pilot_legal_evidence e
 JOIN bito_portal_private.onboarding_nda_evidence n ON n.id=e.nda_receipt AND n.account_id=e.account_id AND n.account_revision=e.account_revision
 JOIN bito_portal_private.terms_versions v ON v.id=n.version_id AND v.terms_hash=n.terms_hash AND v.kind='platform_nda' AND v.object_id IS NULL
 JOIN bito_portal_private.agreement_document_releases tr ON tr.id=e.terms_release AND tr.template_key='terms_of_use_nl'
 JOIN bito_portal_private.agreement_template_versions tv ON tv.id=tr.snapshot_id AND tv.template_key=tr.template_key AND tv.kind='terms_of_use' AND tv.language='nl' AND tv.body_hash=e.terms_hash
 JOIN bito_portal_private.agreement_document_releases pr ON pr.id=e.privacy_release AND pr.template_key='privacy_notice_nl'
 JOIN bito_portal_private.agreement_template_versions pv ON pv.id=pr.snapshot_id AND pv.template_key=pr.template_key AND pv.kind='privacy_notice' AND pv.language='nl' AND pv.body_hash=e.privacy_hash
 WHERE e.id=p_proof AND n.id=p_registration AND n.account_id=p_account AND n.authority_attested
 AND e.accepted_at>=n.accepted_at AND n.accepted_at>=v.valid_from AND (v.valid_until IS NULL OR n.accepted_at<v.valid_until)
 AND tr.released_at<=e.accepted_at AND pr.released_at<=e.accepted_at
 AND n.terms_hash=encode(sha256(convert_to(v.terms,'UTF8')),'hex')
 AND e.terms_hash=encode(sha256(convert_to(tv.body,'UTF8')),'hex')
 AND e.privacy_hash=encode(sha256(convert_to(pv.body,'UTF8')),'hex')
$fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_pilot_legal_reader;
ALTER FUNCTION bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid) OWNER TO bito_connect_exec_pilot_legal_reader;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_pilot_legal_reader;
REVOKE ALL ON FUNCTION bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid) TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;

CREATE FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(p_issuer text,p_subject text,p_email text,p_proof uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF p_proof IS NULL OR bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) IS DISTINCT FROM true THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT q.payload INTO result FROM bito_portal_private.accounts a
 JOIN bito_portal_private.onboarding_nda_bindings b ON b.account_id=a.id AND b.relation_id=a.relatie_id AND b.contact_id=a.contactpersoon_id
 CROSS JOIN LATERAL (SELECT bito_portal_private.review_pilot_proof_projection(b.registration_id,a.id,p_proof) AS payload) q
 WHERE a.identity_issuer=p_issuer AND a.identity_subject=p_subject AND a.status='goedgekeurd' AND q.payload IS NOT NULL AND q.payload->'proof'->'nda'->'partij'=b.verified_party;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
CREATE FUNCTION bito_portal_private.runtime_pilot_relation_registration_proof(p_actor uuid,p_relation uuid,p_proof uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF p_relation IS NULL OR p_proof IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role='admin') OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_relation) THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT q.payload INTO result FROM bito_portal_private.onboarding_nda_bindings b
 CROSS JOIN LATERAL (SELECT bito_portal_private.review_pilot_proof_projection(b.registration_id,b.account_id,p_proof) AS payload) q
 WHERE b.relation_id=p_relation AND q.payload IS NOT NULL AND q.payload->'proof'->'nda'->'partij'=b.verified_party;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;
ALTER FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid) OWNER TO bito_connect_exec_receipt_executor;
ALTER FUNCTION bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) OWNER TO bito_connect_exec_internal_history_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid),bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Fixture copies of the existing two production transports. No login changes.
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid) TO bito_portal_receipt_reader;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) TO bito_portal_v2_history;

CREATE FUNCTION bito_portal_private.review_pilot_proof_refs(p_registration uuid,p_account uuid,p_party jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 SELECT coalesce(jsonb_agg(q.item ORDER BY q.accepted_at DESC,q.id),'[]'::jsonb) INTO result FROM (
  SELECT e.id,e.accepted_at,jsonb_build_object('bewijs',e.id,'ndaBewijs',e.nda_receipt,'datum',e.accepted_at,'termsVersion',(x.payload->'documents'->'terms'->>'version')::integer,'privacyVersion',(x.payload->'documents'->'privacy'->>'version')::integer) item
  FROM bito_portal_private.pilot_legal_evidence e
  CROSS JOIN LATERAL (SELECT bito_portal_private.review_pilot_proof_projection(p_registration,p_account,e.id) AS payload) x
  WHERE e.nda_receipt=p_registration AND e.account_id=p_account AND x.payload IS NOT NULL AND x.payload->'proof'->'nda'->'partij'=p_party
  ORDER BY e.accepted_at DESC,e.id LIMIT 26
 ) q;
 IF jsonb_array_length(result)>25 THEN RAISE EXCEPTION 'registration_proof_reference_overflow'; END IF;
 RETURN result;
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_pilot_legal_reader;
ALTER FUNCTION bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb) OWNER TO bito_connect_exec_pilot_legal_reader;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_pilot_legal_reader;
REVOKE ALL ON FUNCTION bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb) TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;

CREATE FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(p_issuer text,p_subject text,p_email text,p_registration uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF p_registration IS NULL OR bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) IS DISTINCT FROM true THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT bito_portal_private.review_pilot_proof_refs(b.registration_id,a.id,b.verified_party) INTO result
 FROM bito_portal_private.accounts a JOIN bito_portal_private.onboarding_nda_bindings b ON b.account_id=a.id AND b.relation_id=a.relatie_id AND b.contact_id=a.contactpersoon_id
 WHERE a.identity_issuer=p_issuer AND a.identity_subject=p_subject AND a.status='goedgekeurd' AND b.registration_id=p_registration;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
CREATE FUNCTION bito_portal_private.runtime_pilot_relation_registration_refs(p_actor uuid,p_relation uuid,p_registration uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF p_relation IS NULL OR p_registration IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role='admin') OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_relation) THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT bito_portal_private.review_pilot_proof_refs(b.registration_id,b.account_id,b.verified_party) INTO result FROM bito_portal_private.onboarding_nda_bindings b
 WHERE b.relation_id=p_relation AND b.registration_id=p_registration;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;
ALTER FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid) OWNER TO bito_connect_exec_receipt_executor;
ALTER FUNCTION bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) OWNER TO bito_connect_exec_internal_history_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid),bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid) TO bito_portal_receipt_reader;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) TO bito_portal_v2_history;
-- END EXACT REVIEWED DDL
DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%' AND rolcanlogin)<>7
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.pilot_legal_evidence'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.terms_versions'::regclass AND relrowsecurity)
 OR md5(pg_get_functiondef('bito_portal_private.pilot_legal_valid(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b15388f57b8e103d74de9ff269400b1f'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_live_access(text,text,text)'::regprocedure)) IS DISTINCT FROM '4810f606d4afa2b66a243c7851405235'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'c1c1da8dbaae6575b4971ff134009964'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b962de6f79799301029e082f08ff62e0'
 THEN RAISE EXCEPTION 'Closed production invariants changed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_pilot_legal_reader')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor') AND has_function_privilege(oid,'bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_pilot_legal_reader','bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor')))
 OR NOT has_function_privilege('bito_connect_exec_receipt_executor','bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_connect_exec_internal_history_executor','bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: review_pilot_proof_projection(uuid,uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_pilot_legal_reader')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor') AND has_function_privilege(oid,'bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_pilot_legal_reader','bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor')))
 OR NOT has_function_privilege('bito_connect_exec_receipt_executor','bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('bito_connect_exec_internal_history_executor','bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: review_pilot_proof_refs(uuid,uuid,jsonb)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_receipt_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_receipt_reader') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_portal_receipt_reader')))
 OR NOT has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_own_registration_proof(text,text,text,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_receipt_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_receipt_reader') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_portal_receipt_reader')))
 OR NOT has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_own_registration_refs(text,text,text,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_internal_history_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_v2_history') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_internal_history_executor','bito_portal_v2_history')))
 OR NOT has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_internal_history_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_v2_history') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_internal_history_executor','bito_portal_v2_history')))
 OR NOT has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'; END IF;
 IF NOT has_table_privilege('bito_connect_exec_pilot_legal_reader','bito_portal_private.terms_versions','SELECT')
 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename='terms_versions' AND policyname='review_proof_nda_versions' AND cmd='SELECT' AND roles=ARRAY['bito_connect_exec_pilot_legal_reader']::name[])
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader') AND has_schema_privilege(oid,'bito_portal_private','CREATE'))
 THEN RAISE EXCEPTION 'Unexpected post-install privileges'; END IF;
 -- Closed external and absent CRM identity must both deny (not return empty data).
 BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_refs('invalid','invalid','invalid',gen_random_uuid()); RAISE EXCEPTION 'External listing accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof('invalid','invalid','invalid',gen_random_uuid()); RAISE EXCEPTION 'External proof accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_refs(gen_random_uuid(),gen_random_uuid(),gen_random_uuid()); RAISE EXCEPTION 'Unbound CRM listing accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_proof(gen_random_uuid(),gen_random_uuid(),gen_random_uuid()); RAISE EXCEPTION 'Unbound CRM proof accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $verify$;
SELECT 'PILOT_PROOF_CLOSED_REHEARSAL_PASS' AS result;
ROLLBACK;
-- Separate read-only verification after execution is mandatory.
