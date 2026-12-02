-- Review only. Receipt and live access roles never write evidence or CRM data.
create role portal_ci_fresh_receipt_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_receipt_ingress nologin noinherit nobypassrls;
create role portal_ci_fresh_internal_history_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_internal_history_ingress nologin noinherit nobypassrls;
create role portal_ci_fresh_live_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_live_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor,portal_ci_fresh_live_executor;
grant usage on schema bito_portal_private to portal_ci_fresh_receipt_ingress,portal_ci_fresh_internal_history_ingress,portal_ci_fresh_live_ingress;
grant select on bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings,bito_portal_private.contact_access_events to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor;
grant select(id,relatie_id,naam,email) on public.relatie_contactpersonen to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor;
grant select on bito_portal_private.terms_evidence,bito_portal_private.terms_versions,bito_portal_private.terms_evidence_withdrawals,bito_portal_private.onboarding_nda_bindings,bito_portal_private.onboarding_evidence_replacements to portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor;
grant select on bito_portal_private.publications,bito_portal_private.terms_release_pins to portal_ci_fresh_internal_history_executor;
grant select(id) on public.objecten,public.relaties to portal_ci_fresh_internal_history_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_internal_history_executor;
do $policies$
declare t text;
begin
 foreach t in array array['accounts','settings','onboarding_nda_bindings','contact_access_events'] loop
  execute format('create policy fresh_live_scope on bito_portal_private.%I for select to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor using(true)',t);
 end loop;
 foreach t in array array['terms_evidence','terms_versions','terms_evidence_withdrawals','onboarding_evidence_replacements'] loop
  execute format('create policy fresh_receipt_scope on bito_portal_private.%I for select to portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor using(true)',t);
 end loop;
 foreach t in array array['onboarding_nda_bindings','publications','terms_release_pins'] loop
  execute format('create policy fresh_internal_history_scope on bito_portal_private.%I for select to portal_ci_fresh_internal_history_executor using(true)',t);
 end loop;
 foreach t in array array['relaties','relatie_contactpersonen'] loop
  execute format('create policy fresh_live_source on public.%I for select to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor using(true)',t);
 end loop;
 foreach t in array array['relaties','objecten'] loop
  execute format('create policy fresh_history_source on public.%I for select to portal_ci_fresh_internal_history_executor using(true)',t);
 end loop;
end $policies$;
grant execute on function bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.normalize_legal_source(text),bito_portal_private.contact_is_blocked(uuid,uuid) to portal_ci_fresh_receipt_executor,portal_ci_fresh_live_executor;
grant execute on function bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid) to portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor;
grant create on schema bito_portal_private to portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor,portal_ci_fresh_live_executor;
alter function bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid) owner to portal_ci_fresh_receipt_executor;
alter function bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid) security definer;
grant execute on function bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid) to portal_ci_fresh_receipt_ingress;
alter function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) owner to portal_ci_fresh_internal_history_executor;
alter function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) security definer;
alter function bito_portal_private.runtime_agreement_history(uuid,jsonb) owner to portal_ci_fresh_internal_history_executor;
alter function bito_portal_private.runtime_agreement_history(uuid,jsonb) security definer;
grant execute on function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid),bito_portal_private.runtime_agreement_history(uuid,jsonb) to portal_ci_fresh_internal_history_ingress;
alter function bito_portal_private.runtime_v1_live_access(text,text,text) owner to portal_ci_fresh_live_executor;
alter function bito_portal_private.runtime_v1_live_access(text,text,text) security definer;
grant execute on function bito_portal_private.runtime_v1_live_access(text,text,text) to portal_ci_fresh_live_ingress;
revoke create on schema bito_portal_private from portal_ci_fresh_receipt_executor,portal_ci_fresh_internal_history_executor,portal_ci_fresh_live_executor;
-- Actual calls before suspension are part of assert-fresh-account-rights.sql.
-- All private proof IDs are derived from synthetic fixture rows.
