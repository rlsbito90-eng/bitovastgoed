-- CLOSED PREREQUISITES: ROLLBACK ONLY. NOT AN INSTALLER.
-- Source revision ae8bfe9a649159abf7da765fd7f4afa65f338adc; exact reviewed bodies retained.
-- No activation, runtime replacement, source-writer triggers on existing
-- relations, or new executor grants. Existing commands remain unchanged.
-- No production execution without separate explicit authorization.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%' AND rolcanlogin)
 OR to_regclass('bito_portal_private.brokerage_role_confirmations') IS NOT NULL
 OR to_regclass('bito_portal_private.brokerage_role_mandate_bindings') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname IN ('review_role_bound_publication_permission','review_role_obligation_inventory','review_role_current_proof','review_role_required_refs','review_role_confirm','review_role_assert_action','review_role_confirmation_immutable','review_render_released_template','review_compose_typed_terms','review_assert_typed_terms_binding','review_typed_source_gate','review_typed_source_writer','review_typed_runtime_publication','review_typed_runtime_bid','review_typed_config_before_pin'))
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.operator_fields_valid(jsonb)'::regprocedure) IS DISTINCT FROM 'c804a5b71b9e7e9e5226fa7eb2090f64'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure) IS DISTINCT FROM '5187814f83335530073193345ba3454f'
 OR EXISTS(SELECT 1 FROM (VALUES
 ('assert_reviewed_config_revision','8834de90d28baa9c291973465410624c'),
 ('issue_object_terms','3cba6df334c6ee118699d2234fe1d568'),
 ('pin_reviewed_object_config','e557638c3087c22d15a42a450bdf669d'),
 ('runtime_bid_api','46f4e4cc8f701419011316699439e95c'),
 ('runtime_publication_command','8f61adb2bac79074112b2cdb0c04d684'),
 ('runtime_v1_internal_publication_command','0ab8112893c4a10588290ae6b93dc7c7')
 ) e(name,hash) WHERE (SELECT md5(prosrc) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname=e.name) IS DISTINCT FROM e.hash)
 THEN RAISE EXCEPTION 'Closed prerequisite baseline mismatch'; END IF;
END $guard$;
-- Snapshot existing database objects. Compare before the mandatory rollback.
CREATE TEMP TABLE typed_existing_tables ON COMMIT DROP AS
SELECT c.oid,c.relowner,c.relacl::text acl,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c WHERE c.relnamespace='bito_portal_private'::regnamespace AND c.relkind IN ('r','p');
CREATE TEMP TABLE typed_existing_functions ON COMMIT DROP AS
SELECT p.oid,p.proowner,p.proacl::text acl,md5(pg_get_functiondef(p.oid)) fingerprint
FROM pg_proc p WHERE p.pronamespace='bito_portal_private'::regnamespace;
-- BEGIN EXACT CLOSED PREREQUISITES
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

