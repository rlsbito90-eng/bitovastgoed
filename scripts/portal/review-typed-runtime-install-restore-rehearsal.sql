-- COMBINED RIGHTS ROLLBACK ONLY. NOT AN ACTIVATION OR PERMANENT INSTALLER.
-- Source f7f880431e8b65b336ef6c2c596232e7c08bb4d4; actual production catalog checked read-only.
-- Existing command replacements and trigger definitions are rehearsed only.
-- No new executor rights, roles, policies, live accounts, or auth/storage writes.
-- The result does not authorize or prove runtime operation under production ACLs.
-- Execute on CRM production only after explicit approval of this exact revision.
BEGIN;
SET LOCAL lock_timeout='1s';
SET LOCAL statement_timeout='30s';
DO $cutover_guard$ BEGIN
 IF (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.publications WHERE status='gepubliceerd')
 OR EXISTS(SELECT 1 FROM bito_portal_private.publication_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.object_terms_configs)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_confirmations)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_mandate_bindings)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_conflict_reviews) THEN RAISE EXCEPTION 'Closed cutover only: live legal/publication data exists';END IF;
END $cutover_guard$;
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_confirmations)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_mandate_bindings)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%' AND rolcanlogin)
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>160
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relkind IN ('r','p'))<>58
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname IN ('review_typed_receipt_context','review_typed_config_context','review_typed_config_compose','review_typed_object_config_session','review_typed_read_role','review_typed_read_status','review_typed_publication_session'))
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgname IN ('typed_legal_source_statement','typed_legal_crm_statement','typed_legal_crm_update'))
 OR EXISTS(SELECT 1 FROM (VALUES
 ('bito_portal_private.assert_reviewed_config_revision(uuid,integer)','156e332389e337655e5ab503c73b2ebd','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.crm_object_available(uuid)','2a2f0d763754965bd4f99c6cbd886b2f','postgres','{postgres=X/postgres,bito_connect_exec_action_executor=X/postgres,bito_connect_exec_read_executor=X/postgres,bito_connect_exec_terms_executor=X/postgres,bito_connect_exec_brochure_executor=X/postgres,bito_connect_exec_publication_executor=X/postgres,bito_connect_exec_mandate_executor=X/postgres,bito_connect_exec_seller_executor=X/postgres,bito_connect_exec_mandate_task_executor=X/postgres}'),
 ('bito_portal_private.current_publication_permission(uuid)','c0c4df252dea1ad375d82363c3af5b51','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer)','faffc694cc29006ebb8afd7c9b37efc5','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.lock_current_release(uuid,integer)','818334141bf63662c1f1d9d433847274','bito_connect_exec_release_locker','{bito_connect_exec_release_locker=X/bito_connect_exec_release_locker,bito_connect_exec_action_executor=X/bito_connect_exec_release_locker,bito_connect_exec_terms_executor=X/bito_connect_exec_release_locker}'),
 ('bito_portal_private.operator_fields_valid(jsonb)','2b28aae39f2949ee8a640b6bbe71e39b','postgres','{postgres=X/postgres,bito_connect_exec_legal_admin_executor=X/postgres}'),
 ('bito_portal_private.pin_exclusive_mandate()','c35a559a2abff95c35b933eb70979d96','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.pin_release_agreements()','1620285e4b69ecb39f0cd4c10b6fc4a6','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid)','553f9e5e8e8b22f3e23d6def15a6cab6','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamp with time zone)','8b1fc7ca5116854026b7bcb5f4599b92','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamp with time zone)','50da3eaf5920b5cf05f7ded98ba5e054','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_render_released_template(uuid,integer,jsonb)','6bdbc9eea1dc1867bbc44bf280510ca8','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_role_assert_action(uuid,uuid,text)','0dcf7dc92fb8c53d2fbd7d4e54cc4e97','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamp with time zone)','4b63d3cb1075ff23b8ef5f32d820983c','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamp with time zone)','5ac19b3cb308d2d733b2a36c0d75f80b','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_role_obligation_inventory(uuid)','d0022dd7d10bfa407c32f9092c1900f0','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_role_required_refs(uuid,timestamp with time zone)','130bfe0e29999f41b8d08281833315e6','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb)','6776c0c9831567f2d33144f1edeb0c20','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','c1ad35282e03d19931d0a524796b9312','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean)','c2aac988134dc0c39c3033e7f8695517','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_typed_source_gate()','451e67c5ab5391c7022d2d2c8e0a150d','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.review_typed_source_writer()','1de7dde1b6ff277bd5f2af2e63494f70','postgres','{postgres=X/postgres}'),
 ('bito_portal_private.runtime_bid_api(text,text,jsonb)','70d44d73b380e8f50495525a74ae2236','postgres','{postgres=X/postgres,bito_connect_exec_action_executor=X/postgres}'),
 ('bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','295bd9f86d90bc2452ad9b342c41d981','bito_connect_exec_publication_executor','{bito_connect_exec_publication_executor=X/bito_connect_exec_publication_executor,bito_portal_internal_publication=X/bito_connect_exec_publication_executor,bito_portal_v2_publication=X/bito_connect_exec_publication_executor}'),
 ('bito_portal_private.runtime_internal_session_exists(uuid,uuid)','252d5e7d42ddbfd234299483b695bb6f','postgres','{postgres=X/postgres,bito_portal_account_admin=X/postgres,bito_portal_v2_account=X/postgres,bito_role_session_read_exec=X/postgres,bito_role_session_write_exec=X/postgres,bito_connect_exec_legal_admin_executor=X/postgres}'),
 ('bito_portal_private.runtime_object_config(uuid,jsonb)','7cab73732b0850329242720248fb8b0e','bito_connect_exec_legal_admin_executor','{bito_connect_exec_legal_admin_executor=X/bito_connect_exec_legal_admin_executor,bito_portal_legal_admin=X/bito_connect_exec_legal_admin_executor,bito_portal_v2_legal=X/bito_connect_exec_legal_admin_executor}'),
 ('bito_portal_private.runtime_object_terms(text,text,jsonb)','fd08cf61990fa4a92fbe792a09d28fab','postgres','{postgres=X/postgres,bito_connect_exec_terms_executor=X/postgres}'),
 ('bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','cc68d706e7013e1e7afb1e8c99d793ee','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.runtime_v1_action(text,text,text,jsonb)','96ed6d6d5f21c25b19a08f00f280472e','bito_connect_exec_action_executor','{bito_connect_exec_action_executor=X/bito_connect_exec_action_executor,bito_portal_action_worker=X/bito_connect_exec_action_executor}'),
 ('bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])','9c4dd3f8600c5d59353a1b56cfdf4edf','bito_connect_exec_publication_executor','{bito_connect_exec_publication_executor=X/bito_connect_exec_publication_executor}'),
 ('bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb)','42a3864b6f2af6dde2fcc54936afa712','bito_connect_exec_terms_executor','{bito_connect_exec_terms_executor=X/bito_connect_exec_terms_executor,bito_portal_terms_worker=X/bito_connect_exec_terms_executor}'),
 ('bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean)','8246bac1d586bed6bba0b2cb195bf78f','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
 ('bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text)','a399a58dcd67e1e5cddbce2062da8c7f','postgres','{postgres=X/postgres,bito_connect_exec_action_executor=X/postgres,bito_connect_exec_read_executor=X/postgres,bito_connect_exec_terms_executor=X/postgres}')
 ) expected(sig,definition_hash,owner_name,acl)
 LEFT JOIN pg_proc f ON f.oid=to_regprocedure(expected.sig)
 WHERE f.oid IS NULL OR (md5(pg_get_functiondef(f.oid)),pg_get_userbyid(f.proowner)::text,f.proacl::text) IS DISTINCT FROM (expected.definition_hash,expected.owner_name,expected.acl))
 OR EXISTS(WITH required(rel,col) AS (VALUES ('bito_portal_private.accounts',NULL::text),('bito_portal_private.agreement_document_releases',NULL::text),('bito_portal_private.agreement_template_drafts',NULL::text),('bito_portal_private.agreement_template_reviews',NULL::text),('bito_portal_private.agreement_template_versions',NULL::text),('bito_portal_private.brokerage_revisions',NULL::text),('bito_portal_private.brokerage_role_confirmations',NULL::text),('bito_portal_private.brokerage_role_conflict_reviews',NULL::text),('bito_portal_private.brokerage_role_drafts',NULL::text),('bito_portal_private.brokerage_role_evidence',NULL::text),('bito_portal_private.brokerage_role_evidence_reviews',NULL::text),('bito_portal_private.brokerage_role_evidence_withdrawals',NULL::text),('bito_portal_private.brokerage_role_mandate_bindings',NULL::text),('bito_portal_private.brokerage_streams',NULL::text),('bito_portal_private.contact_access_events',NULL::text),('bito_portal_private.exclusive_mandates',NULL::text),('bito_portal_private.exclusive_release_pins',NULL::text),('bito_portal_private.mandate_invites',NULL::text),('bito_portal_private.mandate_renewal_proposals',NULL::text),('bito_portal_private.media_drafts',NULL::text),('bito_portal_private.media_releases',NULL::text),('bito_portal_private.object_fee_metadata',NULL::text),('bito_portal_private.object_terms_config_pins',NULL::text),('bito_portal_private.object_terms_config_reviews',NULL::text),('bito_portal_private.object_terms_configs',NULL::text),('bito_portal_private.onboarding_corrections',NULL::text),('bito_portal_private.onboarding_evidence_replacements',NULL::text),('bito_portal_private.onboarding_nda_bindings',NULL::text),('bito_portal_private.onboarding_nda_evidence',NULL::text),('bito_portal_private.onboarding_reactivations',NULL::text),('bito_portal_private.operator_profile_revisions',NULL::text),('bito_portal_private.pilot_legal_evidence',NULL::text),('bito_portal_private.platform_document_activations',NULL::text),('bito_portal_private.prepared_media',NULL::text),('bito_portal_private.prepared_media_source_bindings',NULL::text),('bito_portal_private.publication_account_grants',NULL::text),('bito_portal_private.publication_drafts',NULL::text),('bito_portal_private.publication_relation_grants',NULL::text),('bito_portal_private.publication_versions',NULL::text),('bito_portal_private.publications',NULL::text),('bito_portal_private.released_brochures',NULL::text),('bito_portal_private.seller_permissions',NULL::text),('bito_portal_private.settings',NULL::text),('bito_portal_private.terms_evidence',NULL::text),('bito_portal_private.terms_evidence_withdrawals',NULL::text),('bito_portal_private.terms_release_pins',NULL::text),('bito_portal_private.terms_version_withdrawals',NULL::text),('bito_portal_private.terms_versions',NULL::text),('public.objecten','id'),('public.objecten','status'),('public.objecten','is_archived'),('public.objecten','soft_deleted_at'),('public.objecten','verkoper_relatie_id'),('public.objecten','eigenaar_relatie_id'),('public.objecten','aanbieder_relatie_id'),('public.relaties','id'),('public.relaties','soft_deleted_at'),('public.relaties','bedrijfsnaam'),('public.relaties','kvk_nummer'),('public.relaties','vestigingsadres'),('public.relaties','vestigingspostcode'),('public.relaties','vestigingsplaats'),('public.relaties','vestigingsland'),('public.relatie_contactpersonen','id'),('public.relatie_contactpersonen','relatie_id'),('public.relatie_contactpersonen','email'),('public.relatie_contactpersonen','naam'),('public.user_roles','user_id'),('public.user_roles','role')) SELECT rel,col FROM required WHERE to_regclass(rel) IS NULL OR (col IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass(rel) AND attname=col AND attnum>0 AND NOT attisdropped)))
 THEN RAISE EXCEPTION 'Closed runtime production baseline changed';END IF;
END $guard$;
-- Existing production definitions and security, excluding no roles.
CREATE TEMP TABLE runtime_existing_f ON COMMIT DROP AS
 SELECT oid,proname,proowner,proacl::text acl,prosecdef,md5(pg_get_functiondef(oid)) def FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace;
CREATE TEMP TABLE runtime_existing_t ON COMMIT DROP AS
 SELECT oid,relowner,relacl::text acl,relrowsecurity,relforcerowsecurity FROM pg_class WHERE relnamespace IN ('public'::regnamespace,'bito_portal_private'::regnamespace) AND relkind IN ('r','p');
CREATE TEMP TABLE runtime_existing_p ON COMMIT DROP AS SELECT oid,to_jsonb(p) AS value FROM pg_policy p WHERE polrelid IN (SELECT oid FROM runtime_existing_t);
CREATE TEMP TABLE runtime_existing_trg ON COMMIT DROP AS SELECT oid,tgenabled,md5(pg_get_triggerdef(oid)) def FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM runtime_existing_t) AND NOT tgisinternal;
CREATE TEMP TABLE runtime_existing_roles ON COMMIT DROP AS SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'bito_%';
CREATE TEMP TABLE runtime_existing_members ON COMMIT DROP AS SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM runtime_existing_roles) OR member IN (SELECT oid FROM runtime_existing_roles);

-- BEGIN REVIEWED SECTION hooks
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
-- END REVIEWED SECTION hooks

