\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
do $test$
declare issuer constant text:='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 sub constant text:='synthetic-cutover-real-names';
 existing_sub constant text:='synthetic-verified-source-http';
 email constant text:='legal-source@example.invalid';
 admin constant uuid:='00000000-0000-4000-8000-000000000001';
 rel constant uuid:='00000000-0000-4000-8000-000000000010';
 party jsonb:='{"naam":"Rehearsal BV","adres":"Synthetic street 1 1234 AB Synthetic city","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"Rehearsal Representative"}';
 a uuid; proof uuid; reg jsonb; w jsonb; cmd jsonb; req jsonb;
begin
 -- A historical approval cannot silently follow changed real legal data.
 if not bito_portal_private.runtime_live_access(issuer,existing_sub,email) then raise exception 'Cutover baseline denied';end if;
 update public.relaties set bedrijfsnaam='Rehearsal BV',label='Old fixture label' where id=rel;
 update public.relatie_contactpersonen set naam='Rehearsal Representative',label='Old fixture person',portal_ci_actief=false where id=rel;
 if bito_portal_private.runtime_live_access(issuer,existing_sub,email) then raise exception 'Changed legal scope retained live access';end if;
 a:=bito_portal_private.runtime_registreer(issuer,sub);
 if not exists(select 1 from jsonb_array_elements(bito_portal_private.runtime_inbox_contacts(admin,a,0,email)) x where x->>'relatieId'=rel::text and x->>'contactpersoonId'=rel::text and x->>'label'='Rehearsal BV — Rehearsal Representative') then raise exception 'Actual contact names not selectable';end if;
 w:=bito_portal_private.runtime_onboarding_nda(issuer,sub,'{"actie":"lezen"}');
 reg:=bito_portal_private.runtime_onboarding_nda(issuer,sub,jsonb_build_object('actie','bevestigen','versie',w->>'versie','hash',w->>'hash','accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true));
 cmd:=jsonb_build_object('accountId',a,'expectedRevision',0,'bewijs',reg->>'bewijs','relatieId',rel,'contactpersoonId',rel,'partij',party,'bevoegdheidGecontroleerd',true,'partijGecontroleerd',true,'referentie','Synthetic cutover review');
 w:=bito_portal_private.runtime_approve_verified_source(admin,cmd,email);
 proof:=(w->>'akkoordbewijs')::uuid;
 if proof is null or not bito_portal_private.runtime_live_access(issuer,sub,email) or not exists(select 1 from bito_portal_private.runtime_account_status(issuer,sub) x where x.status='goedgekeurd' and x.toegang) then raise exception 'Approval still depends on artificial CRM fields';end if;
 if not exists(select 1 from bito_portal_private.terms_evidence where id=proof and party_snapshot='Rehearsal BV' and contact_snapshot='Rehearsal Representative') then raise exception 'Evidence snapshot did not capture actual names';end if;
 perform bito_portal_private.runtime_inbox_transition(admin,a,1,'opschorten');
 req:=jsonb_build_object('accountId',a,'expectedRevision',2,'registratiebewijs',reg->>'bewijs','akkoordbewijs',proof,'relatieId',rel,'contactpersoonId',rel,'partij',party,'ongewijzigdGecontroleerd',true,'referentie','Synthetic reactivation review');
 w:=bito_portal_private.runtime_reactivate_verified_source(admin,req,email);
 if w->>'akkoordbewijs' is distinct from proof::text or not bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Reactivation still depends on artificial CRM fields';end if;
 -- Blocking remains authoritative, even though the CRM has no active flag.
 perform bito_portal_private.runtime_contact_control(admin,rel,rel,0,true,'Synthetic cutover block');
 if bito_portal_private.runtime_live_access(issuer,sub,email) or exists(select 1 from bito_portal_private.runtime_account_status(issuer,sub) x where x.toegang) then raise exception 'Contact block did not deny account access';end if;
 perform bito_portal_private.runtime_contact_control(admin,rel,rel,1,false,'Synthetic cutover unblock');
 if bito_portal_private.runtime_live_access(issuer,sub,email) then raise exception 'Unblock silently restored account';end if;
 if has_column_privilege('portal_ci_live_access_executor','public.relatie_contactpersonen','portal_ci_actief','SELECT') or has_column_privilege('portal_ci_onboarding_review_executor','public.relaties','label','SELECT') or has_column_privilege('portal_ci_receipt_executor','public.relatie_contactpersonen','label','SELECT') then raise exception 'Artificial column read grant remains';end if;
end $test$;
rollback;
select 'PASS: actual CRM names, verified approval and reactivation, immutable proof names and contact blocking independent of synthetic fields' as result;
