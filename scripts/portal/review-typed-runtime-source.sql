-- DISPOSABLE REVIEW ONLY. Exact production command and pin source, read-only capture.
-- No deployment, no production grants. Synthetic dependencies are declared in the test.
DO $$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 OR to_regprocedure('bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz)') IS NULL
 THEN RAISE EXCEPTION 'Disposable typed command fixture required';END IF;
END $$;
CREATE OR REPLACE FUNCTION bito_portal_private.assert_reviewed_config_revision(p_pub uuid, p_expected integer)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.issue_object_terms(p_actor uuid, p_object uuid, p_kind text, p_text text, p_previous uuid, p_bps integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.pin_reviewed_object_config(p_pub uuid, p_revision integer, p_actor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_bid_api(p_issuer text, p_subject text, p_cmd jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p uuid; rev integer; act text; gate text; a bito_portal_private.accounts%rowtype; obj uuid; request uuid; b jsonb; old bito_portal_private.bid_receipts%rowtype; c uuid; bid uuid; receipt uuid; phase text; deleted timestamptz; outcome text; today date:=(now() at time zone 'Europe/Amsterdam')::date; validity date; delivery date;
 -- Bind to actual CRM column types, not fixture text. jsonb_populate_record
 -- validates the selected values against the native enums before the INSERT.
 typed_bid public.biedingen%rowtype;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_bid';end if;
 act:=p_cmd->>'actie';p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 if p is null or rev is null or rev<1 or act is null or act not in ('bod','bod_status') then raise exception 'invalid_bid';end if;
 if not(p_cmd ?& array['actie','id','revision']) or (select count(*) from jsonb_object_keys(p_cmd))<>(case when act='bod' then 6 else 3 end) then raise exception 'invalid_bid';end if;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,'bod');
 if gate not in ('toegestaan','fee_verplicht') or gate is null then raise exception 'bid_not_available';end if;
 if gate='fee_verplicht' or act='bod_status' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status',gate,'vandaag',today,'bewijs',null,'bod',null);end if;
 if p_cmd->'bevestigd' is distinct from 'true'::jsonb then raise exception 'invalid_bid';end if;
 request:=(p_cmd->>'requestId')::uuid;b:=p_cmd->'bod';
 if request is null or jsonb_typeof(b) is distinct from 'object' then raise exception 'invalid_bid';end if;
 if (select count(*) from jsonb_object_keys(b))<>8 or not(b ?& array['bedrag','karakter','kosten','financiering','dd','geldigTot','levering','voorwaarden']) then raise exception 'invalid_bid';end if;
 if jsonb_typeof(b->'bedrag') is distinct from 'number' or b->>'bedrag' !~ '^[0-9]{1,10}$' or (b->>'bedrag')::numeric not between 1 and 1000000000 then raise exception 'invalid_bid';end if;
 if coalesce(b->>'karakter','') not in ('indicatief','formeel') or coalesce(b->>'kosten','') not in ('kk','von','nader') or coalesce(b->>'financiering','') not in ('geen','ja','nader_te_bepalen') or coalesce(b->>'dd','') not in ('geen','ja','nader_te_bepalen') or jsonb_typeof(b->'voorwaarden') is distinct from 'string' or length(b->>'voorwaarden')>1200 or jsonb_typeof(b->'geldigTot') is distinct from 'string' or b->>'geldigTot' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(b->'levering') not in ('string','null') then raise exception 'invalid_bid';end if;
 begin validity:=(b->>'geldigTot')::date;delivery:=(b->>'levering')::date;exception when others then raise exception 'invalid_bid';end;
 if to_char(validity,'YYYY-MM-DD')<>b->>'geldigTot' or (delivery is not null and to_char(delivery,'YYYY-MM-DD')<>b->>'levering') then raise exception 'invalid_bid';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;
 perform pg_advisory_xact_lock(hashtextextended(a.id::text||':'||request::text,739130));
 perform pg_advisory_xact_lock(hashtextextended(obj::text||':'||a.relatie_id::text,739128));
 if bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'bid_not_available';end if;
 select * into old from bito_portal_private.bid_receipts where account_id=a.id and request_id=request;
 if found then
  if old.publication_id<>p or old.revision<>rev or old.relation_id<>a.relatie_id or old.contact_id<>a.contactpersoon_id or old.submitted_payload<>b then raise exception 'bid_request_conflict';end if;
  return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',old.id,'bod',old.submitted_payload);
 end if;
 if validity<today or (delivery is not null and delivery<today) then raise exception 'invalid_bid';end if;
 insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau) values(obj,a.relatie_id,'indicatieve_bieding','warm') on conflict(object_id,relatie_id) do nothing returning id into c;
 if c is not null then outcome:='toegevoegd';else
  select l.id,l.phase,l.deleted into strict c,phase,deleted from bito_portal_private.lock_commercial_candidate(obj,a.relatie_id) l;
  if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
  elsif phase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest') then
   update public.object_pipeline set pipeline_fase='indicatieve_bieding',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=c;outcome:='fase_bijgewerkt';
  else outcome:='bestaand';end if;
 end if;
 typed_bid:=jsonb_populate_record(null::public.biedingen,jsonb_build_object('offer_type',case when b->>'karakter'='indicatief' then 'indicatief' else 'schriftelijk' end,'financieringsvoorbehoud',b->>'financiering','dd_voorbehoud',b->>'dd'));
 insert into public.biedingen(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron)
 values(obj,a.relatie_id,c,(b->>'bedrag')::bigint,'EUR',today,validity,'ontvangen',typed_bid.offer_type,b->>'karakter','van_koper',typed_bid.financieringsvoorbehoud,typed_bid.dd_voorbehoud,delivery,b->>'kosten',nullif(b->>'voorwaarden',''),'schriftelijk') returning id into bid;
 insert into bito_portal_private.bid_receipts(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) values(request,p,rev,a.id,a.relatie_id,a.contactpersoon_id,bid,b) returning id into receipt;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,bid_request_id) values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,c,outcome,'bod',receipt);
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',receipt,'bod',b);
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_publication_command(p_actor uuid, p_action text, p_id uuid, p_object uuid, p_revision integer, p_level text DEFAULT NULL::text, p_content jsonb DEFAULT NULL::jsonb, p_consent uuid DEFAULT NULL::uuid, p_relations uuid[] DEFAULT '{}'::uuid[], p_accounts uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p bito_portal_private.publications%rowtype;
 d bito_portal_private.publication_drafts%rowtype;
 next_revision integer;
 next_status text;
 release_revision integer;
 k text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then
  raise exception 'internal_actor_required' using errcode='42501';
 end if;
 if p_action='aanmaken' then
  if p_id is not null or p_object is null or p_revision is distinct from 0 then raise exception 'invalid_create';end if;
  insert into bito_portal_private.publications(object_id) values(p_object) returning * into p;
  insert into bito_portal_private.publication_drafts(publication_id) values(p.id);
  insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,0,p_action,p_actor);
  return jsonb_build_object('id',p.id,'revision',0,'status','concept');
 end if;
 if p_object is not null then raise exception 'object_cannot_change';end if;
 select * into p from bito_portal_private.publications where id=p_id for update;
 if not found or p.revision is distinct from p_revision then raise exception 'publication_revision_conflict';end if;
 next_revision:=p.revision+1;
 next_status:=p.status;
 release_revision:=p.released_revision;
 if p_action='opslaan' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_level is null or p_level not in ('openbaar','besloten','geselecteerd','vertrouwelijk')
    or p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>20000
    or p_relations is null or p_accounts is null or cardinality(p_relations)>500 or cardinality(p_accounts)>500
    or array_position(p_relations,null) is not null or array_position(p_accounts,null) is not null
    or (p_level<>'geselecteerd' and cardinality(p_relations)>0)
    or (p_level<>'vertrouwelijk' and cardinality(p_accounts)>0) then raise exception 'invalid_draft';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('titel','regio','vastgoedtype','samenvatting','vraagprijs','jaarhuur','oppervlakte','verhuursituatie','strategie') then raise exception 'unexpected_publication_field';end if;
   if k in ('vraagprijs','jaarhuur','oppervlakte') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_amount';end if;
    if jsonb_typeof(p_content->k)='number' and (p_content->>k)::numeric<0 then raise exception 'invalid_amount';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') then raise exception 'invalid_text';end if;
  end loop;
  update bito_portal_private.publication_drafts set niveau=p_level,inhoud=p_content,kenmerken=kenmerken||jsonb_build_object('rendementsbasisBevestigd',false),toestemming_versie=p_consent,relaties=p_relations,accounts=p_accounts where publication_id=p.id;
 elsif p_action='opslaan_kenmerken' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>15000 then raise exception 'invalid_facts';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('oppervlakteType','huurgrondslag','prijsconditie','peildatum','adres','bouwjaar','energielabel','aantalEenheden','rendementsbasisBevestigd','bestemming','vergunningstatus','transactievoorwaarden') then raise exception 'unexpected_fact';end if;
   if k='rendementsbasisBevestigd' then
    if jsonb_typeof(p_content->k)<>'boolean' then raise exception 'invalid_fact';end if;
   elsif k in ('bouwjaar','aantalEenheden') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_fact';end if;
    if jsonb_typeof(p_content->k)='number' and ((p_content->>k)::numeric<>trunc((p_content->>k)::numeric) or (k='bouwjaar' and (p_content->>k)::numeric not between 1000 and 2100) or (k='aantalEenheden' and (p_content->>k)::numeric not between 1 and 100000)) then raise exception 'invalid_fact';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') or (length(p_content->>k)>(case k when 'transactievoorwaarden' then 2000 when 'energielabel' then 10 when 'peildatum' then 10 else 200 end) or (jsonb_typeof(p_content->k)='string' and length(trim(p_content->>k))=0)) then raise exception 'invalid_fact';
   end if;
  end loop;
  if (p_content->>'oppervlakteType') not in ('BVO','VVO','GO','perceel') or (p_content->>'huurgrondslag') not in ('contractueel','feitelijk ontvangen','indicatief') or (p_content->>'prijsconditie') not in ('k.k.','v.o.n.') then raise exception 'invalid_fact';end if;
  if p_content->>'peildatum' is not null then
   if (p_content->>'peildatum') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_fact';end if;
   if to_char((p_content->>'peildatum')::date,'YYYY-MM-DD') is distinct from (p_content->>'peildatum') then raise exception 'invalid_fact';end if;
  end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if p_content->'rendementsbasisBevestigd'='true'::jsonb and ((p_content->>'huurgrondslag') is distinct from 'contractueel' or (p_content->>'prijsconditie') is distinct from 'k.k.' or p_content->>'peildatum' is null or coalesce((d.inhoud->>'vraagprijs')::numeric,0)<=0 or coalesce((d.inhoud->>'jaarhuur')::numeric,0)<=0) then raise exception 'invalid_yield_basis';end if;
  update bito_portal_private.publication_drafts set kenmerken=p_content where publication_id=p.id;
 elsif p_action='publiceren' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_publishable';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if d.media_voorselectie is not null then raise exception 'media_review_required';end if;
  -- Public teaser requires a separate approved release; until implemented
  -- fail closed rather than implicitly making an open publication.
  if d.niveau='openbaar' then raise exception 'public_teaser_not_implemented';end if;
  perform pg_advisory_xact_lock(hashtextextended(p.object_id::text,739127));
  if d.toestemming_versie is null or d.toestemming_versie is distinct from bito_portal_private.current_publication_permission(p.object_id) then raise exception 'current_seller_consent_required';end if;
  if (d.niveau='geselecteerd' and cardinality(d.relaties)=0) or (d.niveau='vertrouwelijk' and cardinality(d.accounts)=0) then raise exception 'recipient_required';end if;
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,vraagprijs,jaarhuur,oppervlakte,verhuursituatie,strategie,kenmerken,released_by)
   values(p.id,next_revision,d.niveau,d.toestemming_versie,trim(d.inhoud->>'titel'),trim(d.inhoud->>'regio'),trim(d.inhoud->>'vastgoedtype'),trim(d.inhoud->>'samenvatting'),
   (d.inhoud->>'vraagprijs')::numeric,(d.inhoud->>'jaarhuur')::numeric,(d.inhoud->>'oppervlakte')::numeric,d.inhoud->>'verhuursituatie',d.inhoud->>'strategie',d.kenmerken,p_actor);
  insert into bito_portal_private.publication_relation_grants(publication_id,revision,relatie_id)
   select p.id,next_revision,x from (select distinct unnest(d.relaties) as x) s;
  insert into bito_portal_private.publication_account_grants(publication_id,revision,account_id)
   select p.id,next_revision,x from (select distinct unnest(d.accounts) as x) s;
  next_status:='gepubliceerd'; release_revision:=next_revision;
 elsif p_action='pauzeren' then
  if p.status<>'gepubliceerd' then raise exception 'not_pausable';end if;
  next_status:='gepauzeerd';
 elsif p_action='archiveren' then
  if p.status<>'gepauzeerd' then raise exception 'not_archivable';end if;
  next_status:='gearchiveerd';
 else raise exception 'invalid_command';
 end if;
 update bito_portal_private.publications set revision=next_revision,status=next_status,released_revision=release_revision where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,next_revision,p_action,p_actor);
 return jsonb_build_object('id',p.id,'revision',next_revision,'status',next_status);
