-- ROLLBACK ONLY. Exact tested source e4800ac5433466bfdab57d88ab46bebdfed36347, SQL blob 5b4ab90c617db86a67c137114b023a4b3a091c03.
BEGIN;
SET LOCAL lock_timeout='1s';
SET LOCAL statement_timeout='30s';
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence)
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>168
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_template_admin(uuid,jsonb)'::regprocedure) IS DISTINCT FROM 'f39090e5acd3d39033ac35f421955a4c'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)'::regprocedure) IS DISTINCT FROM '418674acd4b27d5a7205340871f0c99c'
 OR has_schema_privilege('bito_connect_exec_legal_admin_executor','bito_portal_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND proname IN ('review_pilot_template_impl','review_pilot_release_impl','review_pilot_document_session'))
 THEN RAISE EXCEPTION 'Pilot document closed baseline changed';END IF;
END $guard$;
CREATE TEMP TABLE pilot_before_functions ON COMMIT DROP AS SELECT oid,proowner,proacl::text acl,md5(pg_get_functiondef(oid)) def FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace;
CREATE OR REPLACE FUNCTION bito_portal_private.review_pilot_template_impl(p_actor uuid, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare act text:=p_cmd->>'actie'; k text:=p_cmd->>'key'; expected integer;
 d bito_portal_private.agreement_template_drafts%rowtype;
 r bito_portal_private.agreement_template_reviews%rowtype;
 v bito_portal_private.agreement_template_versions%rowtype;
 latest integer; review_exists boolean;
begin
 if not public.has_role(p_actor,'admin'::public.app_role) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if act NOT IN ('beoordeling_registreren','goedkeuren') THEN RAISE EXCEPTION 'pilot_document_action_denied' USING ERRCODE='42501';END IF;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 or k is null or k!~'^[a-z][a-z0-9_]{0,79}$' or act is null then raise exception 'invalid_template_command';end if;
 if act='lezen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 then raise exception 'invalid_template_command';end if;
 elsif act='opslaan' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>7 or not(p_cmd ?& array['actie','key','expectedRevision','kind','language','title','text']) or jsonb_typeof(p_cmd->'text') is distinct from 'string' then raise exception 'invalid_template_command';end if;
 elsif act='beoordeling_registreren' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>5 or not(p_cmd ?& array['actie','key','expectedRevision','reviewer','reviewReference']) then raise exception 'invalid_template_command';end if;
 elsif act='goedkeuren' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>3 or not(p_cmd ?& array['actie','key','expectedRevision']) then raise exception 'invalid_template_command';end if;
 else raise exception 'invalid_template_command';end if;
 perform pg_advisory_xact_lock(hashtextextended(k,739145));
 select * into d from bito_portal_private.agreement_template_drafts where template_key=k;
 if act<>'lezen' then
  expected:=(p_cmd->>'expectedRevision')::integer;
  if expected is distinct from coalesce(d.revision,0) then raise exception 'template_revision_conflict';end if;
  if act='opslaan' then
   if d.template_key is null then
    insert into bito_portal_private.agreement_template_drafts(template_key,kind,language,title,body,edited_by)
    values(k,p_cmd->>'kind',p_cmd->>'language',trim(p_cmd->>'title'),p_cmd->>'text',p_actor) returning * into d;
   else
    if d.kind is distinct from p_cmd->>'kind' or d.language is distinct from p_cmd->>'language' then raise exception 'template_scope_conflict';end if;
    if d.title is distinct from trim(p_cmd->>'title') or d.body is distinct from p_cmd->>'text' then
     update bito_portal_private.agreement_template_drafts set title=trim(p_cmd->>'title'),body=p_cmd->>'text',revision=revision+1,edited_by=p_actor,edited_at=now() where template_key=k returning * into d;
    end if;
   end if;
  elsif d.template_key is null or length(trim(d.body))=0 then raise exception 'template_text_required';
  elsif act='beoordeling_registreren' then
   -- Evidence is a recorded human review reference, NOT automatic legal validation.
   insert into bito_portal_private.agreement_template_reviews(template_key,revision,kind,language,title,body,reviewer,review_reference,recorded_by)
   values(k,d.revision,d.kind,d.language,d.title,d.body,trim(p_cmd->>'reviewer'),trim(p_cmd->>'reviewReference'),p_actor)
   on conflict(template_key,revision) do nothing returning * into r;
   if r.id is null then
    select * into strict r from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision;
    if r.reviewer is distinct from trim(p_cmd->>'reviewer') or r.review_reference is distinct from trim(p_cmd->>'reviewReference') then raise exception 'template_review_conflict';end if;
   end if;
  elsif act='goedkeuren' then
   select * into r from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision;
   if not found or r.title is distinct from d.title or r.body is distinct from d.body or r.kind is distinct from d.kind or r.language is distinct from d.language then raise exception 'template_review_required';end if;
   select * into v from bito_portal_private.agreement_template_versions where template_key=k and draft_revision=d.revision;
   if not found then
    select coalesce(max(version_no),0) into latest from bito_portal_private.agreement_template_versions where template_key=k;
    insert into bito_portal_private.agreement_template_versions(template_key,version_no,review_id,draft_revision,kind,language,title,body,body_hash,approved_by)
    values(k,latest+1,r.id,d.revision,d.kind,d.language,d.title,d.body,encode(sha256(convert_to(d.body,'UTF8')),'hex'),p_actor) returning * into v;
   end if;
  end if;
 end if;
 if d.template_key is null then return jsonb_build_object('key',k,'concept',null,'beoordeeld',false,'laatsteVersie',null);end if;
 select exists(select 1 from bito_portal_private.agreement_template_reviews where template_key=k and revision=d.revision) into review_exists;
 select * into v from bito_portal_private.agreement_template_versions where template_key=k order by version_no desc limit 1;
 return jsonb_build_object('key',k,'concept',jsonb_build_object('key',k,'kind',d.kind,'language',d.language,'title',d.title,'text',d.body,'revision',d.revision),'beoordeeld',review_exists,'laatsteVersie',case when v.id is null then null else jsonb_build_object('id',v.id,'versie',v.version_no,'conceptRevisie',v.draft_revision,'hash',v.body_hash,'goedgekeurdOp',v.approved_at) end);
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.review_pilot_release_impl(p_actor uuid, p_key text, p_revision integer, p_snapshot uuid, p_expected_release uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d bito_portal_private.agreement_template_drafts%rowtype;
 s bito_portal_private.agreement_template_versions%rowtype;
 prev bito_portal_private.agreement_document_releases%rowtype;
 result bito_portal_private.agreement_document_releases%rowtype;
 old_snapshot bito_portal_private.agreement_template_versions%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z][a-z0-9_]{0,79}$' or p_revision is null or p_revision<1 or p_snapshot is null then raise exception 'invalid_document_release';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key,739145));
 select * into d from bito_portal_private.agreement_template_drafts where template_key=p_key;
 if not found or d.revision is distinct from p_revision then raise exception 'template_revision_conflict';end if;
 select * into s from bito_portal_private.agreement_template_versions where id=p_snapshot and template_key=p_key and draft_revision=p_revision;
 if not found or s.kind is distinct from d.kind or s.language is distinct from d.language or s.title is distinct from d.title or s.body is distinct from d.body then raise exception 'approved_snapshot_required';end if;
 select * into prev from bito_portal_private.agreement_document_releases where template_key=p_key order by official_version desc limit 1;
 if prev.snapshot_id=p_snapshot then result:=prev;
 else
  if prev.id is distinct from p_expected_release then raise exception 'document_release_conflict';end if;
  if prev.id is not null then
   select * into strict old_snapshot from bito_portal_private.agreement_template_versions where id=prev.snapshot_id;
   if old_snapshot.title=s.title and old_snapshot.body=s.body and old_snapshot.kind=s.kind and old_snapshot.language=s.language then raise exception 'document_unchanged';end if;
  end if;
  insert into bito_portal_private.agreement_document_releases(template_key,official_version,snapshot_id,released_by)
  values(p_key,coalesce(prev.official_version,0)+1,p_snapshot,p_actor) returning * into result;
 end if;
 return jsonb_build_object('key',p_key,'id',result.id,'versie',result.official_version,'snapshotId',result.snapshot_id,'hash',s.body_hash,'vrijgegevenOp',result.released_at);
end $function$;

CREATE FUNCTION bito_portal_private.review_pilot_document_session(p_actor uuid,p_session uuid,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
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
END $fn$;
-- All new functions owner-only initially. No production transport grant.
REVOKE ALL ON FUNCTION bito_portal_private.review_pilot_template_impl(uuid,jsonb),bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid),bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb) FROM PUBLIC;

GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.review_pilot_template_impl(uuid,jsonb) OWNER TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid) OWNER TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb) OWNER TO bito_connect_exec_legal_admin_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_legal_admin_executor;
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
REVOKE EXECUTE ON FUNCTION bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) FROM bito_portal_legal_admin,bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb) TO bito_portal_v2_legal;
RESET ROLE;
DO $acl$ BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>171
 OR EXISTS(SELECT 1 FROM pilot_before_functions b LEFT JOIN pg_proc f ON f.oid=b.oid WHERE f.oid IS NULL OR (b.proowner,b.def) IS DISTINCT FROM (f.proowner,md5(pg_get_functiondef(f.oid))) OR (f.oid<>'bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)'::regprocedure AND b.acl IS DISTINCT FROM f.proacl::text))
 OR EXISTS(SELECT 1 FROM pg_proc f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) e WHERE f.oid IN ('bito_portal_private.review_pilot_template_impl(uuid,jsonb)'::regprocedure,'bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)'::regprocedure,'bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure) AND e.grantee<>f.proowner AND (f.oid<>'bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure OR e.grantee<>'bito_portal_v2_legal'::regrole OR e.is_grantable))
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_pilot_template_impl(uuid,jsonb)'::regprocedure,'bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)'::regprocedure,'bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure) AND proowner='bito_connect_exec_legal_admin_executor'::regrole AND prosecdef)<>3
 OR NOT has_function_privilege('bito_portal_v2_legal','bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR has_function_privilege('bito_portal_legal_admin','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.review_pilot_template_impl(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR has_schema_privilege('bito_connect_exec_legal_admin_executor','bito_portal_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Pilot ACL scope mismatch';END IF;
END $acl$;
-- Actual restricted legal executor; no synthetic records created.
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
DO $deny$ BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session(NULL,NULL,jsonb_build_object('actie','goedkeuren','key','platform_nda_nl','expectedRevision',1));
 RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
END $deny$;
RESET ROLE;
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence)
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>171
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure,'bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)'::regprocedure,'bito_portal_private.review_pilot_template_impl(uuid,jsonb)'::regprocedure) AND proowner='bito_connect_exec_legal_admin_executor'::regrole AND prosecdef)<>3
 THEN RAISE EXCEPTION 'Document restoration requires closed pre-review state';END IF;
END $guard$;
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
DROP FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb);
DROP FUNCTION bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid);
DROP FUNCTION bito_portal_private.review_pilot_template_impl(uuid,jsonb);
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) TO bito_portal_legal_admin,bito_portal_v2_legal;
RESET ROLE;
DO $verified$ BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>168
 OR NOT has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_legal_admin','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Document restoration verification failed';END IF;
END $verified$;
DO $inverse$ BEGIN
 IF EXISTS(SELECT 1 FROM pilot_before_functions b LEFT JOIN pg_proc f ON f.oid=b.oid WHERE f.oid IS NULL OR (b.proowner,b.def,b.acl) IS DISTINCT FROM (f.proowner,md5(pg_get_functiondef(f.oid)),f.proacl::text))
 THEN RAISE EXCEPTION 'Document route restore did not match previous security';END IF;
END $inverse$;
SELECT 'pilot document installation and restoration verified; mandatory rollback' AS result;
ROLLBACK;
