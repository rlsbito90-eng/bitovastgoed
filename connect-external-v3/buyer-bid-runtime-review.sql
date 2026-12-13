-- Review-only derivative of 07g runtime_bid_api, base 1c8ecb95adc79e5cc72dc63d995d2403c216e580.
-- Do not execute on a real CRM database. No production grants or schema changes.
do $$ begin
 if current_database()<>'portal_ci' or to_regnamespace('buyer_v3_fixture') is null then raise exception 'Disposable buyer rehearsal required';end if;
end $$;
create or replace function bito_portal_private.runtime_bid_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare p uuid; rev integer; act text; gate text; a bito_portal_private.accounts%rowtype; obj uuid; request uuid; b jsonb; old bito_portal_private.bid_receipts%rowtype; c uuid; bid uuid; receipt uuid; phase text; deleted timestamptz; outcome text; today date:=(now() at time zone 'Europe/Amsterdam')::date; validity date; delivery date; extra jsonb; cond jsonb; deadline date;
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
 if gate='fee_verplicht' or act='bod_status' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status',gate,'vandaag',today,'gestructureerdeVoorwaarden',true,'bewijs',null,'bod',null);end if;
 if p_cmd->'bevestigd' is distinct from 'true'::jsonb then raise exception 'invalid_bid';end if;
 request:=(p_cmd->>'requestId')::uuid;b:=p_cmd->'bod';
 if request is null or jsonb_typeof(b) is distinct from 'object' then raise exception 'invalid_bid';end if;
 if (select count(*) from jsonb_object_keys(b))<>(8+(case when b?'extraVoorwaarden' then 1 else 0 end)) or not(b ?& array['bedrag','karakter','kosten','financiering','dd','geldigTot','levering','voorwaarden']) then raise exception 'invalid_bid';end if;
 if jsonb_typeof(b->'bedrag') is distinct from 'number' or b->>'bedrag' !~ '^[0-9]{1,10}$' or (b->>'bedrag')::numeric not between 1 and 1000000000 then raise exception 'invalid_bid';end if;
 if coalesce(b->>'karakter','') not in ('indicatief','formeel') or coalesce(b->>'kosten','') not in ('kk','von','nader') or coalesce(b->>'financiering','') not in ('geen','ja','nader_te_bepalen') or coalesce(b->>'dd','') not in ('geen','ja','nader_te_bepalen') or jsonb_typeof(b->'voorwaarden') is distinct from 'string' or length(b->>'voorwaarden')>1200 or jsonb_typeof(b->'geldigTot') is distinct from 'string' or b->>'geldigTot' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(b->'levering') not in ('string','null') then raise exception 'invalid_bid';end if;
 begin validity:=(b->>'geldigTot')::date;delivery:=(b->>'levering')::date;exception when others then raise exception 'invalid_bid';end;
 if to_char(validity,'YYYY-MM-DD')<>b->>'geldigTot' or (delivery is not null and to_char(delivery,'YYYY-MM-DD')<>b->>'levering') then raise exception 'invalid_bid';end if;
 -- Validate every structured condition again at the database boundary.
 extra:=b->'extraVoorwaarden';
 if extra is not null and jsonb_typeof(extra) not in ('array','null') then raise exception 'invalid_bid';end if;
 if jsonb_typeof(extra)='array' then
  if jsonb_array_length(extra)>10 then raise exception 'invalid_bid';end if;
  for cond in select value from jsonb_array_elements(extra) loop
   if jsonb_typeof(cond) is distinct from 'object' or not(cond ?& array['type','karakter','toelichting','deadline']) or (select count(*) from jsonb_object_keys(cond))<>(4+(case when cond?'juridischKarakter' then 1 else 0 end)) then raise exception 'invalid_bid';end if;
   if jsonb_typeof(cond->'type') is distinct from 'string' or coalesce(cond->>'type','') not in ('bezichtiging','bouwkundige_keuring','technisch_onderzoek','bodemonderzoek','juridisch_onderzoek','fiscaal_onderzoek','taxatie','vergunning','bestemmingswijziging','lege_oplevering','behoud_huur','interne_goedkeuring','verkoop_ander_vastgoed','overig') or jsonb_typeof(cond->'karakter') is distinct from 'string' or coalesce(cond->>'karakter','') not in ('onbekend','voorbehoud','transactiebepaling') then raise exception 'invalid_bid';end if;
   if (cond?'juridischKarakter') and (jsonb_typeof(cond->'juridischKarakter') is distinct from 'string' or coalesce(cond->>'juridischKarakter','') not in ('ontbindend','opschortend','niet_vastgesteld') or (cond->>'juridischKarakter' in ('ontbindend','opschortend') and cond->>'karakter'<>'voorbehoud')) then raise exception 'invalid_bid';end if;
   if jsonb_typeof(cond->'toelichting') is distinct from 'string' or length(cond->>'toelichting')>400 or (cond->>'type'='overig' and length(trim(cond->>'toelichting'))=0) or jsonb_typeof(cond->'deadline') not in ('string','null') then raise exception 'invalid_bid';end if;
   if cond->>'deadline' is not null then
    if cond->>'deadline' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_bid';end if;
    begin deadline:=(cond->>'deadline')::date;exception when others then raise exception 'invalid_bid';end;
    if to_char(deadline,'YYYY-MM-DD')<>cond->>'deadline' then raise exception 'invalid_bid';end if;
   end if;
  end loop;
 end if;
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
 if jsonb_typeof(extra)='array' and exists(select 1 from jsonb_array_elements(extra) x where x->>'deadline' is not null and (x->>'deadline')::date<today) then raise exception 'invalid_bid';end if;
 insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau) values(obj,a.relatie_id,'indicatieve_bieding','warm') on conflict(object_id,relatie_id) do nothing returning id into c;
 if c is not null then outcome:='toegevoegd';else
  select l.id,l.phase,l.deleted into strict c,phase,deleted from bito_portal_private.lock_commercial_candidate(obj,a.relatie_id) l;
  if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
  elsif phase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest') then
   update public.object_pipeline set pipeline_fase='indicatieve_bieding',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=c;outcome:='fase_bijgewerkt';
  else outcome:='bestaand';end if;
 end if;
 typed_bid:=jsonb_populate_record(null::public.biedingen,jsonb_build_object('offer_type',case when b->>'karakter'='indicatief' then 'indicatief' else 'schriftelijk' end,'financieringsvoorbehoud',b->>'financiering','dd_voorbehoud',b->>'dd'));
 insert into public.biedingen(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron,extra_voorwaarden)
 values(obj,a.relatie_id,c,(b->>'bedrag')::bigint,'EUR',today,validity,'ontvangen',typed_bid.offer_type,b->>'karakter','van_koper',typed_bid.financieringsvoorbehoud,typed_bid.dd_voorbehoud,delivery,b->>'kosten',nullif(b->>'voorwaarden',''),'schriftelijk',case when jsonb_typeof(extra)='array' then extra else null end) returning id into bid;
 insert into bito_portal_private.bid_receipts(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) values(request,p,rev,a.id,a.relatie_id,a.contactpersoon_id,bid,b) returning id into receipt;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,bid_request_id) values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,c,outcome,'bod',receipt);
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',receipt,'bod',b);
end $$;
revoke all on function bito_portal_private.runtime_bid_api(text,text,jsonb) from public;

