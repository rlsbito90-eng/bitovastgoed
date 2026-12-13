-- DISPOSABLE REVIEW ONLY. No production authorization or runtime grants.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer' OR session_user<>current_user
 OR to_regclass('bito_portal_private.brokerage_role_evidence') IS NULL
 THEN RAISE EXCEPTION 'Disposable confirmation fixture required'; END IF;
END $guard$;
CREATE TABLE bito_portal_private.brokerage_role_confirmations(
 id uuid PRIMARY KEY,
 object_id uuid NOT NULL,
 role_revision integer NOT NULL,
 seller_id uuid NOT NULL REFERENCES public.relaties(id),
 side text NOT NULL CHECK(side IN ('koper','verkoper')),
 conflict_review_id uuid NOT NULL REFERENCES bito_portal_private.brokerage_role_conflict_reviews(id),
 choice_id uuid NOT NULL REFERENCES bito_portal_private.brokerage_role_evidence(id),
 permission_id uuid NOT NULL REFERENCES bito_portal_private.brokerage_role_evidence(id),
 engagement_id uuid REFERENCES bito_portal_private.brokerage_role_evidence(id),
 fee_id uuid REFERENCES bito_portal_private.brokerage_role_evidence(id),
 buyer_release_id uuid REFERENCES bito_portal_private.agreement_document_releases(id),
 confirmed_by uuid NOT NULL REFERENCES auth.users(id),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(object_id,role_revision) REFERENCES bito_portal_private.brokerage_role_drafts(object_id,revision),
 CHECK((side='verkoper' AND engagement_id IS NOT NULL AND fee_id IS NOT NULL AND buyer_release_id IS NULL) OR
 (side='koper' AND engagement_id IS NULL AND fee_id IS NULL AND buyer_release_id IS NOT NULL))
);
CREATE INDEX brokerage_role_confirmation_scope_idx ON bito_portal_private.brokerage_role_confirmations(object_id,role_revision,confirmed_at DESC,id);
-- Explicit, append-only classification tied to the exact conflict review.
-- No legacy mandate is automatically reclassified; only reviewed publication-only
-- permission is supported in this initial closed pilot review.
CREATE TABLE bito_portal_private.brokerage_role_mandate_bindings(
 conflict_review_id uuid PRIMARY KEY REFERENCES bito_portal_private.brokerage_role_conflict_reviews(id),
 mandate_id uuid NOT NULL REFERENCES bito_portal_private.exclusive_mandates(id),
 seller_permission_id uuid NOT NULL REFERENCES bito_portal_private.seller_permissions(id),
 permission_evidence_id uuid NOT NULL REFERENCES bito_portal_private.brokerage_role_evidence(id),
 classification text NOT NULL CHECK(classification='publication_only'),
 review_note text NOT NULL CHECK(review_note=trim(review_note) AND length(review_note) BETWEEN 1 AND 2000),
 reviewed_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION bito_portal_private.review_role_bound_publication_permission(p_object uuid,p_review uuid,p_evidence uuid,p_now timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE b record; c record; m record; s record; q record;
BEGIN
 SELECT * INTO c FROM bito_portal_private.brokerage_role_conflict_reviews WHERE id=p_review AND object_id=p_object;
 IF NOT FOUND THEN RAISE EXCEPTION 'mandate_review_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM bito_portal_private.brokerage_role_mandate_bindings WHERE conflict_review_id=p_review;
 IF NOT FOUND OR b.permission_evidence_id IS DISTINCT FROM p_evidence OR b.classification IS DISTINCT FROM 'publication_only'
 OR b.reviewed_at<c.reviewed_at OR b.reviewed_at>p_now
 OR NOT EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=b.reviewed_by AND u.role::text='admin')
 THEN RAISE EXCEPTION 'explicit_mandate_binding_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM bito_portal_private.brokerage_role_evidence_reviews WHERE evidence_id=p_evidence AND decision='verified';
 IF NOT FOUND OR q.reviewed_at>b.reviewed_at THEN RAISE EXCEPTION 'mandate_evidence_review_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM bito_portal_private.exclusive_mandates WHERE id=b.mandate_id AND object_id=p_object;
 IF NOT FOUND OR m.permission_id IS DISTINCT FROM b.seller_permission_id OR m.party_id IS DISTINCT FROM c.seller_id
 OR m.scope IS DISTINCT FROM 'publicatie' OR m.revoked_at IS NOT NULL OR m.agreed_at>p_now
 OR m.terms_hash IS DISTINCT FROM encode(sha256(convert_to(m.terms,'UTF8')),'hex')
 OR (SELECT count(*) FROM bito_portal_private.exclusive_mandates x WHERE x.object_id=p_object AND x.revoked_at IS NULL)<>1
 OR (m.first_release_at IS NULL AND (m.publish_by IS NULL OR m.publish_by<=p_now))
 OR (m.first_release_at IS NOT NULL AND (m.first_release_at>p_now OR m.first_release_at>=m.publish_by))
 OR (m.ends_at IS NOT NULL AND m.ends_at<=p_now)
 OR (m.start_mode='publicatie' AND (m.contract_start_at IS NOT NULL OR
   (m.first_release_at IS NULL AND m.ends_at IS NOT NULL) OR
   (m.first_release_at IS NOT NULL AND m.ends_at IS DISTINCT FROM
    (((m.first_release_at AT TIME ZONE 'Europe/Amsterdam')+make_interval(days=>m.duration_days)) AT TIME ZONE 'Europe/Amsterdam'))))
 OR (m.start_mode IN ('akkoord','handmatig') AND (m.contract_start_at IS NULL OR m.contract_start_at<m.agreed_at OR m.contract_start_at>p_now
 OR m.ends_at IS NULL OR m.ends_at<=m.contract_start_at OR (m.first_release_at IS NOT NULL AND m.first_release_at<m.contract_start_at)
 OR (m.start_mode='akkoord' AND m.contract_start_at<>m.agreed_at)))
 OR m.start_mode NOT IN ('publicatie','akkoord','handmatig')
 THEN RAISE EXCEPTION 'current_publication_only_mandate_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM bito_portal_private.seller_permissions WHERE id=b.seller_permission_id AND object_id=p_object AND party_id=c.seller_id;
 IF NOT FOUND OR s.channel NOT IN ('email','whatsapp','overeenkomst') OR s.confirmed_at>p_now
 OR s.revoked_at IS NOT NULL OR (s.expires_at IS NOT NULL AND s.expires_at<=p_now)
 THEN RAISE EXCEPTION 'current_bound_seller_permission_required' USING ERRCODE='42501'; END IF;
 RETURN s.id;
END $fn$;
ALTER TABLE bito_portal_private.brokerage_role_mandate_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_mandate_bindings FORCE ROW LEVEL SECURITY;
-- The inventory is derived, not supplied by the confirmation caller.
-- Unclassified old mandates are conservatively blocking. Ignore only the server-managed\n-- first-publication timestamp and its deterministically calculated publicatie end;\n-- the binding evaluator independently checks those lifecycle fields.
CREATE FUNCTION bito_portal_private.review_role_obligation_inventory(p_object uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
 SELECT coalesce(jsonb_agg(x.item ORDER BY x.kind,x.id),'[]'::jsonb) FROM (
 SELECT 'commercial' AS kind,s.id::text AS id,jsonb_build_object('kind','commercial','id',s.id,'side',s.payer_side,'payer',s.payer_id,'latest',to_jsonb(r)) AS item
 FROM bito_portal_private.brokerage_streams s LEFT JOIN LATERAL
 (SELECT * FROM bito_portal_private.brokerage_revisions r WHERE r.stream_id=s.id ORDER BY revision DESC LIMIT 1) r ON true WHERE s.object_id=p_object
 UNION ALL
 SELECT 'legacy_mandate',m.id::text,jsonb_build_object('kind','legacy_mandate','id',m.id,'record',CASE WHEN m.start_mode='publicatie' THEN to_jsonb(m)-'first_release_at'-'ends_at' ELSE to_jsonb(m)-'first_release_at' END,'permission',to_jsonb(s))
 FROM bito_portal_private.exclusive_mandates m LEFT JOIN bito_portal_private.seller_permissions s ON s.id=m.permission_id WHERE m.object_id=p_object
 ) x
$fn$;
CREATE FUNCTION bito_portal_private.review_role_current_proof(p_object uuid,p_revision integer,p_party uuid,p_kind text,p_release uuid,p_now timestamptz) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
 SELECT CASE WHEN count(*)=1 THEN (array_agg(e.id))[1] ELSE NULL END
 FROM bito_portal_private.brokerage_role_evidence e
 JOIN bito_portal_private.brokerage_role_evidence_reviews q ON q.evidence_id=e.id AND q.decision='verified'
 JOIN bito_portal_private.agreement_document_releases r ON r.id=e.release_id AND r.snapshot_id=e.snapshot_id
 JOIN bito_portal_private.agreement_template_versions v ON v.id=e.snapshot_id AND v.template_key=r.template_key AND v.body_hash=e.body_hash
 WHERE e.object_id=p_object AND e.role_revision=p_revision AND e.party_id=p_party AND e.kind=p_kind
 AND (p_release IS NULL OR e.release_id=p_release)
 AND v.kind=CASE p_kind WHEN 'seller_choice' THEN 'seller_mandate' WHEN 'publication_permission' THEN 'seller_mandate' WHEN 'buyer_engagement' THEN 'buyer_fee' ELSE p_kind END
 AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex') AND r.released_at<=e.agreed_at
 AND e.agreed_at<=e.registered_at AND e.registered_at<=q.reviewed_at AND q.reviewed_at<=p_now
 AND (e.expires_at IS NULL OR e.expires_at>p_now)
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_withdrawals w WHERE w.evidence_id=e.id)
$fn$;
-- Private prerequisite evaluator. Caller must hold a transaction protecting
-- source reads through the eventual action. Fixture uses table locks; a future
-- production integration needs a reviewed lock protocol across ALL writers.
CREATE FUNCTION bito_portal_private.review_role_required_refs(p_object uuid,p_now timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE d record; c record; inv jsonb; choice uuid; permission uuid; bound_permission uuid; engagement uuid; fee uuid; buyer_release uuid;
BEGIN
 SELECT * INTO d FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND OR d.proposed_side NOT IN ('koper','verkoper') OR d.seller_id IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.objecten o JOIN public.relaties s ON s.id=d.seller_id WHERE o.id=p_object AND NOT o.is_archived AND o.soft_deleted_at IS NULL AND s.soft_deleted_at IS NULL AND d.seller_id IN(o.verkoper_relatie_id,o.eigenaar_relatie_id))
 THEN RAISE EXCEPTION 'role_not_current' USING ERRCODE='42501'; END IF;
 inv:=bito_portal_private.review_role_obligation_inventory(p_object);
 SELECT * INTO c FROM bito_portal_private.brokerage_role_conflict_reviews WHERE object_id=p_object AND role_revision=d.revision ORDER BY reviewed_at DESC,id DESC LIMIT 1;
 IF NOT FOUND OR c.seller_id<>d.seller_id OR c.side<>d.proposed_side OR c.obligation_inventory IS DISTINCT FROM inv OR c.reviewed_at>p_now
 THEN RAISE EXCEPTION 'conflict_review_required' USING ERRCODE='42501'; END IF;
 choice:=bito_portal_private.review_role_current_proof(p_object,d.revision,d.seller_id,'seller_choice',NULL,p_now);
 permission:=bito_portal_private.review_role_current_proof(p_object,d.revision,d.seller_id,'publication_permission',NULL,p_now);
 IF choice IS NULL OR permission IS NULL THEN RAISE EXCEPTION 'seller_choice_or_permission_required' USING ERRCODE='42501'; END IF;
 bound_permission:=bito_portal_private.review_role_bound_publication_permission(p_object,c.id,permission,p_now);
 IF bound_permission IS NULL THEN RAISE EXCEPTION 'mandate_binding_required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(inv) x WHERE
 (x->>'kind'='commercial' AND (x->>'side' IS DISTINCT FROM d.proposed_side OR (d.proposed_side='verkoper' AND x->>'payer' IS DISTINCT FROM d.seller_id::text)) AND coalesce(x->'latest'->>'status','unknown')<>'ingetrokken'))
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence e LEFT JOIN bito_portal_private.brokerage_role_evidence_reviews q ON q.evidence_id=e.id WHERE e.object_id=p_object AND ((d.proposed_side='koper' AND e.kind IN ('seller_engagement','seller_fee')) OR (d.proposed_side='verkoper' AND e.kind IN ('buyer_engagement','buyer_fee'))) AND coalesce(q.decision,'pending')<>'rejected' AND NOT EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_withdrawals w WHERE w.evidence_id=e.id))
 THEN RAISE EXCEPTION 'conflicting_obligation' USING ERRCODE='42501'; END IF;
 IF d.proposed_side='verkoper' THEN
 engagement:=bito_portal_private.review_role_current_proof(p_object,d.revision,d.seller_id,'seller_engagement',NULL,p_now);
 fee:=bito_portal_private.review_role_current_proof(p_object,d.revision,d.seller_id,'seller_fee',NULL,p_now);
 IF engagement IS NULL OR fee IS NULL THEN RAISE EXCEPTION 'seller_engagement_or_fee_required' USING ERRCODE='42501'; END IF;
 ELSE
 SELECT r.id INTO buyer_release FROM bito_portal_private.agreement_document_releases r JOIN bito_portal_private.agreement_template_versions v ON v.id=r.snapshot_id AND v.template_key=r.template_key WHERE r.template_key='buyer_fee_nl' AND v.kind='buyer_fee' AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex') AND r.released_at<=p_now ORDER BY r.official_version DESC LIMIT 1;
 IF buyer_release IS NULL THEN RAISE EXCEPTION 'buyer_fee_release_required' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN jsonb_build_object('object_id',p_object,'role_revision',d.revision,'seller_id',d.seller_id,'side',d.proposed_side,'conflict_review_id',c.id,'choice_id',choice,'permission_id',permission,'engagement_id',engagement,'fee_id',fee,'buyer_release_id',buyer_release);
