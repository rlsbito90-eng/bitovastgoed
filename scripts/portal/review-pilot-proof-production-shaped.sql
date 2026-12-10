-- Production-shaped candidate, deliberately restricted to disposable CI.
-- This is NOT a live migration. Do not remove the guard to install it.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres' OR session_user<>'postgres' THEN RAISE EXCEPTION 'Disposable target required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE singleton AND enabled IS FALSE AND external_issuer IS NULL) OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence) THEN RAISE EXCEPTION 'Closed empty rehearsal required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR has_schema_privilege(oid,'bito_portal_private','CREATE'))) THEN RAISE EXCEPTION 'Unsafe existing executor'; END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader'))<>3 THEN RAISE EXCEPTION 'Missing executor'; END IF;
 IF NOT has_function_privilege('bito_connect_exec_receipt_executor','bito_portal_private.runtime_live_access(text,text,text)','EXECUTE') OR (SELECT prosecdef FROM pg_proc WHERE oid='bito_portal_private.runtime_live_access(text,text,text)'::regprocedure) THEN RAISE EXCEPTION 'Expected invoker live access'; END IF;
 IF has_table_privilege('bito_connect_exec_pilot_legal_reader','bito_portal_private.terms_versions','SELECT') THEN RAISE EXCEPTION 'Unexpected existing NDA permission'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_portal_receipt_reader','bito_portal_v2_history') AND (rolsuper OR rolbypassrls OR has_schema_privilege(oid,'bito_portal_private','CREATE') OR has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT'))) THEN RAISE EXCEPTION 'Unsafe transport'; END IF;
END $guard$;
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
