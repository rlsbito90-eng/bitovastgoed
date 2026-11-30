\set ON_ERROR_STOP on
begin;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1'; sub constant text:='synthetic-replacement'; admin constant uuid:='00000000-0000-4000-8000-000000000001'; employee constant uuid:='00000000-0000-4000-8000-000000000002'; rel constant uuid:='00000000-0000-4000-8000-000000000010';
 a uuid; w jsonb; reg jsonb; newreg jsonb; approval jsonb; cmd jsonb; req jsonb; e uuid; replacement uuid; vers uuid; party jsonb:='{"naam":"synthetic","adres":"Synthetic address","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"synthetic"}';
begin
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 vers:=(w->>'versie')::uuid;
 cmd:=jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true);
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd);
 req:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic manual check');
 approval:=bito_portal_private.runtime_approve_onboarding(admin,req,true);
 e:=(approval->>'akkoordbewijs')::uuid;
 if not bito_portal_private.runtime_beoordeel(admin,a,1,'opschorten',null,null,false) then raise exception 'Initial suspension failed';end if;
 if not bito_portal_private.runtime_beoordeel(admin,a,2,'herbeoordelen',null,null,false) then raise exception 'Reopening failed';end if;
 -- Existing invalid evidence is retained as historical proof.
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(e,admin,'Synthetic earlier withdrawal');
 if (select toegang from bito_portal_private.runtime_account_status(issuer,sub)) then raise exception 'Pending account has access';end if;
 newreg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,cmd||'{"accountRevision":3}'::jsonb);
 if newreg->>'bewijs' is not distinct from reg->>'bewijs' then raise exception 'New consent absent';end if;
 w:=bito_portal_private.runtime_onboarding_review_read(admin,a);
 if w->'vervanging'->>'akkoordbewijs' is distinct from e::text or w->'vervanging'->>'zelfdePartij' is distinct from 'true' or w->'vervanging'->>'bewijsrevisie' is distinct from '1' then raise exception 'Replacement workspace wrong';end if;
 req:=req||jsonb_build_object('expectedRevision',3,'bewijs',newreg->>'bewijs');
 begin perform bito_portal_private.runtime_approve_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'evidence_review_required' then raise;end if;end;
 req:=req||jsonb_build_object('vervangAkkoordbewijs',e);
 begin perform bito_portal_private.runtime_approve_onboarding(employee,req,true);raise exception 'unexpected_success';exception when insufficient_privilege then null;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,req,false);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'applicant_identity_not_verified' then raise;end if;end;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,req||jsonb_build_object('vervangAkkoordbewijs',gen_random_uuid()),true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'evidence_review_required' then raise;end if;end;
 begin
  -- Same legal scope, changed declaration: require separate object/fee review.
  update bito_portal_private.onboarding_nda_evidence set party=onboarding_nda_evidence.party||'{"adres":"Changed address"}'::jsonb where id=(newreg->>'bewijs')::uuid;
  begin perform bito_portal_private.runtime_approve_onboarding(admin,req||jsonb_build_object('partij',party||'{"adres":"Changed address"}'::jsonb),true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_party_change_review_required' then raise;end if;end;
  raise exception 'rollback_changed_party';
 exception when raise_exception then if sqlerrm<>'rollback_changed_party' then raise;end if;end;
 approval:=bito_portal_private.runtime_approve_onboarding(admin,req,true);
 replacement:=(approval->>'akkoordbewijs')::uuid;
 if replacement is null or replacement=e or approval->>'akkoordOp' is distinct from newreg->>'datum' then raise exception 'Replacement receipt wrong';end if;
 if not exists(select 1 from bito_portal_private.terms_evidence where id=replacement and version_id=vers and evidence_revision=2 and replaces_evidence_id=e)
 or not exists(select 1 from bito_portal_private.terms_evidence where id=e and version_id=vers and evidence_revision=1 and replaces_evidence_id is null)
 or not exists(select 1 from bito_portal_private.onboarding_evidence_replacements where old_evidence_id=e and new_evidence_id=replacement and reviewed_by=admin and registration_id=(newreg->>'bewijs')::uuid)
 or not exists(select 1 from bito_portal_private.terms_evidence_withdrawals where evidence_id=e and reason='Synthetic earlier withdrawal')
 then raise exception 'Historical proof/audit not preserved';end if;
 if bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'bewijs' is distinct from replacement::text or bito_portal_private.current_object_terms(vers,a,rel,rel) is distinct from replacement then raise exception 'Current evidence wrong';end if;
 if jsonb_array_length(bito_portal_private.runtime_own_receipts(issuer,sub,null,null))<>2 or bito_portal_private.runtime_own_receipts(issuer,sub,null,e)->0->>'vervangenDoor' is distinct from replacement::text or bito_portal_private.runtime_own_receipts(issuer,sub,null,replacement)->0->>'vervangt' is distinct from e::text then raise exception 'Historical receipts missing';end if;
 begin perform bito_portal_private.runtime_approve_onboarding(admin,req,true);raise exception 'unexpected_success';exception when raise_exception then if sqlerrm<>'onboarding_review_conflict' then raise;end if;end;
 insert into bito_portal_private.terms_evidence_withdrawals(evidence_id,withdrawn_by,reason) values(replacement,admin,'Synthetic latest withdrawal');
 if bito_portal_private.runtime_platform_nda(issuer,sub,'{"actie":"lezen"}')->>'status' is distinct from 'akkoord_verplicht' or bito_portal_private.current_object_terms(vers,a,rel,rel) is not null then raise exception 'Fallback to historic evidence';end if;
 if not bito_portal_private.runtime_beoordeel(admin,a,4,'opschorten',null,null,false) then raise exception 'Suspension failed';end if;
 if (select status from bito_portal_private.accounts where id=a) is distinct from 'opgeschort' or (select revision from bito_portal_private.accounts where id=a) is distinct from 5 then raise exception 'Suspension not persisted';end if;
 if bito_portal_private.runtime_reactivation_read(admin,a)->'bewijs' is distinct from 'null'::jsonb then raise exception 'Historical reactivation allowed';end if;
 if has_table_privilege('portal_ci_onboarding_review_worker','bito_portal_private.onboarding_evidence_replacements','SELECT,INSERT,UPDATE,DELETE') or has_column_privilege('portal_ci_terms_executor','bito_portal_private.terms_evidence','evidence_revision','INSERT') then raise exception 'Replacement boundary exposed';end if;
end $test$;
rollback;
select 'PASS: explicit personal proof replacement, same NDA version, immutable history and no fallback' as result;
