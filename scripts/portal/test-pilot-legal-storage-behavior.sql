-- Tests against the exact review core and disposable fixture only.
DO $test$
DECLARE issuer text:='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'; subject text:='20000000-0000-4000-8000-000000000009';
 a uuid:='20000000-0000-4000-8000-000000000010'; r uuid:='20000000-0000-4000-8000-000000000011'; c uuid:='20000000-0000-4000-8000-000000000012';
 party jsonb:='{"naam":"Fictief BV","adres":"Teststraat 1 1234 AB Teststad","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"Testpersoon"}';
 cmd jsonb; refs jsonb; out1 jsonb; out2 jsonb; ndaid uuid; proof uuid; failed boolean;
BEGIN
 IF current_database()<>'portal_ci' THEN RAISE EXCEPTION 'Wrong test database'; END IF;
 INSERT INTO public.relaties VALUES(r,NULL,'Fictief BV','12345678','Teststraat 1','1234 AB','Teststad','Nederland');
 INSERT INTO public.relatie_contactpersonen VALUES(c,r,'test@example.invalid','Testpersoon');
 INSERT INTO bito_portal_private.accounts VALUES(a,issuer,subject,0,'in_beoordeling',NULL,NULL);
 IF bito_portal_private.pilot_legal_refs() IS NOT NULL THEN RAISE EXCEPTION 'Unexpected documents';END IF;
 INSERT INTO bito_portal_private.agreement_template_versions VALUES
 ('20000000-0000-4000-8000-000000000101','terms_of_use_nl','terms_of_use','nl','Fictieve voorwaarden',encode(sha256(convert_to('Fictieve voorwaarden','UTF8')),'hex')),
 ('20000000-0000-4000-8000-000000000102','privacy_notice_nl','privacy_notice','nl','Fictieve privacy',encode(sha256(convert_to('Fictieve privacy','UTF8')),'hex'));
 INSERT INTO bito_portal_private.agreement_document_releases VALUES
 ('20000000-0000-4000-8000-000000000201','terms_of_use_nl',1,'20000000-0000-4000-8000-000000000101'),
 ('20000000-0000-4000-8000-000000000202','privacy_notice_nl',1,'20000000-0000-4000-8000-000000000102');
 refs:=bito_portal_private.pilot_legal_refs();
 IF refs IS NULL THEN RAISE EXCEPTION 'Current refs missing';END IF;
 cmd:=jsonb_build_object('actie','bevestigen','nda',jsonb_build_object('actie','bevestigen','versie','20000000-0000-4000-8000-000000000003','hash',repeat('c',64),'accountRevision',0,'partij',party,'bevoegd',true,'akkoord',true),'legal',refs||jsonb_build_object('termsAccepted',true));
 failed:=false;
 BEGIN PERFORM bito_portal_private.runtime_pilot_onboarding(issuer,subject,cmd);EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Closed gate accepted';END IF;
 UPDATE bito_portal_private.settings SET enabled=true,external_issuer=issuer;
 failed:=false;
 BEGIN PERFORM bito_portal_private.runtime_pilot_onboarding(issuer,subject,jsonb_set(cmd,'{legal,termsAccepted}','false'));EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'terms_revision_conflict' THEN RAISE;END IF;failed:=true;END;
 IF NOT failed OR EXISTS(SELECT 1 FROM bito_portal_private.onboarding_nda_evidence) THEN RAISE EXCEPTION 'Invalid agreement persisted';END IF;
 -- A legacy NDA-only proof must not permit approval.
 out1:=bito_portal_private.runtime_onboarding_nda(issuer,subject,cmd->'nda');ndaid:=(out1->>'bewijs')::uuid;
 INSERT INTO bito_portal_private.onboarding_nda_bindings VALUES(ndaid,a,1,r,c,party);
 failed:=false;BEGIN UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=1,relatie_id=r,contactpersoon_id=c WHERE id=a;EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_legal_required' THEN RAISE;END IF;failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'NDA only approved';END IF;
 out1:=bito_portal_private.runtime_pilot_onboarding(issuer,subject,'{"actie":"lezen"}');
 IF out1->'nda'->>'status'<>'akkoord_verplicht' OR out1->'legal'<>'null'::jsonb THEN RAISE EXCEPTION 'Legacy receipt misrepresented';END IF;
 out1:=bito_portal_private.runtime_pilot_onboarding(issuer,subject,cmd);
 proof:=(out1->'legal'->>'bewijs')::uuid;
 out2:=bito_portal_private.runtime_pilot_onboarding(issuer,subject,cmd);
 IF proof IS NULL OR out1 IS DISTINCT FROM out2 OR (SELECT count(*) FROM bito_portal_private.pilot_legal_evidence)<>1 OR NOT bito_portal_private.pilot_legal_valid(a,ndaid) OR bito_portal_private.pilot_legal_valid(gen_random_uuid(),ndaid) THEN RAISE EXCEPTION 'Receipt idempotency/scope failed';END IF;
 UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=1,relatie_id=r,contactpersoon_id=c WHERE id=a;
 IF NOT bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') OR bito_portal_private.runtime_live_access(issuer,subject,'wrong@example.invalid') THEN RAISE EXCEPTION 'Live access check failed';END IF;
 UPDATE bito_portal_private.accounts SET status='opgeschort',revision=2 WHERE id=a;
 IF bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') THEN RAISE EXCEPTION 'Suspension failed';END IF;
 UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=3 WHERE id=a;
 IF NOT bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') THEN RAISE EXCEPTION 'Same-version reactivation failed';END IF;
 INSERT INTO bito_portal_private.agreement_template_versions VALUES ('20000000-0000-4000-8000-000000000103','terms_of_use_nl','terms_of_use','nl','Gewijzigde voorwaarden',encode(sha256(convert_to('Gewijzigde voorwaarden','UTF8')),'hex'));
 INSERT INTO bito_portal_private.agreement_document_releases VALUES ('20000000-0000-4000-8000-000000000203','terms_of_use_nl',2,'20000000-0000-4000-8000-000000000103');
 IF bito_portal_private.pilot_legal_valid(a,ndaid) OR bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') THEN RAISE EXCEPTION 'Superseded release accepted';END IF;
 UPDATE bito_portal_private.accounts SET status='opgeschort',revision=4 WHERE id=a;
 failed:=false;BEGIN UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=5 WHERE id=a;EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Stale proof reactivated';END IF;
 UPDATE bito_portal_private.accounts SET status='in_beoordeling',revision=5 WHERE id=a;
 failed:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_onboarding(issuer,subject,cmd);EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'terms_revision_conflict' THEN RAISE;END IF;failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Stale command accepted';END IF;
 cmd:=jsonb_set(jsonb_set(cmd,'{nda,accountRevision}','5'),'{legal}',bito_portal_private.pilot_legal_refs()||jsonb_build_object('termsAccepted',true));
 out2:=bito_portal_private.runtime_pilot_onboarding(issuer,subject,cmd);
 INSERT INTO bito_portal_private.onboarding_nda_bindings VALUES((out2->'nda'->>'bewijs')::uuid,a,6,r,c,party);
 UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=6 WHERE id=a;
 IF NOT bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') OR (SELECT count(*) FROM bito_portal_private.pilot_legal_evidence)<>2 THEN RAISE EXCEPTION 'Fresh review failed';END IF;
 UPDATE bito_portal_private.accounts SET status='ingetrokken',revision=7 WHERE id=a;
 IF bito_portal_private.runtime_live_access(issuer,subject,'test@example.invalid') THEN RAISE EXCEPTION 'Revocation failed';END IF;
 UPDATE bito_portal_private.settings SET enabled=false,external_issuer=NULL;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','bito_portal_onboarding_worker') AND has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) THEN RAISE EXCEPTION 'Direct access leaked';END IF;
 RAISE NOTICE 'PILOT_LEGAL_STORAGE_DISPOSABLE_PASS';
END $test$;
