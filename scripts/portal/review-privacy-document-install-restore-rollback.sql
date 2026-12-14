BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
SELECT pg_advisory_xact_lock(739128,78231);
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR to_regnamespace('bito_portal_private') IS NULL OR NOT pg_has_role(current_user,'bito_connect_exec_legal_admin_executor','MEMBER')
 OR md5(pg_get_functiondef('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure)) IS DISTINCT FROM '827b8209efd96381e0782498fe4fb563'
 OR (SELECT max(revision) FROM bito_portal_private.operator_profile_revisions) IS DISTINCT FROM 1
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.platform_document_activations)
 OR (SELECT count(*) FROM bito_portal_private.agreement_document_releases)<>4
 OR (SELECT encode(sha256(convert_to(body,'UTF8')),'hex') FROM bito_portal_private.agreement_template_drafts WHERE template_key='privacy_notice_nl') IS DISTINCT FROM 'ffcb67095b64ff8fe4f9c1bc02db16418f49375ee19ed0406f80b35e0222f43c'
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>171
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure AND proowner='bito_connect_exec_legal_admin_executor'::regrole AND prosecdef AND proacl::text='{bito_connect_exec_legal_admin_executor=X/bito_connect_exec_legal_admin_executor,bito_portal_v2_legal=X/bito_connect_exec_legal_admin_executor}')
 THEN RAISE EXCEPTION 'Privacy release precondition failed'; END IF;
END $guard$;
CREATE TEMP TABLE privacy_pre_functions ON COMMIT DROP AS SELECT oid,proowner,proacl::text acl,md5(pg_get_functiondef(oid)) def FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace;
CREATE TEMP TABLE privacy_pre_data ON COMMIT DROP AS
SELECT 'drafts' AS k,md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY template_key),'')) AS h FROM bito_portal_private.agreement_template_drafts d UNION ALL
SELECT 'reviews',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_reviews d UNION ALL
SELECT 'versions',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_versions d UNION ALL
SELECT 'releases',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_document_releases d UNION ALL
SELECT 'settings',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY singleton),'')) FROM bito_portal_private.settings d UNION ALL
SELECT 'operator',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY revision),'')) FROM bito_portal_private.operator_profile_revisions d;
CREATE OR REPLACE FUNCTION bito_portal_private.review_pilot_document_session(p_actor uuid, p_session uuid, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE act text:=p_cmd->>'actie'; k text:=p_cmd->>'key'; d record; h text; result jsonb; expected text[];
BEGIN
 PERFORM bito_portal_private.review_typed_source_gate();
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RAISE EXCEPTION 'pilot_document_session_denied' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>65536 OR k IS NULL OR act IS NULL
 OR k NOT IN ('platform_nda_nl','terms_of_use_nl','seller_mandate_nl','buyer_fee_nl','privacy_notice_nl') THEN RAISE EXCEPTION 'pilot_document_scope_denied' USING ERRCODE='42501';END IF;
 expected:=CASE act WHEN 'beoordeling_registreren' THEN ARRAY['actie','key','expectedRevision','reviewer','reviewReference'] WHEN 'goedkeuren' THEN ARRAY['actie','key','expectedRevision'] WHEN 'vrijgeven' THEN ARRAY['actie','key','expectedRevision','snapshotId','expectedReleaseId','bevestigd'] ELSE NULL END;
 IF expected IS NULL OR NOT(p_cmd ?& expected) OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>cardinality(expected)
 OR jsonb_typeof(p_cmd->'expectedRevision') IS DISTINCT FROM 'number' OR p_cmd->>'expectedRevision' !~ '^[1-9][0-9]{0,9}$' OR (p_cmd->>'expectedRevision')::bigint>2147483646 THEN RAISE EXCEPTION 'invalid_pilot_document_command';END IF;
 IF act='beoordeling_registreren' AND (jsonb_typeof(p_cmd->'reviewer') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'reviewReference') IS DISTINCT FROM 'string' OR length(btrim(p_cmd->>'reviewer')) NOT BETWEEN 1 AND 200 OR length(btrim(p_cmd->>'reviewReference')) NOT BETWEEN 1 AND 500) THEN RAISE EXCEPTION 'human_review_required';END IF;
 IF act='vrijgeven' AND (p_cmd->'bevestigd' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(p_cmd->'snapshotId') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'expectedReleaseId') NOT IN ('string','null')) THEN RAISE EXCEPTION 'explicit_document_release_required';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(k,739145));
 SELECT * INTO d FROM bito_portal_private.agreement_template_drafts WHERE template_key=k;
 IF NOT FOUND OR d.revision IS DISTINCT FROM (p_cmd->>'expectedRevision')::integer OR d.language<>'nl' OR d.kind<>left(k,length(k)-3) OR length(btrim(d.title)) NOT BETWEEN 1 AND 200 OR length(btrim(d.body)) NOT BETWEEN 1 AND 12000 THEN RAISE EXCEPTION 'template_revision_conflict';END IF;
 h:=encode(sha256(convert_to(d.body,'UTF8')),'hex');
 -- Pilot scope is pinned to the exact read-only reviewed candidates.
 -- A substantive edit requires re-review, not a bypass of this allowlist.
 IF h IS DISTINCT FROM (CASE k WHEN 'platform_nda_nl' THEN '87f951a88fc2d2b67370cd8e318d75f96c4ea0f4b2501edb1b9114e697905083' WHEN 'terms_of_use_nl' THEN 'b3bbebbbba1fd85682c8c0dca343a900ae5b6c23fac8a1e9c4f7edfdc3db2e5e' WHEN 'seller_mandate_nl' THEN 'a6b3be414e91ca766a8c37b550bf6e98240b571ba8330df59fdb153c139eb50b' WHEN 'buyer_fee_nl' THEN 'e5706e6e167a593b3dd8f77cc9e564482384214664a4d1187b4f1524de0d1d02' WHEN 'privacy_notice_nl' THEN 'a47b585970563de8788db75108d712dd0fb6cb5f97fd44ebb4d30ddd7244c972' END)
 OR (SELECT max(revision) FROM bito_portal_private.operator_profile_revisions) IS DISTINCT FROM 1
 OR (k IN ('platform_nda_nl','terms_of_use_nl','privacy_notice_nl') AND d.body~'[\[\]{}]')
 THEN RAISE EXCEPTION 'pilot_document_content_not_ready' USING ERRCODE='42501';END IF;
 IF act='vrijgeven' THEN
  result:=bito_portal_private.review_pilot_release_impl(p_actor,k,d.revision,(p_cmd->>'snapshotId')::uuid,(p_cmd->>'expectedReleaseId')::uuid);
 ELSE
  result:=bito_portal_private.review_pilot_template_impl(p_actor,p_cmd);
 END IF;
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RAISE EXCEPTION 'pilot_document_session_denied' USING ERRCODE='42501';END IF;
 RETURN result;
