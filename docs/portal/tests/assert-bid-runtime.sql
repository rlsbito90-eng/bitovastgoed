\set ON_ERROR_STOP on
begin;
do $$
declare p uuid; a uuid; b jsonb; h jsonb; receipt uuid; req uuid:=gen_random_uuid(); today date:=(now() at time zone 'Europe/Amsterdam')::date; c uuid;
begin
 select id into strict p from bito_portal_private.publications where object_id='20000000-0000-4000-8000-000000000162';
 select id into strict a from bito_portal_private.accounts where identity_subject='http-approved';
 b:=jsonb_build_object('bedrag',350000,'karakter','formeel','kosten','kk','financiering','ja','dd','geen','geldigTot',today+14,'levering',null,'voorwaarden','Positieve bezichtiging');
 h:=bito_portal_private.runtime_bid_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','bod','id',p,'revision',7,'requestId',req,'bod',b,'bevestigd',true));
 receipt:=(h->>'bewijs')::uuid;
 if receipt is null or h->'bod'<>b then raise exception 'Bid receipt missing';end if;
 if bito_portal_private.runtime_bid_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','bod','id',p,'revision',7,'requestId',req,'bod',b,'bevestigd',true))<>h then raise exception 'Bid not idempotent';end if;
 if (select count(*) from public.biedingen)<>1 then raise exception 'Duplicate bid';end if;
 if not exists(select 1 from public.biedingen q join bito_portal_private.bid_receipts r on r.bid_id=q.id join public.object_pipeline c on c.id=q.object_pipeline_id where r.id=receipt and q.bedrag=350000 and q.status='ontvangen' and q.richting='van_koper' and q.deal_id is null and q.bod_karakter='formeel' and q.voorwaarden='Positieve bezichtiging' and c.pipeline_fase='indicatieve_bieding') then raise exception 'Central bid mapping failed';end if;
 if not exists(select 1 from public.bieding_audit_events e join bito_portal_private.bid_receipts r on r.bid_id=e.bieding_id where r.id=receipt and e.operation='INSERT') then raise exception 'Audit missing';end if;
 if not exists(select 1 from bito_portal_private.interest_events e join bito_portal_private.interest_followups f on f.event_id=e.id where e.bid_request_id=receipt and e.kind='bod' and f.task_id is not null) then raise exception 'Bid followup missing';end if;
 begin perform bito_portal_private.runtime_bid_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-approved',jsonb_build_object('actie','bod','id',p,'revision',7,'requestId',req,'bod',b||'{"bedrag":360000}'::jsonb,'bevestigd',true));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'bid_request_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_bid_api('https://abcdefghijklmnopqrst.supabase.co/auth/v1','http-pending',jsonb_build_object('actie','bod','id',p,'revision',7,'requestId',gen_random_uuid(),'bod',b,'bevestigd',true));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'bid_not_available' then raise;end if;end;
 if has_table_privilege('portal_ci_agreement_user','public.biedingen','SELECT,INSERT,UPDATE') or has_table_privilege('portal_ci_agreement_user','bito_portal_private.bid_receipts','SELECT,INSERT,UPDATE') then raise exception 'Raw bid bypass';end if;
end $$;
rollback;
select 'PASS: central bid, immutable receipt, candidate, audit, followup and duplicate prevention' as result;
