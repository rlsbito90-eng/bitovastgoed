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
 foreach f in array array['bito_portal_private.runtime_inbox_rows(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text)'::regprocedure,'bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)'::regprocedure,'bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)'::regprocedure,'bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text)'::regprocedure,'bito_portal_private.runtime_reactivation_read(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer)'::regprocedure] loop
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
end $review$;
reset role;
do $audit$
declare a uuid:=current_setting('bito.fresh_lifecycle_account')::uuid;
begin
 if (select count(*) from bito_portal_private.access_events where account_id=a)<>5 or (select count(*) from bito_portal_private.terms_evidence where account_id=a)<>1 or (select count(*) from bito_portal_private.onboarding_reactivations where account_id=a)<>1 then raise exception 'Lifecycle audit mismatch';end if;
 if bito_portal_private.runtime_live_access('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-lifecycle-fixture','fresh@example.invalid') then raise exception 'Revoked account retained access';end if;
 if has_function_privilege('portal_ci_fresh_ingress','bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)','EXECUTE') or has_any_column_privilege('portal_ci_fresh_account_executor','public.biedingen','INSERT') then raise exception 'Account role crossed commercial boundary';end if;
end $audit$;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
select 'PASS: fresh separated registration and admin review, NDA replay, approval, suspension, reactivation and revocation' as result;
