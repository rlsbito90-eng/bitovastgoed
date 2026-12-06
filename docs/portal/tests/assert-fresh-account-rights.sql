-- Disposable rehearsal. External registration and internal review have separate ingress.
create role portal_ci_fresh_registration_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_registration_ingress nologin noinherit nobypassrls;
create role portal_ci_fresh_account_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_account_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_registration_executor,portal_ci_fresh_registration_ingress,portal_ci_fresh_account_executor,portal_ci_fresh_account_ingress;
grant usage on schema public to portal_ci_fresh_account_executor;
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.terms_versions,bito_portal_private.terms_version_withdrawals,bito_portal_private.platform_document_activations,bito_portal_private.onboarding_nda_evidence to portal_ci_fresh_registration_executor,portal_ci_fresh_account_executor;
grant insert(identity_issuer,identity_subject) on bito_portal_private.accounts to portal_ci_fresh_registration_executor;
grant insert(account_id,event_type,account_revision,new_status) on bito_portal_private.access_events to portal_ci_fresh_registration_executor;
grant insert(account_id,account_revision,version_id,terms_hash,party,authority_attested) on bito_portal_private.onboarding_nda_evidence to portal_ci_fresh_registration_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_account_executor;
grant select(account_id,new_revision,reason) on bito_portal_private.onboarding_corrections to portal_ci_fresh_registration_executor;
create policy fresh_registration_correction on bito_portal_private.onboarding_corrections for select to portal_ci_fresh_registration_executor using(true);
grant select,insert on bito_portal_private.onboarding_corrections to portal_ci_fresh_account_executor;
create policy fresh_admin_correction on bito_portal_private.onboarding_corrections for select to portal_ci_fresh_account_executor using(true);
create policy fresh_admin_correction_insert on bito_portal_private.onboarding_corrections for insert to portal_ci_fresh_account_executor with check(true);
grant insert(relation_id,contact_id,revision,blocked,actor_id,reason) on bito_portal_private.contact_access_events to portal_ci_fresh_account_executor;
create policy fresh_admin_contact_insert on bito_portal_private.contact_access_events for insert to portal_ci_fresh_account_executor with check(true);
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_fresh_account_executor;
grant select(id,relatie_id,naam,email) on public.relatie_contactpersonen to portal_ci_fresh_account_executor;
grant update(id) on public.relaties,public.relatie_contactpersonen to portal_ci_fresh_account_executor;
grant select on bito_portal_private.contact_access_events,bito_portal_private.onboarding_nda_bindings,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals,bito_portal_private.onboarding_reactivations to portal_ci_fresh_account_executor;
grant update(status,revision,updated_at,relatie_id,contactpersoon_id,approved_by,approved_at) on bito_portal_private.accounts to portal_ci_fresh_account_executor;
grant insert on bito_portal_private.access_events,bito_portal_private.onboarding_nda_bindings,bito_portal_private.terms_evidence,bito_portal_private.terms_evidence_withdrawals,bito_portal_private.onboarding_reactivations,bito_portal_private.onboarding_evidence_replacements to portal_ci_fresh_account_executor;
do $policies$
declare t text; r text;
begin
 foreach r in array array['portal_ci_fresh_registration_executor','portal_ci_fresh_account_executor'] loop
  foreach t in array array['settings','accounts','terms_versions','terms_version_withdrawals','platform_document_activations','onboarding_nda_evidence'] loop
   execute format('create policy %I on bito_portal_private.%I for select to %I using(true)',r,t,r);
  end loop;
 end loop;
 foreach t in array array['accounts','access_events','onboarding_nda_evidence'] loop
  execute format('create policy fresh_registration_insert on bito_portal_private.%I for insert to portal_ci_fresh_registration_executor with check(true)',t);
 end loop;
 foreach t in array array['contact_access_events','onboarding_nda_bindings','terms_evidence','terms_evidence_withdrawals','onboarding_reactivations'] loop
  execute format('create policy fresh_account_read on bito_portal_private.%I for select to portal_ci_fresh_account_executor using(true)',t);
 end loop;
 foreach t in array array['access_events','onboarding_nda_bindings','terms_evidence','terms_evidence_withdrawals','onboarding_reactivations','onboarding_evidence_replacements'] loop
  execute format('create policy fresh_account_insert on bito_portal_private.%I for insert to portal_ci_fresh_account_executor with check(true)',t);
 end loop;
 foreach t in array array['relaties','relatie_contactpersonen'] loop
  execute format('create policy fresh_account_source_read on public.%I for select to portal_ci_fresh_account_executor using(true)',t);
  execute format('create policy fresh_account_source_lock on public.%I for update to portal_ci_fresh_account_executor using(true) with check(false)',t);
 end loop;