-- BEGIN REVIEWED SECTION config_receipts
CREATE FUNCTION bito_portal_private.review_typed_receipt_context(p_pub uuid,p_revision integer,p_object uuid,p_account uuid,p_relation uuid,p_contact uuid,p_kind text,p_proof uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE pin record; v record; a record; perm uuid; target uuid; bps integer; n timestamptz:=clock_timestamp();
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('object_nda','buyer_fee') THEN RAISE EXCEPTION 'invalid_typed_receipt_kind' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM bito_portal_private.accounts WHERE id=p_account AND status='goedgekeurd' AND relatie_id=p_relation AND contactpersoon_id=p_contact AND approved_at IS NOT NULL AND approved_at<=n;
 IF NOT FOUND THEN RAISE EXCEPTION 'typed_account_scope' USING ERRCODE='42501';END IF;
 SELECT pv.toestemming_versie INTO perm FROM bito_portal_private.publication_versions pv JOIN bito_portal_private.publications p ON p.id=pv.publication_id
 WHERE pv.publication_id=p_pub AND pv.revision=p_revision AND p.object_id=p_object AND p.status='gepubliceerd' AND p.released_revision=p_revision;
 IF NOT FOUND THEN RAISE EXCEPTION 'typed_publication_pin_required' USING ERRCODE='42501';END IF;
 PERFORM bito_portal_private.review_typed_runtime_publication(p_pub,p_revision,p_object,perm,true);
 SELECT * INTO STRICT pin FROM bito_portal_private.terms_release_pins WHERE publication_id=p_pub AND revision=p_revision;
 IF p_proof IS NULL THEN RETURN;END IF;
 target:=CASE p_kind WHEN 'object_nda' THEN pin.object_nda_version ELSE pin.buyer_fee_version END;
 SELECT * INTO v FROM bito_portal_private.terms_versions WHERE id=target AND object_id=p_object AND kind=p_kind;
 IF NOT FOUND THEN RAISE EXCEPTION 'typed_receipt_target_required' USING ERRCODE='42501';END IF;
 IF p_kind='buyer_fee' THEN SELECT basis_points INTO STRICT bps FROM bito_portal_private.object_fee_metadata WHERE terms_id=target;END IF;
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence e WHERE e.id=p_proof AND e.version_id=target AND e.terms_hash=v.terms_hash
 AND e.account_id=p_account AND e.relation_id=p_relation AND e.contact_id=p_contact AND e.authority_attested
 AND e.accepted_at>=greatest(v.valid_from,pin.pinned_at,a.approved_at) AND e.accepted_at<=n AND (e.valid_until IS NULL OR e.valid_until>n)
 AND e.receipt_publication_id=p_pub AND e.receipt_publication_revision=p_revision AND e.receipt_fee_bp IS NOT DISTINCT FROM bps
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id))
 THEN RAISE EXCEPTION 'exact_typed_receipt_required' USING ERRCODE='42501';END IF;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_config(p_actor uuid, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype; c bito_portal_private.object_terms_configs%rowtype; r bito_portal_private.object_terms_config_reviews%rowtype;
 act text:=p_cmd->>'actie'; pub uuid:=(p_cmd->>'publicationId')::uuid; chosen jsonb; assembled jsonb; snapshot jsonb; sources jsonb; refs jsonb; n timestamptz; profile_revision integer; current_config boolean:=false; legal_context jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>65536 or pub is null or act is null then raise exception 'invalid_command';end if;
 perform bito_portal_private.review_typed_source_gate();
 perform pg_advisory_xact_lock(hashtextextended(pub::text,739146));
 select * into p from bito_portal_private.publications where id=pub;
 if not found or p.object_id is distinct from (p_cmd->>'objectId')::uuid then raise exception 'object_scope_denied';end if;
 PERFORM bito_portal_private.review_role_assert_action(p.object_id,NULL,'publication');
 n:=clock_timestamp();refs:=bito_portal_private.review_role_required_refs(p.object_id,n);
 SELECT revision INTO profile_revision FROM bito_portal_private.operator_profile_revisions ORDER BY revision DESC LIMIT 1;
 IF profile_revision IS NULL OR NOT EXISTS(SELECT 1 FROM bito_portal_private.operator_profile_revisions WHERE revision=profile_revision AND bito_portal_private.operator_fields_valid(fields)) THEN RAISE EXCEPTION 'current_operator_profile_required' USING ERRCODE='42501';END IF;
 legal_context:=jsonb_build_object('roleRevision',(refs->>'role_revision')::integer,'side',refs->>'side','operatorRevision',profile_revision,'buyerReleaseId',refs->'buyer_release_id');
 select * into c from bito_portal_private.object_terms_configs where publication_id=pub;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
 elsif act in ('opslaan','beoordelen') then
  if p.status not in ('concept','gepauzeerd') or p.revision is distinct from (p_cmd->>'expectedPublicationRevision')::integer or coalesce(c.revision,0) is distinct from (p_cmd->>'expectedConfigRevision')::integer then raise exception 'publication_revision_conflict';end if;
  if act='opslaan' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>6 then raise exception 'invalid_command';end if;
   chosen:=p_cmd->'selection';
   assembled:=bito_portal_private.review_compose_typed_terms(chosen,pub,p.object_id,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,n);
   if c.publication_id is null then
    insert into bito_portal_private.object_terms_configs(publication_id,revision,selection,sources,nda_text,fee_text,fee_bps,fee_actions,edited_by)
    values(pub,1,chosen,assembled->'sources',assembled->>'nda',assembled->>'fee',(assembled->>'percentageBp')::integer,array(select jsonb_array_elements_text(assembled->'voor')),p_actor) returning * into c;
   elsif c.selection is distinct from chosen or c.sources is distinct from assembled->'sources' or c.nda_text is distinct from assembled->>'nda' or c.fee_text is distinct from assembled->>'fee' then
    update bito_portal_private.object_terms_configs set revision=revision+1,selection=chosen,sources=assembled->'sources',nda_text=assembled->>'nda',fee_text=assembled->>'fee',fee_bps=(assembled->>'percentageBp')::integer,fee_actions=array(select jsonb_array_elements_text(assembled->'voor')),edited_by=p_actor,edited_at=now() where publication_id=pub returning * into c;
   end if;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>7 or c.publication_id is null then raise exception 'invalid_command';end if;
   snapshot:=jsonb_build_object('selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'percentageBp',c.fee_bps,'voor',c.fee_actions);
   PERFORM bito_portal_private.review_typed_config_before_pin(pub,p.object_id,snapshot);
   insert into bito_portal_private.object_terms_config_reviews(publication_id,config_revision,snapshot,reviewer,reference,recorded_by)
   values(pub,c.revision,snapshot,trim(p_cmd->>'reviewer'),trim(p_cmd->>'reference'),p_actor) on conflict(publication_id,config_revision) do nothing;
   select * into strict r from bito_portal_private.object_terms_config_reviews where publication_id=pub and config_revision=c.revision;
   if r.snapshot is distinct from snapshot or r.reviewer is distinct from trim(p_cmd->>'reviewer') or r.reference is distinct from trim(p_cmd->>'reference') then raise exception 'config_review_conflict';end if;
  end if;
 else raise exception 'invalid_command';end if;
 select * into r from bito_portal_private.object_terms_config_reviews where publication_id=pub and config_revision=c.revision;
 IF c.publication_id IS NOT NULL AND c.selection->>'schema'='typed_v1' THEN
  BEGIN
   assembled:=bito_portal_private.review_compose_typed_terms(c.selection,pub,p.object_id,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,clock_timestamp());
   current_config:=assembled IS NOT DISTINCT FROM jsonb_build_object('selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'percentageBp',c.fee_bps,'voor',c.fee_actions);
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN current_config:=false;
  END;
 END IF;
 select coalesce(jsonb_agg(jsonb_build_object('key',x.template_key,'version',x.official_version,'releaseId',x.id) order by x.template_key),'[]'::jsonb) into sources from (
  select distinct on(d.template_key) d.template_key,d.official_version,d.id from bito_portal_private.agreement_document_releases d where d.template_key='buyer_fee_nl' or d.template_key~'^object_nda_c0[1-7]_nl$' order by d.template_key,d.official_version desc) x;
 return jsonb_build_object('publicationId',pub,'objectId',p.object_id,'publicationRevision',p.revision,'available',sources,'legalContext',legal_context,'configRevision',coalesce(c.revision,0),'config',case when c.publication_id is null or c.selection->>'schema' IS DISTINCT FROM 'typed_v1' then null else jsonb_build_object('revision',c.revision,'selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'current',current_config,'reviewed',current_config and r.id is not null and r.snapshot IS NOT DISTINCT FROM assembled) end);
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_terms(p_issuer text, p_subject text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer; obj uuid;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz; fee_bps integer; snapshot_titel text; snapshot_regio text;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 perform bito_portal_private.review_typed_source_gate();
 obj:=bito_portal_private.lock_current_release(p,rev);
 if obj is null then raise exception 'terms_not_available' using errcode='42501';end if;
 perform pg_advisory_xact_lock(739128,1);
 if obj is not null then perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));end if;
 select x.titel,x.regio into snapshot_titel,snapshot_regio from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev;
 if not found then raise exception 'terms_not_available' using errcode='42501';end if;
 platform:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,'{"actie":"lezen"}');
 if platform->>'status' is distinct from 'geaccepteerd' then raise exception 'platform_nda_required';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if not found or platform->>'versie' is distinct from pin.platform_version::text then raise exception 'terms_not_available';end if;
 perform bito_portal_private.review_typed_receipt_context(p,rev,obj,a.id,a.relatie_id,a.contactpersoon_id,k,NULL);
 if k='buyer_fee' and pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then raise exception 'object_nda_required';end if;
 target:=case when k='object_nda' then pin.object_nda_version else pin.buyer_fee_version end;
 if target is null then
  if action='bevestigen' then raise exception 'terms_not_available';end if;
  return jsonb_build_object('id',p,'revision',rev,'soort',k,'status','niet_verplicht','versie',null,'hash',null,'tekst',null,'bewijs',null,'datum',null);
 end if;
 select * into v from bito_portal_private.terms_versions where id=target and kind=k and valid_from<=now();
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 if k='buyer_fee' then select basis_points into fee_bps from bito_portal_private.object_fee_metadata where terms_id=v.id;end if;
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   if obj is distinct from v.object_id or snapshot_titel is null or snapshot_regio is null then raise exception 'receipt_context_not_available';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until,receipt_publication_id,receipt_publication_revision,receipt_title,receipt_region,receipt_fee_bp)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until,p,rev,snapshot_titel,snapshot_regio,fee_bps) returning id into proof;
  end if;
 end if;
 if proof is not null then perform bito_portal_private.review_typed_receipt_context(p,rev,obj,a.id,a.relatie_id,a.contactpersoon_id,k,proof);end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'nummer',v.version_no,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at)||case when fee_bps is null then '{}'::jsonb else jsonb_build_object('percentageBp',fee_bps) end;
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_terms(p_issuer text, p_subject text, p_email text, p_kind text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if p_kind='object' then perform bito_portal_private.review_typed_source_gate();end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 if p_kind='platform' then
  result:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,p_command);
 elsif p_kind='object' then
  result:=bito_portal_private.runtime_object_terms(p_issuer,p_subject,p_command);
 else raise exception 'invalid_command';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 return result;
end $function$;
-- END REVIEWED SECTION config_receipts

-- BEGIN REVIEWED SECTION config_session
CREATE FUNCTION bito_portal_private.review_typed_config_context(p_pub uuid,p_object uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; profile_revision integer; n timestamptz;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.publications WHERE id=p_pub AND object_id=p_object) THEN RAISE EXCEPTION 'object_scope_denied' USING ERRCODE='42501';END IF;
 PERFORM bito_portal_private.review_role_assert_action(p_object,NULL,'publication');
 n:=clock_timestamp();refs:=bito_portal_private.review_role_required_refs(p_object,n);
 SELECT revision INTO profile_revision FROM bito_portal_private.operator_profile_revisions ORDER BY revision DESC LIMIT 1;
 IF profile_revision IS NULL OR NOT EXISTS(SELECT 1 FROM bito_portal_private.operator_profile_revisions WHERE revision=profile_revision AND bito_portal_private.operator_fields_valid(fields)) THEN RAISE EXCEPTION 'current_operator_profile_required' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('roleRevision',(refs->>'role_revision')::integer,'side',refs->>'side','operatorRevision',profile_revision,'buyerReleaseId',refs->'buyer_release_id');
