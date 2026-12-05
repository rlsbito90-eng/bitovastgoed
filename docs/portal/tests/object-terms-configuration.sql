\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
-- Configurations contain the exact assembled text from official templates.
-- No legal concept is automatically imported, reviewed or activated.
create table bito_portal_private.object_terms_configs(
 publication_id uuid primary key references bito_portal_private.publications(id),
 revision integer not null check(revision>0),
 selection jsonb not null,
 sources jsonb not null,
 nda_text text check(nda_text is null or length(trim(nda_text)) between 1 and 12000),
 fee_text text check(fee_text is null or length(trim(fee_text)) between 1 and 12000),
 fee_bps integer check(fee_bps between 1 and 10000),
 fee_actions text[] not null,
 edited_by uuid not null references auth.users(id),
 edited_at timestamptz not null default now(),
 check((fee_text is null)=(fee_bps is null)),
 check((fee_text is null and cardinality(fee_actions)=0) or (fee_text is not null and 'bod'=any(fee_actions)))
);
create table bito_portal_private.object_terms_config_reviews(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null references bito_portal_private.publications(id),
 config_revision integer not null,
 snapshot jsonb not null,
 reviewer text not null check(length(trim(reviewer)) between 1 and 200),
 reference text not null check(length(trim(reference)) between 1 and 500),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 unique(publication_id,config_revision)
);
create table bito_portal_private.object_terms_config_pins(
 publication_id uuid not null,revision integer not null,
 review_id uuid not null references bito_portal_private.object_terms_config_reviews(id),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.terms_release_pins(publication_id,revision)
);
create table bito_portal_private.object_fee_metadata(
 terms_id uuid primary key references bito_portal_private.terms_versions(id),
 basis_points integer not null check(basis_points between 1 and 10000)
);
create role portal_ci_object_config_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_object_config_executor;
grant select(user_id,role) on public.user_roles to portal_ci_object_config_executor;
grant select on bito_portal_private.publications,bito_portal_private.agreement_document_releases,bito_portal_private.agreement_template_versions,bito_portal_private.platform_document_activations,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_release_pins to portal_ci_object_config_executor;
grant insert(kind,object_id,version_no,terms,terms_hash,issued_by) on bito_portal_private.terms_versions to portal_ci_object_config_executor;
grant insert on bito_portal_private.terms_release_pins to portal_ci_object_config_executor;
do $acl$
declare t text;
begin
 foreach t in array array['object_terms_configs','object_terms_config_reviews','object_terms_config_pins','object_fee_metadata'] loop
  execute format('alter table bito_portal_private.%I enable row level security',t);
  execute format('revoke all on bito_portal_private.%I from public,anon,authenticated,service_role,portal_ci_template_writer,portal_ci_terms_worker,portal_ci_offer_reader',t);
  execute format('grant select,insert on bito_portal_private.%I to portal_ci_object_config_executor',t);
  execute format('create policy object_config_read on bito_portal_private.%I for select to portal_ci_object_config_executor using(true)',t);
  execute format('create policy object_config_insert on bito_portal_private.%I for insert to portal_ci_object_config_executor with check(true)',t);
 end loop;
 foreach t in array array['publications','agreement_document_releases','agreement_template_versions','platform_document_activations','terms_versions','terms_version_withdrawals','terms_release_pins'] loop
  execute format('create policy object_config_read on bito_portal_private.%I for select to portal_ci_object_config_executor using(true)',t);
 end loop;
end $acl$;
grant update on bito_portal_private.object_terms_configs to portal_ci_object_config_executor;
create policy object_config_update on bito_portal_private.object_terms_configs for update to portal_ci_object_config_executor using(true) with check(true);
create policy object_config_version_insert on bito_portal_private.terms_versions for insert to portal_ci_object_config_executor with check(kind in ('object_nda','buyer_fee') and object_id is not null);
create policy object_config_pin_insert on bito_portal_private.terms_release_pins for insert to portal_ci_object_config_executor with check(true);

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

