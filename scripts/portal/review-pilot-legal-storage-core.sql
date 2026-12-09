-- Review package, NOT a production migration. Execute in a transaction.
-- Prerequisites: closed external gate, reviewed baseline, exact live access definition.
SET LOCAL createrole_self_grant='set,inherit';
CREATE ROLE bito_connect_exec_pilot_legal_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_connect_exec_pilot_legal_reader;

CREATE TABLE bito_portal_private.pilot_legal_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 nda_receipt uuid NOT NULL REFERENCES bito_portal_private.onboarding_nda_evidence(id),
 account_id uuid NOT NULL REFERENCES bito_portal_private.accounts(id),
 account_revision integer NOT NULL CHECK(account_revision>=0),
 terms_release uuid NOT NULL REFERENCES bito_portal_private.agreement_document_releases(id),
 terms_hash text NOT NULL CHECK(terms_hash ~ '^[a-f0-9]{64}$'),
 privacy_release uuid NOT NULL REFERENCES bito_portal_private.agreement_document_releases(id),
 privacy_hash text NOT NULL CHECK(privacy_hash ~ '^[a-f0-9]{64}$'),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 CHECK(terms_release<>privacy_release AND terms_hash<>privacy_hash),
 UNIQUE(nda_receipt,terms_release,privacy_release)
);
ALTER TABLE bito_portal_private.pilot_legal_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.pilot_legal_evidence FORCE ROW LEVEL SECURITY;
REVOKE ALL ON bito_portal_private.pilot_legal_evidence FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON bito_portal_private.pilot_legal_evidence TO bito_connect_exec_registration_executor;
GRANT SELECT ON bito_portal_private.pilot_legal_evidence TO bito_connect_exec_pilot_legal_reader;
CREATE POLICY pilot_registration_read ON bito_portal_private.pilot_legal_evidence FOR SELECT TO bito_connect_exec_registration_executor USING (true);
CREATE POLICY pilot_registration_insert ON bito_portal_private.pilot_legal_evidence FOR INSERT TO bito_connect_exec_registration_executor WITH CHECK (true);
CREATE POLICY pilot_evidence_reader ON bito_portal_private.pilot_legal_evidence FOR SELECT TO bito_connect_exec_pilot_legal_reader USING (true);

GRANT SELECT ON bito_portal_private.agreement_document_releases,bito_portal_private.agreement_template_versions,bito_portal_private.onboarding_nda_evidence,bito_portal_private.onboarding_nda_bindings TO bito_connect_exec_pilot_legal_reader;
CREATE POLICY pilot_document_release_read ON bito_portal_private.agreement_document_releases FOR SELECT TO bito_connect_exec_pilot_legal_reader USING (template_key IN ('terms_of_use_nl','privacy_notice_nl'));
CREATE POLICY pilot_document_snapshot_read ON bito_portal_private.agreement_template_versions FOR SELECT TO bito_connect_exec_pilot_legal_reader USING (template_key IN ('terms_of_use_nl','privacy_notice_nl') AND language='nl');
CREATE POLICY pilot_nda_reader ON bito_portal_private.onboarding_nda_evidence FOR SELECT TO bito_connect_exec_pilot_legal_reader USING (true);
CREATE POLICY pilot_binding_reader ON bito_portal_private.onboarding_nda_bindings FOR SELECT TO bito_connect_exec_pilot_legal_reader USING (true);

CREATE FUNCTION bito_portal_private.pilot_legal_refs() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 WITH latest AS (
  SELECT DISTINCT ON (r.template_key) r.id,r.template_key,r.snapshot_id
  FROM bito_portal_private.agreement_document_releases r
  WHERE r.template_key IN ('terms_of_use_nl','privacy_notice_nl')
  ORDER BY r.template_key,r.official_version DESC
 ), docs AS (
  SELECT l.template_key,l.id,v.body_hash
  FROM latest l JOIN bito_portal_private.agreement_template_versions v ON v.id=l.snapshot_id AND v.template_key=l.template_key
  WHERE v.language='nl' AND v.kind||'_nl'=l.template_key AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex')
 )
 SELECT CASE WHEN count(*)=2 AND count(DISTINCT body_hash)=2 THEN
 jsonb_object_agg(CASE WHEN template_key='terms_of_use_nl' THEN 'terms' ELSE 'privacy' END,jsonb_build_object('releaseId',id,'hash',body_hash)) END FROM docs
