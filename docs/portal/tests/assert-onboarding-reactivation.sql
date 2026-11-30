\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-reactivation'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; rel constant uuid:='00000000-0000-4000-8000-000000000010';
 a uuid; w jsonb; reg jsonb; approval jsonb; req jsonb; result jsonb; e uuid; baseline integer; party jsonb:='{"naam":"synthetic","adres":"Synthetic address","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}';
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true));
 approval:=bito_portal_private.runtime_approve_onboarding(admin,jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic manual check'),true);
 e:=(approval->>'akkoordbewijs')::uuid;
 select count(*) into baseline from bito_portal_private.terms_evidence where account_id=a;
 if not bito_portal_private.runtime_beoordeel(admin,a,1,'opschorten',null,null,false) or (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) then raise exception 'Suspension failed';end if;
 w:=bito_portal_private.runtime_reactivation_read(admin,a);
 if w->'bewijs'->>'akkoordbewijs' is distinct from e::text or w->>'revision' is distinct from '2' then raise exception 'Reusable evidence missing';end if;
 req:=jsonb_build_object('accountId',a,'expectedRevision',2,'registratiebewijs',reg->>'bewijs','akkoordbewijs',e,'relatieId',rel,'contactpersoonId',rel,'partij',party,'ongewijzigdGecontroleerd',true,'referentie','Synthetic renewed review');
 begin perform bito_portal_private.runtime_reactivate_onboarding(employee,req,true);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req,false);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'applicant_identity_not_verified' then raise;end if;end;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req||'{"expectedRevision":1}'::jsonb,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req||jsonb_build_object('partij',party||'{"adres":"Changed"}'::jsonb),true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relatie_contactpersonen set portal_ci_actief=false where id=rel;
 if bito_portal_private.runtime_reactivation_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Inactive contact eligible';end if;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_reactivation_unavailable' then raise;end if;end;
 update public.relatie_contactpersonen set portal_ci_actief=true where id=rel;
 -- Withdrawal checks are tested in a rolled-back subtransaction.
 begin
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(e,admin,'Synthetic withdrawal');
 if bito_portal_private.runtime_reactivation_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Withdrawn evidence eligible';end if;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_reactivation_unavailable' then raise;end if;end;
 raise exception 'rollback_withdrawal';
 exception when raise_exception then if sqlerrm<>'rollback_withdrawal' then raise;end if;end;
 begin
 insert into bito_portal_private.terms_version_withdrawals(version_id,withdrawn_by,reason) values((reg->>'versie')::uuid,admin,'Synthetic version withdrawal');
 if bito_portal_private.runtime_reactivation_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Withdrawn version eligible';end if;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_reactivation_unavailable' then raise;end if;end;
 raise exception 'rollback_version_withdrawal';
 exception when raise_exception then if sqlerrm<>'rollback_version_withdrawal' then raise;end if;end;
 begin
 update bito_portal_private.settings set enabled=false where singleton;
 if bito_portal_private.runtime_reactivation_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Disabled portal eligible';end if;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 raise exception 'rollback_disable';
 exception when raise_exception then if sqlerrm<>'rollback_disable' then raise;end if;end;
 if bito_portal_private.runtime_beoordeel(admin,a,2,'goedkeuren',rel,rel,true) then raise exception 'Legacy approval bypass';end if;
 result:=bito_portal_private.runtime_reactivate_onboarding(admin,req,true);
 if result->>'akkoordbewijs' is distinct from e::text or result->>'akkoordOp' is distinct from reg->>'datum' or result->>'revision' is distinct from '3' then raise exception 'Reactivation receipt incorrect';end if;
 if not (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) or bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'bewijs' is distinct from e::text or (select count(*) from bito_portal_private.terms_evidence where account_id=a)<>baseline then raise exception 'Access or original proof mismatch';end if;
 if not exists(select 1 from bito_portal_private.access_events where account_id=a and event_type='heractiveerd' and account_revision=3) or not exists(select 1 from bito_portal_private.onboarding_reactivations where account_id=a and old_revision=2 and new_revision=3 and evidence_id=e) then raise exception 'Audit missing';end if;
 if not bito_portal_private.runtime_beoordeel(admin,a,3,'opschorten',null,null,false) then raise exception 'Second suspension failed';end if;
 if bito_portal_private.runtime_reactivate_onboarding(admin,req||'{"expectedRevision":4}'::jsonb,true)->>'revision' is distinct from '5' then raise exception 'Second reactivation failed';end if;
 if not bito_portal_private.runtime_beoordeel(admin,a,5,'intrekken',null,null,false) then raise exception 'Revocation failed';end if;
 begin perform bito_portal_private.runtime_reactivate_onboarding(admin,req||'{"expectedRevision":6}'::jsonb,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 if has_function_privilege('authenticated','bito_portal_private.runtime_reactivate_onboarding(uuid,jsonb,boolean)','EXECUTE') or has_table_privilege('portal_ci_onboarding_review_worker','bito_portal_private.onboarding_reactivations','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Reactivation exposed';end if;
end $test$;
rollback;
select 'PASS: suspended account reactivation retains exact current evidence, renewed audit and revoked account denial' as result;
