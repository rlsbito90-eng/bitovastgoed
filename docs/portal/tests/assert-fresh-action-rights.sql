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
create policy fresh_action_candidate_update on public.object_pipeline for update to portal_ci_fresh_action_executor using(soft_deleted_at is null and pipeline_fase in ('match_gevonden','teaser_verstuurd','interesse_ontvangen','nda_verstuurd','nda_getekend','informatie_gedeeld','bezichtiging_gepland','bezichtiging_geweest')) with check(soft_deleted_at is null and pipeline_fase in ('interesse_ontvangen','indicatieve_bieding') and interesse_niveau in ('warm','zeer_warm'));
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
set local role portal_ci_fresh_ingress;
do $ingress_positive$
declare result jsonb;
begin
 result:=bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid','{"actie":"activiteiten","cursor":null,"type":null}'::jsonb);
 if jsonb_array_length(result->'items') is distinct from 3 then raise exception 'Restricted ingress activity mismatch';end if;
 begin
  perform bito_portal_private.runtime_v1_action('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','wrong@example.invalid','{"actie":"activiteiten","cursor":null,"type":null}'::jsonb);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_not_available' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_any_column_privilege(current_user,'public.biedingen','INSERT') or has_function_privilege(current_user,'bito_portal_private.runtime_bid_api(text,text,jsonb)','EXECUTE') then raise exception 'Ingress bypass privileges';end if;
end $ingress_positive$;
reset role;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
select 'PASS: fresh controlled commercial ingress, scoped activity read, wrong identity denied, no direct writes' as result;