end $function$;

CREATE OR REPLACE FUNCTION bito_portal_private.runtime_v1_internal_publication_command(p_actor uuid, p_action text, p_id uuid, p_object uuid, p_revision integer, p_level text DEFAULT NULL::text, p_content jsonb DEFAULT NULL::jsonb, p_expected_config integer DEFAULT NULL::integer, p_relations uuid[] DEFAULT '{}'::uuid[], p_accounts uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare consent uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_action='opslaan' then
  select bito_portal_private.current_publication_permission(object_id) into consent from bito_portal_private.publications where id=p_id and revision=p_revision;
 elsif p_action='publiceren' then
  -- Same row-first lock order as the commercial and legal runtime.
  perform 1 from bito_portal_private.publications where id=p_id and revision=p_revision for update;
  if not found then raise exception 'publication_revision_conflict';end if;
  perform pg_advisory_xact_lock(hashtextextended((select object_id::text from bito_portal_private.publications where id=p_id),739127));
  if p_expected_config is null then raise exception 'reviewed_config_required';end if;
  perform bito_portal_private.assert_reviewed_config_revision(p_id,p_expected_config);
 end if;
 return bito_portal_private.runtime_publication_command(p_actor,p_action,p_id,p_object,p_revision,p_level,p_content,consent,p_relations,p_accounts);
end $function$;

-- Narrow candidate patches; always retain exact source fingerprints.
DO $patch$
DECLARE src text; old text; replacement text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='assert_reviewed_config_revision') IS DISTINCT FROM '8834de90d28baa9c291973465410624c' THEN RAISE EXCEPTION 'Source drift: assert_reviewed_config_revision';END IF;
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='issue_object_terms') IS DISTINCT FROM '3cba6df334c6ee118699d2234fe1d568' THEN RAISE EXCEPTION 'Source drift: issue_object_terms';END IF;
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='pin_reviewed_object_config') IS DISTINCT FROM 'e557638c3087c22d15a42a450bdf669d' THEN RAISE EXCEPTION 'Source drift: pin_reviewed_object_config';END IF;
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='runtime_bid_api') IS DISTINCT FROM '46f4e4cc8f701419011316699439e95c' THEN RAISE EXCEPTION 'Source drift: runtime_bid_api';END IF;
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='runtime_publication_command') IS DISTINCT FROM '8f61adb2bac79074112b2cdb0c04d684' THEN RAISE EXCEPTION 'Source drift: runtime_publication_command';END IF;
 IF (SELECT md5(prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname='runtime_v1_internal_publication_command') IS DISTINCT FROM '0ab8112893c4a10588290ae6b93dc7c7' THEN RAISE EXCEPTION 'Source drift: runtime_v1_internal_publication_command';END IF;
END $patch$;
