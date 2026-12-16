-- REVIEW CANDIDATE ONLY. Not a production installer. Exact privacy text still requires real policy confirmation and review. No grants, roles, data writes or external activation.
CREATE OR REPLACE FUNCTION bito_portal_private.review_pilot_document_session(p_actor uuid,p_session uuid,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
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
END $fn$;