END $fn$;
CREATE FUNCTION bito_portal_private.review_typed_config_compose(p_pub uuid,p_object uuid,p_selection jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE ctx jsonb;
BEGIN
 ctx:=bito_portal_private.review_typed_config_context(p_pub,p_object);
 RETURN bito_portal_private.review_compose_typed_terms(p_selection,p_pub,p_object,(ctx->>'roleRevision')::integer,ctx->>'side',(ctx->>'buyerReleaseId')::uuid,clock_timestamp());
END $fn$;
-- Exact previously validated config body; replace only the direct legal proof
-- reads with two context-bound entry points. Preserve command result contract.
DO $patch$ DECLARE src text; old text; replacement text;
BEGIN
 SELECT pg_get_functiondef('bito_portal_private.runtime_object_config(uuid,jsonb)'::regprocedure) INTO STRICT src;
 old:=$old$ PERFORM bito_portal_private.review_role_assert_action(p.object_id,NULL,'publication');
 n:=clock_timestamp();refs:=bito_portal_private.review_role_required_refs(p.object_id,n);
 SELECT revision INTO profile_revision FROM bito_portal_private.operator_profile_revisions ORDER BY revision DESC LIMIT 1;
 IF profile_revision IS NULL OR NOT EXISTS(SELECT 1 FROM bito_portal_private.operator_profile_revisions WHERE revision=profile_revision AND bito_portal_private.operator_fields_valid(fields)) THEN RAISE EXCEPTION 'current_operator_profile_required' USING ERRCODE='42501';END IF;
 legal_context:=jsonb_build_object('roleRevision',(refs->>'role_revision')::integer,'side',refs->>'side','operatorRevision',profile_revision,'buyerReleaseId',refs->'buyer_release_id');$old$;
 replacement:=$new$ legal_context:=bito_portal_private.review_typed_config_context(pub,p.object_id);$new$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Config context source drift';END IF;
 src:=replace(src,old,replacement);
 old:=$old$bito_portal_private.review_compose_typed_terms(chosen,pub,p.object_id,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,n)$old$;
 replacement:=$new$bito_portal_private.review_typed_config_compose(pub,p.object_id,chosen)$new$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Config save source drift';END IF;
 src:=replace(src,old,replacement);
 old:=$old$bito_portal_private.review_compose_typed_terms(c.selection,pub,p.object_id,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,clock_timestamp())$old$;
 replacement:=$new$bito_portal_private.review_typed_config_compose(pub,p.object_id,c.selection)$new$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Config read source drift';END IF;
 src:=replace(src,old,replacement);
 EXECUTE src;
END $patch$;
CREATE FUNCTION bito_portal_private.review_typed_object_config_session(p_actor uuid,p_session uuid,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE result jsonb;
BEGIN
 PERFORM bito_portal_private.review_typed_source_gate();
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 THEN RAISE EXCEPTION 'typed_config_session_denied' USING ERRCODE='42501';END IF;
 result:=bito_portal_private.runtime_object_config(p_actor,p_cmd);
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 THEN RAISE EXCEPTION 'typed_config_session_denied' USING ERRCODE='42501';END IF;
 RETURN result;
END $fn$;
-- END REVIEWED SECTION config_session

-- BEGIN REVIEWED SECTION role_read
ALTER FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamp with time zone) STABLE;
ALTER FUNCTION bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamp with time zone) STABLE;
ALTER FUNCTION bito_portal_private.review_role_obligation_inventory(uuid) STABLE;
ALTER FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamp with time zone) STABLE;
CREATE FUNCTION bito_portal_private.review_typed_read_role(p_object uuid,p_now timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; c record;
BEGIN
 refs:=bito_portal_private.review_role_required_refs(p_object,p_now);
 SELECT * INTO c FROM bito_portal_private.brokerage_role_confirmations WHERE object_id=p_object ORDER BY confirmed_at DESC,id DESC LIMIT 1;
 IF refs IS NULL OR NOT FOUND OR (to_jsonb(c)-'id'-'confirmed_by'-'confirmed_at') IS DISTINCT FROM refs OR c.confirmed_at>p_now THEN
  RAISE EXCEPTION 'role_confirmation_required' USING ERRCODE='42501';
 END IF;
 RETURN refs;
END $fn$;
-- END REVIEWED SECTION role_read

-- BEGIN REVIEWED SECTION status_read
CREATE FUNCTION bito_portal_private.review_typed_read_status(p_pub uuid,p_revision integer,p_account uuid,p_relation uuid,p_contact uuid,p_action text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; obj uuid; perm uuid; bound uuid; pin record; a record; target uuid; doc_kind text; v record; bps integer; n integer;
 at_time timestamptz:=statement_timestamp();
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('detail','media','brochure','interesse','introductie','bezichtiging','bod') THEN RETURN 'geen_toegang';END IF;
 SELECT * INTO a FROM bito_portal_private.accounts WHERE id=p_account AND status='goedgekeurd' AND relatie_id=p_relation AND contactpersoon_id=p_contact AND approved_at IS NOT NULL AND approved_at<=at_time;
 IF NOT FOUND THEN RETURN 'geen_toegang';END IF;
 SELECT p.object_id,pv.toestemming_versie INTO obj,perm FROM bito_portal_private.publications p JOIN bito_portal_private.publication_versions pv ON pv.publication_id=p.id AND pv.revision=p.released_revision
 WHERE p.id=p_pub AND p.status='gepubliceerd' AND p.released_revision=p_revision;
 IF NOT FOUND THEN RETURN 'geen_toegang';END IF;
 BEGIN
 refs:=bito_portal_private.review_typed_read_role(obj,at_time);
 bound:=bito_portal_private.review_role_bound_publication_permission(obj,(refs->>'conflict_review_id')::uuid,(refs->>'permission_id')::uuid,at_time);
 IF perm IS NULL OR bound IS DISTINCT FROM perm OR NOT EXISTS(
 SELECT 1 FROM bito_portal_private.exclusive_release_pins x JOIN bito_portal_private.brokerage_role_mandate_bindings m ON m.mandate_id=x.mandate_id AND m.conflict_review_id=(refs->>'conflict_review_id')::uuid
 WHERE x.publication_id=p_pub AND x.revision=p_revision AND m.seller_permission_id=bound) THEN RETURN 'niet_ingesteld';END IF;
 PERFORM bito_portal_private.review_assert_typed_terms_binding(p_pub,p_revision,obj,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,NULL,NULL,NULL,false,at_time);
 EXCEPTION WHEN insufficient_privilege THEN RETURN 'niet_ingesteld';
 END;
 SELECT * INTO pin FROM bito_portal_private.terms_release_pins WHERE publication_id=p_pub AND revision=p_revision;
 IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;
 FOREACH doc_kind IN ARRAY ARRAY['object_nda','buyer_fee'] LOOP
  target:=CASE doc_kind WHEN 'object_nda' THEN pin.object_nda_version ELSE pin.buyer_fee_version END;
  IF target IS NULL OR (doc_kind='buyer_fee' AND NOT (p_action=ANY(pin.fee_actions))) THEN CONTINUE;END IF;
  SELECT * INTO v FROM bito_portal_private.terms_versions WHERE id=target;
  IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;
  bps:=NULL;
  IF doc_kind='buyer_fee' THEN SELECT basis_points INTO bps FROM bito_portal_private.object_fee_metadata WHERE terms_id=target;IF NOT FOUND THEN RETURN 'niet_ingesteld';END IF;END IF;
  SELECT count(*) INTO n FROM bito_portal_private.terms_evidence e WHERE e.version_id=target AND e.terms_hash=v.terms_hash
   AND e.account_id=p_account AND e.relation_id=p_relation AND e.contact_id=p_contact AND e.authority_attested
   AND e.accepted_at>=greatest(v.valid_from,pin.pinned_at,a.approved_at) AND e.accepted_at<=at_time
   AND (e.valid_until IS NULL OR e.valid_until>at_time)
   AND e.receipt_publication_id=p_pub AND e.receipt_publication_revision=p_revision AND e.receipt_fee_bp IS NOT DISTINCT FROM bps
   AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id);
  IF n<>1 THEN RETURN CASE doc_kind WHEN 'object_nda' THEN 'object_nda_verplicht' ELSE 'fee_verplicht' END;END IF;
 END LOOP;
 RETURN 'toegestaan';
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION bito_portal_private.versioned_agreement_status(p_issuer text, p_subject text, p_id uuid, p_revision integer, p_action text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare a bito_portal_private.accounts%rowtype;
 pin bito_portal_private.terms_release_pins%rowtype;
 current_platform uuid; v_id uuid; typed_status text;
begin
 if p_id is null or p_revision is null or p_revision<1 or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) x where x.id=p_id and x.revision=p_revision) then return 'geen_toegang';end if;
 select ac.* into a from bito_portal_private.accounts ac join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then return 'geen_toegang';end if;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 -- No fallback to an older platform version after expiry or withdrawal.
 select id into current_platform from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if current_platform is distinct from pin.platform_version then return 'niet_ingesteld';end if;
 foreach v_id in array array[pin.platform_version,pin.object_nda_version,pin.buyer_fee_version] loop
  if v_id is not null and not exists(
   select 1 from bito_portal_private.terms_versions v
   where v.id=v_id and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
   and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
  ) then return 'niet_ingesteld';end if;
 end loop;
 typed_status:=bito_portal_private.review_typed_read_status(p_id,p_revision,a.id,a.relatie_id,a.contactpersoon_id,p_action);
 if typed_status IN ('geen_toegang','niet_ingesteld') then return typed_status;end if;
 if bito_portal_private.current_object_terms(pin.platform_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'platform_nda_verplicht';end if;
 return typed_status;
end $function$;
-- END REVIEWED SECTION status_read

-- BEGIN REVIEWED SECTION wrappers
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_internal_publication(p_actor uuid, p_object uuid, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 if act='publiceren' then perform bito_portal_private.review_typed_source_gate();end if;
 if act='lezen' then
  select * into p from bito_portal_private.publications where object_id=p_object;
 else
  select * into p from bito_portal_private.publications where object_id=p_object for update;
 end if;
 if act in ('mandaat_registreren','mandaat_opzeggen') then
  perform bito_portal_private.runtime_mandate_command(p_actor,p_object,p_command);
 elsif act in ('mandaat_verlenging_voorbereiden','mandaat_verlenging_beoordelen','mandaat_verlenging_activeren') then
  perform bito_portal_private.runtime_mandate_renewal(p_actor,p_object,p_command);
 elsif act in ('aanmaken','aanmaken_standaard') then
  if p.id is not null then raise exception 'publication_revision_conflict';end if;
  if act='aanmaken' then perform bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0);
  else
   perform bito_portal_private.runtime_create_standard(p_actor,p_object,p_command->'inhoud',p_command->'kenmerken');
   pending:=p_command->'mediaVoorselectie';
   if pending is not null then
    if jsonb_typeof(pending)<>'array' or octet_length(pending::text)>24000 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>40 then raise exception 'invalid_media_selection';end if;
    for item in select value from jsonb_array_elements(pending) loop
     if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not(item ?& array['bron','bronId','type','titel','hoofdfoto']) or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' or length(trim(item->>'titel')) not between 1 and 160 then raise exception 'invalid_media_item';end if;
     source_id:=(item->>'bronId')::uuid;source_type:=item->>'type';
     if item->>'bron'='foto' then
      if not bito_portal_private.crm_media_selection_allowed(p_object,'foto',source_id,source_type) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not bito_portal_private.crm_media_selection_allowed(p_object,'document',source_id,source_type) then raise exception 'media_source_denied';end if;
     else raise exception 'invalid_media_item';end if;
     if (item->>'hoofdfoto')::boolean and source_type is distinct from 'foto' then raise exception 'invalid_media_item';end if;
    end loop;
    if (select count(*) from jsonb_array_elements(pending) x)<>(select count(distinct (x->>'bron',x->>'bronId')) from jsonb_array_elements(pending) x) or (select count(*) from jsonb_array_elements(pending) x where (x->>'hoofdfoto')::boolean)>1 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>0 then
     update bito_portal_private.publication_drafts set media_voorselectie=pending where publication_id=(select id from bito_portal_private.publications where object_id=p_object);
    end if;
   end if;
  end if;
 elsif act<>'lezen' then
  if p.id is null or p.id is distinct from (p_command->>'id')::uuid then raise exception 'object_scope_denied';end if;
  rev:=(p_command->>'expectedRevision')::integer;
  if rev is distinct from p.revision then raise exception 'publication_revision_conflict';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  changes:=p_command->'wijzigingen';
  if act in ('opslaan','opslaan_geheel') then
   if changes->>'niveau'='openbaar' or changes->'teaser' is distinct from 'null'::jsonb then raise exception 'public_teaser_not_implemented';end if;
   rels:=array(select x::uuid from jsonb_array_elements_text(changes->'relatieMachtigingen') x);
   accts:=array(select x::uuid from jsonb_array_elements_text(changes->'accountMachtigingen') x);
   if act='opslaan_geheel' then
    perform bito_portal_private.runtime_save_publication_bundle(p_actor,p.id,rev,changes->>'niveau',changes->'inhoud',p_command->'kenmerken',rels,accts,p_command->'media'->'selectie',coalesce((p_command->'media'->>'beoordeeld')::boolean,false));
    if p_command ? 'voorwaarden' then
     if not bito_portal_private.valid_agreement_draft(p_command->'voorwaarden') then raise exception 'invalid_agreement_draft';end if;
     update bito_portal_private.publication_drafts set voorwaarden=p_command->'voorwaarden' where publication_id=p.id;
    end if;
   else perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p.id,null,rev,changes->>'niveau',changes->'inhoud',bito_portal_private.current_publication_permission(p_object),rels,accts);end if;
  elsif act='opslaan_kenmerken' then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev,null,p_command->'kenmerken');
  elsif act='opslaan_media' then perform bito_portal_private.runtime_save_media(p_actor,p.id,rev,p_command->'selectie',(p_command->>'beoordeeld')::boolean);
  elsif act='toestemming_koppelen' then
   if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
   consent:=bito_portal_private.current_publication_permission(p_object);
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then
   if act='publiceren' then
    perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
    if (p_command->>'expectedConfigRevision')::integer is null then raise exception 'reviewed_config_required';end if;
    perform bito_portal_private.assert_reviewed_config_revision(p.id,(p_command->>'expectedConfigRevision')::integer);
   end if;
   perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
  else raise exception 'invalid_command';end if;
 end if;
 select * into p from bito_portal_private.publications where object_id=p_object;
 c:=null;facts:=null;media:=null;
 if p.id is not null then
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  core:='{"titel":"","regio":"","vastgoedtype":"","samenvatting":"","vraagprijs":null,"jaarhuur":null,"oppervlakte":null,"verhuursituatie":null,"strategie":null}'::jsonb||d.inhoud;
  facts:='{"oppervlakteType":null,"huurgrondslag":null,"prijsconditie":null,"peildatum":null,"adres":null,"bouwjaar":null,"energielabel":null,"aantalEenheden":null,"rendementsbasisBevestigd":false,"bestemming":null,"vergunningstatus":null,"transactievoorwaarden":null}'::jsonb||d.kenmerken;
  select coalesce(jsonb_agg(jsonb_build_object('bron',a.bron,'bronId',a.bron_id,'type',m.media_type,'titel',m.titel,'hoofdfoto',m.hoofdfoto) order by m.position),'[]'::jsonb) into media
   from bito_portal_private.media_drafts m join bito_portal_private.prepared_media a on a.id=m.asset_id where m.publication_id=p.id;
  c:=jsonb_build_object('id',p.id,'objectId',p.object_id,'revision',p.revision,'status',p.status,'niveau',d.niveau,'inhoud',core,'teaser',null,'relatieMachtigingen',d.relaties,'accountMachtigingen',d.accounts,'verkoperToestemmingVersie',d.toestemming_versie);
 end if;
 -- Only approved linked accounts are selectable. These labels remain internal.
 return jsonb_build_object('ok',true,'objectId',p_object,'concept',c,
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'verlenging',bito_portal_private.runtime_mandate_renewal_list(p_actor,p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_v1_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_v1_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_action(p_issuer text, p_subject text, p_email text, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare act text; p uuid; rev integer; obj uuid; action_kind text; gate text; result jsonb; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('afgeschermd','activiteiten','interesse','interesse_status','bezichtiging','bezichtiging_status','bod','bod_status') then raise exception 'terms_not_available';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 if act='afgeschermd' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 or not(p_cmd ?& array['actie','cursor']) then raise exception 'invalid_command';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_v1_locked_page(p_issuer,p_subject,p_email,(p_cmd->>'cursor')::uuid,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 if act='activiteiten' then
  result:=bito_portal_private.runtime_activities(p_issuer,p_subject,p_cmd);
  -- Keep the investor's own historical receipt; never expose stale/legacy
  -- offer titles, links or progress without current versioned permission.
  select coalesce(jsonb_agg(case when x->>'publicatieId' is not null and
   bito_portal_private.versioned_agreement_status(p_issuer,p_subject,(x->>'publicatieId')::uuid,(x->>'revision')::integer,'detail')='toegestaan'
   then x else x||jsonb_build_object('titel',null,'publicatieId',null,'status','ontvangen','bijgewerkt',null) end order by ord),'[]'::jsonb)
   into items from jsonb_array_elements(result->'items') with ordinality as t(x,ord);
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
  return jsonb_set(result,'{items}',items);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 -- Serialize mutating submissions with publication changes, account transitions,
 -- contact blocks and seller permission changes. Recheck after acquiring locks.
 if act in ('interesse','bezichtiging','bod') then perform bito_portal_private.review_typed_source_gate();end if;
 if act in ('interesse','bezichtiging','bod') then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available';end if;
  perform pg_advisory_xact_lock(739128,1);
  perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 end if;
 action_kind:=case when act in ('bod','bod_status') then 'bod' when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate is distinct from 'toegestaan' and not(gate is not distinct from 'fee_verplicht' and action_kind in ('bod','bezichtiging')) then raise exception 'terms_not_available';end if;
 if action_kind='bod' then result:=bito_portal_private.runtime_bid_api(p_issuer,p_subject,p_cmd);
 else result:=bito_portal_private.runtime_interest_api(p_issuer,p_subject,p_cmd);end if;
 -- A changed legal identity or gate observed during the command causes the
 -- entire transaction to fail, including any underlying CRM registration.
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) or
 bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from gate then raise exception 'terms_not_available';end if;
 return result;
end $function$;
-- END REVIEWED SECTION wrappers

-- BEGIN REVIEWED SECTION publication_session
CREATE FUNCTION bito_portal_private.review_typed_publication_session(p_actor uuid,p_session uuid,p_object uuid,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE result jsonb;
BEGIN
 PERFORM bito_portal_private.review_typed_source_gate();
 IF p_cmd->>'actie' IS NULL OR p_cmd->>'actie' NOT IN ('lezen','publiceren','pauzeren','archiveren') OR p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 THEN RAISE EXCEPTION 'typed_publication_session_denied' USING ERRCODE='42501';END IF;
 result:=bito_portal_private.runtime_internal_publication(p_actor,p_object,p_cmd);
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') THEN RAISE EXCEPTION 'typed_publication_session_denied' USING ERRCODE='42501';END IF;
 RETURN result;
END $fn$;
-- END REVIEWED SECTION publication_session

-- BEGIN REVIEWED SECTION source_triggers
DO $private$ DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['accounts','agreement_document_releases','agreement_template_drafts','agreement_template_reviews','agreement_template_versions','brokerage_revisions','brokerage_role_confirmations','brokerage_role_conflict_reviews','brokerage_role_drafts','brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_mandate_bindings','brokerage_streams','contact_access_events','exclusive_mandates','exclusive_release_pins','mandate_invites','mandate_renewal_proposals','media_drafts','media_releases','object_fee_metadata','object_terms_config_pins','object_terms_config_reviews','object_terms_configs','onboarding_corrections','onboarding_evidence_replacements','onboarding_nda_bindings','onboarding_nda_evidence','onboarding_reactivations','operator_profile_revisions','pilot_legal_evidence','platform_document_activations','prepared_media','prepared_media_source_bindings','publication_account_grants','publication_drafts','publication_relation_grants','publication_versions','publications','released_brochures','seller_permissions','settings','terms_evidence','terms_evidence_withdrawals','terms_release_pins','terms_version_withdrawals','terms_versions'] LOOP
 IF to_regclass('bito_portal_private.'||t) IS NULL THEN RAISE EXCEPTION 'Missing source: %',t;END IF;
 EXECUTE format('CREATE TRIGGER typed_legal_source_statement BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON bito_portal_private.%I FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer()',t);
 EXECUTE format('ALTER TABLE bito_portal_private.%I ENABLE ALWAYS TRIGGER typed_legal_source_statement',t);
 END LOOP;
END $private$;
-- Check actual final row values (not UPDATE OF column names). A BEFORE
-- trigger elsewhere can rewrite values even when the column was not named.
-- AFTER UPDATE does not permit a conflicting transaction to commit: raising
-- an exception aborts the statement. Insertion/deletion/truncate is guarded
-- before the statement. Ordinary non-legal field edits are not gated.
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.objecten FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.objecten FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.status IS DISTINCT FROM NEW.status OR OLD.is_archived IS DISTINCT FROM NEW.is_archived OR OLD.soft_deleted_at IS DISTINCT FROM NEW.soft_deleted_at OR OLD.verkoper_relatie_id IS DISTINCT FROM NEW.verkoper_relatie_id OR OLD.eigenaar_relatie_id IS DISTINCT FROM NEW.eigenaar_relatie_id OR OLD.aanbieder_relatie_id IS DISTINCT FROM NEW.aanbieder_relatie_id) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.objecten ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.objecten ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.relaties FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.relaties FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.soft_deleted_at IS DISTINCT FROM NEW.soft_deleted_at OR OLD.bedrijfsnaam IS DISTINCT FROM NEW.bedrijfsnaam OR OLD.kvk_nummer IS DISTINCT FROM NEW.kvk_nummer OR OLD.vestigingsadres IS DISTINCT FROM NEW.vestigingsadres OR OLD.vestigingspostcode IS DISTINCT FROM NEW.vestigingspostcode OR OLD.vestigingsplaats IS DISTINCT FROM NEW.vestigingsplaats OR OLD.vestigingsland IS DISTINCT FROM NEW.vestigingsland) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.relaties ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.relaties ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.relatie_contactpersonen FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.relatie_contactpersonen FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.relatie_id IS DISTINCT FROM NEW.relatie_id OR OLD.email IS DISTINCT FROM NEW.email OR OLD.naam IS DISTINCT FROM NEW.naam) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.relatie_contactpersonen ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.relatie_contactpersonen ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.user_roles FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.user_roles FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.user_roles ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.user_roles ENABLE ALWAYS TRIGGER typed_legal_crm_update;
DO $verify$ BEGIN
 IF (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='bito_portal_private'::regnamespace AND t.tgname='typed_legal_source_statement' AND t.tgenabled='A')<>48
 OR (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND t.tgname IN ('typed_legal_crm_statement','typed_legal_crm_update') AND t.tgenabled='A')<>8
 THEN RAISE EXCEPTION 'Incomplete candidate coverage';END IF;
END $verify$;
-- END REVIEWED SECTION source_triggers

-- Remove any non-owner default EXECUTE from new functions only.
DO $closed$ DECLARE a record;BEGIN
 FOR a IN SELECT f.oid::regprocedure::text sig,x.grantee FROM pg_proc f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) x
 WHERE f.pronamespace='bito_portal_private'::regnamespace AND f.proname IN ('review_typed_receipt_context','review_typed_config_context','review_typed_config_compose','review_typed_object_config_session','review_typed_read_role','review_typed_read_status','review_typed_publication_session') AND x.grantee<>f.proowner
 LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION '||a.sig||' FROM '||CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END;
 END LOOP;
