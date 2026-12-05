-- Review-only fresh runtime, after 07f. Invoker-only; no worker grants.
-- CRM tables and follow-up triggers require separate reconciliation.

-- Narrow locking helper: the executor that updates CRM phases must not gain
-- UPDATE visibility on closed candidates merely to inspect/lock them.
create function bito_portal_private.lock_commercial_candidate(p_object uuid,p_relation uuid)
returns table(id uuid,phase text,deleted timestamptz)
language sql volatile set search_path='' as $candidate$
 select c.id,c.pipeline_fase::text,c.soft_deleted_at from public.object_pipeline c
 where c.object_id=p_object and c.relatie_id=p_relation for update of c
$candidate$;
revoke all on function bito_portal_private.lock_commercial_candidate(uuid,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_interest_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare p uuid; rev integer; act text; obj uuid; a bito_portal_private.accounts%rowtype; receipt uuid; candidate uuid; phase text; deleted timestamptz; outcome text; action_kind text; gate text; note text; submit boolean; moments jsonb:='[]'::jsonb; moment jsonb; d date; today date:=(now() at time zone 'Europe/Amsterdam')::date; window_start date:=today+1; window_end date:=today+90; received_moments jsonb:='[]'::jsonb; received_note text;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('interesse','interesse_status','bezichtiging','bezichtiging_status') then raise exception 'invalid_command';end if;
 if not(p_cmd ?& array['actie','id','revision']) or (select count(*) from jsonb_object_keys(p_cmd))<>(case when act='bezichtiging' then 5 else 3 end) then raise exception 'invalid_command';end if;
 if act='bezichtiging' then
  if jsonb_typeof(p_cmd->'voorkeur') is distinct from 'string' or length(p_cmd->>'voorkeur')>300 then raise exception 'invalid_command';end if;
  note:=nullif(trim(p_cmd->>'voorkeur'),'');
  moments:=p_cmd->'momenten';
  if jsonb_typeof(moments) is distinct from 'array' then raise exception 'invalid_viewing_moments';end if;
  if jsonb_array_length(moments) not between 1 and 5 then raise exception 'invalid_viewing_moments';end if;
  for moment in select value from jsonb_array_elements(moments) loop
   if jsonb_typeof(moment) is distinct from 'object' then raise exception 'invalid_viewing_moments';end if;
   if (select count(*) from jsonb_object_keys(moment))<>2 or jsonb_typeof(moment->'datum') is distinct from 'string' or jsonb_typeof(moment->'tijd') is distinct from 'string' or moment->>'datum' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or moment->>'tijd' !~ '^(09|1[0-6]):(00|30)$' then raise exception 'invalid_viewing_moments';end if;
   begin d:=(moment->>'datum')::date;exception when others then raise exception 'invalid_viewing_moments';end;
   if to_char(d,'YYYY-MM-DD')<>moment->>'datum' or d<window_start or d>window_end then raise exception 'invalid_viewing_moments';end if;
  end loop;
  if (select count(distinct x) from jsonb_array_elements(moments) x)<>jsonb_array_length(moments) then raise exception 'invalid_viewing_moments';end if;
  select jsonb_agg(x order by x->>'datum',x->>'tijd') into moments from jsonb_array_elements(moments) x;
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 if p is null or rev is null or rev<1 then raise exception 'invalid_command';end if;
 action_kind:=case when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 submit:=act in ('interesse','bezichtiging');
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate='fee_verplicht' and action_kind='bezichtiging' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','fee_verplicht','bewijs',null,'venster',jsonb_build_object('vanaf',window_start,'tot',window_end),'momenten','[]'::jsonb,'voorkeur',null);end if;
 if gate is distinct from 'toegestaan' then raise exception 'interest_not_available';end if;
 select * into strict a from bito_portal_private.accounts where identity_issuer=p_issuer and identity_subject=p_subject and status='goedgekeurd';
 select object_id into strict obj from bito_portal_private.publications where id=p and status='gepubliceerd' and released_revision=rev;
 if submit then
  -- Serialize all portal submissions for this object/relation, including
  -- different approved contacts. Existing unique key handles manual inserts.
  perform pg_advisory_xact_lock(hashtextextended(obj::text||':'||a.relatie_id::text,739128));
  if bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from 'toegestaan' then raise exception 'interest_not_available';end if;
 end if;
 select id,viewing_moments,viewing_note into receipt,received_moments,received_note from bito_portal_private.interest_events where publication_id=p and revision=rev and account_id=a.id and relation_id=a.relatie_id and contact_id=a.contactpersoon_id and kind=action_kind;
 if submit and receipt is null then
  insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau)
  values(obj,a.relatie_id,'interesse_ontvangen','warm') on conflict(object_id,relatie_id) do nothing returning id into candidate;
  if candidate is not null then outcome:='toegevoegd';
  else
   select l.id,l.phase,l.deleted into strict candidate,phase,deleted from bito_portal_private.lock_commercial_candidate(obj,a.relatie_id) l;
   if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
   elsif phase in ('match_gevonden','teaser_verstuurd') then
    update public.object_pipeline set pipeline_fase='interesse_ontvangen',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=candidate;
    outcome:='fase_bijgewerkt';
   else outcome:='bestaand';end if;
  end if;
  insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,viewing_note,viewing_moments)
  values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,candidate,outcome,action_kind,note,moments) returning id,viewing_moments,viewing_note into receipt,received_moments,received_note;
 end if;
 if action_kind='bezichtiging' then return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','bewijs',receipt,'venster',jsonb_build_object('vanaf',window_start,'tot',window_end),'momenten',coalesce(received_moments,'[]'::jsonb),'voorkeur',received_note);end if;
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'bewijs',receipt);
end $$;
revoke all on function bito_portal_private.runtime_interest_api(text,text,jsonb) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_bid_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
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
end $$;
revoke all on function bito_portal_private.runtime_bid_api(text,text,jsonb) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_activities(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare a bito_portal_private.accounts%rowtype; cur uuid; k text; cursor_date timestamptz; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>4096 then raise exception 'invalid_command';end if;
 if (select count(*) from jsonb_object_keys(p_cmd))<>3 or not(p_cmd ?& array['actie','cursor','type']) or p_cmd->>'actie' is distinct from 'activiteiten' then raise exception 'invalid_command';end if;
 k:=p_cmd->>'type';cur:=(p_cmd->>'cursor')::uuid;
 if k is not null and k not in ('interesse','bezichtiging','bod') then raise exception 'invalid_command';end if;
 select x.* into a from bito_portal_private.accounts x join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=x.identity_issuer join public.relatie_contactpersonen c on c.id=x.contactpersoon_id and c.relatie_id=x.relatie_id and bito_portal_private.contact_is_current(x.relatie_id,x.contactpersoon_id) where x.identity_issuer=p_issuer and x.identity_subject=p_subject and x.status='goedgekeurd';
 if not found then raise exception 'activity_not_available';end if;
 if cur is not null then
  select e.received_at into cursor_date from bito_portal_private.interest_events e where e.id=cur and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id and (k is null or e.kind=k);
  if not found then raise exception 'activity_not_available';end if;
 end if;
 with own as materialized (
  select e.* from bito_portal_private.interest_events e where e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id and (k is null or e.kind=k) and (cur is null or (e.received_at,e.id)<(cursor_date,cur))
  order by e.received_at desc,e.id desc limit 26
 )
 select coalesce(jsonb_agg(jsonb_build_object('cursor',e.id,'referentie',case when e.kind='bod' then b.id else e.id end,'type',e.kind,'datum',to_char(e.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'revision',e.revision,'titel',o.titel,'publicatieId',o.id,'status',case when o.id is not null then coalesce(g.status,'ontvangen') else 'ontvangen' end,'bijgewerkt',case when o.id is not null then to_char(g.shared_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') else null end,'momenten',e.viewing_moments,'voorkeur',e.viewing_note,'bod',b.submitted_payload) order by e.received_at desc,e.id desc),'[]'::jsonb) into items
 from own e
 left join bito_portal_private.bid_receipts b on b.id=e.bid_request_id and b.account_id=a.id and b.relation_id=a.relatie_id and b.contact_id=a.contactpersoon_id and b.publication_id=e.publication_id and b.revision=e.revision
 left join lateral (select id,titel from bito_portal_private.runtime_offers(p_issuer,p_subject,null,e.publication_id,1) where revision=e.revision) o on true
 left join lateral (select status,shared_at from bito_portal_private.activity_progress where event_id=e.id order by version desc limit 1) g on true;
 n:=jsonb_array_length(items);if n=26 then next_cursor:=(items->24->>'cursor')::uuid;items:=items-25;end if;
 select coalesce(jsonb_agg(x-'cursor' order by ord),'[]'::jsonb) into items from jsonb_array_elements(items) with ordinality as t(x,ord);
 return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
end $$;
revoke all on function bito_portal_private.runtime_activities(text,text,jsonb) from public,anon,authenticated,service_role;

create function bito_portal_private.runtime_v1_action(p_issuer text,p_subject text,p_email text,p_cmd jsonb)
returns jsonb language plpgsql volatile set search_path='' as $action$
declare act text; p uuid; rev integer; obj uuid; action_kind text; gate text; result jsonb; items jsonb; n integer; next_cursor uuid;
begin
 if p_cmd is null or jsonb_typeof(p_cmd) is distinct from 'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';
 if act is null or act not in ('afgeschermd','activiteiten','interesse','interesse_status','bezichtiging','bezichtiging_status','bod','bod_status') then raise exception 'terms_not_available';end if;
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 if act='afgeschermd' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>2 or not(p_cmd ?& array['actie','cursor']) then raise exception 'invalid_command';end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into items from bito_portal_private.runtime_v1_locked_page(p_issuer,p_subject,p_email,(p_cmd->>'cursor')::uuid,25) x;
  n:=jsonb_array_length(items);if n=25 then next_cursor:=(items->23->>'id')::uuid;items:=items-24;end if;
  return jsonb_build_object('ok',true,'items',items,'nextCursor',next_cursor);
 end if;
 if act='activiteiten' then
  result:=bito_portal_private.runtime_activities(p_issuer,p_subject,p_cmd);
  -- Keep the investor's own historical receipt; never expose stale/legacy
  -- offer titles, links or progress without current versioned permission.
  select coalesce(jsonb_agg(case when x->>'publicatieId' is not null and
   bito_portal_private.versioned_agreement_status(p_issuer,p_subject,(x->>'publicatieId')::uuid,(x->>'revision')::integer,'detail')='toegestaan'
   then x else x||jsonb_build_object('titel',null,'publicatieId',null,'status','ontvangen','bijgewerkt',null) end order by ord),'[]'::jsonb)
   into items from jsonb_array_elements(result->'items') with ordinality as t(x,ord);
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
  return jsonb_set(result,'{items}',items);
 end if;
 p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 -- Serialize mutating submissions with publication changes, account transitions,
 -- contact blocks and seller permission changes. Recheck after acquiring locks.
 if act in ('interesse','bezichtiging','bod') then
  obj:=bito_portal_private.lock_current_release(p,rev);
  if obj is null then raise exception 'terms_not_available';end if;
  perform pg_advisory_xact_lock(739128,1);
  perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
  if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) then raise exception 'terms_not_available';end if;
 end if;
 action_kind:=case when act in ('bod','bod_status') then 'bod' when act in ('bezichtiging','bezichtiging_status') then 'bezichtiging' else 'interesse' end;
 gate:=bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind);
 if gate is distinct from 'toegestaan' and not(gate is not distinct from 'fee_verplicht' and action_kind in ('bod','bezichtiging')) then raise exception 'terms_not_available';end if;
 if action_kind='bod' then result:=bito_portal_private.runtime_bid_api(p_issuer,p_subject,p_cmd);
 else result:=bito_portal_private.runtime_interest_api(p_issuer,p_subject,p_cmd);end if;
 -- A changed legal identity or gate observed during the command causes the
 -- entire transaction to fail, including any underlying CRM registration.
 if not bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email) or
 bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p,rev,action_kind) is distinct from gate then raise exception 'terms_not_available';end if;
 return result;
end $action$;
revoke all on function bito_portal_private.runtime_v1_action(text,text,text,jsonb) from public,anon,authenticated,service_role;