-- Review candidate only: not a migration or an authorization to publish.
-- Authoritative sources must be read in the caller's eventual locked transaction.
-- The registry is derived from the exact internal typed field registry, excluding
-- privacy (manual rewrite) and c08 (bespoke review). No client-supplied template body.
CREATE FUNCTION bito_portal_private.review_render_released_template(
 p_release uuid, p_profile_revision integer, p_values jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog'
AS $fn$
DECLARE
 registry constant jsonb := $registry${"buyer_fee_nl":{"kind":"buyer_fee","fields":[{"label":"Volledige juridische naam achter Bito Vastgoed","id":"operator_name","type":"operator"},{"label":"adres en KvK","id":"operator_address_kvk","type":"operator"},{"label":"object/project, transactieomvang en publicatierevisie","id":"transaction_scope","type":"text"},{"label":"afgesproken werkzaamheden, waaronder introductie, onderzoek, onderhandeling en begeleiding","id":"buyer_work","type":"text"},{"label":"exact percentage","id":"fee_bp","type":"bps"},{"label":"exact omschreven overeengekomen koopsom / grondslag","id":"fee_basis","type":"text"},{"label":"overeengekomen betalingsmoment en termijn","id":"payment","type":"text"}]},"intermediary_agreement_nl":{"kind":"intermediary_agreement","fields":[{"label":"Juridische namen, adressen, KvK-nummers en vertegenwoordigers","id":"parties","type":"text"},{"label":"gekozen bemiddelingsrol Bito Vastgoed","id":"brokerage_role","type":"role"},{"label":"opdrachtgever, betaler, vergoeding, grondslag, btw, verschuldigdheid, opeisbaarheid, factuurwijze en verdeling","id":"commercial_split","type":"text"},{"label":"concrete propositie en periode","id":"scope_period","type":"text"}]},"object_nda_c01_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c02_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c03_nl":{"kind":"object_nda_clause","fields":[{"label":"documenten","id":"document_scope","type":"text"}]},"object_nda_c04_nl":{"kind":"object_nda_clause","fields":[]},"object_nda_c05_nl":{"kind":"object_nda_clause","fields":[{"label":"ontvangers/rollen","id":"recipient_scope","type":"text"}]},"object_nda_c06_nl":{"kind":"object_nda_clause","fields":[{"label":"aantal","id":"confidentiality_years","type":"years"}]},"object_nda_c07_nl":{"kind":"object_nda_clause","fields":[]},"platform_nda_nl":{"kind":"platform_nda","fields":[{"label":"Volledige juridische naam","id":"operator_name","type":"operator"},{"label":"plaats","id":"operator_place","type":"operator"},{"label":"adres","id":"operator_address","type":"operator"},{"label":"nummer","id":"operator_kvk","type":"operator"}]},"seller_engagement_nl":{"kind":"seller_engagement","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, transactieomvang en verkoopdoel","id":"sale_scope","type":"text"},{"label":"overeengekomen werkzaamheden, waaronder positionering, selectie van kopers, introductie, onderhandelingen en begeleiding","id":"seller_work","type":"text"},{"label":"geen / exact omschreven exclusiviteit, uitzonderingen en duur","id":"sales_exclusivity","type":"text"},{"label":"ingangsdatum, duur, beëindigingsvoorwaarden","id":"engagement_duration","type":"text"}]},"seller_fee_nl":{"kind":"seller_fee","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, transactieomvang, referentie verkoopbemiddelingsopdracht en publicatierevisie","id":"fee_scope","type":"text"},{"label":"exact percentage","id":"fee_bp","type":"bps"},{"label":"exact omschreven overeengekomen koopsom / grondslag","id":"fee_basis","type":"text"},{"label":"overeengekomen betalingsmoment en termijn","id":"payment","type":"text"},{"label":"trigger, opeisbaarheid en betalingswijze indien toepasselijk","id":"other_transaction_terms","type":"text"},{"label":"exacte periode; uitgangspunt 12 maanden","id":"tail_months","type":"months"},{"label":"specificatie","id":"existing_relations","type":"text"}]},"seller_mandate_nl":{"kind":"seller_mandate","fields":[{"label":"Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger","id":"seller_identity","type":"text"},{"label":"juridische naam achter Bito Vastgoed, KvK, adres","id":"operator_identity","type":"operator"},{"label":"object, eigendom, adres en verkoopomvang","id":"mandate_scope","type":"text"},{"label":"kopersbemiddeling / verkopersbemiddeling; één keuze","id":"brokerage_role","type":"role"},{"label":"afgesproken distributiekanalen","id":"channels","type":"text"},{"label":"overeengekomen duur; uitgangspunt 45 dagen","id":"publication_days","type":"days"},{"label":"overeengekomen startwijze; uitgangspunt eerste vrijgegeven publicatie","id":"start_mode","type":"start"},{"label":"exacte uitzonderingen","id":"exceptions","type":"text"},{"label":"datum of expliciet geen","id":"publication_deadline","type":"date"},{"label":"besloten / geselecteerde relaties of accounts","id":"audience","type":"text"},{"label":"overeengekomen niveau","id":"location_visibility","type":"text"},{"label":"specificatie","id":"media_nda_scope","type":"text"}]},"terms_of_use_nl":{"kind":"terms_of_use","fields":[{"label":"juridische exploitant, adres, KvK en contactgegevens","id":"operator_contact_identity","type":"operator"},{"label":"contact","id":"operator_contact","type":"operator"}]}}$registry$::jsonb;
 src record; profile jsonb; spec jsonb; field jsonb; expected_keys text[];
 raw jsonb; val text; rendered text := ''; remainder text; label text;
 at_pos integer; field_id text; typ text; num integer; dt date;
 operator_identity text; profile_latest integer;