END $closed$;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>167
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname IN ('review_typed_receipt_context','review_typed_config_context','review_typed_config_compose','review_typed_object_config_session','review_typed_read_role','review_typed_read_status','review_typed_publication_session') AND NOT prosecdef AND proowner='postgres'::regrole)<>7
 OR EXISTS(SELECT 1 FROM pg_proc f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) x WHERE f.pronamespace='bito_portal_private'::regnamespace AND f.proname IN ('review_typed_receipt_context','review_typed_config_context','review_typed_config_compose','review_typed_object_config_session','review_typed_read_role','review_typed_read_status','review_typed_publication_session') AND x.grantee<>f.proowner)
 OR EXISTS(SELECT 1 FROM runtime_existing_f s LEFT JOIN pg_proc f ON f.oid=s.oid WHERE f.oid IS NULL OR (s.proowner,s.acl,s.prosecdef) IS DISTINCT FROM (f.proowner,f.proacl::text,f.prosecdef)
 OR ((s.proname IN ('pin_reviewed_object_config','runtime_publication_command','runtime_v1_internal_publication_command','runtime_bid_api','runtime_object_config','runtime_object_terms','runtime_v1_terms','runtime_internal_publication','runtime_v1_action','versioned_agreement_status','review_role_required_refs','review_role_current_proof','review_role_bound_publication_permission','review_role_obligation_inventory')) IS DISTINCT FROM (s.def IS DISTINCT FROM md5(pg_get_functiondef(f.oid)))))
 OR EXISTS(SELECT 1 FROM runtime_existing_t s LEFT JOIN pg_class c ON c.oid=s.oid WHERE c.oid IS NULL OR (s.relowner,s.acl,s.relrowsecurity,s.relforcerowsecurity) IS DISTINCT FROM (c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity))
 OR EXISTS(SELECT 1 FROM runtime_existing_p s LEFT JOIN pg_policy p ON p.oid=s.oid WHERE p.oid IS NULL OR s.value IS DISTINCT FROM to_jsonb(p))
 OR (SELECT count(*) FROM pg_policy WHERE polrelid IN (SELECT oid FROM runtime_existing_t))<>(SELECT count(*) FROM runtime_existing_p)
 OR EXISTS(SELECT 1 FROM runtime_existing_trg s LEFT JOIN pg_trigger t ON t.oid=s.oid WHERE t.oid IS NULL OR (s.tgenabled,s.def) IS DISTINCT FROM (t.tgenabled,md5(pg_get_triggerdef(t.oid))))
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM runtime_existing_t) AND NOT tgisinternal)<>(SELECT count(*)+56 FROM runtime_existing_trg)
 OR EXISTS((SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'bito_%') EXCEPT SELECT * FROM runtime_existing_roles)
 OR EXISTS(SELECT * FROM runtime_existing_roles EXCEPT SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'bito_%')
 OR EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM runtime_existing_roles) OR member IN (SELECT oid FROM runtime_existing_roles)) EXCEPT SELECT * FROM runtime_existing_members)
 OR EXISTS(SELECT * FROM runtime_existing_members EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM runtime_existing_roles) OR member IN (SELECT oid FROM runtime_existing_roles))
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 THEN RAISE EXCEPTION 'Structural rehearsal scope or security changed';END IF;
END $verify$;