END $function$
;
DO $verified$ BEGIN
 IF md5(pg_get_functiondef('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure)) IS DISTINCT FROM 'b8a388adcfffb0ed2e4c04fd98d8cf1c'
 OR EXISTS(SELECT 1 FROM privacy_pre_functions b FULL JOIN (SELECT oid,proowner,proacl::text acl,md5(pg_get_functiondef(oid)) def FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace) a USING(oid) WHERE b.oid IS NULL OR a.oid IS NULL OR (a.proowner,a.acl) IS DISTINCT FROM (b.proowner,b.acl) OR (a.oid<>'bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure AND a.def IS DISTINCT FROM b.def))
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.platform_document_activations)
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT * FROM privacy_pre_data EXCEPT (SELECT 'drafts' AS k,md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY template_key),'')) AS h FROM bito_portal_private.agreement_template_drafts d UNION ALL
SELECT 'reviews',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_reviews d UNION ALL
SELECT 'versions',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_versions d UNION ALL
SELECT 'releases',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_document_releases d UNION ALL
SELECT 'settings',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY singleton),'')) FROM bito_portal_private.settings d UNION ALL
SELECT 'operator',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY revision),'')) FROM bito_portal_private.operator_profile_revisions d))
 THEN RAISE EXCEPTION 'Privacy release preservation check failed';END IF;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session(NULL,NULL,jsonb_build_object('actie','goedkeuren','key','privacy_notice_nl','expectedRevision',1));RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