BEGIN
 IF p_release IS NULL OR p_profile_revision IS NULL OR p_profile_revision<1
    OR jsonb_typeof(p_values) IS DISTINCT FROM 'object'
    OR octet_length(p_values::text)>65536 THEN RAISE EXCEPTION 'invalid_render_input'; END IF;
 SELECT d.id AS release_id,d.template_key,d.official_version,d.snapshot_id,
 v.draft_revision,v.kind,v.language,v.title,v.body,v.body_hash,
 r.id AS review_id,r.reviewer,r.review_reference
 INTO src
 FROM bito_portal_private.agreement_document_releases d
 JOIN bito_portal_private.agreement_template_versions v ON v.id=d.snapshot_id
 JOIN bito_portal_private.agreement_template_reviews r ON r.id=v.review_id
 WHERE d.id=p_release AND v.template_key=d.template_key AND r.template_key=d.template_key
 AND r.revision=v.draft_revision AND r.kind=v.kind AND r.language=v.language
 AND r.title=v.title AND r.body=v.body AND r.recorded_at<=v.approved_at
 AND v.approved_at<=d.released_at AND d.official_version>0
 AND length(btrim(r.reviewer))>0 AND length(btrim(r.review_reference))>0;
 IF NOT FOUND THEN RAISE EXCEPTION 'verified_release_required'; END IF;
 IF EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases d
    WHERE d.template_key=src.template_key AND d.official_version>src.official_version)
 THEN RAISE EXCEPTION 'release_superseded'; END IF;
 IF src.body_hash IS DISTINCT FROM encode(sha256(convert_to(src.body,'UTF8')),'hex')
    OR length(btrim(src.title)) NOT BETWEEN 1 AND 200 OR length(btrim(src.body)) NOT BETWEEN 1 AND 12000
 THEN RAISE EXCEPTION 'release_hash_mismatch'; END IF;
 spec:=registry->src.template_key;
 IF spec IS NULL OR spec->>'kind' IS DISTINCT FROM src.kind OR src.language IS DISTINCT FROM 'nl'
 THEN RAISE EXCEPTION 'template_requires_separate_review'; END IF;
 SELECT max(revision) INTO profile_latest FROM bito_portal_private.operator_profile_revisions;
 SELECT fields INTO profile FROM bito_portal_private.operator_profile_revisions WHERE revision=p_profile_revision;
 IF p_profile_revision IS DISTINCT FROM profile_latest OR bito_portal_private.operator_fields_valid(profile) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'current_operator_profile_required'; END IF;
 SELECT coalesce(array_agg(f->>'id'),ARRAY[]::text[]) INTO expected_keys
 FROM jsonb_array_elements(spec->'fields') f WHERE f->>'type'<>'operator';
 IF (SELECT count(*) FROM jsonb_object_keys(p_values))<>cardinality(expected_keys)
    OR NOT(p_values ?& expected_keys) THEN RAISE EXCEPTION 'parameter_set_mismatch'; END IF;
 operator_identity:=(profile->>'legalName')||', '||(profile->>'address')||', '||(profile->>'place')||', KvK '||(profile->>'kvk');
 remainder:=src.body;
 FOR field IN SELECT f FROM jsonb_array_elements(spec->'fields') f LOOP
  label:='['||(field->>'label')||']'; field_id:=field->>'id'; typ:=field->>'type';
  at_pos:=strpos(remainder,label);
  IF at_pos=0 OR substr(remainder,1,at_pos-1)~'[\[\]{}]' THEN RAISE EXCEPTION 'template_mapping_changed'; END IF;
  raw:=p_values->field_id;
  CASE typ
   WHEN 'operator' THEN
    val:=CASE field_id
      WHEN 'operator_name' THEN profile->>'legalName'
      WHEN 'operator_place' THEN profile->>'place'
      WHEN 'operator_address' THEN profile->>'address'
      WHEN 'operator_kvk' THEN profile->>'kvk'
      WHEN 'operator_address_kvk' THEN (profile->>'address')||', '||(profile->>'place')||', KvK '||(profile->>'kvk')
      WHEN 'operator_identity' THEN operator_identity
      WHEN 'operator_contact_identity' THEN operator_identity||', '||(profile->>'contact')
      WHEN 'operator_contact' THEN profile->>'contact' ELSE NULL END;
   WHEN 'text' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=raw#>>'{}';
    -- Conservative canonical strings; normalize before submitting, never trim secretly.
    IF val IS NULL OR length(val) NOT BETWEEN 1 AND 4000 OR val<>btrim(val)
      OR val~'^[[:space:]]|[[:space:]]$' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
   WHEN 'bps','years','days','months' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'number' OR raw::text!~'^[1-9][0-9]{0,4}$'
    THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    num:=raw::text::integer;
    IF num>(CASE typ WHEN 'bps' THEN 10000 WHEN 'years' THEN 30 WHEN 'days' THEN 3650 ELSE 120 END)
    THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=CASE typ WHEN 'bps' THEN replace(to_char(num::numeric/100,'FM990.00'),'.',',')
       WHEN 'days' THEN num::text||' dagen' WHEN 'months' THEN num::text||' maanden' ELSE num::text END;
   WHEN 'role' THEN
    val:=raw#>>'{}'; IF jsonb_typeof(raw) IS DISTINCT FROM 'string' OR val NOT IN ('kopersbemiddeling','verkopersbemiddeling') THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
   WHEN 'start' THEN
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=CASE raw#>>'{}' WHEN 'publicatie' THEN 'eerste vrijgegeven publicatie' WHEN 'akkoord' THEN 'datum van akkoord' WHEN 'handmatig' THEN 'afzonderlijk overeengekomen ingangsdatum' ELSE NULL END;
   WHEN 'date' THEN
    val:=raw#>>'{}';
    IF jsonb_typeof(raw) IS DISTINCT FROM 'string' OR val!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    dt:=val::date;
    IF to_char(dt,'YYYY-MM-DD')<>val THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
    val:=to_char(dt,'DD-MM-YYYY');
   ELSE RAISE EXCEPTION 'template_requires_separate_review';
  END CASE;
  IF val IS NULL OR length(val)=0 OR val~'[\[\]{}]' OR regexp_replace(val,E'[\n\r\t]','','g')~'[[:cntrl:]]'
  THEN RAISE EXCEPTION 'invalid_parameter'; END IF;
  rendered:=rendered||substr(remainder,1,at_pos-1)||val;
  remainder:=substr(remainder,at_pos+length(label));
 END LOOP;
 rendered:=rendered||remainder;
 IF length(btrim(rendered)) NOT BETWEEN 1 AND 12000 OR rendered~'[\[\]{}]'
 THEN RAISE EXCEPTION 'unresolved_template_parameter'; END IF;
 RETURN jsonb_build_object('status','render_review_only','releaseId',src.release_id,'snapshotId',src.snapshot_id,
  'reviewId',src.review_id,'key',src.template_key,'kind',src.kind,'officialVersion',src.official_version,
  'sourceRevision',src.draft_revision,'sourceHash',src.body_hash,'operatorRevision',p_profile_revision,
  'title',src.title,'titleHash',encode(sha256(convert_to(src.title,'UTF8')),'hex'),
  'text',rendered,'renderedHash',encode(sha256(convert_to(rendered,'UTF8')),'hex'),
  'parameters',p_values);
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_render_released_template(uuid,integer,jsonb) FROM PUBLIC;
-- No role grants, runtime hooks, approval, storage writes or exposure in this candidate.

