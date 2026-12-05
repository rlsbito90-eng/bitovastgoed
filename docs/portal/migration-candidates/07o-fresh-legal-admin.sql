-- Review-only fresh legal administration runtime. No actual legal text, activation, or operational privileges.
create function bito_portal_private.runtime_template_admin(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $template_admin$
declare act text:=p_cmd->>'actie'; k text:=p_cmd->>'key'; expected integer;
 d bito_portal_private.agreement_template_drafts%rowtype;
 r bito_portal_private.agreement_template_reviews%rowtype;
 v bito_portal_private.agreement_template_versions%rowtype;
 latest integer; review_exists boolean;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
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
end $template_admin$;

create function bito_portal_private.runtime_template_history(p_actor uuid,p_key text)
returns jsonb language plpgsql stable set search_path='' as $history$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_key is null or p_key!~'^[a-z][a-z0-9_]{0,79}$' then raise exception 'invalid_template_command';end if;
 return jsonb_build_object('key',p_key,'items',coalesce((
  select jsonb_agg(jsonb_build_object('snapshotId',q.id,'conceptRevisie',q.draft_revision,'titel',q.title,'tekst',q.body,'hash',q.body_hash,'goedgekeurdOp',q.approved_at,'reviewer',q.reviewer,'reviewReference',q.review_reference,'releaseId',q.release_id,'versie',q.official_version,'vrijgegevenOp',q.released_at) order by q.version_no desc)
  from (select v.*,r.reviewer,r.review_reference,d.id as release_id,d.official_version,d.released_at
   from bito_portal_private.agreement_template_versions v
   join bito_portal_private.agreement_template_reviews r on r.id=v.review_id
   left join bito_portal_private.agreement_document_releases d on d.snapshot_id=v.id
   where v.template_key=p_key and (v.id in (select x.id from bito_portal_private.agreement_template_versions x where x.template_key=p_key order by x.version_no desc limit 99) or d.id=(select x.id from bito_portal_private.agreement_document_releases x where x.template_key=p_key order by x.official_version desc limit 1)) order by v.version_no desc limit 100) q
 ),'[]'::jsonb));
end $history$;

create function bito_portal_private.runtime_document_release(p_actor uuid,p_key text,p_revision integer,p_snapshot uuid,p_expected_release uuid)
returns jsonb language plpgsql set search_path='' as $release$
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
end $release$;

create function bito_portal_private.runtime_activate_platform_document(p_actor uuid,p_release uuid,p_expected uuid,p_hash text)
returns jsonb language plpgsql set search_path='' as $activate$
declare d bito_portal_private.agreement_document_releases%rowtype;
 s bito_portal_private.agreement_template_versions%rowtype;
 v bito_portal_private.terms_versions%rowtype;
 current_v bito_portal_private.terms_versions%rowtype;
 existing uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_release is null or p_hash is null or p_hash!~'^[0-9a-f]{64}$' then raise exception 'invalid_document_release';end if;
 perform pg_advisory_xact_lock(hashtextextended('platform_nda_nl',739145));
 perform pg_advisory_xact_lock(739128,1);
 select * into d from bito_portal_private.agreement_document_releases where template_key='platform_nda_nl' order by official_version desc limit 1;
 if not found or d.id is distinct from p_release then raise exception 'document_release_conflict';end if;
 select * into strict s from bito_portal_private.agreement_template_versions where id=d.snapshot_id;
 if s.kind<>'platform_nda' or s.language<>'nl' or s.body_hash is distinct from p_hash then raise exception 'approved_snapshot_required';end if;
 select * into current_v from bito_portal_private.terms_versions where kind='platform_nda' order by version_no desc limit 1;
 select terms_id into existing from bito_portal_private.platform_document_activations where release_id=d.id;
 if existing is not null then
  if current_v.id is distinct from existing or current_v.valid_from>now() or (current_v.valid_until is not null and current_v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals where version_id=existing) then raise exception 'terms_not_available';end if;
  v:=current_v;
 else
  if current_v.id is distinct from p_expected or d.official_version<>coalesce(current_v.version_no,0)+1 then raise exception 'activation_version_conflict';end if;
  if current_v.id is not null and not exists(select 1 from bito_portal_private.platform_document_activations where terms_id=current_v.id) then raise exception 'unmapped_platform_version';end if;
  if current_v.id is not null and current_v.terms_hash=s.body_hash then raise exception 'document_unchanged';end if;
  insert into bito_portal_private.terms_versions(kind,version_no,terms,terms_hash,issued_by)
  values('platform_nda',d.official_version,s.body,s.body_hash,p_actor) returning * into v;
  insert into bito_portal_private.platform_document_activations(release_id,terms_id,activated_by) values(d.id,v.id,p_actor);
 end if;
 return jsonb_build_object('releaseId',d.id,'voorwaardenId',v.id,'versie',v.version_no,'hash',v.terms_hash);
end $activate$;

create function bito_portal_private.runtime_platform_activation_status(p_actor uuid)
returns jsonb language plpgsql stable set search_path='' as $status$
declare d bito_portal_private.agreement_document_releases%rowtype; s bito_portal_private.agreement_template_versions%rowtype;
 v bito_portal_private.terms_versions%rowtype; active_release uuid; usable boolean;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role='admin') then raise exception 'internal_actor_required' using errcode='42501';end if;
 select * into d from bito_portal_private.agreement_document_releases where template_key='platform_nda_nl' order by official_version desc limit 1;
 if d.id is not null then select * into strict s from bito_portal_private.agreement_template_versions where id=d.snapshot_id;end if;
 select * into v from bito_portal_private.terms_versions where kind='platform_nda' order by version_no desc limit 1;
 select release_id into active_release from bito_portal_private.platform_document_activations where terms_id=v.id;
 usable:=v.id is not null and active_release is not null and v.valid_from<=now() and (v.valid_until is null or v.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_version_withdrawals where version_id=v.id);
 return jsonb_build_object('latest',case when d.id is null then null else jsonb_build_object('releaseId',d.id,'versie',d.official_version,'hash',s.body_hash) end,
 'current',case when v.id is null then null else jsonb_build_object('voorwaardenId',v.id,'versie',v.version_no,'releaseId',active_release,'usable',usable) end);
end $status$;

create function bito_portal_private.runtime_object_config(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $config$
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
end $config$;

revoke all on function bito_portal_private.runtime_template_admin(uuid,jsonb),bito_portal_private.runtime_template_history(uuid,text),bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid),bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text),bito_portal_private.runtime_platform_activation_status(uuid),bito_portal_private.runtime_object_config(uuid,jsonb) from public,anon,authenticated,service_role;
