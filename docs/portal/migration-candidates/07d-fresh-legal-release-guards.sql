-- REVIEW CANDIDATE 07d — fresh legal publication guard after 07a-c.
-- Invoker-only structural rehearsal. No approved legal text, runtime grants,
-- external identity configuration or operational activation.
create function bito_portal_private.compose_official_object_terms(p_selection jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $compose$
declare c jsonb; f jsonb; k text; value text; s record; nda text:=null; fee text:=null; sources jsonb:='[]'::jsonb; bps integer; actions text[]:='{}'; rendered text; seen text[]:='{}';
begin
 if jsonb_typeof(p_selection) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_selection))<>2 or not(p_selection ?& array['clauses','fee']) or jsonb_typeof(p_selection->'clauses') is distinct from 'array' or jsonb_array_length(p_selection->'clauses')>8 then raise exception 'invalid_terms_selection';end if;
 for c in select x from jsonb_array_elements(p_selection->'clauses') x order by x->>'key' loop
  k:=c->>'key';value:=c->>'value';
  if jsonb_typeof(c) is distinct from 'object' or k is null or k not in ('c01','c02','c03','c04','c05','c06','c07','c08') or k=any(seen) then raise exception 'invalid_clause_selection';end if;
  seen:=array_append(seen,k);
  if k in ('c03','c05','c06','c08') then
   if (select count(*) from jsonb_object_keys(c))<>2 or jsonb_typeof(c->'value') is distinct from 'string' or length(trim(value)) not between 1 and 4000 or position('{{' in value)>0 or position('}}' in value)>0 then raise exception 'clause_parameter_required';end if;
   if k='c06' and (value!~'^[1-9][0-9]?$' or value::integer>30) then raise exception 'invalid_confidentiality_duration';end if;
  elsif (select count(*) from jsonb_object_keys(c))<>1 then raise exception 'unexpected_clause_parameter';end if;
  select d.id,d.official_version,v.body,v.kind,v.language into s from bito_portal_private.agreement_document_releases d join bito_portal_private.agreement_template_versions v on v.id=d.snapshot_id
  where d.template_key='object_nda_'||k||'_nl' order by d.official_version desc limit 1;
  if not found or s.kind<>'object_nda_clause' or s.language<>'nl' then raise exception 'official_clause_required';end if;
  rendered:=s.body;
  if k in ('c03','c05','c06','c08') then
   if (length(rendered)-length(replace(rendered,'{{waarde}}','')))<>length('{{waarde}}') then raise exception 'invalid_clause_template';end if;
   rendered:=replace(rendered,'{{waarde}}',trim(value));
  end if;
  if position('{{' in rendered)>0 or position('}}' in rendered)>0 then raise exception 'unresolved_template_parameter';end if;
  nda:=concat_ws(E'\n\n',nda,rendered);
  sources:=sources||jsonb_build_array(jsonb_build_object('key',k,'releaseId',s.id,'version',s.official_version));
 end loop;
 f:=p_selection->'fee';
 if jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'vereist') is distinct from 'boolean' then raise exception 'invalid_fee_selection';end if;
 if (f->>'vereist')::boolean then
  if (select count(*) from jsonb_object_keys(f))<>3 or jsonb_typeof(f->'percentageBp') is distinct from 'number' or (f->>'percentageBp')!~'^[0-9]{1,5}$' or jsonb_typeof(f->'voor') is distinct from 'array' then raise exception 'invalid_fee_selection';end if;
  bps:=(f->>'percentageBp')::integer;
  actions:=array(select x from jsonb_array_elements_text(f->'voor') x order by x);
  if bps not between 1 and 10000 or cardinality(actions) not between 1 and 3 or not('bod'=any(actions)) or array_position(actions,null) is not null or not(actions<@array['introductie','bezichtiging','bod']) or cardinality(actions)<>(select count(distinct x) from unnest(actions) x) then raise exception 'invalid_fee_selection';end if;
  select d.id,d.official_version,v.body,v.kind,v.language into s from bito_portal_private.agreement_document_releases d join bito_portal_private.agreement_template_versions v on v.id=d.snapshot_id where d.template_key='buyer_fee_nl' order by d.official_version desc limit 1;
  if not found or s.kind<>'buyer_fee' or s.language<>'nl' then raise exception 'official_fee_template_required';end if;
  if (length(s.body)-length(replace(s.body,'{{fee_percentage}}','')))<>length('{{fee_percentage}}') then raise exception 'invalid_fee_template';end if;
  fee:=replace(s.body,'{{fee_percentage}}',replace(to_char(bps::numeric/100,'FM990.00'),'.',','));
  if position('{{' in fee)>0 or position('}}' in fee)>0 then raise exception 'unresolved_template_parameter';end if;
  sources:=sources||jsonb_build_array(jsonb_build_object('key','buyer_fee','releaseId',s.id,'version',s.official_version));
 elsif (select count(*) from jsonb_object_keys(f))<>1 then raise exception 'invalid_fee_selection';end if;
 if length(nda)>12000 or length(fee)>12000 then raise exception 'assembled_terms_too_long';end if;
 return jsonb_build_object('sources',sources,'nda',nda,'fee',fee,'percentageBp',bps,'voor',actions);
