-- DISPOSABLE review only. Scoped legal configuration access and session-bound
-- transport. Production owners, ACLs and original command remain unchanged.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 OR to_regclass('bito_portal_private.fixture_role_refs') IS NULL
 THEN RAISE EXCEPTION 'Disposable typed session fixture required';END IF;
END $guard$;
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
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid),bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb),bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) FROM PUBLIC;
