-- DISPOSABLE REVIEW ONLY. Caller must roll back. Never run on production.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NULL
 OR to_regprocedure('bito_portal_private.runtime_internal_session_exists(uuid,uuid)') IS NULL
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'))
 THEN RAISE EXCEPTION 'Disposable role transport fixture required'; END IF;
END $guard$;
CREATE ROLE bito_role_session_read_exec NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE ROLE bito_role_session_write_exec NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE ROLE bito_role_session_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 2 VALID UNTIL '2000-01-01 00:00:00+00';
CREATE ROLE bito_role_session_write NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 2 VALID UNTIL '2000-01-01 00:00:00+00';
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT USAGE ON SCHEMA public,bito_portal_private TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_role_session_read,bito_role_session_write;
GRANT SELECT(id,soft_deleted_at,is_archived,verkoper_relatie_id,eigenaar_relatie_id) ON public.objecten TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(user_id,role) ON public.user_roles TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT SELECT(object_id,revision,proposed_side,seller_id,change_reason) ON bito_portal_private.brokerage_role_drafts TO bito_role_session_read_exec,bito_role_session_write_exec;
GRANT INSERT(object_id,revision,proposed_side,seller_id,change_reason,created_by) ON bito_portal_private.brokerage_role_drafts TO bito_role_session_write_exec;
CREATE POLICY role_transport_session_objects ON public.objecten FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (soft_deleted_at IS NULL);
CREATE POLICY role_transport_session_users ON public.user_roles FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (role::text='admin');
CREATE POLICY role_transport_session_relations ON public.relaties FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (soft_deleted_at IS NULL);
CREATE POLICY role_transport_session_read ON bito_portal_private.brokerage_role_drafts FOR SELECT TO bito_role_session_read_exec,bito_role_session_write_exec USING (true);
CREATE POLICY role_transport_session_append ON bito_portal_private.brokerage_role_drafts FOR INSERT TO bito_role_session_write_exec WITH CHECK (true);

-- Server supplies verified actor AND session from signature-verified JWT and origin checks.
-- Database rechecks actor/session association and expiry; credentials remain trusted server-only.
-- Separate restricted definer owners only. Neither owner is postgres nor bypasses RLS.
CREATE FUNCTION bito_portal_private.role_transport_session_read(p_actor uuid,p_session uuid,p_object uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE r record;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT revision,proposed_side,seller_id,change_reason INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $fn$;
ALTER FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) OWNER TO bito_role_session_read_exec;
REVOKE ALL ON FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.role_transport_session_read(uuid,uuid,uuid) TO bito_role_session_read;

CREATE FUNCTION bito_portal_private.role_transport_session_append(p_actor uuid,p_session uuid,p_object uuid,p_expected integer,p_side text,p_seller uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE actual integer;
BEGIN
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') OR p_object IS NULL
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 2147483645 OR p_side IS NULL OR p_side NOT IN ('onbekend','koper','verkoper')
 OR ((p_side='onbekend') IS DISTINCT FROM (p_seller IS NULL)) OR p_reason IS NULL OR p_reason<>trim(p_reason) OR length(p_reason) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid role draft' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') THEN RAISE EXCEPTION 'Role draft session no longer active' USING ERRCODE='42501'; END IF;
 -- No FOR UPDATE on CRM tables: no grant of CRM write privileges.
 -- This is a proposal, not current legal authority. Source facts must be
 -- independently revalidated before confirmation, publication and bids.
 IF NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL AND NOT is_archived AND (p_seller IS NULL OR p_seller IN (verkoper_relatie_id,eigenaar_relatie_id)))
 OR (p_seller IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_seller AND soft_deleted_at IS NULL))
 THEN RAISE EXCEPTION 'Seller relationship not current' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object;
 IF actual<>p_expected THEN RAISE EXCEPTION 'Role draft revision conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO bito_portal_private.brokerage_role_drafts(object_id,revision,proposed_side,seller_id,change_reason,created_by)
 VALUES(p_object,actual+1,p_side,p_seller,p_reason,p_actor);
 RETURN jsonb_build_object('objectId',p_object,'revision',actual+1,'proposedSide',p_side,'sellerId',p_seller,'changeReason',p_reason,'status','concept');
END $fn$;
ALTER FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) OWNER TO bito_role_session_write_exec;
REVOKE ALL ON FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text) TO bito_role_session_write;
