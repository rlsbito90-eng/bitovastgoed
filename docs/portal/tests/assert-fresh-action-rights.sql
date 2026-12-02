-- Disposable rehearsal only; included after the owner-only and follow-up checks.
-- NOLOGIN roles are rolled back; never grant these rights to a browser role.
do $guard$ begin
 if current_database()<>'portal_ci' or to_regclass('bito_portal_private.interest_events') is null then raise exception 'Not a disposable fresh candidate';end if;
end $guard$;
create role portal_ci_fresh_action_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_action_executor;
-- Read dependencies for current identity, versioned eligibility and receipts.
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings,bito_portal_private.contact_access_events,bito_portal_private.publications,bito_portal_private.publication_versions,bito_portal_private.publication_relation_grants,bito_portal_private.publication_account_grants,bito_portal_private.exclusive_release_pins,bito_portal_private.exclusive_mandates,bito_portal_private.seller_permissions,bito_portal_private.terms_release_pins,bito_portal_private.terms_versions,bito_portal_private.terms_evidence,bito_portal_private.terms_version_withdrawals,bito_portal_private.terms_evidence_withdrawals,bito_portal_private.interest_events,bito_portal_private.bid_receipts,bito_portal_private.activity_progress to portal_ci_fresh_action_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_fresh_action_executor;
grant select(id,relatie_id,naam,email) on public.relatie_contactpersonen to portal_ci_fresh_action_executor;
grant select(id,status,is_archived,soft_deleted_at,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_fresh_action_executor;
grant select(id,object_id,relatie_id,pipeline_fase,interesse_niveau,soft_deleted_at) on public.object_pipeline to portal_ci_fresh_action_executor;
grant insert(object_id,relatie_id,pipeline_fase,interesse_niveau),update(pipeline_fase,interesse_niveau,updated_at) on public.object_pipeline to portal_ci_fresh_action_executor;
grant insert(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron),select(id) on public.biedingen to portal_ci_fresh_action_executor;
grant insert(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,viewing_note,viewing_moments,bid_request_id) on bito_portal_private.interest_events to portal_ci_fresh_action_executor;
grant insert(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) on bito_portal_private.bid_receipts to portal_ci_fresh_action_executor;
-- PostgreSQL row locking requires UPDATE privilege on at least one column.
-- No UPDATE policy is added for publications. The executor is NOLOGIN.
grant update(id) on bito_portal_private.publications to portal_ci_fresh_action_executor;
do $policies$
declare t text;
begin
 foreach t in array array['accounts','settings','onboarding_nda_bindings','contact_access_events','publications','publication_versions','publication_relation_grants','publication_account_grants','exclusive_release_pins','exclusive_mandates','seller_permissions','terms_release_pins','terms_versions','terms_evidence','terms_version_withdrawals','terms_evidence_withdrawals','interest_events','bid_receipts','activity_progress'] loop
  execute format('create policy fresh_action_read on bito_portal_private.%I for select to portal_ci_fresh_action_executor using(true)',t);
 end loop;
 foreach t in array array['relaties','relatie_contactpersonen','objecten','object_pipeline','biedingen'] loop
  execute format('create policy fresh_action_read on public.%I for select to portal_ci_fresh_action_executor using(true)',t);
 end loop;
end $policies$;
create policy fresh_action_candidate_insert on public.object_pipeline for insert to portal_ci_fresh_action_executor with check(pipeline_fase in ('interesse_ontvangen','indicatieve_bieding') and interesse_niveau='warm');
-- Phase mutation is restricted to early active stages; the separate lock
-- executor can inspect closed candidates but cannot modify them.
create policy fresh_action_candidate_update on public.object_pipeline for update to portal_ci_fresh_action_executor using(soft_deleted_at is null and pipeline_fase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest')) with check(soft_deleted_at is null and pipeline_fase in ('interesse_ontvangen','indicatieve_bieding') and interesse_niveau in ('warm','zeer_warm'));
create role portal_ci_fresh_candidate_locker nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_fresh_candidate_locker;
grant select(id,object_id,relatie_id,pipeline_fase,soft_deleted_at),update(id) on public.object_pipeline to portal_ci_fresh_candidate_locker;
create policy fresh_candidate_locker_read on public.object_pipeline for select to portal_ci_fresh_candidate_locker using(true);
create policy fresh_candidate_locker_lock on public.object_pipeline for update to portal_ci_fresh_candidate_locker using(true) with check(false);
grant create on schema bito_portal_private to portal_ci_fresh_candidate_locker;
alter function bito_portal_private.lock_commercial_candidate(uuid,uuid) owner to portal_ci_fresh_candidate_locker;
alter function bito_portal_private.lock_commercial_candidate(uuid,uuid) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_candidate_locker;
grant execute on function bito_portal_private.lock_commercial_candidate(uuid,uuid) to portal_ci_fresh_action_executor;
create policy fresh_action_bid_insert on public.biedingen for insert to portal_ci_fresh_action_executor with check(status='ontvangen' and richting='van_koper' and currency='EUR');
create policy fresh_action_event_insert on bito_portal_private.interest_events for insert to portal_ci_fresh_action_executor with check(true);
create policy fresh_action_receipt_insert on bito_portal_private.bid_receipts for insert to portal_ci_fresh_action_executor with check(true);
grant execute on function bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.normalize_legal_source(text),bito_portal_private.contact_is_current(uuid,uuid),bito_portal_private.contact_is_blocked(uuid,uuid),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.exclusive_release_active(uuid,integer),bito_portal_private.crm_object_available(uuid),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid),bito_portal_private.runtime_v1_locked_page(text,text,text,uuid,integer),bito_portal_private.runtime_offers(text,text,uuid,uuid,integer),bito_portal_private.lock_current_release(uuid,integer),bito_portal_private.runtime_interest_api(text,text,jsonb),bito_portal_private.runtime_bid_api(text,text,jsonb),bito_portal_private.runtime_activities(text,text,jsonb) to portal_ci_fresh_action_executor;
-- Separate the follow-up trigger from the action executor, using the existing
-- restricted follow-up role. Temporary CREATE is needed for ownership transfer.
grant create on schema bito_portal_private to portal_ci_fresh_followup_executor;
alter function bito_portal_private.enqueue_interest_followup() owner to portal_ci_fresh_followup_executor;
alter function bito_portal_private.enqueue_interest_followup() security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_followup_executor;
grant create on schema bito_portal_private to portal_ci_fresh_action_executor;
alter function bito_portal_private.runtime_v1_action(text,text,text,jsonb) owner to portal_ci_fresh_action_executor;
alter function bito_portal_private.runtime_v1_action(text,text,text,jsonb) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_action_executor;
grant execute on function bito_portal_private.runtime_v1_action(text,text,text,jsonb) to portal_ci_fresh_ingress;
-- Restore the synthetic approved account temporarily for positive ingress test.
insert into bito_portal_private.contact_access_events(relation_id,contact_id,revision,blocked,actor_id,reason)
select relatie_id,contactpersoon_id,4,false,'00000000-0000-4000-8000-000000000001','Synthetic ingress test' from bito_portal_private.accounts where identity_subject='fresh-guard-fixture';
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
-- Narrow locking helper: RLS must allow a SELECT FOR SHARE on a current
-- release without granting publication mutations to the action executor.
-- The helper gets its own NOLOGIN owner and a restricted read/lock policy.
create role portal_ci_fresh_release_locker nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_release_locker;
grant select(id,object_id,status,released_revision),update(id) on bito_portal_private.publications to portal_ci_fresh_release_locker;
create policy fresh_locker_read on bito_portal_private.publications for select to portal_ci_fresh_release_locker using(status='gepubliceerd');
create policy fresh_locker_lock on bito_portal_private.publications for update to portal_ci_fresh_release_locker using(status='gepubliceerd') with check(false);
grant create on schema bito_portal_private to portal_ci_fresh_release_locker;
alter function bito_portal_private.lock_current_release(uuid,integer) owner to portal_ci_fresh_release_locker;
alter function bito_portal_private.lock_current_release(uuid,integer) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_release_locker;
revoke update(id) on bito_portal_private.publications from portal_ci_fresh_action_executor;
-- Pass only synthetic publication ID to the test role, not table access.
select set_config('bito.fresh_test_publication',(select id::text from bito_portal_private.publications where object_id='00000000-0000-4000-8000-000000000012'),true);
set local role portal_ci_fresh_ingress;
do $ingress_positive$
declare result jsonb; p uuid:=current_setting('bito.fresh_test_publication')::uuid; cmd jsonb; replay jsonb; request_id uuid:=gen_random_uuid(); day date:=(now() at time zone 'Europe/Amsterdam')::date;
begin
 result:=bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid','{"actie":"activiteiten","cursor":null,"type":null}'::jsonb);
 if jsonb_array_length(result->'items') is distinct from 3 then raise exception 'Restricted ingress activity mismatch';end if;
 begin
  perform bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','wrong@example.invalid','{"actie":"activiteiten","cursor":null,"type":null}'::jsonb);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 -- Fresh write through the restricted ingress, then idempotent retry.
 cmd:=jsonb_build_object('actie','bod','id',p,'revision',3,'requestId',request_id,'bevestigd',true,'bod',jsonb_build_object('bedrag',510000,'karakter','formeel','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char(day+10,'YYYY-MM-DD'),'levering',null,'voorwaarden','Synthetic restricted ingress'));
 result:=bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid',cmd);
 replay:=bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid',cmd);
 if result->>'bewijs' is null or result->>'bewijs' is distinct from replay->>'bewijs' then raise exception 'Restricted bid replay mismatch';end if;
 begin
  perform bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid',jsonb_set(cmd,'{bod,bedrag}','510001'));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'bid_request_conflict' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid',jsonb_set(cmd,'{revision}','2'));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_any_column_privilege(current_user,'public.biedingen','INSERT') or has_function_privilege(current_user,'bito_portal_private.runtime_bid_api(text,text,jsonb)','EXECUTE') then raise exception 'Ingress bypass privileges';end if;
end $ingress_positive$;
reset role;
do $post_write$
begin
 if (select count(*) from public.biedingen where bedrag=510000)<>1 or (select count(*) from bito_portal_private.interest_events where kind='bod')<>2 or (select count(*) from public.taken)<>1 then raise exception 'Restricted write created duplicate or missing CRM records';end if;
 if exists(select 1 from bito_portal_private.interest_events e left join bito_portal_private.interest_followups f on f.event_id=e.id where f.task_id is null) then raise exception 'Restricted write missing followup';end if;
 if has_any_column_privilege('portal_ci_fresh_action_executor','bito_portal_private.publications','UPDATE') or has_any_column_privilege('portal_ci_fresh_action_executor','public.taken','INSERT') then raise exception 'Action executor retained unrelated writes';end if;
end $post_write$;
-- Existing closed candidate must remain closed even after a new external bid.
-- Retain the extra bid as synthetic audit evidence.
update public.object_pipeline set pipeline_fase='afgevallen' where object_id='00000000-0000-4000-8000-000000000012';
set local role portal_ci_fresh_action_executor;
do $closed_update$
declare n integer;
begin
 update public.object_pipeline set pipeline_fase='indicatieve_bieding',interesse_niveau='warm' where object_id='00000000-0000-4000-8000-000000000012';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Action executor reopened closed candidate';end if;
end $closed_update$;
reset role;
set local role portal_ci_fresh_ingress;
do $closed_bid$
declare p uuid:=current_setting('bito.fresh_test_publication')::uuid; day date:=(now() at time zone 'Europe/Amsterdam')::date; result jsonb;
begin
 begin
  result:=bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid',jsonb_build_object('actie','bod','id',p,'revision',3,'requestId',gen_random_uuid(),'bevestigd',true,'bod',jsonb_build_object('bedrag',520000,'karakter','formeel','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char(day+10,'YYYY-MM-DD'),'levering',null,'voorwaarden','Synthetic closed candidate review')));
  if result->>'bewijs' is null then raise exception 'Closed candidate bid not received';end if;
  -- Inspection by the owner after the restricted call occurs in the next fixture.
  perform set_config('bito.fresh_closed_bid_proof',result->>'bewijs',true);
 exception when others then raise;end;
