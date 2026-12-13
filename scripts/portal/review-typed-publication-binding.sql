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