end $policies$;
create policy fresh_account_update on bito_portal_private.accounts for update to portal_ci_fresh_account_executor using(true) with check(true);
grant execute on function bito_portal_private.valid_onboarding_party(jsonb) to portal_ci_fresh_registration_executor,portal_ci_fresh_account_executor;
grant execute on function bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean),bito_portal_private.contact_is_current(uuid,uuid),bito_portal_private.contact_is_blocked(uuid,uuid),bito_portal_private.normalize_legal_source(text),bito_portal_private.assert_legal_source(uuid,uuid,jsonb,text),bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean),bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean),bito_portal_private.reusable_onboarding_binding(uuid) to portal_ci_fresh_account_executor;
grant create on schema bito_portal_private to portal_ci_fresh_registration_executor,portal_ci_fresh_account_executor;
do $owners$
declare f regprocedure;
begin
 foreach f in array array['bito_portal_private.registreer_account(text,text)'::regprocedure,'bito_portal_private.runtime_onboarding_nda(text,text,jsonb)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_registration_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_registration_ingress',f);
 end loop;
 foreach f in array array['bito_portal_private.runtime_inbox_rows(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text)'::regprocedure,'bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)'::regprocedure,'bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)'::regprocedure,'bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text)'::regprocedure,'bito_portal_private.runtime_reactivation_read(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer)'::regprocedure,'bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb)'::regprocedure,'bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer)'::regprocedure,'bito_portal_private.runtime_onboarding_review_read(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text)'::regprocedure,'bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid)'::regprocedure] loop
  execute format('alter function %s owner to portal_ci_fresh_account_executor',f);
  execute format('alter function %s security definer',f);
  execute format('grant execute on function %s to portal_ci_fresh_account_ingress',f);
 end loop;
end $owners$;
revoke create on schema bito_portal_private from portal_ci_fresh_registration_executor,portal_ci_fresh_account_executor;
-- New synthetic account, existing verified CRM source, isolated rollback.
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
set local role portal_ci_fresh_registration_ingress;
do $registration$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-lifecycle-fixture'; a uuid; doc jsonb; cmd jsonb; first_result jsonb; replay jsonb;
begin
 begin
  perform bito_portal_private.registreer_account('https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',sub);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'portal_disabled' then raise;end if;end;
 a:=bito_portal_private.registreer_account(issuer,sub);
 if a is null or bito_portal_private.registreer_account(issuer,sub) is distinct from a then raise exception 'Registration replay mismatch';end if;
 doc:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 cmd:=jsonb_build_object('actie','bevestigen','versie',doc->>'versie','hash',doc->>'hash','accountRevision',0,'bevoegd',true,'akkoord',true,'partij',jsonb_build_object('naam','Synthetic BV','registratienummer','12345678','adres','Synthetic street 1 1234 AB Synthetic city','land','Nederland','vertegenwoordiger','Synthetic contact'));
 first_result:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
 replay:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
 if first_result->>'bewijs' is null or first_result->>'bewijs' is distinct from replay->>'bewijs' or first_result->>'toegang' is distinct from 'false' then raise exception 'Registration NDA replay or access gate failed';end if;
 perform set_config('bito.fresh_lifecycle_account',a::text,true);
 perform set_config('bito.fresh_lifecycle_registration',first_result->>'bewijs',true);
 if has_any_column_privilege(current_user,'bito_portal_private.accounts','UPDATE') or has_function_privilege(current_user,'bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)','EXECUTE') then raise exception 'Registration ingress can approve';end if;