create function bito_portal_private.runtime_object_config(p_actor uuid,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $config$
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

-- Reuse only the version pinned at the preceding release; disabling and later
-- re-enabling a condition is an explicit new agreement. Historical proofs stay.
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
returns boolean language plpgsql security definer set search_path='' as $pin$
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
grant create on schema bito_portal_private to portal_ci_object_config_executor;
alter function bito_portal_private.compose_official_object_terms(jsonb) owner to portal_ci_object_config_executor;
alter function bito_portal_private.runtime_object_config(uuid,jsonb) owner to portal_ci_object_config_executor;
alter function bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer) owner to portal_ci_object_config_executor;
alter function bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid) owner to portal_ci_object_config_executor;
revoke create on schema bito_portal_private from portal_ci_object_config_executor;
revoke all on function bito_portal_private.compose_official_object_terms(jsonb),bito_portal_private.runtime_object_config(uuid,jsonb),bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer),bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_template_writer;
grant execute on function bito_portal_private.runtime_object_config(uuid,jsonb) to portal_ci_internal_publication;
grant execute on function bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid) to portal_ci_publication_executor;
-- Add versioned branch to existing atomic release trigger without changing
-- legacy fixture behavior. New configurations cannot fall back on failure.
create or replace function bito_portal_private.pin_release_agreements()
returns trigger language plpgsql security definer set search_path='' as $legacy_or_versioned$
declare v jsonb; n jsonb; f jsonb; nr boolean; fr boolean;
begin
 if bito_portal_private.pin_reviewed_object_config(new.publication_id,new.revision,new.released_by) then return new;end if;
 select voorwaarden into v from bito_portal_private.publication_drafts where publication_id=new.publication_id;
 if not bito_portal_private.valid_agreement_draft(v) then raise exception 'agreement_draft_required';end if;
 n:=v->'nda';f:=v->'koperfee';nr:=(n->>'vereist')::boolean;fr:=(f->>'vereist')::boolean;
 if (nr and length(trim(n->>'tekst'))=0) or (fr and length(trim(f->>'tekst'))=0) then raise exception 'agreement_terms_required';end if;
 insert into bito_portal_private.agreement_policies(publication_id,revision,nda_required,nda_text,fee_required,fee_text,fee_actions,configured_by)
 values(new.publication_id,new.revision,nr,case when nr then trim(n->>'tekst') end,fr,case when fr then trim(f->>'tekst') end,case when fr then array(select jsonb_array_elements_text(f->'voor')) else '{}'::text[] end,new.released_by);
 return new;
