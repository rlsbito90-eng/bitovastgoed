\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-verified-source-http'; email constant text:='legal-source@example.invalid';
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 a uuid; ar integer; r jsonb; cmd jsonb;
begin
 select id,revision into strict a,ar from bito_portal_private.accounts where identity_issuer=issuer and identity_subject=sub;
 r:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,'{"actie":"lezen"}');
 if r is distinct from jsonb_build_object('accountRevision',ar,'version',0,'nieuwAanbod',false,'weekoverzicht',false) then raise exception 'Preferences must default off';end if;
 cmd:=jsonb_build_object('actie','opslaan','accountRevision',ar,'version',0,'nieuwAanbod',true,'weekoverzicht',false);
 r:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd);
 if r->>'version'<>'1' or r->'nieuwAanbod' is distinct from 'true'::jsonb or r->'weekoverzicht' is distinct from 'false'::jsonb then raise exception 'Incorrect opt-in';end if;
 if bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,'{"actie":"lezen"}') is distinct from r then raise exception 'Preference not persisted';end if;
 begin perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'preferences_revision_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,'wrong@example.invalid','{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd||jsonb_build_object('accountId',a));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_preferences' then raise;end if;end;
 r:=bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,cmd||'{"version":1,"nieuwAanbod":false,"weekoverzicht":true}'::jsonb);
 if r->'nieuwAanbod' is distinct from 'false'::jsonb or r->'weekoverzicht' is distinct from 'true'::jsonb then raise exception 'Independent preferences not saved';end if;
 perform bito_portal_private.runtime_inbox_transition(admin,a,ar,'opschorten');
 begin perform bito_portal_private.runtime_offer_email_preferences(issuer,sub,email,'{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 if (select count(*) from bito_portal_private.offer_email_preferences where account_id=a)<>2 then raise exception 'Preference history changed';end if;
 if has_table_privilege('portal_ci_preferences_worker','bito_portal_private.offer_email_preferences','SELECT,INSERT,UPDATE,DELETE') or has_function_privilege('authenticated','bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb)','EXECUTE') then raise exception 'Preference boundary exposed';end if;
end $test$;
rollback;
select 'PASS: default off, scoped opt-in/out, revision conflicts, suspension and retained history' as result;