-- The prior structural checks have already succeeded in the same transaction.
-- Every privilege below is temporary; the final rollback is mandatory.
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_typed_validator') OR EXISTS(SELECT 1 FROM pg_policy WHERE polname IN ('typed_validator_read','typed_runtime_admin_read'))
 THEN RAISE EXCEPTION 'Rights candidate already exists';END IF;
 IF to_regprocedure('bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'Publication implementation already exists';END IF;
 IF EXISTS(SELECT 1 FROM auth.sessions WHERE id='20000000-0000-4000-8000-000000000002') OR EXISTS(SELECT 1 FROM public.objecten WHERE id='20000000-0000-4000-8000-000000000003') OR EXISTS(SELECT 1 FROM bito_portal_private.accounts WHERE id='20000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Synthetic denial scope collision';END IF;
END $guard$;
CREATE ROLE bito_connect_exec_typed_validator NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT bito_connect_exec_typed_validator TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT USAGE ON SCHEMA public,bito_portal_private TO bito_connect_exec_typed_validator;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_typed_validator,bito_connect_exec_publication_executor,bito_connect_exec_legal_admin_executor;
GRANT SELECT ON bito_portal_private.publications TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.publications FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.publication_versions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.exclusive_release_pins TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.exclusive_release_pins FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_mandate_bindings TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_mandate_bindings FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.operator_profile_revisions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.operator_profile_revisions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_drafts TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_drafts FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_document_releases TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.agreement_document_releases FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_versions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.agreement_template_versions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_reviews TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.agreement_template_reviews FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.terms_release_pins FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_pins TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.object_terms_config_pins FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_reviews TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.object_terms_config_reviews FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.accounts TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.accounts FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.terms_versions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.object_fee_metadata TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.object_fee_metadata FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.terms_evidence FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence_withdrawals TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.terms_evidence_withdrawals FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_confirmations TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_confirmations FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_conflict_reviews TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_conflict_reviews FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence_reviews TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence_reviews FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence_withdrawals TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence_withdrawals FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_streams TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_streams FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_revisions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.brokerage_revisions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.seller_permissions TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.seller_permissions FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT ON bito_portal_private.exclusive_mandates TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON bito_portal_private.exclusive_mandates FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT(id,is_archived,soft_deleted_at,verkoper_relatie_id,eigenaar_relatie_id) ON public.objecten TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON public.objecten FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON public.relaties FOR SELECT TO bito_connect_exec_typed_validator USING(true);
GRANT SELECT(user_id,role) ON public.user_roles TO bito_connect_exec_typed_validator;
CREATE POLICY typed_validator_read ON public.user_roles FOR SELECT TO bito_connect_exec_typed_validator USING(role::text='admin');
GRANT EXECUTE ON FUNCTION bito_portal_private.review_role_assert_action(uuid,uuid,text),bito_portal_private.review_role_required_refs(uuid,timestamptz),bito_portal_private.review_role_obligation_inventory(uuid),bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz),bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz),bito_portal_private.operator_fields_valid(jsonb),bito_portal_private.review_render_released_template(uuid,integer,jsonb),bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz),bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamptz),bito_portal_private.review_typed_read_role(uuid,timestamptz) TO bito_connect_exec_typed_validator;
-- The existing owner roles already have the required user_roles column ACL.
-- Add only the missing admin visibility, no write privileges.
CREATE POLICY typed_runtime_admin_read ON public.user_roles FOR SELECT TO bito_connect_exec_publication_executor,bito_connect_exec_legal_admin_executor USING(role::text='admin');
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) TO bito_connect_exec_publication_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_source_gate() TO bito_connect_exec_publication_executor,bito_connect_exec_legal_admin_executor,bito_connect_exec_action_executor,bito_connect_exec_terms_executor;
-- Privileged entry points execute as a restricted read-only NOLOGIN role.
ALTER FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) TO bito_connect_exec_publication_executor;
ALTER FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) TO bito_connect_exec_action_executor;
ALTER FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) TO bito_connect_exec_legal_admin_executor,bito_connect_exec_publication_executor;
ALTER FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) TO bito_connect_exec_terms_executor;
ALTER FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid) TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb) TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb) OWNER TO bito_connect_exec_typed_validator;
ALTER FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) TO bito_connect_exec_action_executor,bito_connect_exec_read_executor,bito_connect_exec_terms_executor;
ALTER FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) OWNER TO bito_connect_exec_typed_validator;
-- Separate internal implementation so old sessionless publication callers
-- cannot bypass the session facade. Other existing CRM commands stay callable.
DO $split$ DECLARE src text; raw_src text; old text; replacement text;
BEGIN
 SELECT pg_get_functiondef('bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)'::regprocedure) INTO STRICT src;
 old:='FUNCTION bito_portal_private.runtime_internal_publication(';
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Publication clone anchor changed';END IF;
 EXECUTE replace(src,old,'FUNCTION bito_portal_private.review_typed_publication_impl(');
 old:=$old$ if act='publiceren' then perform bito_portal_private.review_typed_source_gate();end if;$old$;
 replacement:=$new$ if act in ('publiceren','pauzeren','archiveren') then raise exception 'typed_publication_session_required' using errcode='42501';end if;$new$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Legacy publication guard anchor changed';END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb)'::regprocedure) INTO STRICT raw_src;
 old:='bito_portal_private.runtime_internal_publication(p_actor,p_object,p_cmd)';
 IF (length(raw_src)-length(replace(raw_src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Publication session implementation anchor changed';END IF;
 EXECUTE replace(raw_src,old,'bito_portal_private.review_typed_publication_impl(p_actor,p_object,p_cmd)');
END $split$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb) FROM PUBLIC;
ALTER FUNCTION bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb) OWNER TO bito_connect_exec_publication_executor;
ALTER FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) TO bito_portal_v2_publication;
ALTER FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) OWNER TO bito_connect_exec_publication_executor;
ALTER FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) TO bito_portal_v2_legal;
ALTER FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) OWNER TO bito_connect_exec_legal_admin_executor;
-- Old direct config grants must not allow a sessionless path after cutover.
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb) FROM bito_portal_legal_admin,bito_portal_v2_legal;
RESET ROLE;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_typed_validator,bito_connect_exec_publication_executor,bito_connect_exec_legal_admin_executor;
DO $verify_acl$ DECLARE t text; a record; f record; r text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_typed_validator' AND NOT rolcanlogin AND NOT rolinherit AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 OR has_schema_privilege('bito_connect_exec_typed_validator','bito_portal_private','CREATE') OR has_schema_privilege('bito_connect_exec_typed_validator','public','CREATE')
 OR has_schema_privilege('bito_connect_exec_typed_validator','auth','USAGE') OR has_table_privilege('bito_connect_exec_typed_validator','auth.sessions','SELECT')
 OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.roleid='bito_connect_exec_typed_validator'::regrole AND m.member<>'postgres'::regrole)
 OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member='bito_connect_exec_typed_validator'::regrole)
 THEN RAISE EXCEPTION 'Validator role boundary failed';END IF;
 FOREACH t IN ARRAY ARRAY['bito_portal_private.publications','bito_portal_private.publication_versions','bito_portal_private.exclusive_release_pins','bito_portal_private.brokerage_role_mandate_bindings','bito_portal_private.operator_profile_revisions','bito_portal_private.brokerage_role_drafts','bito_portal_private.agreement_document_releases','bito_portal_private.agreement_template_versions','bito_portal_private.agreement_template_reviews','bito_portal_private.terms_release_pins','bito_portal_private.object_terms_config_pins','bito_portal_private.object_terms_config_reviews','bito_portal_private.accounts','bito_portal_private.terms_versions','bito_portal_private.terms_version_withdrawals','bito_portal_private.object_fee_metadata','bito_portal_private.terms_evidence','bito_portal_private.terms_evidence_withdrawals','bito_portal_private.brokerage_role_confirmations','bito_portal_private.brokerage_role_conflict_reviews','bito_portal_private.brokerage_role_evidence','bito_portal_private.brokerage_role_evidence_reviews','bito_portal_private.brokerage_role_evidence_withdrawals','bito_portal_private.brokerage_streams','bito_portal_private.brokerage_revisions','bito_portal_private.seller_permissions','bito_portal_private.exclusive_mandates'] LOOP
 IF NOT has_table_privilege('bito_connect_exec_typed_validator',t,'SELECT') OR has_table_privilege('bito_connect_exec_typed_validator',t,'INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') OR has_any_column_privilege('bito_connect_exec_typed_validator',t,'INSERT,UPDATE,REFERENCES')
 THEN RAISE EXCEPTION 'Validator write or missing read: %',t;END IF;
 END LOOP;
 FOR a IN SELECT attrelid,attnum,attname FROM pg_attribute WHERE attrelid IN('public.objecten'::regclass,'public.relaties'::regclass,'public.user_roles'::regclass) AND attnum>0 AND NOT attisdropped LOOP
 IF has_column_privilege('bito_connect_exec_typed_validator',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM
 (CASE a.attrelid WHEN 'public.objecten'::regclass THEN a.attname IN ('id','is_archived','soft_deleted_at','verkoper_relatie_id','eigenaar_relatie_id') WHEN 'public.relaties'::regclass THEN a.attname IN ('id','soft_deleted_at') WHEN 'public.user_roles'::regclass THEN a.attname IN ('user_id','role') ELSE false END)
 THEN RAISE EXCEPTION 'Unexpected validator CRM column: %',a.attname;END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace IN('public'::regnamespace,'bito_portal_private'::regnamespace) AND c.relkind IN('r','p') AND (has_table_privilege('bito_connect_exec_typed_validator',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') OR has_any_column_privilege('bito_connect_exec_typed_validator',c.oid,'INSERT,UPDATE,REFERENCES')))
 THEN RAISE EXCEPTION 'Validator can write outside scoped tables';END IF;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='bito_portal_private'::regnamespace AND c.relkind IN('r','p') AND c.relname NOT IN ('publications','publication_versions','exclusive_release_pins','brokerage_role_mandate_bindings','operator_profile_revisions','brokerage_role_drafts','agreement_document_releases','agreement_template_versions','agreement_template_reviews','terms_release_pins','object_terms_config_pins','object_terms_config_reviews','accounts','terms_versions','terms_version_withdrawals','object_fee_metadata','terms_evidence','terms_evidence_withdrawals','brokerage_role_confirmations','brokerage_role_conflict_reviews','brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_streams','brokerage_revisions','seller_permissions','exclusive_mandates') AND has_any_column_privilege('bito_connect_exec_typed_validator',c.oid,'SELECT')) THEN RAISE EXCEPTION 'Validator can read unlisted private table';END IF;
 IF EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN('r','p') AND c.relname NOT IN ('objecten','relaties','user_roles') AND has_any_column_privilege('bito_connect_exec_typed_validator',c.oid,'SELECT')) THEN RAISE EXCEPTION 'Validator can read unlisted CRM table';END IF;
 FOR f IN SELECT * FROM (VALUES ('bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_publication_executor']::text[]),('bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_action_executor']::text[]),('bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_legal_admin_executor','bito_connect_exec_publication_executor']::text[]),('bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_terms_executor']::text[]),('bito_portal_private.review_typed_config_context(uuid,uuid)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_legal_admin_executor']::text[]),('bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_legal_admin_executor']::text[]),('bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text)','bito_connect_exec_typed_validator',ARRAY['bito_connect_exec_action_executor','bito_connect_exec_read_executor','bito_connect_exec_terms_executor']::text[]),('bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb)','bito_connect_exec_publication_executor',ARRAY['bito_portal_v2_publication']),('bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb)','bito_connect_exec_legal_admin_executor',ARRAY['bito_portal_v2_legal']),('bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb)','bito_connect_exec_publication_executor',ARRAY[]::text[])) AS x(sig,owner_name,callers) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(f.sig) AND proowner=f.owner_name::regrole AND prosecdef)
 OR EXISTS(SELECT 1 FROM pg_proc x CROSS JOIN LATERAL aclexplode(coalesce(x.proacl,acldefault('f',x.proowner))) e WHERE x.oid=to_regprocedure(f.sig) AND e.grantee<>x.proowner AND (e.grantee=0 OR NOT (pg_get_userbyid(e.grantee)::text=ANY(f.callers)) OR e.is_grantable))
 THEN RAISE EXCEPTION 'Unexpected facade ownership/ACL: %',f.sig;END IF;
 FOREACH r IN ARRAY f.callers LOOP IF NOT has_function_privilege(r,f.sig,'EXECUTE') THEN RAISE EXCEPTION 'Missing facade grant: % %',r,f.sig;END IF;END LOOP;
 END LOOP;
 IF has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_object_config(uuid,jsonb)','EXECUTE') OR has_function_privilege('bito_portal_legal_admin','bito_portal_private.runtime_object_config(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_publication','bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_internal_publication','bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_publication','bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb)','EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Direct legacy or untrusted execution available';END IF;
 IF (SELECT count(*) FROM pg_policy WHERE polname IN ('typed_validator_read','typed_runtime_admin_read'))<>31
 OR EXISTS(SELECT 1 FROM runtime_existing_p s LEFT JOIN pg_policy p ON p.oid=s.oid WHERE p.oid IS NULL OR s.value IS DISTINCT FROM to_jsonb(p))
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 THEN RAISE EXCEPTION 'Unexpected policy or platform state';END IF;
END $verify_acl$;
-- Real role execution without any business data modification.
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
DO $deny$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','lezen','objectId','20000000-0000-4000-8000-000000000003','publicationId','20000000-0000-4000-8000-000000000004'));
 RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_config_session_denied' THEN RAISE;END IF;END;
END $deny$;
RESET ROLE;
SET LOCAL ROLE bito_connect_exec_publication_executor;
DO $deny$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_publication_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003',jsonb_build_object('actie','publiceren','objectId','20000000-0000-4000-8000-000000000003','id','20000000-0000-4000-8000-000000000004','expectedRevision',1,'expectedConfigRevision',1));
 RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_publication_session_denied' THEN RAISE;END IF;END;
END $deny$;
RESET ROLE;
SET LOCAL ROLE bito_connect_exec_read_executor;
DO $deny$ BEGIN
 IF bito_portal_private.review_typed_read_status('20000000-0000-4000-8000-000000000004',1,'20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','detail') IS DISTINCT FROM 'geen_toegang' THEN RAISE EXCEPTION 'Unknown account allowed';END IF;
END $deny$;
RESET ROLE;
SET LOCAL ROLE bito_connect_exec_terms_executor;
DO $deny$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_receipt_context('20000000-0000-4000-8000-000000000004',1,'20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','object_nda',NULL);RAISE EXCEPTION 'Unknown account allowed';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_account_scope' THEN RAISE;END IF;END;
END $deny$;
RESET ROLE;
DO $restore_guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.publications WHERE status='gepubliceerd')
 OR EXISTS(SELECT 1 FROM bito_portal_private.publication_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.object_terms_configs)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_confirmations)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_mandate_bindings)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_conflict_reviews)
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>168
 OR (SELECT count(*) FROM pg_trigger WHERE tgname IN ('typed_legal_source_statement','typed_legal_crm_statement','typed_legal_crm_update'))<>56
 OR (SELECT count(*) FROM pg_policy WHERE polname IN ('typed_validator_read','typed_runtime_admin_read'))<>31
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_typed_validator' AND NOT rolcanlogin AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Restore scope changed: stop for data-preserving recovery';END IF;
END $restore_guard$;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.accounts;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.agreement_document_releases;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.agreement_template_drafts;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.agreement_template_reviews;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.agreement_template_versions;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_revisions;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_confirmations;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_conflict_reviews;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_drafts;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_evidence;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_evidence_reviews;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_evidence_withdrawals;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_role_mandate_bindings;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.brokerage_streams;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.contact_access_events;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.exclusive_mandates;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.exclusive_release_pins;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.mandate_invites;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.mandate_renewal_proposals;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.media_drafts;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.media_releases;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.object_fee_metadata;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.object_terms_config_pins;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.object_terms_config_reviews;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.object_terms_configs;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.onboarding_corrections;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.onboarding_evidence_replacements;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.onboarding_nda_bindings;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.onboarding_nda_evidence;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.onboarding_reactivations;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.operator_profile_revisions;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.pilot_legal_evidence;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.platform_document_activations;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.prepared_media;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.prepared_media_source_bindings;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.publication_account_grants;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.publication_drafts;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.publication_relation_grants;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.publication_versions;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.publications;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.released_brochures;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.seller_permissions;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.settings;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.terms_evidence;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.terms_evidence_withdrawals;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.terms_release_pins;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.terms_version_withdrawals;
DROP TRIGGER typed_legal_source_statement ON bito_portal_private.terms_versions;
DROP TRIGGER typed_legal_crm_statement ON public.objecten;
DROP TRIGGER typed_legal_crm_update ON public.objecten;
DROP TRIGGER typed_legal_crm_statement ON public.relaties;
DROP TRIGGER typed_legal_crm_update ON public.relaties;
DROP TRIGGER typed_legal_crm_statement ON public.relatie_contactpersonen;
DROP TRIGGER typed_legal_crm_update ON public.relatie_contactpersonen;
DROP TRIGGER typed_legal_crm_statement ON public.user_roles;
DROP TRIGGER typed_legal_crm_update ON public.user_roles;
DROP POLICY typed_validator_read ON bito_portal_private.publications;
DROP POLICY typed_validator_read ON bito_portal_private.publication_versions;
DROP POLICY typed_validator_read ON bito_portal_private.exclusive_release_pins;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_mandate_bindings;
DROP POLICY typed_validator_read ON bito_portal_private.operator_profile_revisions;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_drafts;
DROP POLICY typed_validator_read ON bito_portal_private.agreement_document_releases;
DROP POLICY typed_validator_read ON bito_portal_private.agreement_template_versions;
DROP POLICY typed_validator_read ON bito_portal_private.agreement_template_reviews;
DROP POLICY typed_validator_read ON bito_portal_private.terms_release_pins;
DROP POLICY typed_validator_read ON bito_portal_private.object_terms_config_pins;
DROP POLICY typed_validator_read ON bito_portal_private.object_terms_config_reviews;
DROP POLICY typed_validator_read ON bito_portal_private.accounts;
DROP POLICY typed_validator_read ON bito_portal_private.terms_versions;
DROP POLICY typed_validator_read ON bito_portal_private.terms_version_withdrawals;
DROP POLICY typed_validator_read ON bito_portal_private.object_fee_metadata;
DROP POLICY typed_validator_read ON bito_portal_private.terms_evidence;
DROP POLICY typed_validator_read ON bito_portal_private.terms_evidence_withdrawals;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_confirmations;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_conflict_reviews;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence_reviews;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_role_evidence_withdrawals;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_streams;
DROP POLICY typed_validator_read ON bito_portal_private.brokerage_revisions;
DROP POLICY typed_validator_read ON bito_portal_private.seller_permissions;
DROP POLICY typed_validator_read ON bito_portal_private.exclusive_mandates;
DROP POLICY typed_validator_read ON public.objecten;
DROP POLICY typed_validator_read ON public.relaties;
DROP POLICY typed_validator_read ON public.user_roles;
DROP POLICY typed_runtime_admin_read ON public.user_roles;
-- Restore exact original definitions; current owner must be restored first.
-- Temporarily inherit the dedicated validator's owner privileges as postgres,
-- which is already the original installer and only SET-authorized member.
-- This membership is removed with the validator in the same transaction.
GRANT bito_connect_exec_typed_validator TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
DO $restore_owner$ BEGIN
 IF NOT pg_has_role(current_user,'bito_connect_exec_typed_validator','USAGE') THEN RAISE EXCEPTION 'Cannot inherit scoped owner for restoration';END IF;