END $fn$;
CREATE FUNCTION bito_portal_private.review_role_confirm(p_actor uuid,p_session uuid,p_object uuid,p_expected integer,p_confirmation uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; r bito_portal_private.brokerage_role_confirmations%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') THEN RAISE EXCEPTION 'role_confirmation_access_denied' USING ERRCODE='42501'; END IF;
 refs:=bito_portal_private.review_role_required_refs(p_object,clock_timestamp());
 IF (refs->>'role_revision')::integer IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'role_revision_conflict' USING ERRCODE='40001'; END IF;
 r:=jsonb_populate_record(NULL::bito_portal_private.brokerage_role_confirmations,refs);
 INSERT INTO bito_portal_private.brokerage_role_confirmations(id,object_id,role_revision,seller_id,side,conflict_review_id,choice_id,permission_id,engagement_id,fee_id,buyer_release_id,confirmed_by)
 VALUES(p_confirmation,r.object_id,r.role_revision,r.seller_id,r.side,r.conflict_review_id,r.choice_id,r.permission_id,r.engagement_id,r.fee_id,r.buyer_release_id,p_actor);
 RETURN p_confirmation;
END $fn$;
CREATE FUNCTION bito_portal_private.review_role_assert_action(p_object uuid,p_buyer uuid,p_action text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; c record; at_time timestamptz;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('publication','bid') OR ((p_action='bid') IS DISTINCT FROM (p_buyer IS NOT NULL)) THEN RAISE EXCEPTION 'invalid_role_action' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 at_time:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,at_time);
 SELECT * INTO c FROM bito_portal_private.brokerage_role_confirmations WHERE object_id=p_object ORDER BY confirmed_at DESC,id DESC LIMIT 1;
 IF NOT FOUND OR (to_jsonb(c)-'id'-'confirmed_by'-'confirmed_at') IS DISTINCT FROM refs OR c.confirmed_at>at_time THEN RAISE EXCEPTION 'role_confirmation_required' USING ERRCODE='42501'; END IF;
 IF p_action='bid' THEN
 IF p_buyer=c.seller_id OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_buyer AND soft_deleted_at IS NULL) THEN RAISE EXCEPTION 'buyer_not_current' USING ERRCODE='42501'; END IF;
 IF c.side='koper' AND (bito_portal_private.review_role_current_proof(p_object,c.role_revision,p_buyer,'buyer_engagement',c.buyer_release_id,at_time) IS NULL OR bito_portal_private.review_role_current_proof(p_object,c.role_revision,p_buyer,'buyer_fee',c.buyer_release_id,at_time) IS NULL) THEN RAISE EXCEPTION 'buyer_engagement_and_fee_required' USING ERRCODE='42501'; END IF;
 END IF;
