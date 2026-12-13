-- Same disposable renderer transaction; no production auth data.
CREATE SCHEMA auth;
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,not_after timestamptz);
CREATE FUNCTION bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$session$;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) FROM PUBLIC;
INSERT INTO auth.sessions VALUES('20000000-0000-4000-8000-000000000761','20000000-0000-4000-8000-000000000750',NULL),('20000000-0000-4000-8000-000000000762','20000000-0000-4000-8000-000000000750','2000-01-01'),('20000000-0000-4000-8000-000000000763','20000000-0000-4000-8000-000000000760',NULL);
INSERT INTO public.user_roles VALUES('20000000-0000-4000-8000-000000000760','medewerker');
\ir review-typed-runtime-session-config.sql
CREATE ROLE typed_review_config_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE typed_review_config_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO typed_review_config_executor;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_config_caller;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_config_roles ON public.user_roles FOR SELECT TO typed_review_config_executor USING(true);
GRANT SELECT(user_id,role) ON public.user_roles TO typed_review_config_executor;
ALTER TABLE bito_portal_private.publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_config_read ON bito_portal_private.publications FOR SELECT TO typed_review_config_executor USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_config_executor;
ALTER TABLE bito_portal_private.object_terms_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_config_read ON bito_portal_private.object_terms_configs FOR SELECT TO typed_review_config_executor USING(true);
GRANT SELECT ON bito_portal_private.object_terms_configs TO typed_review_config_executor;
ALTER TABLE bito_portal_private.object_terms_config_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_config_read ON bito_portal_private.object_terms_config_reviews FOR SELECT TO typed_review_config_executor USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_reviews TO typed_review_config_executor;
ALTER TABLE bito_portal_private.agreement_document_releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_config_read ON bito_portal_private.agreement_document_releases FOR SELECT TO typed_review_config_executor USING(true);
GRANT SELECT ON bito_portal_private.agreement_document_releases TO typed_review_config_executor;
GRANT INSERT ON bito_portal_private.object_terms_configs,bito_portal_private.object_terms_config_reviews TO typed_review_config_executor;
GRANT UPDATE(revision,selection,sources,nda_text,fee_text,fee_bps,fee_actions,edited_by,edited_at) ON bito_portal_private.object_terms_configs TO typed_review_config_executor;
CREATE POLICY restricted_config_insert ON bito_portal_private.object_terms_configs FOR INSERT TO typed_review_config_executor WITH CHECK(true);
CREATE POLICY restricted_config_update ON bito_portal_private.object_terms_configs FOR UPDATE TO typed_review_config_executor USING(true) WITH CHECK(true);
CREATE POLICY restricted_config_review_insert ON bito_portal_private.object_terms_config_reviews FOR INSERT TO typed_review_config_executor WITH CHECK(true);
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_validator,typed_review_config_executor;
ALTER FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid) OWNER TO typed_review_validator;
ALTER FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb) OWNER TO typed_review_validator;
ALTER FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb) OWNER TO typed_review_config_executor;
ALTER FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) OWNER TO typed_review_config_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_validator,typed_review_config_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb),bito_portal_private.review_typed_config_context(uuid,uuid),bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb),bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_config_context(uuid,uuid),bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb),bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb),bito_portal_private.review_typed_source_gate(),bito_portal_private.runtime_internal_session_exists(uuid,uuid) TO typed_review_config_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb) TO typed_review_config_caller;
DO $acl$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['bito_portal_private.object_terms_configs','bito_portal_private.object_terms_config_reviews','bito_portal_private.agreement_template_versions','bito_portal_private.brokerage_role_drafts','bito_portal_private.operator_profile_revisions','public.user_roles','auth.sessions'] LOOP
 IF has_table_privilege('typed_review_config_caller',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') OR has_any_column_privilege('typed_review_config_caller',t,'SELECT,INSERT,UPDATE') THEN RAISE EXCEPTION 'Direct caller table access: %',t;END IF;
 END LOOP;
 IF has_schema_privilege('typed_review_config_executor','auth','USAGE') OR has_table_privilege('typed_review_config_executor','auth.sessions','SELECT')
 OR has_table_privilege('typed_review_config_executor','bito_portal_private.agreement_template_versions','SELECT')
 OR has_function_privilege('typed_review_config_executor','bito_portal_private.review_role_required_refs(uuid,timestamptz)','EXECUTE')
 OR has_function_privilege('typed_review_config_executor','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_config_caller','bito_portal_private.runtime_object_config(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_config_caller','bito_portal_private.review_typed_config_context(uuid,uuid)','EXECUTE')
 OR has_function_privilege('typed_review_config_caller','bito_portal_private.review_typed_config_compose(uuid,uuid,jsonb)','EXECUTE')
 OR pg_has_role('typed_review_config_caller','typed_review_config_executor','MEMBER') OR pg_has_role('typed_review_config_executor','typed_review_validator','MEMBER')
 THEN RAISE EXCEPTION 'Unexpected config security boundary';END IF;
END $acl$;
SAVEPOINT session_config_test;
UPDATE bito_portal_private.publications SET status='gepauzeerd' WHERE id='20000000-0000-4000-8000-000000000701';
-- A fixture-only trigger simulates session invalidation during a write. The
-- second session check must roll back both the config update and the deletion.
CREATE FUNCTION bito_portal_private.fixture_invalidate_config_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $test$
BEGIN DELETE FROM auth.sessions WHERE id='20000000-0000-4000-8000-000000000761';RETURN NEW;END $test$;
CREATE TRIGGER fixture_invalidate_config_session AFTER UPDATE ON bito_portal_private.object_terms_configs FOR EACH ROW WHEN(NEW.fee_bps=175) EXECUTE FUNCTION bito_portal_private.fixture_invalidate_config_session();
SET LOCAL ROLE typed_review_config_caller;
DO $test$ DECLARE cmd jsonb; w jsonb; s jsonb; result jsonb; bad uuid;BEGIN
 cmd:=jsonb_build_object('actie','lezen','publicationId','20000000-0000-4000-8000-000000000701','objectId','20000000-0000-4000-8000-000000000702');
 FOREACH bad IN ARRAY ARRAY[NULL::uuid,'20000000-0000-4000-8000-000000000762'::uuid,'20000000-0000-4000-8000-000000000763'::uuid,gen_random_uuid()] LOOP
 BEGIN PERFORM bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750',bad,cmd);
 RAISE EXCEPTION 'Invalid session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_config_session_denied' THEN RAISE;END IF;END;END LOOP;
 BEGIN PERFORM bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000760','20000000-0000-4000-8000-000000000763',cmd);RAISE EXCEPTION 'Non-admin accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_config_session_denied' THEN RAISE;END IF;END;
 w:=bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',cmd);
 IF w->'config'->>'reviewed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Valid session read failed';END IF;
 s:=jsonb_set(jsonb_set(w->'config'->'selection','{fee,percentageBp}','150'),'{fee,values,fee_bp}','150');
 cmd:=jsonb_build_object('actie','opslaan','publicationId','20000000-0000-4000-8000-000000000701','objectId','20000000-0000-4000-8000-000000000702','expectedPublicationRevision',5,'expectedConfigRevision',1,'selection',s);
 result:=bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',cmd);
 IF result->>'configRevision' IS DISTINCT FROM '2' OR result->'config'->>'reviewed' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Valid session save failed';END IF;
 result:=bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',jsonb_build_object('actie','beoordelen','publicationId','20000000-0000-4000-8000-000000000701','objectId','20000000-0000-4000-8000-000000000702','expectedPublicationRevision',5,'expectedConfigRevision',2,'reviewer','Fixture reviewer','reference','Fixture session review'));
 IF result->'config'->>'reviewed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Valid session review failed';END IF;
 cmd:=jsonb_set(jsonb_set(cmd,'{expectedConfigRevision}','2'),'{selection}',jsonb_set(jsonb_set(s,'{fee,percentageBp}','175'),'{fee,values,fee_bp}','175'));
 BEGIN PERFORM bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',cmd);RAISE EXCEPTION 'Invalidated session write accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_config_session_denied' THEN RAISE;END IF;END;
 w:=bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',jsonb_build_object('actie','lezen','publicationId','20000000-0000-4000-8000-000000000701','objectId','20000000-0000-4000-8000-000000000702'));
 IF w->>'configRevision' IS DISTINCT FROM '2' OR w->'config'->'selection'->'fee'->>'percentageBp' IS DISTINCT FROM '150' THEN RAISE EXCEPTION 'Rejected change persisted';END IF;
END $test$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='20000000-0000-4000-8000-000000000761';
SET LOCAL ROLE typed_review_config_caller;
DO $test$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_object_config_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761',jsonb_build_object('actie','lezen','publicationId','20000000-0000-4000-8000-000000000701','objectId','20000000-0000-4000-8000-000000000702'));
 RAISE EXCEPTION 'Revoked session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_config_session_denied' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
ROLLBACK TO SAVEPOINT session_config_test;
RELEASE SAVEPOINT session_config_test;
\echo 'PASS: scoped config owner, session-bound read/save/review, revoked/expired/wrong-owner denial and post-write rollback'