END $restore_owner$;
ALTER FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) OWNER TO postgres;
ALTER FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) OWNER TO postgres;
ALTER FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) OWNER TO postgres;
CREATE OR REPLACE FUNCTION bito_portal_private.pin_reviewed_object_config(p_pub uuid, p_revision integer, p_actor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c bito_portal_private.object_terms_configs%rowtype; r bito_portal_private.object_terms_config_reviews%rowtype; p bito_portal_private.publications%rowtype;
 prev bito_portal_private.terms_release_pins%rowtype; platform uuid; nda uuid; fee uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_pub::text,739146));
 perform pg_advisory_xact_lock(739128,1);
 select * into c from bito_portal_private.object_terms_configs where publication_id=p_pub;
 if not found then
  if exists(select 1 from bito_portal_private.platform_document_activations) or exists(select 1 from bito_portal_private.object_terms_config_pins where publication_id=p_pub) then raise exception 'reviewed_config_required';end if;
  return false;
 end if;
 select * into strict p from bito_portal_private.publications where id=p_pub;
 select * into r from bito_portal_private.object_terms_config_reviews where publication_id=p_pub and config_revision=c.revision;
 if not found or r.snapshot is distinct from jsonb_build_object('selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'percentageBp',c.fee_bps,'voor',c.fee_actions) then raise exception 'reviewed_config_required';end if;
 select v.id into platform from bito_portal_private.terms_versions v join bito_portal_private.platform_document_activations a on a.terms_id=v.id
 where v.kind='platform_nda' and v.version_no=(select max(version_no) from bito_portal_private.terms_versions where kind='platform_nda') and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id);
 if platform is null then raise exception 'active_platform_nda_required';end if;
 select * into prev from bito_portal_private.terms_release_pins where publication_id=p_pub and revision<p_revision order by revision desc limit 1;
 nda:=bito_portal_private.issue_object_terms(p_actor,p.object_id,'object_nda',c.nda_text,prev.object_nda_version,null);
 fee:=bito_portal_private.issue_object_terms(p_actor,p.object_id,'buyer_fee',c.fee_text,prev.buyer_fee_version,c.fee_bps);
 insert into bito_portal_private.terms_release_pins(publication_id,revision,platform_version,object_nda_version,buyer_fee_version,fee_actions) values(p_pub,p_revision,platform,nda,fee,c.fee_actions);
 insert into bito_portal_private.object_terms_config_pins(publication_id,revision,review_id) values(p_pub,p_revision,r.id);
 return true;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_role_bound_publication_permission(p_object uuid, p_review uuid, p_evidence uuid, p_now timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_role_current_proof(p_object uuid, p_revision integer, p_party uuid, p_kind text, p_release uuid, p_now timestamp with time zone)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_role_obligation_inventory(p_object uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT coalesce(jsonb_agg(x.item ORDER BY x.kind,x.id),'[]'::jsonb) FROM (
 SELECT 'commercial' AS kind,s.id::text AS id,jsonb_build_object('kind','commercial','id',s.id,'side',s.payer_side,'payer',s.payer_id,'latest',to_jsonb(r)) AS item
 FROM bito_portal_private.brokerage_streams s LEFT JOIN LATERAL
 (SELECT * FROM bito_portal_private.brokerage_revisions r WHERE r.stream_id=s.id ORDER BY revision DESC LIMIT 1) r ON true WHERE s.object_id=p_object
 UNION ALL
 SELECT 'legacy_mandate',m.id::text,jsonb_build_object('kind','legacy_mandate','id',m.id,'record',CASE WHEN m.start_mode='publicatie' THEN to_jsonb(m)-'first_release_at'-'ends_at' ELSE to_jsonb(m)-'first_release_at' END,'permission',to_jsonb(s))
 FROM bito_portal_private.exclusive_mandates m LEFT JOIN bito_portal_private.seller_permissions s ON s.id=m.permission_id WHERE m.object_id=p_object
 ) x
$function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_role_required_refs(p_object uuid, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_typed_config_before_pin(p_pub uuid, p_object uuid, p_snapshot jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE refs jsonb; n timestamptz:=clock_timestamp();
BEGIN
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 IF p_snapshot IS DISTINCT FROM bito_portal_private.review_compose_typed_terms(p_snapshot->'selection',p_pub,p_object,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,n) THEN
  RAISE EXCEPTION 'typed_review_snapshot_mismatch' USING ERRCODE='42501';
 END IF;
END $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_typed_runtime_bid(p_pub uuid, p_revision integer, p_object uuid, p_account uuid, p_relation uuid, p_contact uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE refs jsonb; perm uuid; n timestamptz;
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(p_object,p_relation,'bid');
 n:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 SELECT toestemming_versie INTO perm FROM bito_portal_private.publication_versions WHERE publication_id=p_pub AND revision=p_revision;
 PERFORM bito_portal_private.review_typed_runtime_publication(p_pub,p_revision,p_object,perm,true);
 PERFORM bito_portal_private.review_assert_typed_terms_binding(p_pub,p_revision,p_object,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,p_account,p_relation,p_contact,true,n);
END $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_typed_runtime_publication(p_pub uuid, p_revision integer, p_object uuid, p_permission uuid, p_after_pin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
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
END $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_bid_api(p_issuer text, p_subject text, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p uuid; rev integer; act text; gate text; a bito_portal_private.accounts%rowtype; obj uuid; request uuid; b jsonb; old bito_portal_private.bid_receipts%rowtype; c uuid; bid uuid; receipt uuid; phase text; deleted timestamptz; outcome text; today date:=(now() at time zone 'Europe/Amsterdam')::date; validity date; delivery date;
 -- Bind to actual CRM column types, not fixture text. jsonb_populate_record
 -- validates the selected values against the native enums before the INSERT.
 typed_bid public.biedingen%rowtype;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_bid';end if;
 act:=p_cmd->>'actie';p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 if p is null or rev is null or rev<1 or act is null or act not in ('bod','bod_status') then raise exception 'invalid_bid';end if;
 if not(p_cmd ?& array['actie','id','revision']) or (select count(*) from jsonb_object_keys(p_cmd))<>(case when act='bod' then 6 else 3 end) then raise exception 'invalid_bid';end if;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,'bod');
 if gate not in ('toegestaan','fee_verplicht') or gate is null then raise exception 'bid_not_available';end if;
 if gate='fee_verplicht' or act='bod_status' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status',gate,'vandaag',today,'bewijs',null,'bod',null);end if;
 if p_cmd->'bevestigd' is distinct from 'true'::jsonb then raise exception 'invalid_bid';end if;
 request:=(p_cmd->>'requestId')::uuid;b:=p_cmd->'bod';
 if request is null or jsonb_typeof(b) is distinct from 'object' then raise exception 'invalid_bid';end if;
 if (select count(*) from jsonb_object_keys(b))<>8 or not(b ?& array['bedrag','karakter','kosten','financiering','dd','geldigTot','levering','voorwaarden']) then raise exception 'invalid_bid';end if;
 if jsonb_typeof(b->'bedrag') is distinct from 'number' or b->>'bedrag' !~ '^[0-9]{1,10}$' or (b->>'bedrag')::numeric not between 1 and 1000000000 then raise exception 'invalid_bid';end if;
 if coalesce(b->>'karakter','') not in ('indicatief','formeel') or coalesce(b->>'kosten','') not in ('kk','von','nader') or coalesce(b->>'financiering','') not in ('geen','ja','nader_te_bepalen') or coalesce(b->>'dd','') not in ('geen','ja','nader_te_bepalen') or jsonb_typeof(b->'voorwaarden') is distinct from 'string' or length(b->>'voorwaarden')>1200 or jsonb_typeof(b->'geldigTot') is distinct from 'string' or b->>'geldigTot' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(b->'levering') not in ('string','null') then raise exception 'invalid_bid';end if;
 begin validity:=(b->>'geldigTot')::date;delivery:=(b->>'levering')::date;exception when others then raise exception 'invalid_bid';end;
 if to_char(validity,'YYYY-MM-DD')<>b->>'geldigTot' or (delivery is not null and to_char(delivery,'YYYY-MM-DD')<>b->>'levering') then raise exception 'invalid_bid';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;
 perform pg_advisory_xact_lock(hashtextextended(a.id::text||':'||request::text,739130));
 perform pg_advisory_xact_lock(hashtextextended(obj::text||':'||a.relatie_id::text,739128));
 if bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'bid_not_available';end if;
 select * into old from bito_portal_private.bid_receipts where account_id=a.id and request_id=request;
 if found then
  if old.publication_id<>p or old.revision<>rev or old.relation_id<>a.relatie_id or old.contact_id<>a.contactpersoon_id or old.submitted_payload<>b then raise exception 'bid_request_conflict';end if;
  return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',old.id,'bod',old.submitted_payload);
 end if;
 if validity<today or (delivery is not null and delivery<today) then raise exception 'invalid_bid';end if;
 insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau) values(obj,a.relatie_id,'indicatieve_bieding','warm') on conflict(object_id,relatie_id) do nothing returning id into c;
 if c is not null then outcome:='toegevoegd';else
  select l.id,l.phase,l.deleted into strict c,phase,deleted from bito_portal_private.lock_commercial_candidate(obj,a.relatie_id) l;
  if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
  elsif phase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest') then
   update public.object_pipeline set pipeline_fase='indicatieve_bieding',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=c;outcome:='fase_bijgewerkt';
  else outcome:='bestaand';end if;
 end if;
 typed_bid:=jsonb_populate_record(null::public.biedingen,jsonb_build_object('offer_type',case when b->>'karakter'='indicatief' then 'indicatief' else 'schriftelijk' end,'financieringsvoorbehoud',b->>'financiering','dd_voorbehoud',b->>'dd'));
 insert into public.biedingen(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron)
 values(obj,a.relatie_id,c,(b->>'bedrag')::bigint,'EUR',today,validity,'ontvangen',typed_bid.offer_type,b->>'karakter','van_koper',typed_bid.financieringsvoorbehoud,typed_bid.dd_voorbehoud,delivery,b->>'kosten',nullif(b->>'voorwaarden',''),'schriftelijk') returning id into bid;
 insert into bito_portal_private.bid_receipts(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) values(request,p,rev,a.id,a.relatie_id,a.contactpersoon_id,bid,b) returning id into receipt;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,bid_request_id) values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,c,outcome,'bod',receipt);
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',receipt,'bod',b);
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_internal_publication(p_actor uuid, p_object uuid, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 if act='lezen' then
  select * into p from bito_portal_private.publications where object_id=p_object;
 else
  select * into p from bito_portal_private.publications where object_id=p_object for update;
 end if;
 if act in ('mandaat_registreren','mandaat_opzeggen') then
  perform bito_portal_private.runtime_mandate_command(p_actor,p_object,p_command);
 elsif act in ('mandaat_verlenging_voorbereiden','mandaat_verlenging_beoordelen','mandaat_verlenging_activeren') then
  perform bito_portal_private.runtime_mandate_renewal(p_actor,p_object,p_command);
 elsif act in ('aanmaken','aanmaken_standaard') then
  if p.id is not null then raise exception 'publication_revision_conflict';end if;
  if act='aanmaken' then perform bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0);
  else
   perform bito_portal_private.runtime_create_standard(p_actor,p_object,p_command->'inhoud',p_command->'kenmerken');
   pending:=p_command->'mediaVoorselectie';
   if pending is not null then
    if jsonb_typeof(pending)<>'array' or octet_length(pending::text)>24000 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>40 then raise exception 'invalid_media_selection';end if;
    for item in select value from jsonb_array_elements(pending) loop
     if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not(item ?& array['bron','bronId','type','titel','hoofdfoto']) or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' or length(trim(item->>'titel')) not between 1 and 160 then raise exception 'invalid_media_item';end if;
     source_id:=(item->>'bronId')::uuid;source_type:=item->>'type';
     if item->>'bron'='foto' then
      if not bito_portal_private.crm_media_selection_allowed(p_object,'foto',source_id,source_type) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not bito_portal_private.crm_media_selection_allowed(p_object,'document',source_id,source_type) then raise exception 'media_source_denied';end if;
     else raise exception 'invalid_media_item';end if;
     if (item->>'hoofdfoto')::boolean and source_type is distinct from 'foto' then raise exception 'invalid_media_item';end if;
    end loop;
    if (select count(*) from jsonb_array_elements(pending) x)<>(select count(distinct (x->>'bron',x->>'bronId')) from jsonb_array_elements(pending) x) or (select count(*) from jsonb_array_elements(pending) x where (x->>'hoofdfoto')::boolean)>1 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>0 then
     update bito_portal_private.publication_drafts set media_voorselectie=pending where publication_id=(select id from bito_portal_private.publications where object_id=p_object);
    end if;
   end if;
  end if;
 elsif act<>'lezen' then
  if p.id is null or p.id is distinct from (p_command->>'id')::uuid then raise exception 'object_scope_denied';end if;
  rev:=(p_command->>'expectedRevision')::integer;
  if rev is distinct from p.revision then raise exception 'publication_revision_conflict';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  changes:=p_command->'wijzigingen';
  if act in ('opslaan','opslaan_geheel') then
   if changes->>'niveau'='openbaar' or changes->'teaser' is distinct from 'null'::jsonb then raise exception 'public_teaser_not_implemented';end if;
   rels:=array(select x::uuid from jsonb_array_elements_text(changes->'relatieMachtigingen') x);
   accts:=array(select x::uuid from jsonb_array_elements_text(changes->'accountMachtigingen') x);
   if act='opslaan_geheel' then
    perform bito_portal_private.runtime_save_publication_bundle(p_actor,p.id,rev,changes->>'niveau',changes->'inhoud',p_command->'kenmerken',rels,accts,p_command->'media'->'selectie',coalesce((p_command->'media'->>'beoordeeld')::boolean,false));
    if p_command ? 'voorwaarden' then
     if not bito_portal_private.valid_agreement_draft(p_command->'voorwaarden') then raise exception 'invalid_agreement_draft';end if;
     update bito_portal_private.publication_drafts set voorwaarden=p_command->'voorwaarden' where publication_id=p.id;
    end if;
   else perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p.id,null,rev,changes->>'niveau',changes->'inhoud',bito_portal_private.current_publication_permission(p_object),rels,accts);end if;
  elsif act='opslaan_kenmerken' then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev,null,p_command->'kenmerken');
  elsif act='opslaan_media' then perform bito_portal_private.runtime_save_media(p_actor,p.id,rev,p_command->'selectie',(p_command->>'beoordeeld')::boolean);
  elsif act='toestemming_koppelen' then
   if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
   consent:=bito_portal_private.current_publication_permission(p_object);
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then
   if act='publiceren' then
    perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
    if (p_command->>'expectedConfigRevision')::integer is null then raise exception 'reviewed_config_required';end if;
    perform bito_portal_private.assert_reviewed_config_revision(p.id,(p_command->>'expectedConfigRevision')::integer);
   end if;
   perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
  else raise exception 'invalid_command';end if;
 end if;
 select * into p from bito_portal_private.publications where object_id=p_object;
 c:=null;facts:=null;media:=null;
 if p.id is not null then
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  core:='{"titel":"","regio":"","vastgoedtype":"","samenvatting":"","vraagprijs":null,"jaarhuur":null,"oppervlakte":null,"verhuursituatie":null,"strategie":null}'::jsonb||d.inhoud;
  facts:='{"oppervlakteType":null,"huurgrondslag":null,"prijsconditie":null,"peildatum":null,"adres":null,"bouwjaar":null,"energielabel":null,"aantalEenheden":null,"rendementsbasisBevestigd":false,"bestemming":null,"vergunningstatus":null,"transactievoorwaarden":null}'::jsonb||d.kenmerken;
  select coalesce(jsonb_agg(jsonb_build_object('bron',a.bron,'bronId',a.bron_id,'type',m.media_type,'titel',m.titel,'hoofdfoto',m.hoofdfoto) order by m.position),'[]'::jsonb) into media
   from bito_portal_private.media_drafts m join bito_portal_private.prepared_media a on a.id=m.asset_id where m.publication_id=p.id;
  c:=jsonb_build_object('id',p.id,'objectId',p.object_id,'revision',p.revision,'status',p.status,'niveau',d.niveau,'inhoud',core,'teaser',null,'relatieMachtigingen',d.relaties,'accountMachtigingen',d.accounts,'verkoperToestemmingVersie',d.toestemming_versie);
 end if;
 -- Only approved linked accounts are selectable. These labels remain internal.
 return jsonb_build_object('ok',true,'objectId',p_object,'concept',c,
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'verlenging',bito_portal_private.runtime_mandate_renewal_list(p_actor,p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_v1_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(trim(r.bedrijfsnaam),''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and bito_portal_private.runtime_v1_live_access(a.identity_issuer,a.identity_subject,lower(trim(c.email))) where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_config(p_actor uuid, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype; c bito_portal_private.object_terms_configs%rowtype; r bito_portal_private.object_terms_config_reviews%rowtype;
 act text:=p_cmd->>'actie'; pub uuid:=(p_cmd->>'publicationId')::uuid; chosen jsonb; assembled jsonb; snapshot jsonb; sources jsonb;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>65536 or pub is null or act is null then raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(hashtextextended(pub::text,739146));
 select * into p from bito_portal_private.publications where id=pub;
 if not found or p.object_id is distinct from (p_cmd->>'objectId')::uuid then raise exception 'object_scope_denied';end if;
 select * into c from bito_portal_private.object_terms_configs where publication_id=pub;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>3 then raise exception 'invalid_command';end if;
 elsif act in ('opslaan','beoordelen') then
  if p.status not in ('concept','gepauzeerd') or p.revision is distinct from (p_cmd->>'expectedPublicationRevision')::integer or coalesce(c.revision,0) is distinct from (p_cmd->>'expectedConfigRevision')::integer then raise exception 'publication_revision_conflict';end if;
  if act='opslaan' then
   if (select count(*) from jsonb_object_keys(p_cmd))<>6 then raise exception 'invalid_command';end if;
   chosen:=p_cmd->'selection';assembled:=bito_portal_private.compose_official_object_terms(chosen);
   if c.publication_id is null then
    insert into bito_portal_private.object_terms_configs(publication_id,revision,selection,sources,nda_text,fee_text,fee_bps,fee_actions,edited_by)
    values(pub,1,chosen,assembled->'sources',assembled->>'nda',assembled->>'fee',(assembled->>'percentageBp')::integer,array(select jsonb_array_elements_text(assembled->'voor')),p_actor) returning * into c;
   elsif c.selection is distinct from chosen or c.sources is distinct from assembled->'sources' or c.nda_text is distinct from assembled->>'nda' or c.fee_text is distinct from assembled->>'fee' then
    update bito_portal_private.object_terms_configs set revision=revision+1,selection=chosen,sources=assembled->'sources',nda_text=assembled->>'nda',fee_text=assembled->>'fee',fee_bps=(assembled->>'percentageBp')::integer,fee_actions=array(select jsonb_array_elements_text(assembled->'voor')),edited_by=p_actor,edited_at=now() where publication_id=pub returning * into c;
   end if;
  else
   if (select count(*) from jsonb_object_keys(p_cmd))<>7 or c.publication_id is null then raise exception 'invalid_command';end if;
   snapshot:=jsonb_build_object('selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'percentageBp',c.fee_bps,'voor',c.fee_actions);
   insert into bito_portal_private.object_terms_config_reviews(publication_id,config_revision,snapshot,reviewer,reference,recorded_by)
   values(pub,c.revision,snapshot,trim(p_cmd->>'reviewer'),trim(p_cmd->>'reference'),p_actor) on conflict(publication_id,config_revision) do nothing;
   select * into strict r from bito_portal_private.object_terms_config_reviews where publication_id=pub and config_revision=c.revision;
   if r.snapshot is distinct from snapshot or r.reviewer is distinct from trim(p_cmd->>'reviewer') or r.reference is distinct from trim(p_cmd->>'reference') then raise exception 'config_review_conflict';end if;
  end if;
 else raise exception 'invalid_command';end if;
 select * into r from bito_portal_private.object_terms_config_reviews where publication_id=pub and config_revision=c.revision;
 select coalesce(jsonb_agg(jsonb_build_object('key',x.template_key,'version',x.official_version) order by x.template_key),'[]'::jsonb) into sources from (
  select distinct on(d.template_key) d.template_key,d.official_version from bito_portal_private.agreement_document_releases d where d.template_key='buyer_fee_nl' or d.template_key~'^object_nda_c0[1-8]_nl$' order by d.template_key,d.official_version desc) x;
 return jsonb_build_object('publicationId',pub,'objectId',p.object_id,'publicationRevision',p.revision,'available',sources,'config',case when c.publication_id is null then null else jsonb_build_object('revision',c.revision,'selection',c.selection,'sources',c.sources,'nda',c.nda_text,'fee',c.fee_text,'reviewed',r.id is not null) end);
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_object_terms(p_issuer text, p_subject text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer; obj uuid;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz; fee_bps integer; snapshot_titel text; snapshot_regio text;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 if action='bevestigen' then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available' using errcode='42501';end if;
 end if;
 perform pg_advisory_xact_lock(739128,1);
 if obj is not null then perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));end if;
 select x.titel,x.regio into snapshot_titel,snapshot_regio from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev;
 if not found then raise exception 'terms_not_available' using errcode='42501';end if;
 platform:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,'{"actie":"lezen"}');
 if platform->>'status' is distinct from 'geaccepteerd' then raise exception 'platform_nda_required';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if not found or platform->>'versie' is distinct from pin.platform_version::text then raise exception 'terms_not_available';end if;
 if k='buyer_fee' and pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then raise exception 'object_nda_required';end if;
 target:=case when k='object_nda' then pin.object_nda_version else pin.buyer_fee_version end;
 if target is null then
  if action='bevestigen' then raise exception 'terms_not_available';end if;
  return jsonb_build_object('id',p,'revision',rev,'soort',k,'status','niet_verplicht','versie',null,'hash',null,'tekst',null,'bewijs',null,'datum',null);
 end if;
 select * into v from bito_portal_private.terms_versions where id=target and kind=k and valid_from<=now();
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 if k='buyer_fee' then select basis_points into fee_bps from bito_portal_private.object_fee_metadata where terms_id=v.id;end if;
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   if obj is distinct from v.object_id or snapshot_titel is null or snapshot_regio is null then raise exception 'receipt_context_not_available';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until,receipt_publication_id,receipt_publication_revision,receipt_title,receipt_region,receipt_fee_bp)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until,p,rev,snapshot_titel,snapshot_regio,fee_bps) returning id into proof;
  end if;
 end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'nummer',v.version_no,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at)||case when fee_bps is null then '{}'::jsonb else jsonb_build_object('percentageBp',fee_bps) end;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_publication_command(p_actor uuid, p_action text, p_id uuid, p_object uuid, p_revision integer, p_level text DEFAULT NULL::text, p_content jsonb DEFAULT NULL::jsonb, p_consent uuid DEFAULT NULL::uuid, p_relations uuid[] DEFAULT '{}'::uuid[], p_accounts uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype;
 d bito_portal_private.publication_drafts%rowtype;
 next_revision integer;
 next_status text;
 release_revision integer;
 k text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then
  raise exception 'internal_actor_required' using errcode='42501';
 end if;
 if p_action='aanmaken' then
  if p_id is not null or p_object is null or p_revision is distinct from 0 then raise exception 'invalid_create';end if;
  insert into bito_portal_private.publications(object_id) values(p_object) returning * into p;
  insert into bito_portal_private.publication_drafts(publication_id) values(p.id);
  insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,0,p_action,p_actor);
  return jsonb_build_object('id',p.id,'revision',0,'status','concept');
 end if;
 if p_object is not null then raise exception 'object_cannot_change';end if;
 select * into p from bito_portal_private.publications where id=p_id for update;
 if not found or p.revision is distinct from p_revision then raise exception 'publication_revision_conflict';end if;
 next_revision:=p.revision+1;
 next_status:=p.status;
 release_revision:=p.released_revision;
 if p_action='opslaan' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_level is null or p_level not in ('openbaar','besloten','geselecteerd','vertrouwelijk')
    or p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>20000
    or p_relations is null or p_accounts is null or cardinality(p_relations)>500 or cardinality(p_accounts)>500
    or array_position(p_relations,null) is not null or array_position(p_accounts,null) is not null
    or (p_level<>'geselecteerd' and cardinality(p_relations)>0)
    or (p_level<>'vertrouwelijk' and cardinality(p_accounts)>0) then raise exception 'invalid_draft';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('titel','regio','vastgoedtype','samenvatting','vraagprijs','jaarhuur','oppervlakte','verhuursituatie','strategie') then raise exception 'unexpected_publication_field';end if;
   if k in ('vraagprijs','jaarhuur','oppervlakte') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_amount';end if;
    if jsonb_typeof(p_content->k)='number' and (p_content->>k)::numeric<0 then raise exception 'invalid_amount';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') then raise exception 'invalid_text';end if;
  end loop;
  update bito_portal_private.publication_drafts set niveau=p_level,inhoud=p_content,kenmerken=kenmerken||jsonb_build_object('rendementsbasisBevestigd',false),toestemming_versie=p_consent,relaties=p_relations,accounts=p_accounts where publication_id=p.id;
 elsif p_action='opslaan_kenmerken' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>15000 then raise exception 'invalid_facts';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('oppervlakteType','huurgrondslag','prijsconditie','peildatum','adres','bouwjaar','energielabel','aantalEenheden','rendementsbasisBevestigd','bestemming','vergunningstatus','transactievoorwaarden') then raise exception 'unexpected_fact';end if;
   if k='rendementsbasisBevestigd' then
    if jsonb_typeof(p_content->k)<>'boolean' then raise exception 'invalid_fact';end if;
   elsif k in ('bouwjaar','aantalEenheden') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_fact';end if;
    if jsonb_typeof(p_content->k)='number' and ((p_content->>k)::numeric<>trunc((p_content->>k)::numeric) or (k='bouwjaar' and (p_content->>k)::numeric not between 1000 and 2100) or (k='aantalEenheden' and (p_content->>k)::numeric not between 1 and 100000)) then raise exception 'invalid_fact';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') or (length(p_content->>k)>(case k when 'transactievoorwaarden' then 2000 when 'energielabel' then 10 when 'peildatum' then 10 else 200 end) or (jsonb_typeof(p_content->k)='string' and length(trim(p_content->>k))=0)) then raise exception 'invalid_fact';
   end if;
  end loop;
  if (p_content->>'oppervlakteType') not in ('BVO','VVO','GO','perceel') or (p_content->>'huurgrondslag') not in ('contractueel','feitelijk ontvangen','indicatief') or (p_content->>'prijsconditie') not in ('k.k.','v.o.n.') then raise exception 'invalid_fact';end if;
  if p_content->>'peildatum' is not null then
   if (p_content->>'peildatum') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_fact';end if;
   if to_char((p_content->>'peildatum')::date,'YYYY-MM-DD') is distinct from (p_content->>'peildatum') then raise exception 'invalid_fact';end if;
  end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if p_content->'rendementsbasisBevestigd'='true'::jsonb and ((p_content->>'huurgrondslag') is distinct from 'contractueel' or (p_content->>'prijsconditie') is distinct from 'k.k.' or p_content->>'peildatum' is null or coalesce((d.inhoud->>'vraagprijs')::numeric,0)<=0 or coalesce((d.inhoud->>'jaarhuur')::numeric,0)<=0) then raise exception 'invalid_yield_basis';end if;
  update bito_portal_private.publication_drafts set kenmerken=p_content where publication_id=p.id;
 elsif p_action='publiceren' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_publishable';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if d.media_voorselectie is not null then raise exception 'media_review_required';end if;
  -- Public teaser requires a separate approved release; until implemented
  -- fail closed rather than implicitly making an open publication.
  if d.niveau='openbaar' then raise exception 'public_teaser_not_implemented';end if;
  perform pg_advisory_xact_lock(hashtextextended(p.object_id::text,739127));
  if d.toestemming_versie is null or d.toestemming_versie is distinct from bito_portal_private.current_publication_permission(p.object_id) then raise exception 'current_seller_consent_required';end if;
  if (d.niveau='geselecteerd' and cardinality(d.relaties)=0) or (d.niveau='vertrouwelijk' and cardinality(d.accounts)=0) then raise exception 'recipient_required';end if;
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,vraagprijs,jaarhuur,oppervlakte,verhuursituatie,strategie,kenmerken,released_by)
   values(p.id,next_revision,d.niveau,d.toestemming_versie,trim(d.inhoud->>'titel'),trim(d.inhoud->>'regio'),trim(d.inhoud->>'vastgoedtype'),trim(d.inhoud->>'samenvatting'),
   (d.inhoud->>'vraagprijs')::numeric,(d.inhoud->>'jaarhuur')::numeric,(d.inhoud->>'oppervlakte')::numeric,d.inhoud->>'verhuursituatie',d.inhoud->>'strategie',d.kenmerken,p_actor);
  insert into bito_portal_private.publication_relation_grants(publication_id,revision,relatie_id)
   select p.id,next_revision,x from (select distinct unnest(d.relaties) as x) s;
  insert into bito_portal_private.publication_account_grants(publication_id,revision,account_id)
   select p.id,next_revision,x from (select distinct unnest(d.accounts) as x) s;
  next_status:='gepubliceerd'; release_revision:=next_revision;
 elsif p_action='pauzeren' then
  if p.status<>'gepubliceerd' then raise exception 'not_pausable';end if;
  next_status:='gepauzeerd';
 elsif p_action='archiveren' then
  if p.status<>'gepauzeerd' then raise exception 'not_archivable';end if;
  next_status:='gearchiveerd';
 else raise exception 'invalid_command';
 end if;
 update bito_portal_private.publications set revision=next_revision,status=next_status,released_revision=release_revision where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,next_revision,p_action,p_actor);
 return jsonb_build_object('id',p.id,'revision',next_revision,'status',next_status);
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_action(p_issuer text, p_subject text, p_email text, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare act text; p uuid; rev integer; obj uuid; action_kind text; gate text; result jsonb; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('afgeschermd','activiteiten','interesse','interesse_status','bezichtiging','bezichtiging_status','bod','bod_status') then raise exception 'terms_not_available';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 if act='afgeschermd' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 or not(p_cmd ?& array['actie','cursor']) then raise exception 'invalid_command';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_v1_locked_page(p_issuer,p_subject,p_email,(p_cmd->>'cursor')::uuid,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 if act='activiteiten' then
  result:=bito_portal_private.runtime_activities(p_issuer,p_subject,p_cmd);
  -- Keep the investor's own historical receipt; never expose stale/legacy
  -- offer titles, links or progress without current versioned permission.
  select coalesce(jsonb_agg(case when x->>'publicatieId' is not null and
   bito_portal_private.versioned_agreement_status(p_issuer,p_subject,(x->>'publicatieId')::uuid,(x->>'revision')::integer,'detail')='toegestaan'
   then x else x||jsonb_build_object('titel',null,'publicatieId',null,'status','ontvangen','bijgewerkt',null) end order by ord),'[]'::jsonb)
   into items from jsonb_array_elements(result->'items') with ordinality as t(x,ord);
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
  return jsonb_set(result,'{items}',items);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 -- Serialize mutating submissions with publication changes, account transitions,
 -- contact blocks and seller permission changes. Recheck after acquiring locks.
 if act in ('interesse','bezichtiging','bod') then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available';end if;
  perform pg_advisory_xact_lock(739128,1);
  perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 end if;
 action_kind:=case when act in ('bod','bod_status') then 'bod' when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate is distinct from 'toegestaan' and not(gate is not distinct from 'fee_verplicht' and action_kind in ('bod','bezichtiging')) then raise exception 'terms_not_available';end if;
 if action_kind='bod' then result:=bito_portal_private.runtime_bid_api(p_issuer,p_subject,p_cmd);
 else result:=bito_portal_private.runtime_interest_api(p_issuer,p_subject,p_cmd);end if;
 -- A changed legal identity or gate observed during the command causes the
 -- entire transaction to fail, including any underlying CRM registration.
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) or
 bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from gate then raise exception 'terms_not_available';end if;
 return result;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_internal_publication_command(p_actor uuid, p_action text, p_id uuid, p_object uuid, p_revision integer, p_level text DEFAULT NULL::text, p_content jsonb DEFAULT NULL::jsonb, p_expected_config integer DEFAULT NULL::integer, p_relations uuid[] DEFAULT '{}'::uuid[], p_accounts uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare consent uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action='opslaan' then
  select bito_portal_private.current_publication_permission(object_id) into consent from bito_portal_private.publications where id=p_id and revision=p_revision;
 elsif p_action='publiceren' then
  -- Same row-first lock order as the commercial and legal runtime.
  perform 1 from bito_portal_private.publications where id=p_id and revision=p_revision for update;
  if not found then raise exception 'publication_revision_conflict';end if;
  perform pg_advisory_xact_lock(hashtextextended((select object_id::text from bito_portal_private.publications where id=p_id),739127));
  if p_expected_config is null then raise exception 'reviewed_config_required';end if;
  perform bito_portal_private.assert_reviewed_config_revision(p_id,p_expected_config);
 end if;
 return bito_portal_private.runtime_publication_command(p_actor,p_action,p_id,p_object,p_revision,p_level,p_content,consent,p_relations,p_accounts);
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_terms(p_issuer text, p_subject text, p_email text, p_kind text, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 if p_kind='platform' then
  result:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,p_command);
 elsif p_kind='object' then
  result:=bito_portal_private.runtime_object_terms(p_issuer,p_subject,p_command);
 else raise exception 'invalid_command';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available' using errcode='42501';end if;
 return result;
end $function$;
CREATE OR REPLACE FUNCTION bito_portal_private.versioned_agreement_status(p_issuer text, p_subject text, p_id uuid, p_revision integer, p_action text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare a bito_portal_private.accounts%rowtype;
 pin bito_portal_private.terms_release_pins%rowtype;
 current_platform uuid; v_id uuid;
begin
 if p_id is null or p_revision is null or p_revision<1 or p_action is null or p_action not in ('detail','media','brochure','interesse','introductie','bezichtiging','bod') then return 'geen_toegang';end if;
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p_id,1) x where x.id=p_id and x.revision=p_revision) then return 'geen_toegang';end if;
 select ac.* into a from bito_portal_private.accounts ac join public.relaties r on r.id=ac.relatie_id and r.soft_deleted_at is null where ac.identity_issuer=p_issuer and ac.identity_subject=p_subject and ac.status='goedgekeurd';
 if not found then return 'geen_toegang';end if;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p_id and revision=p_revision;
 if not found then return 'niet_ingesteld';end if;
 -- No fallback to an older platform version after expiry or withdrawal.
 select id into current_platform from bito_portal_private.terms_versions where kind='platform_nda' and object_id is null and valid_from<=now() order by version_no desc limit 1;
 if current_platform is distinct from pin.platform_version then return 'niet_ingesteld';end if;
 foreach v_id in array array[pin.platform_version,pin.object_nda_version,pin.buyer_fee_version] loop
  if v_id is not null and not exists(
   select 1 from bito_portal_private.terms_versions v
   where v.id=v_id and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now())
   and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id)
  ) then return 'niet_ingesteld';end if;
 end loop;
 if bito_portal_private.current_object_terms(pin.platform_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'platform_nda_verplicht';end if;
 if pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'object_nda_verplicht';end if;
 if pin.buyer_fee_version is not null and p_action=any(pin.fee_actions) and bito_portal_private.current_object_terms(pin.buyer_fee_version,a.id,a.relatie_id,a.contactpersoon_id) is null then return 'fee_verplicht';end if;
 return 'toegestaan';
end $function$;
REVOKE EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) FROM bito_connect_exec_publication_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) FROM bito_connect_exec_action_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) FROM bito_connect_exec_legal_admin_executor,bito_connect_exec_publication_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.review_typed_source_gate() FROM bito_connect_exec_publication_executor,bito_connect_exec_legal_admin_executor,bito_connect_exec_action_executor,bito_connect_exec_terms_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) FROM bito_connect_exec_publication_executor;
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb) TO bito_portal_legal_admin,bito_portal_v2_legal;
RESET ROLE;
DROP FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid);
DROP FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid);
DROP FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb);
DROP FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb);
DROP FUNCTION bito_portal_private.review_typed_read_role(uuid,timestamptz);
DROP FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text);
DROP FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb);
DROP FUNCTION bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb);
-- Drop only the new validator's grants; no CASCADE and no unknown owned objects.
DO $owned$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid='bito_connect_exec_typed_validator'::regrole AND deptype='o')
 THEN RAISE EXCEPTION 'Validator unexpectedly owns objects';END IF;