end $registration$;
reset role;
-- Use the actual existing CRM event schema, never an invented notification table.
\ir ../../../supabase/migrations/20260818032222_notification_engine_foundation.sql
create role portal_ci_fresh_notification_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_notification_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_notification_executor,portal_ci_fresh_notification_ingress;
grant usage on schema public to portal_ci_fresh_notification_executor;
grant select(user_id,role) on public.user_roles to portal_ci_fresh_notification_executor;
create policy fresh_notify_roles on public.user_roles for select to portal_ci_fresh_notification_executor using(true);
grant select on bito_portal_private.settings,bito_portal_private.accounts,bito_portal_private.terms_versions,bito_portal_private.platform_document_activations,bito_portal_private.terms_version_withdrawals,bito_portal_private.onboarding_nda_evidence to portal_ci_fresh_notification_executor;
do $notify_policies$
declare t text;
begin
 foreach t in array array['settings','accounts','terms_versions','platform_document_activations','terms_version_withdrawals','onboarding_nda_evidence'] loop
  execute format('create policy fresh_notify_read on bito_portal_private.%I for select to portal_ci_fresh_notification_executor using(true)',t);
 end loop;
end $notify_policies$;
grant select(user_id,event_type,source_type,source_id,occurrence_key,resolved_at) on public.notification_events to portal_ci_fresh_notification_executor;
grant insert(user_id,event_type,source_type,source_id,occurrence_key,title,body,priority,metadata),update(resolved_at,updated_at) on public.notification_events to portal_ci_fresh_notification_executor;
create policy fresh_notify_select on public.notification_events for select to portal_ci_fresh_notification_executor using(source_type='connect_account_review' and event_type='connect_account_review');
create policy fresh_notify_insert on public.notification_events for insert to portal_ci_fresh_notification_executor with check(source_type='connect_account_review' and event_type='connect_account_review');
create policy fresh_notify_update on public.notification_events for update to portal_ci_fresh_notification_executor using(source_type='connect_account_review' and event_type='connect_account_review') with check(source_type='connect_account_review' and event_type='connect_account_review');
grant create on schema bito_portal_private to portal_ci_fresh_notification_executor;
alter function bito_portal_private.sync_account_review_notifications(uuid,integer) owner to portal_ci_fresh_notification_executor;
alter function bito_portal_private.sync_account_review_notifications(uuid,integer) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_notification_executor;
grant execute on function bito_portal_private.sync_account_review_notifications(uuid,integer) to portal_ci_fresh_notification_ingress;
set local role portal_ci_fresh_notification_ingress;
do $notify$
declare admin_id uuid:='00000000-0000-4000-8000-000000000001'; employee_id uuid:='00000000-0000-4000-8000-000000000002'; r jsonb;
begin
 r:=bito_portal_private.sync_account_review_notifications(admin_id,100);
 if (r->>'created')::integer<1 or r->>'reviewerAllowed' is distinct from 'true' then raise exception 'Review notification not created';end if;
 if bito_portal_private.sync_account_review_notifications(admin_id,100)->>'created' is distinct from '0' then raise exception 'Review notification duplicated';end if;
 r:=bito_portal_private.sync_account_review_notifications(employee_id,100);
 if r->>'created' is distinct from '0' or r->>'reviewerAllowed' is distinct from 'false' then raise exception 'Review notification leaked to non-admin';end if;
 if has_table_privilege(current_user,'public.notification_events','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)','EXECUTE') then raise exception 'Notification ingress bypass';end if;
end $notify$;
reset role;
do $notify_audit$
begin
 if (select count(*) from public.notification_events where user_id='00000000-0000-4000-8000-000000000001' and source_type='connect_account_review' and source_id=current_setting('bito.fresh_lifecycle_account') and resolved_at is null)<>1 or exists(select 1 from public.notification_deliveries) then raise exception 'Review event or delivery boundary failed';end if;
