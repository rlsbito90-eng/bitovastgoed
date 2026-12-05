-- Disposable only; opt-in preview is not a mail sender.
create role portal_ci_fresh_budget_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_budget_ingress nologin noinherit nobypassrls;
create role portal_ci_fresh_preferences_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_mail_executor nologin noinherit nobypassrls;
create role portal_ci_fresh_mail_ingress nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_fresh_budget_executor,portal_ci_fresh_budget_ingress,portal_ci_fresh_preferences_executor,portal_ci_fresh_mail_executor,portal_ci_fresh_mail_ingress;
grant usage on schema public to portal_ci_fresh_preferences_executor;
grant select,insert,delete on bito_portal_private.request_budgets to portal_ci_fresh_budget_executor;
grant update(used) on bito_portal_private.request_budgets to portal_ci_fresh_budget_executor;
create policy fresh_budget_rows on bito_portal_private.request_budgets for all to portal_ci_fresh_budget_executor using(true) with check(true);
grant select(id,revision,identity_issuer,identity_subject,status,relatie_id,contactpersoon_id) on bito_portal_private.accounts to portal_ci_fresh_preferences_executor;
grant select on bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings,bito_portal_private.contact_access_events,bito_portal_private.offer_email_preferences to portal_ci_fresh_preferences_executor;
grant insert(account_id,account_revision,version,new_offer,weekly_digest) on bito_portal_private.offer_email_preferences to portal_ci_fresh_preferences_executor;
grant select(id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,soft_deleted_at) on public.relaties to portal_ci_fresh_preferences_executor;
grant select(id,relatie_id,naam,email) on public.relatie_contactpersonen to portal_ci_fresh_preferences_executor;
do $policies$
declare t text;
begin
 foreach t in array array['accounts','settings','onboarding_nda_bindings','contact_access_events','offer_email_preferences'] loop
  execute format('create policy fresh_preferences_read on bito_portal_private.%I for select to portal_ci_fresh_preferences_executor using(true)',t);
 end loop;
 foreach t in array array['relaties','relatie_contactpersonen'] loop
  execute format('create policy fresh_preferences_source on public.%I for select to portal_ci_fresh_preferences_executor using(true)',t);
 end loop;
end $policies$;
create policy fresh_preferences_insert on bito_portal_private.offer_email_preferences for insert to portal_ci_fresh_preferences_executor with check(true);
grant execute on function bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.contact_is_current(uuid,uuid),bito_portal_private.contact_is_blocked(uuid,uuid),bito_portal_private.normalize_legal_source(text) to portal_ci_fresh_preferences_executor;
grant select(id,identity_issuer,identity_subject,status) on bito_portal_private.accounts to portal_ci_fresh_mail_executor;
create policy fresh_mail_account on bito_portal_private.accounts for select to portal_ci_fresh_mail_executor using(true);
grant execute on function bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid),bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer) to portal_ci_fresh_mail_executor;
grant create on schema bito_portal_private to portal_ci_fresh_budget_executor,portal_ci_fresh_preferences_executor,portal_ci_fresh_mail_executor;
alter function bito_portal_private.consume_request_budget(text,text) owner to portal_ci_fresh_budget_executor;
alter function bito_portal_private.consume_request_budget(text,text) security definer;
grant execute on function bito_portal_private.consume_request_budget(text,text) to portal_ci_fresh_budget_ingress;
alter function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) owner to portal_ci_fresh_preferences_executor;
alter function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) security definer;
grant execute on function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) to portal_ci_fresh_ingress,portal_ci_fresh_mail_executor;
alter function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) owner to portal_ci_fresh_mail_executor;
alter function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) security definer;
grant execute on function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) to portal_ci_fresh_mail_ingress;
revoke create on schema bito_portal_private from portal_ci_fresh_budget_executor,portal_ci_fresh_preferences_executor,portal_ci_fresh_mail_executor;
set local role portal_ci_fresh_budget_ingress;
do $rate$
begin
 if bito_portal_private.consume_request_budget('portal','raw-client') then raise exception 'Raw client key accepted';end if;
 for i in 1..90 loop
  if not bito_portal_private.consume_request_budget('portal',repeat('a',64)) then raise exception 'Premature client rate limit';end if;
 end loop;
 for i in 1..400 loop
  if bito_portal_private.consume_request_budget('portal',repeat('a',64)) then raise exception 'Client budget exceeded';end if;
 end loop;
 -- Rejected attempts above must leave all 210 remaining shared slots available.
 for i in 1..210 loop
  if not bito_portal_private.consume_request_budget('portal',encode(sha256(convert_to(i::text,'UTF8')),'hex')) then raise exception 'Premature aggregate limit';end if;
 end loop;
 if bito_portal_private.consume_request_budget('portal',repeat('b',64)) then raise exception 'Aggregate budget exceeded';end if;
 if has_table_privilege(current_user,'bito_portal_private.request_budgets','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_v1_action(text,text,text,jsonb)','EXECUTE') then raise exception 'Budget ingress bypass';end if;
