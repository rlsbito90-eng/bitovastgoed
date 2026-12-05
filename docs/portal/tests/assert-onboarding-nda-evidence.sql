\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';sub constant text:='synthetic-onboarding';
 a uuid; w jsonb; cmd jsonb; proof uuid; baseline integer; party jsonb:='{"naam":"Synthetic Company","adres":"Synthetic address 1","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"Synthetic Representative"}';
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 select count(*) into baseline from bito_portal_private.terms_evidence;
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 if w->>'status' is distinct from 'akkoord_verplicht' or w->'toegang' is distinct from 'false'::jsonb or w->>'nummer' is distinct from '1' then raise exception 'Pending onboarding incorrect';end if;
 cmd:=jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true);
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('hash',repeat('0',64)));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('accountRevision',1));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('bevoegd',false));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_command' then raise;end if;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('partij',party-'adres'));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_command' then raise;end if;end;
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);proof:=(w->>'bewijs')::uuid;
 if proof is null or w->>'status' is distinct from 'registratieakkoord' or w->'partij' is distinct from party or w->'toegang' is distinct from 'false'::jsonb or bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd) is distinct from w then raise exception 'Invalid receipt';end if;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('partij',party||'{"naam":"Different party"}'::jsonb));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 if (select count(*) from bito_portal_private.terms_evidence)<>baseline or (select status from bito_portal_private.accounts where id=a)<>'in_beoordeling' or exists(select 1 from bito_portal_private.runtime_offers(issuer,sub,null,null,25)) then raise exception 'Registration granted access';end if;
 if (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) then raise exception 'Account status granted access';end if;
 begin perform bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,'http-approved','{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,'http-revoked','{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_onboarding_nda('https://wrong.example.invalid',sub,'{"actie":"lezen"}');raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 if has_function_privilege('authenticated','bito_portal_private.runtime_onboarding_nda(text,text,jsonb)','EXECUTE') or has_table_privilege('portal_ci_terms_worker','bito_portal_private.onboarding_nda_evidence','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('portal_ci_onboarding_executor','bito_portal_private.onboarding_nda_evidence','UPDATE,DELETE') then raise exception 'Onboarding role boundary';end if;
end $test$;
rollback;
select 'PASS: preapproval NDA exact official version, immutable declared party, idempotency and no offer access' as result;