end $notify_audit$;
-- Preserve exact CRM source IDs from the existing verified synthetic fixture.
select set_config('bito.fresh_lifecycle_contact',(select contactpersoon_id::text from bito_portal_private.accounts where identity_subject='fresh-guard-fixture'),true);
set local role portal_ci_fresh_account_ingress;
do $review$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; employee uuid:='00000000-0000-4000-8000-000000000002'; a uuid:=current_setting('bito.fresh_lifecycle_account')::uuid; reg uuid:=current_setting('bito.fresh_lifecycle_registration')::uuid; rel uuid:='00000000-0000-4000-8000-000000000010'; contact uuid:=current_setting('bito.fresh_lifecycle_contact')::uuid; mail text:='fresh@example.invalid'; party jsonb:='{"naam":"Synthetic BV","registratienummer":"12345678","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","vertegenwoordiger":"Synthetic contact"}'; cmd jsonb; result jsonb; proof uuid;
begin
 begin
  perform bito_portal_private.runtime_inbox_rows(employee,null);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 if not exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_rows(actor,null)) x where x->>'id'=a::text) or not exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_contacts(actor,a,0,mail)) x where x->>'contactpersoonId'=contact::text) then raise exception 'Inbox or verified contact missing';end if;
 cmd:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg,'relatieId',rel,'contactpersoonId',contact,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic review');
 begin
  perform bito_portal_private.runtime_approve_verified_source(actor,cmd,'wrong@example.invalid');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_approve_verified_source(actor,cmd,mail);
 proof:=(result->>'akkoordbewijs')::uuid;
 if proof is null or result->>'status' is distinct from 'goedgekeurd' or result->>'revision' is distinct from '1' then raise exception 'Fresh approval failed';end if;
 perform set_config('bito.fresh_lifecycle_platform_proof',proof::text,true);
end $review$;
reset role;
set local role portal_ci_fresh_notification_ingress;
do $notify_resolve$
begin
 if (bito_portal_private.sync_account_review_notifications('00000000-0000-4000-8000-000000000001',100)->>'resolved')::integer<1 then raise exception 'Approved account notification not resolved';end if;
end $notify_resolve$;
reset role;
do $notify_resolved_audit$
begin
 if exists(select 1 from public.notification_events where source_type='connect_account_review' and source_id=current_setting('bito.fresh_lifecycle_account') and resolved_at is null) or exists(select 1 from public.notification_deliveries) then raise exception 'Review event still active or sent';end if;
end $notify_resolved_audit$;
select 'PASS: fresh CRM account review notification deduplication, admin scope and resolution' as result;
-- Freshly approved account has not yet accepted the object NDA or buyer fee.
set local role portal_ci_fresh_ingress;
do $new_evidence$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-lifecycle-fixture'; mail text:='fresh@example.invalid'; p uuid:=current_setting('bito.fresh_test_publication')::uuid; doc jsonb; cmd jsonb; result jsonb; replay jsonb;
begin
 if not exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,mail,null,25) x where x.id=p and x.revision=6) or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is not null then raise exception 'New account NDA lock missing';end if;
 if exists(select 1 from bito_portal_private.runtime_v1_locked_page(issuer,sub,'wrong@example.invalid',null,25)) then raise exception 'Locked listing leaked to wrong identity';end if;
 doc:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',jsonb_build_object('actie','lezen','soort','object_nda','id',p,'revision',6));
 if doc->>'status' is distinct from 'akkoord_verplicht' then raise exception 'New NDA not required';end if;
 cmd:=jsonb_build_object('actie','bevestigen','soort','object_nda','id',p,'revision',6,'versie',doc->>'versie','hash',doc->>'hash','bevoegd',true,'akkoord',true);
 result:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',cmd);
 replay:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',cmd);
 if result->>'bewijs' is null or result->>'bewijs' is distinct from replay->>'bewijs' or bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p) is null then raise exception 'New restricted NDA proof or unlock failed';end if;
 perform set_config('bito.fresh_own_nda_proof',result->>'bewijs',true);
 perform set_config('bito.fresh_receipt_offer',bito_portal_private.runtime_v1_offer_detail(issuer,sub,mail,p)::text,true);
 doc:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',jsonb_build_object('actie','lezen','soort','buyer_fee','id',p,'revision',6));
 if doc->>'status' is distinct from 'akkoord_verplicht' or doc->>'percentageBp' is distinct from '150' then raise exception 'Independent fee gate failed';end if;
 cmd:=jsonb_build_object('actie','bevestigen','soort','buyer_fee','id',p,'revision',6,'versie',doc->>'versie','hash',doc->>'hash','bevoegd',true,'akkoord',true);
 result:=bito_portal_private.runtime_v1_terms(issuer,sub,mail,'object',cmd);
 if result->>'bewijs' is null then raise exception 'New restricted fee proof failed';end if;
 perform set_config('bito.fresh_own_fee_proof',result->>'bewijs',true);