end $legacy_or_versioned$;
-- Structured fee display is read from the exact pinned terms version only.
grant select on bito_portal_private.object_fee_metadata to portal_ci_object_terms_executor;
create policy fee_metadata_runtime on bito_portal_private.object_fee_metadata for select to portal_ci_object_terms_executor using(true);
create or replace function bito_portal_private.runtime_object_terms(p_issuer text,p_subject text,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $object_terms$
declare action text:=p_command->>'actie'; k text:=p_command->>'soort'; p uuid; rev integer;
 pin bito_portal_private.terms_release_pins%rowtype; a bito_portal_private.accounts%rowtype;
 v bito_portal_private.terms_versions%rowtype; platform jsonb; target uuid; proof uuid; existing uuid; proof_at timestamptz; fee_bps integer;
begin
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>2048 or action is null or k is null or k not in ('object_nda','buyer_fee') then raise exception 'invalid_command';end if;
 if action='lezen' then
  if (select count(*) from jsonb_object_keys(p_command))<>4 or not(p_command ?& array['actie','soort','id','revision']) then raise exception 'invalid_command';end if;
 elsif action='bevestigen' then
  if (select count(*) from jsonb_object_keys(p_command))<>8 or not(p_command ?& array['actie','soort','id','revision','versie','hash','bevoegd','akkoord']) or p_command->'bevoegd' is distinct from 'true'::jsonb or p_command->'akkoord' is distinct from 'true'::jsonb then raise exception 'invalid_command';end if;
 else raise exception 'invalid_command';end if;
 p:=(p_command->>'id')::uuid;rev:=(p_command->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 perform pg_advisory_xact_lock(739128,1);
 if not exists(select 1 from bito_portal_private.eligible_offers_internal(p_issuer,p_subject,null,p,1) x where x.id=p and x.revision=rev) then raise exception 'terms_not_available' using errcode='42501';end if;
 platform:=bito_portal_private.runtime_platform_nda(p_issuer,p_subject,'{"actie":"lezen"}');
 if platform->>'status' is distinct from 'geaccepteerd' then raise exception 'platform_nda_required';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject;
 select * into pin from bito_portal_private.terms_release_pins where publication_id=p and revision=rev;
 if not found or platform->>'versie' is distinct from pin.platform_version::text then raise exception 'terms_not_available';end if;
 if k='buyer_fee' and pin.object_nda_version is not null and bito_portal_private.current_object_terms(pin.object_nda_version,a.id,a.relatie_id,a.contactpersoon_id) is null then raise exception 'object_nda_required';end if;
 target:=case when k='object_nda' then pin.object_nda_version else pin.buyer_fee_version end;
 if target is null then
  if action='bevestigen' then raise exception 'terms_not_available';end if;
  return jsonb_build_object('id',p,'revision',rev,'soort',k,'status','niet_verplicht','versie',null,'hash',null,'tekst',null,'bewijs',null,'datum',null);
 end if;
 select * into v from bito_portal_private.terms_versions where id=target and kind=k and valid_from<=now();
 if not found or (v.valid_until is not null and v.valid_until<=now()) or exists(select 1 from bito_portal_private.terms_version_withdrawals w where w.version_id=v.id) then raise exception 'terms_not_available';end if;
 proof:=bito_portal_private.current_object_terms(v.id,a.id,a.relatie_id,a.contactpersoon_id);
 if action='bevestigen' then
  if p_command->>'versie' is distinct from v.id::text or p_command->>'hash' is distinct from v.terms_hash then raise exception 'terms_revision_conflict';end if;
  if proof is null then
   select id into existing from bito_portal_private.terms_evidence where version_id=v.id and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id;
   if existing is not null then raise exception 'evidence_review_required';end if;
   insert into bito_portal_private.terms_evidence(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until)
   values(v.id,v.terms_hash,a.id,a.relatie_id,a.contactpersoon_id,true,v.valid_until) returning id into proof;
  end if;
 end if;
 select accepted_at into proof_at from bito_portal_private.terms_evidence where id=proof;
 if k='buyer_fee' then select basis_points into fee_bps from bito_portal_private.object_fee_metadata where terms_id=v.id;end if;
 return jsonb_build_object('id',p,'revision',rev,'soort',k,'nummer',v.version_no,'status',case when proof is null then 'akkoord_verplicht' else 'geaccepteerd' end,'versie',v.id,'hash',v.terms_hash,'tekst',v.terms,'bewijs',proof,'datum',proof_at)||case when fee_bps is null then '{}'::jsonb else jsonb_build_object('percentageBp',fee_bps) end;
end $object_terms$;
-- The review shown to the internal user must be the exact review pinned at release.
-- The same transaction lock is held until the release trigger completes.
create function bito_portal_private.assert_reviewed_config_revision(p_pub uuid,p_expected integer)
returns void language plpgsql security definer set search_path='' as $expected_config$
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
grant create on schema bito_portal_private to portal_ci_object_config_executor;
alter function bito_portal_private.assert_reviewed_config_revision(uuid,integer) owner to portal_ci_object_config_executor;
revoke create on schema bito_portal_private from portal_ci_object_config_executor;
revoke all on function bito_portal_private.assert_reviewed_config_revision(uuid,integer) from public,anon,authenticated,service_role,portal_ci_terms_worker,portal_ci_offer_reader,portal_ci_template_writer;
grant execute on function bito_portal_private.assert_reviewed_config_revision(uuid,integer) to portal_ci_publication_executor;
create or replace function bito_portal_private.runtime_internal_publication(p_actor uuid,p_object uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 if act in ('mandaat_registreren','mandaat_opzeggen') then
  perform bito_portal_private.runtime_mandate_command(p_actor,p_object,p_command);
 elsif act in ('aanmaken','aanmaken_standaard') then
  if p.id is not null then raise exception 'publication_revision_conflict';end if;
  if act='aanmaken' then perform bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0);
  else
   perform bito_portal_private.runtime_create_standard(p_actor,p_object,p_command->'inhoud',p_command->'kenmerken');
   pending:=p_command->'mediaVoorselectie';
   if pending is not null then
    if jsonb_typeof(pending)<>'array' or octet_length(pending::text)>24000 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>40 then raise exception 'invalid_media_selection';end if;
    for item in select value from jsonb_array_elements(pending) loop
     if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not(item ?& array['bron','bronId','type','titel','hoofdfoto']) or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' or length(trim(item->>'titel')) not between 1 and 160 then raise exception 'invalid_media_item';end if;
     source_id:=(item->>'bronId')::uuid;source_type:=item->>'type';
     if item->>'bron'='foto' then
      if not exists(select 1 from public.object_fotos f where f.id=source_id and f.portal_ci_object_id=p_object and source_type=case when f.portal_ci_plattegrond then 'plattegrond' else 'foto' end) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not exists(select 1 from public.object_documenten f where f.id=source_id and f.portal_ci_object_id=p_object and f.portal_ci_plattegrond and not f.portal_ci_vertrouwelijk) then raise exception 'media_source_denied';end if;
     else raise exception 'invalid_media_item';end if;
     if (item->>'hoofdfoto')::boolean and source_type is distinct from 'foto' then raise exception 'invalid_media_item';end if;
    end loop;
    if (select count(*) from jsonb_array_elements(pending) x)<>(select count(distinct (x->>'bron',x->>'bronId')) from jsonb_array_elements(pending) x) or (select count(*) from jsonb_array_elements(pending) x where (x->>'hoofdfoto')::boolean)>1 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>0 then
     update bito_portal_private.publication_drafts set media_voorselectie=pending where publication_id=(select id from bito_portal_private.publications where object_id=p_object);
    end if;
   end if;
  end if;
 elsif act<>'lezen' then
  if p.id is null or p.id is distinct from (p_command->>'id')::uuid then raise exception 'object_scope_denied';end if;
  rev:=(p_command->>'expectedRevision')::integer;
  if rev is distinct from p.revision then raise exception 'publication_revision_conflict';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  changes:=p_command->'wijzigingen';
  if act in ('opslaan','opslaan_geheel') then
   if changes->>'niveau'='openbaar' or changes->'teaser' is distinct from 'null'::jsonb then raise exception 'public_teaser_not_implemented';end if;
   rels:=array(select x::uuid from jsonb_array_elements_text(changes->'relatieMachtigingen') x);
   accts:=array(select x::uuid from jsonb_array_elements_text(changes->'accountMachtigingen') x);
   if act='opslaan_geheel' then
    perform bito_portal_private.runtime_save_publication_bundle(p_actor,p.id,rev,changes->>'niveau',changes->'inhoud',p_command->'kenmerken',rels,accts,p_command->'media'->'selectie',coalesce((p_command->'media'->>'beoordeeld')::boolean,false));
    if p_command ? 'voorwaarden' then
     if not bito_portal_private.valid_agreement_draft(p_command->'voorwaarden') then raise exception 'invalid_agreement_draft';end if;
     update bito_portal_private.publication_drafts set voorwaarden=p_command->'voorwaarden' where publication_id=p.id;
    end if;
   else perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p.id,null,rev,changes->>'niveau',changes->'inhoud',d.toestemming_versie,rels,accts);end if;
  elsif act='opslaan_kenmerken' then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev,null,p_command->'kenmerken');
  elsif act='opslaan_media' then perform bito_portal_private.runtime_save_media(p_actor,p.id,rev,p_command->'selectie',(p_command->>'beoordeeld')::boolean);
  elsif act='toestemming_koppelen' then
   if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
   select portal_ci_toestemming into consent from public.objecten where id=p_object and portal_ci_beschikbaar;
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then
   if act='publiceren' then perform bito_portal_private.assert_reviewed_config_revision(p.id,(p_command->>'expectedConfigRevision')::integer);end if;
   perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
  else raise exception 'invalid_command';end if;
 end if;
 select * into p from bito_portal_private.publications where object_id=p_object;
 c:=null;facts:=null;media:=null;
 if p.id is not null then
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  core:='{"titel":"","regio":"","vastgoedtype":"","samenvatting":"","vraagprijs":null,"jaarhuur":null,"oppervlakte":null,"verhuursituatie":null,"strategie":null}'::jsonb||d.inhoud;
  facts:='{"oppervlakteType":null,"huurgrondslag":null,"prijsconditie":null,"peildatum":null,"adres":null,"bouwjaar":null,"energielabel":null,"aantalEenheden":null,"rendementsbasisBevestigd":false,"bestemming":null,"vergunningstatus":null,"transactievoorwaarden":null}'::jsonb||d.kenmerken;
  select coalesce(jsonb_agg(jsonb_build_object('bron',a.bron,'bronId',a.bron_id,'type',m.media_type,'titel',m.titel,'hoofdfoto',m.hoofdfoto) order by m.position),'[]'::jsonb) into media
   from bito_portal_private.media_drafts m join bito_portal_private.prepared_media a on a.id=m.asset_id where m.publication_id=p.id;
  c:=jsonb_build_object('id',p.id,'objectId',p.object_id,'revision',p.revision,'status',p.status,'niveau',d.niveau,'inhoud',core,'teaser',null,'relatieMachtigingen',d.relaties,'accountMachtigingen',d.accounts,'verkoperToestemmingVersie',d.toestemming_versie);
 end if;
 -- Only approved linked accounts are selectable. These labels remain internal.
 return jsonb_build_object('ok',true,'objectId',p_object,'concept',c,
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
commit;