-- CLOSED REVIEW CANDIDATE. Not a migration, API or authorization.
-- Only a trusted internal caller may assemble selections from verified dossier
-- data. Generic publication terms must not contain a particular buyer's private
-- identity. Party-specific documents and their artifact review remain separate.
-- Both helpers require the eventual caller's locked transaction and the
-- existing mandate, role, account, privacy, and platform access gates.
CREATE FUNCTION bito_portal_private.review_compose_typed_terms(
 p_selection jsonb,p_pub uuid,p_object uuid,p_role_revision integer,p_side text,p_buyer_release uuid,p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE clause jsonb; f jsonb; d jsonb; k text; seen text[]:=ARRAY[]::text[];
 sources jsonb:='[]'; nda text; fee text; bps integer; actions text[]:=ARRAY[]::text[]; profile_rev integer;
BEGIN
 IF p_pub IS NULL OR p_object IS NULL OR p_role_revision IS NULL OR p_role_revision<1
 OR p_side IS NULL OR p_side NOT IN ('koper','verkoper') OR p_now IS NULL
 OR jsonb_typeof(p_selection) IS DISTINCT FROM 'object' OR octet_length(p_selection::text)>65536
 OR (SELECT count(*) FROM jsonb_object_keys(p_selection))<>8
 OR NOT(p_selection ?& ARRAY['schema','publicationId','objectId','roleRevision','operatorRevision','side','clauses','fee'])
 OR p_selection->>'schema' IS DISTINCT FROM 'typed_v1'
 OR p_selection->'publicationId' IS DISTINCT FROM to_jsonb(p_pub)
 OR p_selection->'objectId' IS DISTINCT FROM to_jsonb(p_object)
 OR p_selection->'roleRevision' IS DISTINCT FROM to_jsonb(p_role_revision)
 OR p_selection->>'side' IS DISTINCT FROM p_side
 OR jsonb_typeof(p_selection->'operatorRevision') IS DISTINCT FROM 'number'
 OR p_selection->>'operatorRevision' !~ '^[1-9][0-9]{0,8}$'
 OR jsonb_typeof(p_selection->'clauses') IS DISTINCT FROM 'array'
 OR jsonb_array_length(p_selection->'clauses')>7
 THEN RAISE EXCEPTION 'typed_selection_scope' USING ERRCODE='42501'; END IF;
 profile_rev:=(p_selection->>'operatorRevision')::integer;
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.operator_profile_revisions o
 WHERE o.revision=profile_rev AND bito_portal_private.operator_fields_valid(o.fields)
 AND o.revision=(SELECT max(x.revision) FROM bito_portal_private.operator_profile_revisions x))
 THEN RAISE EXCEPTION 'current_operator_profile_required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.publications p WHERE p.id=p_pub AND p.object_id=p_object)
 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=p_object
 AND r.revision=p_role_revision AND r.proposed_side=p_side AND r.revision=(SELECT max(x.revision) FROM bito_portal_private.brokerage_role_drafts x WHERE x.object_id=p_object))
 THEN RAISE EXCEPTION 'typed_selection_scope' USING ERRCODE='42501'; END IF;
 FOR clause IN SELECT x FROM jsonb_array_elements(p_selection->'clauses') x ORDER BY x->>'key' LOOP
  k:=clause->>'key';
  IF jsonb_typeof(clause) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(clause))<>3
  OR NOT(clause ?& ARRAY['key','releaseId','values']) OR k IS NULL OR k !~ '^c0[1-7]$' OR k=ANY(seen)
  OR jsonb_typeof(clause->'releaseId') IS DISTINCT FROM 'string'
  OR jsonb_typeof(clause->'values') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'invalid_typed_clause' USING ERRCODE='42501'; END IF;
  seen:=array_append(seen,k);
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases r
    WHERE r.id=(clause->>'releaseId')::uuid AND r.released_at<=p_now AND r.template_key='object_nda_'||k||'_nl')
  THEN RAISE EXCEPTION 'typed_clause_release_mismatch' USING ERRCODE='42501'; END IF;
  d:=bito_portal_private.review_render_released_template((clause->>'releaseId')::uuid,profile_rev,clause->'values');
  IF d->>'key' IS DISTINCT FROM 'object_nda_'||k||'_nl' THEN RAISE EXCEPTION 'typed_clause_release_mismatch' USING ERRCODE='42501'; END IF;
  nda:=concat_ws(E'\n\n',nda,d->>'text');
  sources:=sources||jsonb_build_array(jsonb_build_object('key',k,'releaseId',d->'releaseId','version',d->'officialVersion','snapshotId',d->'snapshotId','reviewId',d->'reviewId','sourceHash',d->'sourceHash','titleHash',d->'titleHash','renderedHash',d->'renderedHash','operatorRevision',d->'operatorRevision'));
 END LOOP;
 f:=p_selection->'fee';
 IF p_side='verkoper' THEN
  IF p_buyer_release IS NOT NULL OR f IS DISTINCT FROM '{"vereist":false}'::jsonb
  THEN RAISE EXCEPTION 'seller_side_buyer_fee_forbidden' USING ERRCODE='42501'; END IF;
 ELSE
  IF p_buyer_release IS NULL OR jsonb_typeof(f) IS DISTINCT FROM 'object'
  OR (SELECT count(*) FROM jsonb_object_keys(f))<>5 OR NOT(f ?& ARRAY['vereist','percentageBp','voor','releaseId','values'])
  OR f->'vereist' IS DISTINCT FROM 'true'::jsonb OR f->'releaseId' IS DISTINCT FROM to_jsonb(p_buyer_release)
  OR jsonb_typeof(f->'percentageBp') IS DISTINCT FROM 'number' OR f->>'percentageBp' !~ '^[1-9][0-9]{0,4}$'
  OR jsonb_typeof(f->'voor') IS DISTINCT FROM 'array' OR jsonb_array_length(f->'voor') NOT BETWEEN 1 AND 3
  OR jsonb_typeof(f->'values') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'buyer_fee_selection_required' USING ERRCODE='42501'; END IF;
  bps:=(f->>'percentageBp')::integer;
  IF bps>10000 OR f->'values'->'fee_bp' IS DISTINCT FROM to_jsonb(bps)
  THEN RAISE EXCEPTION 'fee_percentage_mismatch' USING ERRCODE='42501'; END IF;
  actions:=ARRAY(SELECT x FROM jsonb_array_elements_text(f->'voor') x ORDER BY x);
  IF array_position(actions,NULL) IS NOT NULL OR NOT('bod'=ANY(actions))
  OR NOT(actions<@ARRAY['introductie','bezichtiging','bod'])
  OR cardinality(actions)<>(SELECT count(DISTINCT x) FROM unnest(actions) x)
  OR f->'voor' IS DISTINCT FROM to_jsonb(actions)
  THEN RAISE EXCEPTION 'invalid_fee_actions' USING ERRCODE='42501'; END IF;
  -- The initial generic pilot supports the standard delivery-trigger variant.
  -- Split, signing and bespoke variants require separately reviewed wording.
  IF f->'values'->>'payment' IS DISTINCT FROM 'Binnen 14 kalenderdagen na het passeren van de notariële leveringsakte, op basis van de factuur.'
  THEN RAISE EXCEPTION 'payment_variant_requires_review' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases r WHERE r.id=p_buyer_release AND r.template_key='buyer_fee_nl' AND r.released_at<=p_now)
  THEN RAISE EXCEPTION 'fee_release_mismatch' USING ERRCODE='42501'; END IF;
  d:=bito_portal_private.review_render_released_template(p_buyer_release,profile_rev,f->'values');
  IF d->>'key' IS DISTINCT FROM 'buyer_fee_nl' THEN RAISE EXCEPTION 'fee_release_mismatch' USING ERRCODE='42501'; END IF;
  fee:=d->>'text';
  sources:=sources||jsonb_build_array(jsonb_build_object('key','buyer_fee','releaseId',d->'releaseId','version',d->'officialVersion','snapshotId',d->'snapshotId','reviewId',d->'reviewId','sourceHash',d->'sourceHash','titleHash',d->'titleHash','renderedHash',d->'renderedHash','operatorRevision',d->'operatorRevision'));
 END IF;
 IF length(nda)>12000 OR length(fee)>12000 THEN RAISE EXCEPTION 'assembled_terms_too_long' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('selection',p_selection,'sources',sources,'nda',nda,'fee',fee,'percentageBp',bps,'voor',actions);