END $owned$;
DROP OWNED BY bito_connect_exec_typed_validator RESTRICT;
DROP ROLE bito_connect_exec_typed_validator;
DO $restored$ BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>160
 OR EXISTS(SELECT 1 FROM (VALUES ('bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid)','553f9e5e8e8b22f3e23d6def15a6cab6','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
('bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamp with time zone)','4b63d3cb1075ff23b8ef5f32d820983c','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamp with time zone)','5ac19b3cb308d2d733b2a36c0d75f80b','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_role_obligation_inventory(uuid)','d0022dd7d10bfa407c32f9092c1900f0','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_role_required_refs(uuid,timestamp with time zone)','130bfe0e29999f41b8d08281833315e6','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb)','6776c0c9831567f2d33144f1edeb0c20','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','c1ad35282e03d19931d0a524796b9312','postgres','{postgres=X/postgres}'),
('bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean)','c2aac988134dc0c39c3033e7f8695517','postgres','{postgres=X/postgres}'),
('bito_portal_private.runtime_bid_api(text,text,jsonb)','70d44d73b380e8f50495525a74ae2236','postgres','{postgres=X/postgres,bito_connect_exec_action_executor=X/postgres}'),
('bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','295bd9f86d90bc2452ad9b342c41d981','bito_connect_exec_publication_executor','{bito_connect_exec_publication_executor=X/bito_connect_exec_publication_executor,bito_portal_internal_publication=X/bito_connect_exec_publication_executor,bito_portal_v2_publication=X/bito_connect_exec_publication_executor}'),
('bito_portal_private.runtime_object_config(uuid,jsonb)','7cab73732b0850329242720248fb8b0e','bito_connect_exec_legal_admin_executor','{bito_connect_exec_legal_admin_executor=X/bito_connect_exec_legal_admin_executor,bito_portal_legal_admin=X/bito_connect_exec_legal_admin_executor,bito_portal_v2_legal=X/bito_connect_exec_legal_admin_executor}'),
('bito_portal_private.runtime_object_terms(text,text,jsonb)','fd08cf61990fa4a92fbe792a09d28fab','postgres','{postgres=X/postgres,bito_connect_exec_terms_executor=X/postgres}'),
('bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','cc68d706e7013e1e7afb1e8c99d793ee','postgres','{postgres=X/postgres,bito_connect_exec_publication_executor=X/postgres}'),
('bito_portal_private.runtime_v1_action(text,text,text,jsonb)','96ed6d6d5f21c25b19a08f00f280472e','bito_connect_exec_action_executor','{bito_connect_exec_action_executor=X/bito_connect_exec_action_executor,bito_portal_action_worker=X/bito_connect_exec_action_executor}'),
('bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])','9c4dd3f8600c5d59353a1b56cfdf4edf','bito_connect_exec_publication_executor','{bito_connect_exec_publication_executor=X/bito_connect_exec_publication_executor}'),
('bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb)','42a3864b6f2af6dde2fcc54936afa712','bito_connect_exec_terms_executor','{bito_connect_exec_terms_executor=X/bito_connect_exec_terms_executor,bito_portal_terms_worker=X/bito_connect_exec_terms_executor}'),
('bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text)','a399a58dcd67e1e5cddbce2062da8c7f','postgres','{postgres=X/postgres,bito_connect_exec_action_executor=X/postgres,bito_connect_exec_read_executor=X/postgres,bito_connect_exec_terms_executor=X/postgres}')) e(sig,h,owner_name,acl)
 LEFT JOIN pg_proc f ON f.oid=to_regprocedure(e.sig) WHERE f.oid IS NULL OR (md5(pg_get_functiondef(f.oid)),pg_get_userbyid(f.proowner)::text,f.proacl::text) IS DISTINCT FROM (e.h,e.owner_name,e.acl))
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgname IN ('typed_legal_source_statement','typed_legal_crm_statement','typed_legal_crm_update'))
 OR EXISTS(SELECT 1 FROM pg_policy WHERE polname IN ('typed_validator_read','typed_runtime_admin_read'))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_typed_validator')
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.publications WHERE status='gepubliceerd')
 OR EXISTS(SELECT 1 FROM bito_portal_private.publication_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.object_terms_configs)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_confirmations)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_mandate_bindings)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence)
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_conflict_reviews)
 THEN RAISE EXCEPTION 'Original database definitions or closed state not restored';END IF;