end $new_evidence$;
reset role;
select set_config('bito.fresh_other_proof',(select e.id::text from bito_portal_private.terms_evidence e join bito_portal_private.accounts a on a.id=e.account_id where a.identity_subject='fresh-guard-fixture' order by e.id limit 1),true);
set local role portal_ci_fresh_receipt_ingress;
do $own_history$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-lifecycle-fixture'; mail text:='fresh@example.invalid'; p uuid:=current_setting('bito.fresh_own_fee_proof')::uuid; other uuid:=current_setting('bito.fresh_other_proof')::uuid; result jsonb;
begin
 result:=bito_portal_private.runtime_v1_own_receipts(issuer,sub,mail,null,null);
 if jsonb_array_length(result)<>3 or not exists(select 1 from jsonb_array_elements(result) x where x->>'soort'='platform_nda' and x->'registratie'->>'bewijs'=current_setting('bito.fresh_lifecycle_registration')) then raise exception 'Missing scoped onboarding receipt';end if;
 result:=bito_portal_private.runtime_v1_own_receipts(issuer,sub,mail,null,p);
 if jsonb_array_length(result)<>1 or result->0->>'bewijs' is distinct from p::text or result->0->>'soort' is distinct from 'buyer_fee' or encode(sha256(convert_to(result->0->>'tekst','UTF8')),'hex') is distinct from result->0->>'hash' then raise exception 'Own fee receipt mismatch';end if;
 if result->0->'propositie' is distinct from jsonb_build_object('publicatieId',current_setting('bito.fresh_test_publication')::uuid,'revision',6,'titel',current_setting('bito.fresh_receipt_offer')::jsonb->>'titel','regio',current_setting('bito.fresh_receipt_offer')::jsonb->>'regio') or result->0->>'percentageBp' is distinct from '150' then raise exception 'Fresh fee receipt context mismatch';end if;
 result:=bito_portal_private.runtime_v1_own_receipts(issuer,sub,mail,null,current_setting('bito.fresh_own_nda_proof')::uuid);
 if jsonb_array_length(result)<>1 or result->0->>'soort' is distinct from 'object_nda' or result->0 ? 'percentageBp' or result->0->'propositie' is distinct from jsonb_build_object('publicatieId',current_setting('bito.fresh_test_publication')::uuid,'revision',6,'titel',current_setting('bito.fresh_receipt_offer')::jsonb->>'titel','regio',current_setting('bito.fresh_receipt_offer')::jsonb->>'regio') then raise exception 'Fresh NDA receipt context mismatch';end if;
 if bito_portal_private.runtime_v1_own_receipts(issuer,sub,mail,null,other) is distinct from '[]'::jsonb then raise exception 'Other account proof exposed';end if;
 begin
  perform bito_portal_private.runtime_v1_own_receipts(issuer,sub,'wrong@example.invalid',null,null);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'account_not_available' then raise;end if;end;
 if has_function_privilege(current_user,'bito_portal_private.receipt_history_projection(uuid,uuid,uuid,uuid,uuid)','EXECUTE') or has_function_privilege(current_user,'bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)','EXECUTE') then raise exception 'Receipt ingress bypass';end if;
end $own_history$;
reset role;
set local role portal_ci_fresh_live_ingress;
do $live$
begin
 if not bito_portal_private.runtime_v1_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','fresh@example.invalid') or bito_portal_private.runtime_v1_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','wrong@example.invalid') then raise exception 'Live access facade mismatch';end if;
 if has_function_privilege(current_user,'bito_portal_private.runtime_live_access(text,text,text)','EXECUTE') or has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') then raise exception 'Live ingress bypass';end if;