END $fn$;

-- Re-use the existing config review, publication pin, version and receipt.
-- Verify all shared object terms (not only the fee). No inserts or approvals.
CREATE FUNCTION bito_portal_private.review_assert_typed_terms_binding(
 p_pub uuid,p_revision integer,p_object uuid,p_role_revision integer,p_side text,p_buyer_release uuid,
 p_account uuid,p_relation uuid,p_contact uuid,p_require_receipt boolean,p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE pin record; cfg record; doc record; v record; a record; assembled jsonb; doc_kind text; target uuid;
 body text; proof uuid; nda_proof uuid; fee_proof uuid; bps integer; n integer;
BEGIN
 IF p_pub IS NULL OR p_revision IS NULL OR p_revision<1 OR p_object IS NULL
 OR p_role_revision IS NULL OR p_role_revision<1 OR p_side IS NULL OR p_side NOT IN ('koper','verkoper')
 OR p_require_receipt IS NULL OR p_now IS NULL
 OR (p_require_receipt AND (p_account IS NULL OR p_relation IS NULL OR p_contact IS NULL))
 THEN RAISE EXCEPTION 'invalid_typed_binding_scope' USING ERRCODE='42501'; END IF;
 SELECT t.* INTO pin FROM bito_portal_private.terms_release_pins t JOIN bito_portal_private.publications p ON p.id=t.publication_id
 JOIN bito_portal_private.publication_versions pv ON pv.publication_id=t.publication_id AND pv.revision=t.revision
 WHERE t.publication_id=p_pub AND t.revision=p_revision AND p.object_id=p_object
 AND (NOT p_require_receipt OR (p.status='gepubliceerd' AND p.released_revision=p_revision))
 AND pv.released_at<=p_now AND t.pinned_at<=p_now;
 IF NOT FOUND THEN RAISE EXCEPTION 'typed_publication_pin_required' USING ERRCODE='42501'; END IF;
 SELECT r.* INTO cfg FROM bito_portal_private.object_terms_config_pins cp
 JOIN bito_portal_private.object_terms_config_reviews r ON r.id=cp.review_id AND r.publication_id=cp.publication_id
 WHERE cp.publication_id=p_pub AND cp.revision=p_revision AND r.recorded_at<=pin.pinned_at
 AND length(btrim(r.reviewer))>0 AND length(btrim(r.reference))>0;
 IF NOT FOUND THEN RAISE EXCEPTION 'typed_config_review_required' USING ERRCODE='42501'; END IF;
 assembled:=bito_portal_private.review_compose_typed_terms(cfg.snapshot->'selection',p_pub,p_object,p_role_revision,p_side,p_buyer_release,p_now);
 IF cfg.snapshot IS DISTINCT FROM assembled OR assembled->'voor' IS DISTINCT FROM to_jsonb(pin.fee_actions)
 THEN RAISE EXCEPTION 'typed_review_snapshot_mismatch' USING ERRCODE='42501'; END IF;
 IF p_require_receipt THEN
  SELECT * INTO a FROM bito_portal_private.accounts WHERE id=p_account AND status='goedgekeurd' AND relatie_id=p_relation AND contactpersoon_id=p_contact AND approved_at IS NOT NULL AND approved_at<=p_now;
  IF NOT FOUND THEN RAISE EXCEPTION 'typed_account_scope' USING ERRCODE='42501'; END IF;
 END IF;
 bps:=(assembled->>'percentageBp')::integer;
 FOREACH doc_kind IN ARRAY ARRAY['object_nda','buyer_fee'] LOOP
  target:=CASE doc_kind WHEN 'object_nda' THEN pin.object_nda_version ELSE pin.buyer_fee_version END;
  body:=CASE doc_kind WHEN 'object_nda' THEN assembled->>'nda' ELSE assembled->>'fee' END;
  IF body IS NULL THEN
   IF target IS NOT NULL THEN RAISE EXCEPTION 'unexpected_terms_pin' USING ERRCODE='42501'; END IF;
   CONTINUE;
  END IF;
  SELECT * INTO v FROM bito_portal_private.terms_versions t WHERE t.id=target AND t.object_id=p_object AND t.kind=doc_kind
   AND t.terms=body AND t.terms_hash=encode(sha256(convert_to(body,'UTF8')),'hex')
   AND t.valid_from<=p_now AND (t.valid_until IS NULL OR t.valid_until>p_now)
   AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_version_withdrawals w WHERE w.version_id=t.id);
  IF NOT FOUND OR (doc_kind='buyer_fee' AND NOT EXISTS(SELECT 1 FROM bito_portal_private.object_fee_metadata m WHERE m.terms_id=target AND m.basis_points=bps))
  THEN RAISE EXCEPTION 'typed_terms_version_mismatch' USING ERRCODE='42501'; END IF;
  IF p_require_receipt THEN
   SELECT count(*),(array_agg(e.id))[1] INTO n,proof FROM bito_portal_private.terms_evidence e
   WHERE e.version_id=target AND e.terms_hash=v.terms_hash AND e.account_id=p_account AND e.relation_id=p_relation AND e.contact_id=p_contact
   AND e.authority_attested AND e.accepted_at>=greatest(v.valid_from,pin.pinned_at,a.approved_at)
   AND e.accepted_at<=p_now AND (e.valid_until IS NULL OR e.valid_until>p_now)
   AND e.receipt_publication_id=p_pub AND e.receipt_publication_revision=p_revision
   AND e.receipt_fee_bp IS NOT DISTINCT FROM CASE WHEN doc_kind='buyer_fee' THEN bps ELSE NULL END
   AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id);
   IF n<>1 THEN RAISE EXCEPTION 'exact_typed_receipt_required' USING ERRCODE='42501'; END IF;
   IF doc_kind='buyer_fee' THEN fee_proof:=proof; ELSE nda_proof:=proof; END IF;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('status','binding_review_only','publicationId',p_pub,'revision',p_revision,'reviewId',cfg.id,'ndaReceipt',nda_proof,'feeReceipt',fee_proof);
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamptz) FROM PUBLIC;

