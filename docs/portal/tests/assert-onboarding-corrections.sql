\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-correction'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; rel constant uuid:='00000000-0000-4000-8000-000000000010';
 a uuid; w jsonb; cmd jsonb; old_proof jsonb; corrected jsonb; req jsonb; approval jsonb; party jsonb:='{"naam":"synthetic","adres":"Wrong address","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}';
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 cmd:=jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true);
 old_proof:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
 req:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',old_proof->>'bewijs','reden','partijgegevens','referentie','Synthetic manual check');
 begin perform bito_portal_private.runtime_request_onboarding_correction(employee,req);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_request_onboarding_correction(admin,req||'{"expectedRevision":1}'::jsonb);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_request_onboarding_correction(admin,req||'{"referentie":""}'::jsonb);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_review' then raise;end if;end;
 w:=bito_portal_private.runtime_request_onboarding_correction(admin,req);
 if w->>'revision' is distinct from '1' or w->>'status' is distinct from 'in_beoordeling' or w->>'vervangenBewijs' is distinct from old_proof->>'bewijs' then raise exception 'Correction receipt invalid';end if;
 if not exists(select 1 from bito_portal_private.onboarding_corrections where registration_id=(old_proof->>'bewijs')::uuid and requested_by=admin and new_revision=1) or not exists(select 1 from bito_portal_private.access_events where account_id=a and event_type='registratie_correctie' and account_revision=1 and previous_status='in_beoordeling' and new_status='in_beoordeling') then raise exception 'Audit missing';end if;
 begin perform bito_portal_private.runtime_request_onboarding_correction(admin,req);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'terms_revision_conflict' then raise;end if;end;
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 if w->>'correctieReden' is distinct from 'partijgegevens' or w ? 'referentie' or w->>'status' is distinct from 'akkoord_verplicht' or (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) then raise exception 'Correction granted access';end if;
 party:=party||'{"adres":"Correct address"}'::jsonb;
 corrected:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||jsonb_build_object('accountRevision',1,'partij',party));
 if corrected->>'bewijs' is not distinct from old_proof->>'bewijs' or not exists(select 1 from bito_portal_private.onboarding_nda_evidence e where e.id=(old_proof->>'bewijs')::uuid and e.party->>'adres'='Wrong address' and e.account_revision=0) then raise exception 'Original registration overwritten';end if;
 approval:=jsonb_build_object('accountId',a,'expectedRevision',1,'bewijs',old_proof->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic corrected registry check');
 begin perform bito_portal_private.runtime_approve_onboarding(admin,approval,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 w:=bito_portal_private.runtime_approve_onboarding(admin,approval||jsonb_build_object('bewijs',corrected->>'bewijs'),true);
 if w->>'status' is distinct from 'goedgekeurd' or w->>'registratiebewijs' is distinct from corrected->>'bewijs' then raise exception 'Corrected approval failed';end if;
 begin perform bito_portal_private.runtime_request_onboarding_correction(admin,req||jsonb_build_object('expectedRevision',2,'bewijs',corrected->>'bewijs'));raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 if has_function_privilege('authenticated','bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb)','EXECUTE') or has_table_privilege('portal_ci_onboarding_review_worker','bito_portal_private.onboarding_corrections','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('portal_ci_onboarding_review_executor','bito_portal_private.onboarding_corrections','UPDATE,DELETE') then raise exception 'Correction boundary exposed';end if;
end $test$;
rollback;
select 'PASS: audited registration correction, immutable original consent, stale approval denied and new consent bound' as result;
