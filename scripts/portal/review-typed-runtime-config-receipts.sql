-- REVIEW ONLY: captured production commands, patched only in disposable CI.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 THEN RAISE EXCEPTION 'Disposable typed config/receipt fixture required';END IF;
END $guard$;
-- Exact baseline body fingerprints: runtime_object_config=13b476885a2ef44954bceb1d007f0e36; runtime_object_terms=f19ad83d46ee879137b1bed04e01d68c; runtime_v1_terms=323d912a371ec302efece47a28c6066d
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

REVOKE ALL ON FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb),bito_portal_private.runtime_object_terms(text,text,jsonb),bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) FROM PUBLIC;