CREATE FUNCTION bito_portal_private.review_typed_source_gate() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'fresh_read_committed_required' USING ERRCODE='42501';END IF;
 -- Source writers take the shared counterpart before any relevant statement.
 -- Do not wait, nor require table-level write/maintenance grants.
 IF NOT pg_try_advisory_xact_lock(739128,78231) THEN RAISE EXCEPTION 'typed_sources_busy' USING ERRCODE='55P03';END IF;
END $fn$;
CREATE FUNCTION bito_portal_private.review_typed_source_writer() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF NOT pg_try_advisory_xact_lock_shared(739128,78231) THEN RAISE EXCEPTION 'typed_sources_busy' USING ERRCODE='55P03';END IF;
 RETURN NULL;
END $fn$;
-- The fixture installs these on its actual source tables. Production coverage
-- (including all old writers, cascades, media, access grants, identity/session
-- invalidation, and triggers with other lock orders) must still be audited.
CREATE FUNCTION bito_portal_private.review_typed_runtime_publication(p_pub uuid,p_revision integer,p_object uuid,p_permission uuid,p_after_pin boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; bound uuid; n timestamptz;
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(p_object,NULL,'publication');
 n:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 bound:=bito_portal_private.review_role_bound_publication_permission(p_object,(refs->>'conflict_review_id')::uuid,(refs->>'permission_id')::uuid,n);
 IF p_permission IS NULL OR bound IS DISTINCT FROM p_permission THEN RAISE EXCEPTION 'bound_permission_mismatch' USING ERRCODE='42501';END IF;
 IF p_after_pin THEN
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.exclusive_release_pins x
  JOIN bito_portal_private.brokerage_role_mandate_bindings m ON m.mandate_id=x.mandate_id AND m.conflict_review_id=(refs->>'conflict_review_id')::uuid
  WHERE x.publication_id=p_pub AND x.revision=p_revision AND m.seller_permission_id=bound)
  THEN RAISE EXCEPTION 'mandate_pin_mismatch' USING ERRCODE='42501'; END IF;
  PERFORM bito_portal_private.review_assert_typed_terms_binding(p_pub,p_revision,p_object,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,NULL,NULL,NULL,false,n);
 END IF;
