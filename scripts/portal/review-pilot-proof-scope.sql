-- DISPOSABLE REVIEW ONLY. Not an installable production migration.
-- Requires the reviewed legal-storage core and the companion synthetic fixture.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres' OR session_user<>'postgres' THEN RAISE EXCEPTION 'Disposable target required'; END IF;
END $guard$;
SET LOCAL createrole_self_grant='set,inherit';
CREATE ROLE bito_review_proof_external NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE bito_review_proof_internal NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_review_proof_external,bito_review_proof_internal;
GRANT USAGE ON SCHEMA public TO bito_review_proof_internal;
GRANT SELECT ON bito_portal_private.terms_versions TO bito_connect_exec_pilot_legal_reader;
CREATE POLICY review_proof_nda_versions ON bito_portal_private.terms_versions FOR SELECT TO bito_connect_exec_pilot_legal_reader USING(kind='platform_nda' AND object_id IS NULL);
GRANT SELECT(id,identity_issuer,identity_subject,status,relatie_id,contactpersoon_id) ON bito_portal_private.accounts TO bito_review_proof_external;
CREATE POLICY review_proof_account_read ON bito_portal_private.accounts FOR SELECT TO bito_review_proof_external USING(true);
GRANT SELECT ON bito_portal_private.onboarding_nda_bindings TO bito_review_proof_external,bito_review_proof_internal;
CREATE POLICY review_proof_binding_read ON bito_portal_private.onboarding_nda_bindings FOR SELECT TO bito_review_proof_external,bito_review_proof_internal USING(true);
GRANT SELECT(user_id,role) ON public.user_roles TO bito_review_proof_internal;
CREATE POLICY review_proof_admin_read ON public.user_roles FOR SELECT TO bito_review_proof_internal USING(role='admin');
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_live_access(text,text,text) TO bito_review_proof_external;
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
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid) TO bito_review_proof_external,bito_review_proof_internal;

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
 IF p_relation IS NULL OR p_proof IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role='admin') THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 SELECT q.payload INTO result FROM bito_portal_private.onboarding_nda_bindings b
 CROSS JOIN LATERAL (SELECT bito_portal_private.review_pilot_proof_projection(b.registration_id,b.account_id,p_proof) AS payload) q
 WHERE b.relation_id=p_relation AND q.payload IS NOT NULL AND q.payload->'proof'->'nda'->'partij'=b.verified_party;
 IF result IS NULL THEN RAISE EXCEPTION 'registration_proof_not_available' USING ERRCODE='42501'; END IF;
 RETURN result;
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_review_proof_external,bito_review_proof_internal;
ALTER FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid) OWNER TO bito_review_proof_external;
ALTER FUNCTION bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) OWNER TO bito_review_proof_internal;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_review_proof_external,bito_review_proof_internal;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid),bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Synthetic NOLOGIN transport roles only. No actual portal roles changed.
GRANT USAGE ON SCHEMA bito_portal_private TO bito_review_transport_own,bito_review_transport_crm;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid) TO bito_review_transport_own;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid) TO bito_review_transport_crm;