end $live$;
reset role;
set local role portal_ci_fresh_account_ingress;
do $review_continued$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; a uuid:=current_setting('bito.fresh_lifecycle_account')::uuid; reg uuid:=current_setting('bito.fresh_lifecycle_registration')::uuid; rel uuid:='00000000-0000-4000-8000-000000000010'; contact uuid:=current_setting('bito.fresh_lifecycle_contact')::uuid; mail text:='fresh@example.invalid'; party jsonb:='{"naam":"Synthetic BV","registratienummer":"12345678","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","vertegenwoordiger":"Synthetic contact"}'; cmd jsonb; result jsonb; proof uuid:=current_setting('bito.fresh_lifecycle_platform_proof')::uuid;
begin
 result:=bito_portal_private.runtime_inbox_transition(actor,a,1,'opschorten');
 if result->>'status' is distinct from 'opgeschort' then raise exception 'Suspension failed';end if;
 begin
  perform bito_portal_private.runtime_inbox_transition(actor,a,1,'intrekken');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_reactivation_read(actor,a);
 if result->'bewijs'->>'akkoordbewijs' is distinct from proof::text then raise exception 'Reusable evidence missing';end if;
 cmd:=jsonb_build_object('accountId',a,'expectedRevision',2,'registratiebewijs',reg,'akkoordbewijs',proof,'relatieId',rel,'contactpersoonId',contact,'partij',party,'ongewijzigdGecontroleerd',true,'referentie','Synthetic reactivation');
 result:=bito_portal_private.runtime_reactivate_verified_source(actor,cmd,mail);
 if result->>'akkoordbewijs' is distinct from proof::text or result->>'revision' is distinct from '3' then raise exception 'Reactivation changed evidence';end if;
 result:=bito_portal_private.runtime_inbox_transition(actor,a,3,'intrekken');
 if result->>'status' is distinct from 'ingetrokken' then raise exception 'Revocation failed';end if;
 begin
  perform bito_portal_private.runtime_inbox_transition(actor,a,4,'herbeoordelen');
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_function_privilege(current_user,'bito_portal_private.beoordeel_account(uuid,uuid,integer,text,uuid,uuid,boolean)','EXECUTE') or has_function_privilege(current_user,'bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean)','EXECUTE') then raise exception 'Account ingress bypass';end if;
end $review_continued$;
reset role;
do $audit$
declare a uuid:=current_setting('bito.fresh_lifecycle_account')::uuid;
begin
 if (select count(*) from bito_portal_private.access_events where account_id=a)<>5 or (select count(*) from bito_portal_private.terms_evidence where account_id=a)<>3 or (select count(*) from bito_portal_private.onboarding_reactivations where account_id=a)<>1 then raise exception 'Lifecycle audit mismatch';end if;
 if bito_portal_private.runtime_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','fresh@example.invalid') then raise exception 'Revoked account retained access';end if;
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_account_executor','public.biedingen','INSERT') then raise exception 'Account role crossed commercial boundary';end if;
end $audit$;
-- Separate pending correction; old proof must remain historical.
set local role portal_ci_fresh_registration_ingress;
do $correct_initial$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-correction-fixture'; a uuid; doc jsonb; result jsonb;
begin
 a:=bito_portal_private.registreer_account(issuer,sub);
 doc:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 result:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',doc->>'versie','hash',doc->>'hash','accountRevision',0,'bevoegd',true,'akkoord',true,'partij',jsonb_build_object('naam','Synthetic wrong BV','registratienummer','12345678','adres','Synthetic street 1 1234 AB Synthetic city','land','Nederland','vertegenwoordiger','Synthetic contact')));
 perform set_config('bito.fresh_correction_account',a::text,true);
 perform set_config('bito.fresh_correction_proof',result->>'bewijs',true);
