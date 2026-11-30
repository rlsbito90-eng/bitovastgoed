\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-binding'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; rel constant uuid:='00000000-0000-4000-8000-000000000010';
 a uuid; w jsonb; cmd jsonb; review jsonb; accepted jsonb; result jsonb; proof uuid; original_at timestamptz; baseline integer; party jsonb:='{"naam":"synthetic","adres":"Synthetic address 1","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}';
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 select count(*) into baseline from bito_portal_private.terms_evidence;
 if bito_portal_private.runtime_onboarding_review_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Unexpected evidence';end if;
 begin perform bito_portal_private.runtime_beoordeel(admin,a,0,'goedkeuren',rel,rel,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_binding_required' then raise;end if;end;
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 cmd:=jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true);
 accepted:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
 original_at:=(accepted->>'datum')::timestamptz;
 review:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',accepted->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic registry and authority check');
 if bito_portal_private.runtime_onboarding_review_read(admin,a)->'bewijs'->>'actueel' is distinct from 'true' then raise exception 'Review state incorrect';end if;
 if bito_portal_private.runtime_onboarding_review_identity(admin,a,0)->>'subject' is distinct from sub then raise exception 'Identity resolution incorrect';end if;
 begin perform bito_portal_private.runtime_approve_onboarding(employee,review,true);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review,false);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'applicant_identity_not_verified' then raise;end if;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review||'{"expectedRevision":1}'::jsonb,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review||jsonb_build_object('partij',party||'{"adres":"different"}'::jsonb),true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review||'{"bevoegdheidGecontroleerd":false}'::jsonb,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'invalid_review' then raise;end if;end;
 update public.relatie_contactpersonen set portal_ci_actief=false where id=rel;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_conflict' then raise;end if;end;
 update public.relatie_contactpersonen set portal_ci_actief=true where id=rel;
 if (select count(*) from bito_portal_private.terms_evidence)<>baseline or (select status from bito_portal_private.accounts where id=a)<>'in_beoordeling' then raise exception 'Failed approval changed state';end if;
 result:=bito_portal_private.runtime_approve_onboarding(admin,review,true);proof:=(result->>'akkoordbewijs')::uuid;
 if proof is null or result->>'status' is distinct from 'goedgekeurd' or (result->>'akkoordOp')::timestamptz is distinct from original_at then raise exception 'Approval receipt incorrect';end if;
 if not exists(select 1 from bito_portal_private.onboarding_nda_bindings where registration_id=(accepted->>'bewijs')::uuid and evidence_id=proof and verified_party=party and reviewed_by=admin) then raise exception 'Binding absent';end if;
 if bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'bewijs' is distinct from proof::text then raise exception 'Duplicate consent required';end if;
 if not exists(select 1 from bito_portal_private.access_events where account_id=a and event_type='goedgekeurd' and account_revision=1 and actor_user_id=admin) then raise exception 'Audit absent';end if;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,review,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 if not bito_portal_private.runtime_beoordeel(admin,a,1,'opschorten',null,null,false) then raise exception 'Suspension blocked';end if;
 if (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) then raise exception 'Suspension failed';end if;
 if has_function_privilege('portal_ci_review','bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean)','EXECUTE') or has_function_privilege('authenticated','bito_portal_private.runtime_approve_onboarding(uuid,jsonb,boolean)','EXECUTE') or has_table_privilege('portal_ci_onboarding_review_worker','bito_portal_private.onboarding_nda_bindings','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Approval boundary exposed';end if;
end $test$;
rollback;
select 'PASS: atomic onboarding approval, original acceptance timestamp, exact party and no legacy bypass' as result;