END $fn$;
CREATE FUNCTION bito_portal_private.review_typed_runtime_bid(p_pub uuid,p_revision integer,p_object uuid,p_account uuid,p_relation uuid,p_contact uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; perm uuid; n timestamptz;
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(p_object,p_relation,'bid');
 n:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 SELECT toestemming_versie INTO perm FROM bito_portal_private.publication_versions WHERE publication_id=p_pub AND revision=p_revision;
 PERFORM bito_portal_private.review_typed_runtime_publication(p_pub,p_revision,p_object,perm,true);
 PERFORM bito_portal_private.review_assert_typed_terms_binding(p_pub,p_revision,p_object,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,p_account,p_relation,p_contact,true,n);
END $fn$;
-- Keep the existing reviewed configuration + actual pin generator. Reject any
-- stale/legacy or inconsistent typed config before issuing a terms version.
CREATE FUNCTION bito_portal_private.review_typed_config_before_pin(p_pub uuid,p_object uuid,p_snapshot jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; n timestamptz:=clock_timestamp();
BEGIN
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 IF p_snapshot IS DISTINCT FROM bito_portal_private.review_compose_typed_terms(p_snapshot->'selection',p_pub,p_object,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,n) THEN
  RAISE EXCEPTION 'typed_review_snapshot_mismatch' USING ERRCODE='42501';
 END IF;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_source_gate() FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_source_writer() FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) FROM PUBLIC;

-- END EXACT CLOSED PREREQUISITES
-- Remove any non-owner default ACL on the new helpers only. Do not change
-- existing roles, tables, routines, or schema privileges.
DO $restrict$
DECLARE x record;
BEGIN
 FOR x IN SELECT DISTINCT a.grantee,p.oid::regprocedure AS sig
 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 WHERE p.pronamespace='bito_portal_private'::regnamespace AND p.proname IN ('review_role_bound_publication_permission','review_role_obligation_inventory','review_role_current_proof','review_role_required_refs','review_role_confirm','review_role_assert_action','review_role_confirmation_immutable','review_render_released_template','review_compose_typed_terms','review_assert_typed_terms_binding','review_typed_source_gate','review_typed_source_writer','review_typed_runtime_publication','review_typed_runtime_bid','review_typed_config_before_pin') AND a.grantee<>p.proowner
 LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s',x.sig,CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(x.grantee)) END);
 END LOOP;
END $restrict$;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname IN ('review_role_bound_publication_permission','review_role_obligation_inventory','review_role_current_proof','review_role_required_refs','review_role_confirm','review_role_assert_action','review_role_confirmation_immutable','review_render_released_template','review_compose_typed_terms','review_assert_typed_terms_binding','review_typed_source_gate','review_typed_source_writer','review_typed_runtime_publication','review_typed_runtime_bid','review_typed_config_before_pin'))<>15
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 WHERE p.pronamespace='bito_portal_private'::regnamespace AND p.proname IN ('review_role_bound_publication_permission','review_role_obligation_inventory','review_role_current_proof','review_role_required_refs','review_role_confirm','review_role_assert_action','review_role_confirmation_immutable','review_render_released_template','review_compose_typed_terms','review_assert_typed_terms_binding','review_typed_source_gate','review_typed_source_writer','review_typed_runtime_publication','review_typed_runtime_bid','review_typed_config_before_pin') AND a.grantee<>p.proowner)
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relname IN ('brokerage_role_confirmations','brokerage_role_mandate_bindings') AND relrowsecurity AND relforcerowsecurity)<>2
 OR EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
 WHERE c.relnamespace='bito_portal_private'::regnamespace AND c.relname IN ('brokerage_role_confirmations','brokerage_role_mandate_bindings') AND a.grantee<>c.relowner)
 OR EXISTS(SELECT 1 FROM typed_existing_tables s LEFT JOIN pg_class c ON c.oid=s.oid WHERE c.oid IS NULL OR (s.relowner,s.acl,s.relrowsecurity,s.relforcerowsecurity) IS DISTINCT FROM (c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity))
 OR EXISTS(SELECT 1 FROM typed_existing_functions s LEFT JOIN pg_proc p ON p.oid=s.oid WHERE p.oid IS NULL OR (s.proowner,s.acl,s.fingerprint) IS DISTINCT FROM (p.proowner,p.proacl::text,md5(pg_get_functiondef(p.oid))))
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_confirmations)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_mandate_bindings)
 THEN RAISE EXCEPTION 'Closed prerequisites or existing security verification failed';END IF;
END $verify$;
SELECT 'closed prerequisites rollback rehearsal; no runtime activation' AS result;
ROLLBACK;