end $compose$;

create function bito_portal_private.issue_object_terms(p_actor uuid,p_object uuid,p_kind text,p_text text,p_previous uuid,p_bps integer)
returns uuid language plpgsql security invoker set search_path='' as $issue$
declare h text; v uuid; n integer;
begin
 if p_text is null then return null;end if;
 h:=encode(sha256(convert_to(p_text,'UTF8')),'hex');
 select id into v from bito_portal_private.terms_versions t where t.id=p_previous and t.kind=p_kind and t.object_id=p_object and t.terms_hash=h and t.valid_from<=now() and (t.valid_until is null or t.valid_until>now()) and not exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=t.id);
 if v is not null and (p_kind<>'buyer_fee' or exists(select 1 from bito_portal_private.object_fee_metadata m where m.terms_id=v and m.basis_points=p_bps)) then return v;end if;
 select coalesce(max(version_no),0)+1 into n from bito_portal_private.terms_versions where kind=p_kind and object_id=p_object;
 insert into bito_portal_private.terms_versions(kind,object_id,version_no,terms,terms_hash,issued_by) values(p_kind,p_object,n,p_text,h,p_actor) returning id into v;
 if p_kind='buyer_fee' then insert into bito_portal_private.object_fee_metadata(terms_id,basis_points) values(v,p_bps);end if;
 return v;
end $issue$;

create function bito_portal_private.pin_reviewed_object_config(p_pub uuid,p_revision integer,p_actor uuid)
returns boolean language plpgsql set search_path='' as $pin$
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
end $pin$;

create function bito_portal_private.assert_reviewed_config_revision(p_pub uuid,p_expected integer)
returns void language plpgsql set search_path='' as $expected_config$
declare c bito_portal_private.object_terms_configs%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_pub::text,739146));
 perform pg_advisory_xact_lock(739128,1);
 select * into c from bito_portal_private.object_terms_configs where publication_id=p_pub;
 if not found then
  if p_expected is not null or exists(select 1 from bito_portal_private.platform_document_activations) then raise exception 'reviewed_config_required';end if;
  return;
 end if;
 if p_expected is distinct from c.revision then raise exception 'publication_revision_conflict';end if;
 if not exists(select 1 from bito_portal_private.object_terms_config_reviews where publication_id=p_pub and config_revision=c.revision) then raise exception 'reviewed_config_required';end if;
end $expected_config$;

create function bito_portal_private.pin_release_agreements()
returns trigger language plpgsql set search_path='' as $strict$
begin
 if bito_portal_private.pin_reviewed_object_config(new.publication_id,new.revision,new.released_by) then return new;end if;
 raise exception 'reviewed_object_config_required';
end $strict$;
revoke all on function bito_portal_private.compose_official_object_terms(jsonb) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.assert_reviewed_config_revision(uuid,integer) from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.pin_release_agreements() from public,anon,authenticated,service_role;
create trigger pin_release_agreements after insert on bito_portal_private.publication_versions for each row execute function bito_portal_private.pin_release_agreements();