END $restored$;
DO $inverse$ BEGIN
 IF EXISTS(SELECT 1 FROM runtime_existing_f s LEFT JOIN pg_proc f ON f.oid=s.oid WHERE f.oid IS NULL OR (s.proowner,s.acl,s.prosecdef,s.def) IS DISTINCT FROM (f.proowner,f.proacl::text,f.prosecdef,md5(pg_get_functiondef(f.oid))))
 OR EXISTS(SELECT 1 FROM runtime_existing_t s LEFT JOIN pg_class c ON c.oid=s.oid WHERE c.oid IS NULL OR (s.relowner,s.acl,s.relrowsecurity,s.relforcerowsecurity) IS DISTINCT FROM (c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity))
 OR EXISTS(SELECT 1 FROM runtime_existing_p s LEFT JOIN pg_policy p ON p.oid=s.oid WHERE p.oid IS NULL OR s.value IS DISTINCT FROM to_jsonb(p))
 OR (SELECT count(*) FROM pg_policy WHERE polrelid IN (SELECT oid FROM runtime_existing_t))<>(SELECT count(*) FROM runtime_existing_p)
 OR EXISTS(SELECT 1 FROM runtime_existing_trg s LEFT JOIN pg_trigger t ON t.oid=s.oid WHERE t.oid IS NULL OR (s.tgenabled,s.def) IS DISTINCT FROM (t.tgenabled,md5(pg_get_triggerdef(t.oid))))
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid IN(SELECT oid FROM runtime_existing_t) AND NOT tgisinternal)<>(SELECT count(*) FROM runtime_existing_trg)
 OR EXISTS((SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'bito_%') EXCEPT SELECT * FROM runtime_existing_roles)
 OR EXISTS(SELECT * FROM runtime_existing_roles EXCEPT SELECT oid,rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'bito_%')
 OR EXISTS((SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM runtime_existing_roles) OR member IN (SELECT oid FROM runtime_existing_roles)) EXCEPT SELECT * FROM runtime_existing_members)
 OR EXISTS(SELECT * FROM runtime_existing_members EXCEPT SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM runtime_existing_roles) OR member IN (SELECT oid FROM runtime_existing_roles))
 THEN RAISE EXCEPTION 'Install and explicit restoration did not preserve original inventory';END IF;
END $inverse$;
SELECT 'installation and explicit pre-pilot restoration verified; transaction rolled back' AS result;
ROLLBACK;
