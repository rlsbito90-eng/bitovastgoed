\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Schema-aligned central biedingen fixture, based on generated CRM types and
-- explicit-character/condition migrations. No separate parallel bid ledger.
create table public.biedingen(
 id uuid primary key default gen_random_uuid(),object_id uuid not null references public.objecten(id),relatie_id uuid not null references public.relaties(id),object_pipeline_id uuid references public.object_pipeline(id),deal_id uuid,bedrag numeric not null,currency text not null default 'EUR',bieddatum date not null,geldig_tot date,status text not null,offer_type text not null,bod_karakter text,richting text not null,financieringsvoorbehoud text not null,dd_voorbehoud text not null,gewenste_levering date,kosten_type text,voorwaarden text,bron text,is_best_offer boolean not null default false,is_final_offer boolean not null default false,aangemaakt_door uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.biedingen enable row level security;
-- Actual CRM audit trigger migration installed separately by verification script.
create table bito_portal_private.bid_receipts(
 id uuid primary key default gen_random_uuid(),request_id uuid not null,
 publication_id uuid not null,revision integer not null,account_id uuid not null references bito_portal_private.accounts(id),relation_id uuid not null,contact_id uuid not null,
 bid_id uuid not null unique,submitted_payload jsonb not null,received_at timestamptz not null default now(),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 unique(account_id,request_id)
);
alter table bito_portal_private.bid_receipts enable row level security;
create role portal_ci_bid_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_bid_executor;
grant select on bito_portal_private.accounts,bito_portal_private.publications to portal_ci_bid_executor;
create policy bid_account_read on bito_portal_private.accounts for select to portal_ci_bid_executor using(true);
create policy bid_publication_read on bito_portal_private.publications for select to portal_ci_bid_executor using(true);
grant select(id,object_id,relatie_id,pipeline_fase,interesse_niveau,soft_deleted_at) on public.object_pipeline to portal_ci_bid_executor;
grant insert(object_id,relatie_id,pipeline_fase,interesse_niveau) on public.object_pipeline to portal_ci_bid_executor;
grant update(pipeline_fase,interesse_niveau,updated_at) on public.object_pipeline to portal_ci_bid_executor;
create policy bid_candidate_read on public.object_pipeline for select to portal_ci_bid_executor using(true);
create policy bid_candidate_insert on public.object_pipeline for insert to portal_ci_bid_executor with check(true);
create policy bid_candidate_update on public.object_pipeline for update to portal_ci_bid_executor using(true) with check(true);
grant insert(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron) on public.biedingen to portal_ci_bid_executor;
grant select(id) on public.biedingen to portal_ci_bid_executor;
create policy bid_insert on public.biedingen for insert to portal_ci_bid_executor with check(status='ontvangen' and richting='van_koper' and deal_id is null);
create policy bid_return_id on public.biedingen for select to portal_ci_bid_executor using(true);
grant select,insert on bito_portal_private.bid_receipts to portal_ci_bid_executor;
create policy bid_receipt_read on bito_portal_private.bid_receipts for select to portal_ci_bid_executor using(true);
create policy bid_receipt_write on bito_portal_private.bid_receipts for insert to portal_ci_bid_executor with check(true);
grant insert on bito_portal_private.interest_events to portal_ci_bid_executor;
create policy bid_event_insert on bito_portal_private.interest_events for insert to portal_ci_bid_executor with check(kind='bod');
grant execute on function bito_portal_private.agreement_status(text,text,uuid,integer,text) to portal_ci_bid_executor;
create function bito_portal_private.runtime_bid_api(p_issuer text,p_subject text,p_cmd jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; rev integer; act text; gate text; a bito_portal_private.accounts%rowtype; obj uuid; request uuid; b jsonb; old bito_portal_private.bid_receipts%rowtype; c uuid; bid uuid; receipt uuid; phase text; deleted timestamptz; outcome text; today date:=(now() at time zone 'Europe/Amsterdam')::date; validity date; delivery date;
begin
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>8192 then raise exception 'invalid_bid';end if;
 act:=p_cmd->>'actie';p:=(p_cmd->>'id')::uuid;rev:=(p_cmd->>'revision')::integer;
 if p is null or rev is null or rev<1 or act is null or act not in ('bod','bod_status') then raise exception 'invalid_bid';end if;
 if not(p_cmd ?& array['actie','id','revision']) or (select count(*) from jsonb_object_keys(p_cmd))<>(case when act='bod' then 6 else 3 end) then raise exception 'invalid_bid';end if;
 gate:=bito_portal_private.agreement_status(p_issuer,p_subject,p,rev,'bod');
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
 if bito_portal_private.agreement_status(p_issuer,p_subject,p,rev,'bod') is distinct from 'toegestaan' then raise exception 'bid_not_available';end if;
 select * into old from bito_portal_private.bid_receipts where account_id=a.id and request_id=request;
 if found then
  if old.publication_id<>p or old.revision<>rev or old.relation_id<>a.relatie_id or old.contact_id<>a.contactpersoon_id or old.submitted_payload<>b then raise exception 'bid_request_conflict';end if;
  return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',old.id,'bod',old.submitted_payload);
 end if;
 if validity<today or (delivery is not null and delivery<today) then raise exception 'invalid_bid';end if;
 insert into public.object_pipeline(object_id,relatie_id,pipeline_fase,interesse_niveau) values(obj,a.relatie_id,'indicatieve_bieding','warm') on conflict(object_id,relatie_id) do nothing returning id into c;
 if c is not null then outcome:='toegevoegd';else
  select id,pipeline_fase::text,soft_deleted_at into strict c,phase,deleted from public.object_pipeline where object_id=obj and relatie_id=a.relatie_id for update;
  if deleted is not null or phase in ('afgevallen','afgehaakt','afgewezen_door_ons','afgerond','gewonnen') then outcome:='herbeoordelen';
  elsif phase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest') then
   update public.object_pipeline set pipeline_fase='indicatieve_bieding',interesse_niveau=case when interesse_niveau in ('warm','zeer_warm') then interesse_niveau else 'warm' end,updated_at=now() where id=c;outcome:='fase_bijgewerkt';
  else outcome:='bestaand';end if;
 end if;
 insert into public.biedingen(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron)
 values(obj,a.relatie_id,c,(b->>'bedrag')::numeric,'EUR',today,validity,'ontvangen',case when b->>'karakter'='indicatief' then 'indicatief' else 'schriftelijk' end,b->>'karakter','van_koper',b->>'financiering',b->>'dd',delivery,b->>'kosten',nullif(b->>'voorwaarden',''),'schriftelijk') returning id into bid;
 insert into bito_portal_private.bid_receipts(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) values(request,p,rev,a.id,a.relatie_id,a.contactpersoon_id,bid,b) returning id into receipt;
 insert into bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,bid_request_id) values(p,rev,a.id,a.relatie_id,a.contactpersoon_id,c,outcome,'bod',receipt);
 return jsonb_build_object('ok',true,'id',p,'revision',rev,'status','toegestaan','vandaag',today,'bewijs',receipt,'bod',b);
end $$;
grant create on schema bito_portal_private to portal_ci_bid_executor;
alter function bito_portal_private.runtime_bid_api(text,text,jsonb) owner to portal_ci_bid_executor;
revoke create on schema bito_portal_private from portal_ci_bid_executor;
revoke all on function bito_portal_private.runtime_bid_api(text,text,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_interest_executor;
grant execute on function bito_portal_private.runtime_bid_api(text,text,jsonb) to portal_ci_agreement_user;
revoke all on public.biedingen,bito_portal_private.bid_receipts from public,anon,portal_ci_agreement_user,portal_ci_offer_reader;
commit;
