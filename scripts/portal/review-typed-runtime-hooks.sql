-- Closed candidate. Run only on a disposable typed_render_review database.
-- Earlier role, mandate, account and platform guards remain prerequisites.
DO $$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user THEN RAISE EXCEPTION 'Disposable typed command fixture required';END IF;
END $$;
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

-- Patch only exact anchored statements in the captured definitions.
DO $patch$
DECLARE src text; old text; replacement text;
BEGIN
 SELECT pg_get_functiondef('bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid)'::regprocedure) INTO src;
 old:=$old$ select v.id into platform$old$;replacement:=$new$ perform bito_portal_private.review_typed_config_before_pin(p_pub,p.object_id,r.snapshot);
 select v.id into platform$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique typed config anchor';END IF;
 src:=replace(src,old,replacement);
 -- A new release requires new object terms IDs even when the bytes match:
 -- the existing evidence key otherwise prevents a fresh per-release receipt.
 old:=$old$c.nda_text,prev.object_nda_version,null$old$;replacement:=$new$c.nda_text,null,null$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique NDA version anchor';END IF;
 src:=replace(src,old,replacement);
 old:=$old$c.fee_text,prev.buyer_fee_version,c.fee_bps$old$;replacement:=$new$c.fee_text,null,c.fee_bps$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique fee version anchor';END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])'::regprocedure) INTO src;
 old:=$old$ select * into p from bito_portal_private.publications where id=p_id for update;$old$;replacement:=$new$ if p_action='publiceren' then perform bito_portal_private.review_typed_source_gate();end if;
 select * into p from bito_portal_private.publications where id=p_id for update;$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique publication lock anchor';END IF;
 src:=replace(src,old,replacement);
 old:=$old$  insert into bito_portal_private.publication_versions($old$;replacement:=$new$  perform bito_portal_private.review_typed_runtime_publication(p.id,next_revision,p.object_id,d.toestemming_versie,false);
  insert into bito_portal_private.publication_versions($new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique publication pre anchor';END IF;
 src:=replace(src,old,replacement);
 old:=$old$  insert into bito_portal_private.publication_relation_grants($old$;replacement:=$new$  perform bito_portal_private.review_typed_runtime_publication(p.id,next_revision,p.object_id,d.toestemming_versie,true);
  insert into bito_portal_private.publication_relation_grants($new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique publication post anchor';END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])'::regprocedure) INTO src;
 old:=$old$ elsif p_action='publiceren' then$old$;replacement:=$new$ elsif p_action='publiceren' then
  perform bito_portal_private.review_typed_source_gate();$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique wrapper anchor';END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.runtime_bid_api(text,text,jsonb)'::regprocedure) INTO src;
 old:=$old$ select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';$old$;replacement:=$new$ perform bito_portal_private.review_typed_source_gate();
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique bid lock anchor';END IF;
 src:=replace(src,old,replacement);
 old:=$old$ select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;$old$;replacement:=$new$ obj:=bito_portal_private.lock_current_release(p,rev);
 if obj is null then raise exception 'bid_not_available';end if;$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique bid row anchor';END IF;
 src:=replace(src,old,replacement);
 old:=$old$ select * into old from bito_portal_private.bid_receipts where account_id=a.id and request_id=request;$old$;replacement:=$new$ perform bito_portal_private.review_typed_runtime_bid(p,rev,obj,a.id,a.relatie_id,a.contactpersoon_id);
 select * into old from bito_portal_private.bid_receipts where account_id=a.id and request_id=request;$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique bid receipt anchor';END IF;
 EXECUTE replace(src,old,replacement);
END $patch$;
REVOKE ALL ON FUNCTION bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.assert_reviewed_config_revision(uuid,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_bid_api(text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]) FROM PUBLIC;
