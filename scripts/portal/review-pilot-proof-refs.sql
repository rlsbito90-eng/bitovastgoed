-- DISPOSABLE REVIEW ONLY. Append after the reviewed individual proof functions.
DO $$ BEGIN IF current_database()<>'portal_ci' OR current_user<>'postgres' OR session_user<>'postgres' THEN RAISE EXCEPTION 'Disposable target required'; END IF; END $$;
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
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb) TO bito_review_proof_external,bito_review_proof_internal;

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
 IF p_relation IS NULL OR p_registration IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role='admin') THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT bito_portal_private.review_pilot_proof_refs(b.registration_id,b.account_id,b.verified_party) INTO result FROM bito_portal_private.onboarding_nda_bindings b
 WHERE b.relation_id=p_relation AND b.registration_id=p_registration;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_review_proof_external,bito_review_proof_internal;
ALTER FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid) OWNER TO bito_review_proof_external;
ALTER FUNCTION bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) OWNER TO bito_review_proof_internal;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_review_proof_external,bito_review_proof_internal;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid),bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid) TO bito_review_transport_own;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid) TO bito_review_transport_crm;