end $closed_bid$;
reset role;
do $closed_audit$
begin
 if exists(select 1 from public.object_pipeline where object_id='00000000-0000-4000-8000-000000000012' and pipeline_fase<>'afgevallen') or not exists(select 1 from bito_portal_private.interest_events where bid_request_id=current_setting('bito.fresh_closed_bid_proof')::uuid and outcome='herbeoordelen') then raise exception 'Closed candidate phase or review outcome wrong';end if;
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.lock_commercial_candidate(uuid,uuid)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_candidate_locker','public.biedingen','INSERT') then raise exception 'Candidate lock bypass';end if;
end $closed_audit$;
update public.object_pipeline set pipeline_fase='indicatieve_bieding' where object_id='00000000-0000-4000-8000-000000000012';
-- Separate CRM-facing followup entry; no direct access to private task records.
create role portal_ci_fresh_followup_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_followup_ingress;
grant select(id) on public.objecten to portal_ci_fresh_followup_executor;
grant select(id,bedrijfsnaam) on public.relaties to portal_ci_fresh_followup_executor;
grant select(id,naam) on public.relatie_contactpersonen to portal_ci_fresh_followup_executor;
grant select on bito_portal_private.activity_progress to portal_ci_fresh_followup_executor;
grant insert(event_id,version,status,actor_id) on bito_portal_private.activity_progress to portal_ci_fresh_followup_executor;
create policy fresh_followup_object on public.objecten for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_relation on public.relaties for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_contact on public.relatie_contactpersonen for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_progress_read on bito_portal_private.activity_progress for select to portal_ci_fresh_followup_executor using(true);
create policy fresh_followup_progress_insert on bito_portal_private.activity_progress for insert to portal_ci_fresh_followup_executor with check(true);
grant create on schema bito_portal_private to portal_ci_fresh_followup_executor;
alter function bito_portal_private.runtime_interest_followups(uuid,jsonb) owner to portal_ci_fresh_followup_executor;
alter function bito_portal_private.runtime_interest_followups(uuid,jsonb) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_followup_executor;
grant execute on function bito_portal_private.runtime_interest_followups(uuid,jsonb) to portal_ci_fresh_followup_ingress;
set local role portal_ci_fresh_followup_ingress;
do $followup_http$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; obj uuid:='00000000-0000-4000-8000-000000000012'; rel uuid:='00000000-0000-4000-8000-000000000010'; ev uuid; w jsonb; cmd jsonb;
begin
 w:=bito_portal_private.runtime_interest_followups(actor,jsonb_build_object('actie','interesse_historie','objectId',obj,'relatieId',rel,'cursor',null));
 ev:=(w->'items'->0->>'eventId')::uuid;
 if ev is null or w->'items'->0->>'taakId' is null then raise exception 'Followup history missing';end if;
 cmd:=jsonb_build_object('actie','voortgang_delen','objectId',obj,'relatieId',rel,'eventId',ev,'verwachteVersie',0,'status','in_behandeling');
 w:=bito_portal_private.runtime_interest_followups(actor,cmd);
 if not exists(select 1 from jsonb_array_elements(w->'items') x where x->>'eventId'=ev::text and x->>'gedeeldeStatus'='in_behandeling' and x->>'voortgangVersie'='1') then raise exception 'Explicit progress not shared';end if;
 begin
  perform bito_portal_private.runtime_interest_followups(actor,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'publication_revision_conflict' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_interest_followups(actor,jsonb_set(cmd,'{objectId}',to_jsonb(gen_random_uuid())));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'object_scope_denied' then raise;end if;end;
 if has_table_privilege(current_user,'public.taken','SELECT') or has_function_privilege(current_user,'bito_portal_private.link_interest_followup(uuid,uuid)','EXECUTE') then raise exception 'Followup ingress bypass';end if;
end $followup_http$;
reset role;
do $followup_boundary$
begin
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_interest_followups(uuid,jsonb)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_followup_executor','public.biedingen','INSERT') then raise exception 'Followup crossed commercial boundary';end if;
end $followup_boundary$;
select 'PASS: fresh internal followup history, explicit progress and scope boundaries' as result;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
select 'PASS: fresh controlled commercial ingress, scoped activity read, wrong identity denied, no direct writes' as result;
