-- REVIEW CANDIDATE. Execute only in disposable pilot_document_review.
-- Do not remove the production hold or activate investor receipt routes.
DO $guard$ BEGIN
 IF current_database()<>'pilot_document_review' OR current_user<>session_user THEN RAISE EXCEPTION 'Disposable document-review database required';END IF;
END $guard$;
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