end $correct_initial$;
reset role;
set local role portal_ci_fresh_account_ingress;
do $correct_admin$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; a uuid:=current_setting('bito.fresh_correction_account')::uuid; proof uuid:=current_setting('bito.fresh_correction_proof')::uuid; result jsonb;
begin
 if bito_portal_private.runtime_onboarding_review_identity(actor,a,0)->>'subject' is distinct from 'fresh-correction-fixture' or bito_portal_private.runtime_onboarding_review_read(actor,a)->'bewijs'->>'id' is distinct from proof::text then raise exception 'Pending review lookup failed';end if;
 result:=bito_portal_private.runtime_request_onboarding_correction(actor,jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',proof,'reden','partijgegevens','referentie','Synthetic correction'));
 if result->>'revision' is distinct from '1' or result->>'vervangenBewijs' is distinct from proof::text then raise exception 'Correction failed';end if;
end $correct_admin$;
reset role;
set local role portal_ci_fresh_registration_ingress;
do $correct_repeat$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-correction-fixture'; doc jsonb; result jsonb; cmd jsonb;
begin
 doc:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 if doc->>'correctieReden' is distinct from 'partijgegevens' or doc->>'accountRevision' is distinct from '1' or doc->>'bewijs' is not null then raise exception 'Correction not visible';end if;
 cmd:=jsonb_build_object('actie','bevestigen','versie',doc->>'versie','hash',doc->>'hash','accountRevision',0,'bevoegd',true,'akkoord',true,'partij',jsonb_build_object('naam','Synthetic BV','registratienummer','12345678','adres','Synthetic street 1 1234 AB Synthetic city','land','Nederland','vertegenwoordiger','Synthetic contact'));
 begin
  perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 result:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_set(cmd,'{accountRevision}','1'));
 if result->>'bewijs' is null or result->>'bewijs'=current_setting('bito.fresh_correction_proof') then raise exception 'Corrected registration reused proof';end if;
end $correct_repeat$;
reset role;
set local role portal_ci_fresh_account_ingress;
do $contact_block$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; rel uuid:='00000000-0000-4000-8000-000000000010'; contact uuid:=current_setting('bito.fresh_lifecycle_contact')::uuid; result jsonb; rev integer;
begin
 result:=bito_portal_private.runtime_contact_control_read(actor,rel,contact);
 rev:=(result->>'revision')::integer;
 if result->>'geblokkeerd' is distinct from 'false' then raise exception 'Fixture contact not active';end if;
 result:=bito_portal_private.runtime_contact_control(actor,rel,contact,rev,true,'Synthetic contact block');
 if result->>'geblokkeerd' is distinct from 'true' or (result->>'opgeschort')::integer<1 then raise exception 'Contact block did not suspend active account';end if;
 result:=bito_portal_private.runtime_contact_control(actor,rel,contact,rev+1,false,'Synthetic contact unblock');
 if result->>'geblokkeerd' is distinct from 'false' then raise exception 'Contact unblock failed';end if;
end $contact_block$;
reset role;
do $final_audit$
begin
 if (select count(*) from bito_portal_private.onboarding_nda_evidence where account_id=current_setting('bito.fresh_correction_account')::uuid)<>2 then raise exception 'Correction lost historical proof';end if;
 if bito_portal_private.runtime_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid') then raise exception 'Unblock silently reactivated account';end if;
end $final_audit$;
-- Production-shaped status port returns no raw account identifier.
grant usage on schema public to portal_ci_fresh_registration_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_fresh_registration_executor;
grant select(id,relatie_id) on public.relatie_contactpersonen to portal_ci_fresh_registration_executor;
grant select on bito_portal_private.contact_access_events to portal_ci_fresh_registration_executor;
create policy fresh_registration_relation on public.relaties for select to portal_ci_fresh_registration_executor using(true);
create policy fresh_registration_contact on public.relatie_contactpersonen for select to portal_ci_fresh_registration_executor using(true);
create policy fresh_registration_contact_state on bito_portal_private.contact_access_events for select to portal_ci_fresh_registration_executor using(true);
grant execute on function bito_portal_private.contact_is_current(uuid,uuid),bito_portal_private.contact_is_blocked(uuid,uuid) to portal_ci_fresh_registration_executor;
grant create on schema bito_portal_private to portal_ci_fresh_registration_executor;
alter function bito_portal_private.runtime_account_status(text,text) owner to portal_ci_fresh_registration_executor;
alter function bito_portal_private.runtime_account_status(text,text) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_registration_executor;
grant execute on function bito_portal_private.runtime_account_status(text,text) to portal_ci_fresh_registration_ingress;
revoke execute on function bito_portal_private.registreer_account(text,text) from portal_ci_fresh_registration_ingress;
set local role portal_ci_fresh_registration_ingress;
do $status$
declare s record; issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
begin
 select * into strict s from bito_portal_private.runtime_account_status(issuer,'fresh-lifecycle-fixture');
 if s.status is distinct from 'ingetrokken' or s.toegang is distinct from false then raise exception 'Revoked account status failed';end if;
 select * into strict s from bito_portal_private.runtime_account_status(issuer,'fresh-correction-fixture');
 if s.status is distinct from 'in_beoordeling' or s.toegang is distinct from false then raise exception 'Pending account status failed';end if;
 if has_function_privilege(current_user,'bito_portal_private.registreer_account(text,text)','EXECUTE') then raise exception 'Raw account ID endpoint retained';end if;