END $verified$;
CREATE OR REPLACE FUNCTION bito_portal_private.review_pilot_document_session(p_actor uuid, p_session uuid, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE act text:=p_cmd->>'actie'; k text:=p_cmd->>'key'; d record; h text; result jsonb; expected text[];
BEGIN
 PERFORM bito_portal_private.review_typed_source_gate();
 IF p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RAISE EXCEPTION 'pilot_document_session_denied' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>65536 OR k IS NULL OR act IS NULL
 OR k NOT IN ('platform_nda_nl','terms_of_use_nl','seller_mandate_nl','buyer_fee_nl') THEN RAISE EXCEPTION 'pilot_document_scope_denied' USING ERRCODE='42501';END IF;
 expected:=CASE act WHEN 'beoordeling_registreren' THEN ARRAY['actie','key','expectedRevision','reviewer','reviewReference'] WHEN 'goedkeuren' THEN ARRAY['actie','key','expectedRevision'] WHEN 'vrijgeven' THEN ARRAY['actie','key','expectedRevision','snapshotId','expectedReleaseId','bevestigd'] ELSE NULL END;
 IF expected IS NULL OR NOT(p_cmd ?& expected) OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>cardinality(expected)
 OR jsonb_typeof(p_cmd->'expectedRevision') IS DISTINCT FROM 'number' OR p_cmd->>'expectedRevision' !~ '^[1-9][0-9]{0,9}$' OR (p_cmd->>'expectedRevision')::bigint>2147483646 THEN RAISE EXCEPTION 'invalid_pilot_document_command';END IF;
 IF act='beoordeling_registreren' AND (jsonb_typeof(p_cmd->'reviewer') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'reviewReference') IS DISTINCT FROM 'string' OR length(btrim(p_cmd->>'reviewer')) NOT BETWEEN 1 AND 200 OR length(btrim(p_cmd->>'reviewReference')) NOT BETWEEN 1 AND 500) THEN RAISE EXCEPTION 'human_review_required';END IF;
 IF act='vrijgeven' AND (p_cmd->'bevestigd' IS DISTINCT FROM 'true'::jsonb OR jsonb_typeof(p_cmd->'snapshotId') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'expectedReleaseId') NOT IN ('string','null')) THEN RAISE EXCEPTION 'explicit_document_release_required';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(k,739145));
 SELECT * INTO d FROM bito_portal_private.agreement_template_drafts WHERE template_key=k;
 IF NOT FOUND OR d.revision IS DISTINCT FROM (p_cmd->>'expectedRevision')::integer OR d.language<>'nl' OR d.kind<>left(k,length(k)-3) OR length(btrim(d.title)) NOT BETWEEN 1 AND 200 OR length(btrim(d.body)) NOT BETWEEN 1 AND 12000 THEN RAISE EXCEPTION 'template_revision_conflict';END IF;
 h:=encode(sha256(convert_to(d.body,'UTF8')),'hex');
 -- Pilot scope is pinned to the exact read-only reviewed candidates.
 -- A substantive edit requires re-review, not a bypass of this allowlist.
 IF h IS DISTINCT FROM (CASE k WHEN 'platform_nda_nl' THEN '87f951a88fc2d2b67370cd8e318d75f96c4ea0f4b2501edb1b9114e697905083' WHEN 'terms_of_use_nl' THEN 'b3bbebbbba1fd85682c8c0dca343a900ae5b6c23fac8a1e9c4f7edfdc3db2e5e' WHEN 'seller_mandate_nl' THEN 'a6b3be414e91ca766a8c37b550bf6e98240b571ba8330df59fdb153c139eb50b' WHEN 'buyer_fee_nl' THEN 'e5706e6e167a593b3dd8f77cc9e564482384214664a4d1187b4f1524de0d1d02' END)
 OR (SELECT max(revision) FROM bito_portal_private.operator_profile_revisions) IS DISTINCT FROM 1
 OR (k IN ('platform_nda_nl','terms_of_use_nl') AND d.body~'[\[\]{}]')
 THEN RAISE EXCEPTION 'pilot_document_content_not_ready' USING ERRCODE='42501';END IF;
 IF act='vrijgeven' THEN
  result:=bito_portal_private.review_pilot_release_impl(p_actor,k,d.revision,(p_cmd->>'snapshotId')::uuid,(p_cmd->>'expectedReleaseId')::uuid);
 ELSE
  result:=bito_portal_private.review_pilot_template_impl(p_actor,p_cmd);
 END IF;
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT public.has_role(p_actor,'admin'::public.app_role) THEN RAISE EXCEPTION 'pilot_document_session_denied' USING ERRCODE='42501';END IF;
 RETURN result;
END $function$
;
DO $verified$ BEGIN
 IF md5(pg_get_functiondef('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure)) IS DISTINCT FROM '827b8209efd96381e0782498fe4fb563'
 OR EXISTS(SELECT 1 FROM privacy_pre_functions b FULL JOIN (SELECT oid,proowner,proacl::text acl,md5(pg_get_functiondef(oid)) def FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace) a USING(oid) WHERE b.oid IS NULL OR a.oid IS NULL OR (a.proowner,a.acl) IS DISTINCT FROM (b.proowner,b.acl) OR (a.oid<>'bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure AND a.def IS DISTINCT FROM b.def))
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.platform_document_activations)
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT * FROM privacy_pre_data EXCEPT (SELECT 'drafts' AS k,md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY template_key),'')) AS h FROM bito_portal_private.agreement_template_drafts d UNION ALL
SELECT 'reviews',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_reviews d UNION ALL
SELECT 'versions',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_template_versions d UNION ALL
SELECT 'releases',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY id),'')) FROM bito_portal_private.agreement_document_releases d UNION ALL
SELECT 'settings',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY singleton),'')) FROM bito_portal_private.settings d UNION ALL
SELECT 'operator',md5(coalesce(string_agg(to_jsonb(d)::text,E'\n' ORDER BY revision),'')) FROM bito_portal_private.operator_profile_revisions d))
 THEN RAISE EXCEPTION 'Privacy release preservation check failed';END IF;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session(NULL,NULL,jsonb_build_object('actie','goedkeuren','key','privacy_notice_nl','expectedRevision',1));RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
END $verified$;
SELECT 'privacy install and restore both verified; transaction rolled back' AS result;
ROLLBACK;