end $rate$;
reset role;
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
set local role portal_ci_fresh_mail_ingress;
do $default_off$
begin
 if bito_portal_private.preview_offer_mail_key('https://abcdefghijklmnopqrst.supabase.co/auth/v1','fresh-guard-fixture','fresh@example.invalid','nieuw_aanbod',current_setting('bito.fresh_test_publication')::uuid) is not null then raise exception 'Unsubscribed account eligible';end if;
end $default_off$;
reset role;
set local role portal_ci_fresh_ingress;
do $prefs$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-guard-fixture'; mail text:='fresh@example.invalid'; p jsonb; cmd jsonb;
begin
 p:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,mail,'{"actie":"lezen"}');
 if p->>'version' is distinct from '0' or p->>'nieuwAanbod' is distinct from 'false' or p->>'weekoverzicht' is distinct from 'false' then raise exception 'Preferences not opt-in';end if;
 cmd:=jsonb_build_object('actie','opslaan','accountRevision',p->'accountRevision','version',0,'nieuwAanbod',true,'weekoverzicht',true);
 p:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,mail,cmd);
 if p->>'version' is distinct from '1' then raise exception 'Preference save failed';end if;
 begin
  perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,mail,cmd);
  raise exception 'unexpected_success';
 exception when raise_exception then if sqlerrm<>'preferences_revision_conflict' then raise;end if;end;
 begin
  perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,'wrong@example.invalid','{"actie":"lezen"}');
  raise exception 'unexpected_success';
 exception when insufficient_privilege then if sqlerrm<>'preferences_not_available' then raise;end if;end;
 if has_table_privilege(current_user,'bito_portal_private.offer_email_preferences','SELECT') or has_function_privilege(current_user,'bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid)','EXECUTE') then raise exception 'Preference ingress bypass';end if;
end $prefs$;
reset role;
set local role portal_ci_fresh_mail_ingress;
do $mail$
declare issuer text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub text:='fresh-guard-fixture'; mail text:='fresh@example.invalid'; p uuid:=current_setting('bito.fresh_test_publication')::uuid; k text;
begin
 k:=bito_portal_private.preview_offer_mail_key(issuer,sub,mail,'nieuw_aanbod',p);
 if k is null or k is distinct from bito_portal_private.preview_offer_mail_key(issuer,sub,mail,'nieuw_aanbod',p) or bito_portal_private.preview_offer_mail_key(issuer,sub,mail,'weekoverzicht',null) is null then raise exception 'Eligible mail preview missing';end if;
 if bito_portal_private.preview_offer_mail_key(issuer,sub,'wrong@example.invalid','nieuw_aanbod',p) is not null or bito_portal_private.preview_offer_mail_key(issuer,sub,mail,'nieuw_aanbod',gen_random_uuid()) is not null then raise exception 'Mail preview leaked inaccessible offer';end if;
 if has_table_privilege(current_user,'bito_portal_private.accounts','SELECT') or has_function_privilege(current_user,'bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb)','EXECUTE') then raise exception 'Mail ingress bypass';end if;
end $mail$;
reset role;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
select 'PASS: fresh request budget caps, opt-in preference revision and restricted mail preview' as result;
