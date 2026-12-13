-- DISPOSABLE REVIEW ONLY. Exact production command source captured read-only.
-- Not an installer; no production grants; dependencies are synthetic fixtures.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer' OR session_user<>current_user
 OR to_regclass('bito_portal_private.brokerage_role_confirmations') IS NULL
 OR to_regprocedure('bito_portal_private.runtime_bid_api(text,text,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable command fixture required'; END IF;
END $guard$;
\i scripts/portal/review-brokerage-role-confirmation-gates-locks.sql
CREATE FUNCTION bito_portal_private.review_role_runtime_publication(p_pub uuid,p_revision integer,p_object uuid,p_permission uuid,p_after_pin boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; bound uuid; n timestamptz;
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(p_object,NULL,'publication');
 n:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 bound:=bito_portal_private.review_role_bound_publication_permission(p_object,(refs->>'conflict_review_id')::uuid,(refs->>'permission_id')::uuid,n);
 IF p_permission IS NULL OR bound IS DISTINCT FROM p_permission THEN
 RAISE EXCEPTION 'bound_permission_mismatch' USING ERRCODE='42501';END IF;
 IF p_after_pin THEN
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.exclusive_release_pins x
  JOIN bito_portal_private.brokerage_role_mandate_bindings m ON m.mandate_id=x.mandate_id AND m.conflict_review_id=(refs->>'conflict_review_id')::uuid
  WHERE x.publication_id=p_pub AND x.revision=p_revision AND m.seller_permission_id=bound)
  THEN RAISE EXCEPTION 'mandate_pin_mismatch' USING ERRCODE='42501'; END IF;
  PERFORM bito_portal_private.review_role_fee_binding(p_pub,p_revision,p_object,refs->>'side',(refs->>'buyer_release_id')::uuid,NULL,NULL,NULL,false,n);
 END IF;
END $fn$;
CREATE FUNCTION bito_portal_private.review_role_runtime_bid(p_pub uuid,p_revision integer,p_object uuid,p_account uuid,p_relation uuid,p_contact uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; perm uuid; n timestamptz;
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(p_object,p_relation,'bid');
 n:=clock_timestamp();
 refs:=bito_portal_private.review_role_required_refs(p_object,n);
 SELECT toestemming_versie INTO perm FROM bito_portal_private.publication_versions WHERE publication_id=p_pub AND revision=p_revision;
 PERFORM bito_portal_private.review_role_runtime_publication(p_pub,p_revision,p_object,perm,true);
 PERFORM bito_portal_private.review_role_fee_binding(p_pub,p_revision,p_object,refs->>'side',(refs->>'buyer_release_id')::uuid,p_account,p_relation,p_contact,true,n);
END $fn$;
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
-- Verify exact source body digests before applying four narrow review edits.
-- Existing bid replay returns before the new-write gate; no replay can write.
-- Complete concurrent-writer locking and production privilege design remain open.
DO $patch$
DECLARE src text; old text; replacement text;
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_bid_api(text,text,jsonb)'::regprocedure) IS DISTINCT FROM '46f4e4cc8f701419011316699439e95c' THEN RAISE EXCEPTION 'Source drift runtime_bid_api'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])'::regprocedure) IS DISTINCT FROM '8f61adb2bac79074112b2cdb0c04d684' THEN RAISE EXCEPTION 'Source drift runtime_publication_command'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])'::regprocedure) IS DISTINCT FROM '0ab8112893c4a10588290ae6b93dc7c7' THEN RAISE EXCEPTION 'Source drift runtime_v1_internal_publication_command'; END IF;
 SELECT pg_get_functiondef('bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])'::regprocedure) INTO src;
 old:=$old$  insert into bito_portal_private.publication_versions($old$;replacement:=$new$  perform bito_portal_private.review_role_runtime_publication(p.id,next_revision,p.object_id,d.toestemming_versie,false);
  insert into bito_portal_private.publication_versions($new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique command patch anchor'; END IF;
 src:=replace(src,old,replacement);
 old:=$old$  insert into bito_portal_private.publication_relation_grants($old$;replacement:=$new$  perform bito_portal_private.review_role_runtime_publication(p.id,next_revision,p.object_id,d.toestemming_versie,true);
  insert into bito_portal_private.publication_relation_grants($new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique command patch anchor'; END IF;
 src:=replace(src,old,replacement);
 EXECUTE src;
 SELECT pg_get_functiondef('bito_portal_private.runtime_bid_api(text,text,jsonb)'::regprocedure) INTO src;
 old:=$old$ select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;$old$;replacement:=$new$ select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev for update;$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique command patch anchor'; END IF;
 src:=replace(src,old,replacement);
 old:=$old$ insert into public.object_pipeline($old$;replacement:=$new$ perform bito_portal_private.review_role_runtime_bid(p,rev,obj,a.id,a.relatie_id,a.contactpersoon_id);
 insert into public.object_pipeline($new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique command patch anchor'; END IF;
 src:=replace(src,old,replacement);
 EXECUTE src;
 -- Lock legal sources before any new release or bid can perform a write.
 -- The wrapper also acquires the lock before its existing row-first sequence.
 SELECT pg_get_functiondef('bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])'::regprocedure) INTO src;
 old:=$old$ elsif p_action='publiceren' then$old$;replacement:=$new$ elsif p_action='publiceren' then
  perform bito_portal_private.review_role_lock_sources();$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique wrapper lock anchor'; END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])'::regprocedure) INTO src;
 old:=$old$ select * into p from bito_portal_private.publications where id=p_id for update;$old$;replacement:=$new$ if p_action='publiceren' then perform bito_portal_private.review_role_lock_sources();end if;
 select * into p from bito_portal_private.publications where id=p_id for update;$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique publication lock anchor'; END IF;
 EXECUTE replace(src,old,replacement);
 SELECT pg_get_functiondef('bito_portal_private.runtime_bid_api(text,text,jsonb)'::regprocedure) INTO src;
 old:=$old$ select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';$old$;replacement:=$new$ perform bito_portal_private.review_role_lock_sources();
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';$new$;
 IF (length(src)-length(replace(src,old,'')))<>length(old) THEN RAISE EXCEPTION 'Nonunique bid lock anchor'; END IF;
 EXECUTE replace(src,old,replacement);
END $patch$;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_bid_api(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[]) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_runtime_publication(uuid,integer,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