END $fn$;
CREATE FUNCTION bito_portal_private.review_role_confirmation_immutable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Confirmation history is append-only' USING ERRCODE='42501'; END $fn$;
ALTER TABLE bito_portal_private.brokerage_role_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_confirmations FORCE ROW LEVEL SECURITY;
CREATE TRIGGER confirmation_immutable BEFORE UPDATE OR DELETE ON bito_portal_private.brokerage_role_confirmations FOR EACH ROW EXECUTE FUNCTION bito_portal_private.review_role_confirmation_immutable();
CREATE TRIGGER confirmation_no_truncate BEFORE TRUNCATE ON bito_portal_private.brokerage_role_confirmations FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_role_confirmation_immutable();
CREATE TRIGGER mandate_binding_immutable BEFORE UPDATE OR DELETE ON bito_portal_private.brokerage_role_mandate_bindings FOR EACH ROW EXECUTE FUNCTION bito_portal_private.review_role_confirmation_immutable();
CREATE TRIGGER mandate_binding_no_truncate BEFORE TRUNCATE ON bito_portal_private.brokerage_role_mandate_bindings FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_role_confirmation_immutable();
DO $close$
DECLARE a record; f record; t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['brokerage_role_confirmations','brokerage_role_mandate_bindings'] LOOP
 EXECUTE format('REVOKE ALL ON bito_portal_private.%I FROM PUBLIC',t);
 FOR a IN SELECT DISTINCT x.grantee FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE c.oid=to_regclass('bito_portal_private.'||t) AND x.grantee<>c.relowner AND x.grantee<>0 LOOP
 EXECUTE format('REVOKE ALL ON bito_portal_private.%I FROM %I',t,pg_get_userbyid(a.grantee)); END LOOP;
 END LOOP;
 FOR f IN SELECT p.oid,p.oid::regprocedure AS sig,p.proowner,p.proacl FROM pg_proc p WHERE p.pronamespace='bito_portal_private'::regnamespace AND p.proname IN ('review_role_bound_publication_permission','review_role_obligation_inventory','review_role_current_proof','review_role_required_refs','review_role_confirm','review_role_assert_action','review_role_confirmation_immutable') LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
 FOR a IN SELECT DISTINCT x.grantee FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) x WHERE x.grantee<>f.proowner AND x.grantee<>0 LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I',f.sig,pg_get_userbyid(a.grantee)); END LOOP;
 END LOOP;
END $close$;