$fn$;
CREATE FUNCTION bito_portal_private.pilot_legal_valid(p_account uuid,p_registration uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT EXISTS(
 SELECT 1 FROM bito_portal_private.pilot_legal_evidence e
 JOIN bito_portal_private.onboarding_nda_evidence n ON n.id=e.nda_receipt AND n.account_id=e.account_id AND n.account_revision=e.account_revision
 CROSS JOIN LATERAL (SELECT bito_portal_private.pilot_legal_refs() AS refs) d
 WHERE e.account_id=p_account AND e.nda_receipt=p_registration AND e.accepted_at>=n.accepted_at
 AND e.terms_release::text=d.refs->'terms'->>'releaseId' AND e.terms_hash=d.refs->'terms'->>'hash'
 AND e.privacy_release::text=d.refs->'privacy'->>'releaseId' AND e.privacy_hash=d.refs->'privacy'->>'hash')
$fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_pilot_legal_reader;
ALTER FUNCTION bito_portal_private.pilot_legal_refs() OWNER TO bito_connect_exec_pilot_legal_reader;
ALTER FUNCTION bito_portal_private.pilot_legal_valid(uuid,uuid) OWNER TO bito_connect_exec_pilot_legal_reader;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_pilot_legal_reader;
REVOKE ALL ON FUNCTION bito_portal_private.pilot_legal_refs(),bito_portal_private.pilot_legal_valid(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.pilot_legal_refs() TO bito_connect_exec_registration_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.pilot_legal_valid(uuid,uuid) TO bito_connect_exec_account_executor,bito_connect_exec_action_executor,bito_connect_exec_read_executor,bito_connect_exec_terms_executor,bito_connect_exec_preferences_executor,bito_connect_exec_receipt_executor,bito_connect_exec_live_executor;

CREATE FUNCTION bito_portal_private.runtime_pilot_onboarding(p_issuer text,p_subject text,p_cmd jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE refs jsonb; nda jsonb; e bito_portal_private.pilot_legal_evidence%rowtype; n bito_portal_private.onboarding_nda_evidence%rowtype; act text:=p_cmd->>'actie';
BEGIN
 IF jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>8192 THEN RAISE EXCEPTION 'invalid_command'; END IF;
 IF act='lezen' THEN
  IF p_cmd<>jsonb_build_object('actie','lezen') THEN RAISE EXCEPTION 'invalid_command'; END IF;
 ELSIF act='bevestigen' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>3 OR NOT(p_cmd ?& array['actie','nda','legal']) OR p_cmd->'nda'->>'actie' IS DISTINCT FROM 'bevestigen' THEN RAISE EXCEPTION 'invalid_command'; END IF;
 ELSE RAISE EXCEPTION 'invalid_command'; END IF;
 -- Serialize with existing onboarding and official document release writers.
 PERFORM pg_advisory_xact_lock(739128,1);
 PERFORM pg_advisory_xact_lock(hashtextextended('privacy_notice_nl',739145));
 PERFORM pg_advisory_xact_lock(hashtextextended('terms_of_use_nl',739145));
 refs:=bito_portal_private.pilot_legal_refs();
 IF refs IS NULL THEN RAISE EXCEPTION 'terms_not_available'; END IF;
 IF act='bevestigen' AND p_cmd->'legal' IS DISTINCT FROM refs||jsonb_build_object('termsAccepted',true) THEN RAISE EXCEPTION 'terms_revision_conflict'; END IF;
 -- Existing routine independently verifies gate, current account/revision,
 -- active platform NDA, authority and party. Same transaction: no split write.
 nda:=bito_portal_private.runtime_onboarding_nda(p_issuer,p_subject,CASE WHEN act='lezen' THEN jsonb_build_object('actie','lezen') ELSE p_cmd->'nda' END);
 IF nda->>'status'='registratieakkoord' THEN
  SELECT * INTO STRICT n FROM bito_portal_private.onboarding_nda_evidence WHERE id=(nda->>'bewijs')::uuid AND account_revision=(nda->>'accountRevision')::integer;
  IF act='bevestigen' THEN
   INSERT INTO bito_portal_private.pilot_legal_evidence(nda_receipt,account_id,account_revision,terms_release,terms_hash,privacy_release,privacy_hash)
   VALUES(n.id,n.account_id,n.account_revision,(refs->'terms'->>'releaseId')::uuid,refs->'terms'->>'hash',(refs->'privacy'->>'releaseId')::uuid,refs->'privacy'->>'hash')
   ON CONFLICT(nda_receipt,terms_release,privacy_release) DO NOTHING;
  END IF;
  SELECT * INTO e FROM bito_portal_private.pilot_legal_evidence WHERE nda_receipt=n.id AND account_id=n.account_id AND account_revision=n.account_revision AND terms_release=(refs->'terms'->>'releaseId')::uuid AND terms_hash=refs->'terms'->>'hash' AND privacy_release=(refs->'privacy'->>'releaseId')::uuid AND privacy_hash=refs->'privacy'->>'hash';
  IF e.id IS NOT NULL THEN
   RETURN jsonb_build_object('nda',nda,'legal',refs||jsonb_build_object('bewijs',e.id,'ndaBewijs',n.id,'datum',e.accepted_at,'termsAccepted',true));
  END IF;
  IF act='bevestigen' THEN RAISE EXCEPTION 'terms_revision_conflict'; END IF;
  -- Legacy or superseded receipt is not a successful combined registration.
  nda:=nda||jsonb_build_object('status','akkoord_verplicht','bewijs',null,'datum',null,'partij',null);
 END IF;
 RETURN jsonb_build_object('nda',nda,'legal',null);
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_registration_executor;
ALTER FUNCTION bito_portal_private.runtime_pilot_onboarding(text,text,jsonb) OWNER TO bito_connect_exec_registration_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_registration_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_pilot_onboarding(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_pilot_onboarding(text,text,jsonb) TO bito_portal_onboarding_worker;

-- Approval and reactivation both write the approved account state. The existing
-- approval routines establish binding before the update. Never grant a new
-- transport write privilege or replace their verified source checks.
CREATE FUNCTION bito_portal_private.require_pilot_legal_on_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE binding record;
BEGIN
 IF NEW.status='goedgekeurd' THEN
  SELECT b.registration_id,b.relation_id,b.contact_id,b.approved_revision INTO binding FROM bito_portal_private.onboarding_nda_bindings b
  WHERE b.account_id=NEW.id ORDER BY b.approved_revision DESC LIMIT 1;
  IF binding.registration_id IS NULL OR binding.relation_id IS DISTINCT FROM NEW.relatie_id OR binding.contact_id IS DISTINCT FROM NEW.contactpersoon_id OR (OLD.status='in_beoordeling' AND binding.approved_revision IS DISTINCT FROM NEW.revision) OR NOT bito_portal_private.pilot_legal_valid(NEW.id,binding.registration_id) THEN RAISE EXCEPTION 'pilot_legal_required' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.require_pilot_legal_on_approval() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.require_pilot_legal_on_approval() TO bito_connect_exec_account_executor;
CREATE TRIGGER pilot_require_legal_on_approval BEFORE UPDATE ON bito_portal_private.accounts FOR EACH ROW EXECUTE FUNCTION bito_portal_private.require_pilot_legal_on_approval();

-- Exact reviewed live-access definition only. Preserve original owner, ACL,
-- volatility, security mode, party/contact checks. Never replace a changed body.
DO $guard$
DECLARE d text; next_d text;
BEGIN
 d:=pg_get_functiondef('bito_portal_private.runtime_live_access(text,text,text)'::regprocedure);
 IF encode(sha256(convert_to(d,'UTF8')),'hex')<>'c581c2cf2349b4f38e86df42c1ab010860a836ebf8cf2a046c36911d25d6c08c' THEN RAISE EXCEPTION 'live_access_definition_changed'; END IF;
 next_d:=replace(d,'select b.relation_id,b.contact_id,b.verified_party','select b.relation_id,b.contact_id,b.verified_party,b.registration_id');
 next_d:=replace(next_d,'where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status=''goedgekeurd''','where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status=''goedgekeurd'' and bito_portal_private.pilot_legal_valid(a.id,b.registration_id)');
 IF next_d=d OR position('pilot_legal_valid(a.id,b.registration_id)' in next_d)=0 OR position('b.verified_party,b.registration_id' in next_d)=0 THEN RAISE EXCEPTION 'live_access_patch_failed'; END IF;
 EXECUTE next_d;
END $guard$;