end $status$;
reset role;
-- Revoked or suspended accounts must lose mail eligibility even after opt-in.
set local role portal_ci_fresh_mail_ingress;
do $mail_revoked$
begin
 if bito_portal_private.preview_offer_mail_key('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid','weekoverzicht',null) is not null then raise exception 'Suspended account eligible for mail';end if;
end $mail_revoked$;
reset role;
set local role portal_ci_fresh_receipt_ingress;
do $revoked_history$
begin
 begin
  perform bito_portal_private.runtime_v1_own_receipts('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','fresh@example.invalid',null,null);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'account_not_available' then raise;end if;end;
end $revoked_history$;
reset role;
set local role portal_ci_fresh_live_ingress;
do $revoked_live$
begin
 if bito_portal_private.runtime_v1_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','fresh@example.invalid') then raise exception 'Revoked account retained access facade';end if;
end $revoked_live$;
reset role;
set local role portal_ci_fresh_internal_history_ingress;
do $crm_history$
declare actor uuid:='00000000-0000-4000-8000-000000000001'; employee uuid:='00000000-0000-4000-8000-000000000002'; outsider uuid:='00000000-0000-4000-8000-000000000003'; rel uuid:='00000000-0000-4000-8000-000000000010'; obj uuid:='00000000-0000-4000-8000-000000000012'; proof uuid:=current_setting('bito.fresh_own_fee_proof')::uuid; result jsonb;
begin
 result:=bito_portal_private.runtime_relation_receipts(actor,rel,null,proof);
 if jsonb_array_length(result)<>1 or result->0->>'bewijs' is distinct from proof::text then raise exception 'Historical CRM receipt unavailable';end if;
 result:=bito_portal_private.runtime_agreement_history(employee,jsonb_build_object('actie','bewijs','objectId',obj,'relatieId',rel,'bewijs',proof));
 if result->'item'->>'bewijs' is distinct from proof::text or result->'item'->>'versieType' is distinct from 'voorwaarden' then raise exception 'Object proof mismatch';end if;
 begin
  perform bito_portal_private.runtime_relation_receipts(employee,rel,null,proof);
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_agreement_history(outsider,jsonb_build_object('actie','bewijs','objectId',obj,'relatieId',rel,'bewijs',proof));
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'internal_actor_required' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_agreement_history(actor,jsonb_build_object('actie','bewijs','objectId','00000000-0000-4000-8000-000000000013','relatieId',rel,'bewijs',proof));
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'object_scope_denied' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.terms_evidence','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)','EXECUTE') then raise exception 'Internal history ingress bypass';end if;
end $crm_history$;
reset role;
do $history_boundary$
begin
 if has_any_column_privilege('portal_ci_fresh_receipt_executor','bito_portal_private.terms_evidence','INSERT') or has_any_column_privilege('portal_ci_fresh_internal_history_executor','bito_portal_private.terms_evidence','UPDATE') or has_table_privilege('portal_ci_fresh_live_executor','bito_portal_private.terms_evidence','SELECT') then raise exception 'History/live role boundary failed';end if;
end $history_boundary$;
select 'PASS: fresh own receipt scope, verified live access, revocation and object/relation history' as result;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
select 'PASS: fresh separated registration and admin review, NDA replay, approval, suspension, reactivation and revocation' as result;
