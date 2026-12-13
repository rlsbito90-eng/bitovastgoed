-- DISPOSABLE REVIEW ONLY. Exact reviewed source -> rendered object fee ->
-- immutable publication pin -> actual receipt. No new production grants.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer'
 OR session_user<>current_user OR to_regclass('bito_portal_private.brokerage_role_confirmations') IS NULL
 THEN RAISE EXCEPTION 'Disposable confirmation fixture required'; END IF;
END $guard$;
CREATE FUNCTION bito_portal_private.review_role_fee_binding(
 p_pub uuid,p_revision integer,p_object uuid,p_side text,p_release uuid,
 p_account uuid,p_relation uuid,p_contact uuid,p_require_receipt boolean,p_now timestamptz
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE pin record; cfg record; doc record; v record; proof uuid; bps integer; rendered text;
BEGIN
 IF p_pub IS NULL OR p_revision IS NULL OR p_revision<1 OR p_object IS NULL
 OR p_side IS NULL OR p_side NOT IN ('koper','verkoper') OR p_require_receipt IS NULL OR p_now IS NULL
 OR (p_require_receipt AND (p_account IS NULL OR p_relation IS NULL OR p_contact IS NULL))
 THEN RAISE EXCEPTION 'invalid_fee_binding_scope' USING ERRCODE='42501'; END IF;
 SELECT t.* INTO pin FROM bito_portal_private.terms_release_pins t
 JOIN bito_portal_private.publications p ON p.id=t.publication_id
 WHERE t.publication_id=p_pub AND t.revision=p_revision AND p.object_id=p_object;
 IF NOT FOUND THEN RAISE EXCEPTION 'fee_pin_required' USING ERRCODE='42501'; END IF;
 SELECT r.snapshot INTO cfg FROM bito_portal_private.object_terms_config_pins cp
 JOIN bito_portal_private.object_terms_config_reviews r ON r.id=cp.review_id AND r.publication_id=cp.publication_id
 WHERE cp.publication_id=p_pub AND cp.revision=p_revision;
 IF NOT FOUND OR jsonb_typeof(cfg.snapshot->'sources') IS DISTINCT FROM 'array'
 OR jsonb_typeof(cfg.snapshot->'selection'->'fee'->'vereist') IS DISTINCT FROM 'boolean'
 THEN RAISE EXCEPTION 'fee_review_required' USING ERRCODE='42501'; END IF;
 IF p_side='verkoper' THEN
  IF p_release IS NOT NULL OR pin.buyer_fee_version IS NOT NULL OR pin.fee_actions IS DISTINCT FROM '{}'::text[]
  OR cfg.snapshot->'selection'->'fee' IS DISTINCT FROM '{"vereist":false}'::jsonb
  OR cfg.snapshot->'fee' IS DISTINCT FROM 'null'::jsonb OR cfg.snapshot->'percentageBp' IS DISTINCT FROM 'null'::jsonb
  OR cfg.snapshot->'voor' IS DISTINCT FROM '[]'::jsonb
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg.snapshot->'sources') x WHERE x->>'key'='buyer_fee')
  THEN RAISE EXCEPTION 'seller_side_buyer_fee_forbidden' USING ERRCODE='42501'; END IF;
  RETURN NULL;
 END IF;
 IF p_release IS NULL OR pin.buyer_fee_version IS NULL OR NOT coalesce('bod'=ANY(pin.fee_actions),false)
 OR cfg.snapshot->'selection'->'fee'->'vereist' IS DISTINCT FROM 'true'::jsonb
 OR jsonb_typeof(cfg.snapshot->'percentageBp') IS DISTINCT FROM 'number'
 OR cfg.snapshot->>'percentageBp' !~ '^[0-9]{1,5}$'
 OR cfg.snapshot->'voor' IS DISTINCT FROM to_jsonb(pin.fee_actions)
 THEN RAISE EXCEPTION 'buyer_fee_pin_required' USING ERRCODE='42501'; END IF;
 bps:=(cfg.snapshot->>'percentageBp')::integer;
 IF bps NOT BETWEEN 1 AND 10000 OR cfg.snapshot->'selection'->'fee'->'percentageBp' IS DISTINCT FROM to_jsonb(bps)
 THEN RAISE EXCEPTION 'fee_percentage_mismatch' USING ERRCODE='42501'; END IF;
 SELECT d.id,d.official_version,d.released_at,s.body,s.body_hash INTO doc
 FROM bito_portal_private.agreement_document_releases d
 JOIN bito_portal_private.agreement_template_versions s ON s.id=d.snapshot_id AND s.template_key=d.template_key
 WHERE d.id=p_release AND d.template_key='buyer_fee_nl' AND s.kind='buyer_fee'
 AND d.released_at<=p_now AND s.body_hash=encode(sha256(convert_to(s.body,'UTF8')),'hex');
 IF NOT FOUND OR (SELECT count(*) FROM jsonb_array_elements(cfg.snapshot->'sources') x WHERE x->>'key'='buyer_fee')<>1
 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(cfg.snapshot->'sources') x
 WHERE x=jsonb_build_object('key','buyer_fee','releaseId',doc.id,'version',doc.official_version))
 OR (length(doc.body)-length(replace(doc.body,'{{fee_percentage}}','')))<>length('{{fee_percentage}}')
 THEN RAISE EXCEPTION 'fee_release_mismatch' USING ERRCODE='42501'; END IF;
 rendered:=replace(doc.body,'{{fee_percentage}}',replace(to_char(bps::numeric/100,'FM990.00'),'.',','));
 IF position('{{' in rendered)>0 OR position('}}' in rendered)>0
 OR cfg.snapshot->>'fee' IS DISTINCT FROM rendered
 THEN RAISE EXCEPTION 'fee_render_mismatch' USING ERRCODE='42501'; END IF;
 SELECT t.* INTO v FROM bito_portal_private.terms_versions t
 JOIN bito_portal_private.object_fee_metadata m ON m.terms_id=t.id AND m.basis_points=bps
 WHERE t.id=pin.buyer_fee_version AND t.object_id=p_object AND t.kind='buyer_fee'
 AND t.terms=rendered AND t.terms_hash=encode(sha256(convert_to(rendered,'UTF8')),'hex')
 AND t.valid_from<=p_now AND (t.valid_until IS NULL OR t.valid_until>p_now)
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_version_withdrawals w WHERE w.version_id=t.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'fee_terms_mismatch' USING ERRCODE='42501'; END IF;
 IF NOT p_require_receipt THEN RETURN NULL; END IF;
 -- Deliberately strict first-pilot scope: a reused terms version does not
 -- automatically make an older publication receipt sufficient. A later
 -- release must explicitly resolve the existing reuse/reacceptance policy.
 SELECT CASE WHEN count(*)=1 THEN (array_agg(e.id))[1] ELSE NULL END INTO proof
 FROM bito_portal_private.terms_evidence e
 WHERE e.version_id=v.id AND e.terms_hash=v.terms_hash AND e.account_id=p_account
 AND e.relation_id=p_relation AND e.contact_id=p_contact AND e.authority_attested
 AND e.accepted_at>=greatest(v.valid_from,doc.released_at) AND e.accepted_at<=p_now
 AND (e.valid_until IS NULL OR e.valid_until>p_now)
 AND e.receipt_publication_id=p_pub AND e.receipt_publication_revision=p_revision AND e.receipt_fee_bp=bps
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id);
 IF proof IS NULL THEN RAISE EXCEPTION 'exact_buyer_fee_receipt_required' USING ERRCODE='42501'; END IF;
 RETURN proof;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_fee_binding(uuid,integer,uuid,text,uuid,uuid,uuid,uuid,boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
