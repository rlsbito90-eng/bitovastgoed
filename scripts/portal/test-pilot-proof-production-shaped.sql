-- Synthetic rows, exact permission and ownership tests. Never production.
DO $test$
DECLARE iss text:='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
 a uuid:='20000000-0000-4000-8000-000000000010'; a2 uuid:='20000000-0000-4000-8000-000000000020';
 r uuid:='20000000-0000-4000-8000-000000000011'; r2 uuid:='20000000-0000-4000-8000-000000000021';
 c uuid:='20000000-0000-4000-8000-000000000012'; c2 uuid:='20000000-0000-4000-8000-000000000022';
 sub text:='20000000-0000-4000-8000-000000000009'; sub2 text:='20000000-0000-4000-8000-000000000019';
 admin uuid:='20000000-0000-4000-8000-000000000099'; n uuid; n2 uuid; p uuid; p2 uuid;
 v uuid:='20000000-0000-4000-8000-000000000003'; h text:=encode(sha256(convert_to('Synthetic NDA','UTF8')),'hex');
 party jsonb:='{"naam":"Fictief BV","adres":"Teststraat 1 1234 AB Teststad","land":"Nederland","registratienummer":"12345678","vertegenwoordiger":"Testpersoon"}';
 refs jsonb; out1 jsonb; listed jsonb; denied boolean; t uuid; pr uuid;
BEGIN
 INSERT INTO public.user_roles VALUES(admin,'admin');
 INSERT INTO public.relaties VALUES(r,NULL,'Fictief BV','12345678','Teststraat 1','1234 AB','Teststad','Nederland'),(r2,NULL,'Fictief BV','12345678','Teststraat 1','1234 AB','Teststad','Nederland');
 INSERT INTO public.relatie_contactpersonen VALUES(c,r,'test@example.invalid','Testpersoon'),(c2,r2,'other@example.invalid','Testpersoon');
 INSERT INTO bito_portal_private.accounts VALUES(a,iss,sub,0,'in_beoordeling',NULL,NULL),(a2,iss,sub2,0,'in_beoordeling',NULL,NULL);
 INSERT INTO bito_portal_private.terms_versions VALUES(v,'platform_nda',NULL,1,'Synthetic NDA',h,now()-interval '1 day',NULL);
 INSERT INTO bito_portal_private.agreement_template_versions(id,template_key,kind,language,body,body_hash,title) VALUES
 ('20000000-0000-4000-8000-000000000101','terms_of_use_nl','terms_of_use','nl','Fictieve voorwaarden',encode(sha256(convert_to('Fictieve voorwaarden','UTF8')),'hex'),'Voorwaarden'),
 ('20000000-0000-4000-8000-000000000102','privacy_notice_nl','privacy_notice','nl','Fictieve privacy',encode(sha256(convert_to('Fictieve privacy','UTF8')),'hex'),'Privacy');
 INSERT INTO bito_portal_private.agreement_document_releases(id,template_key,official_version,snapshot_id) VALUES
 ('20000000-0000-4000-8000-000000000201','terms_of_use_nl',1,'20000000-0000-4000-8000-000000000101'),
 ('20000000-0000-4000-8000-000000000202','privacy_notice_nl',1,'20000000-0000-4000-8000-000000000102');
 refs:=bito_portal_private.pilot_legal_refs();t:=(refs->'terms'->>'releaseId')::uuid;pr:=(refs->'privacy'->>'releaseId')::uuid;
 INSERT INTO bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested) VALUES(a,0,v,h,party,true) RETURNING id INTO n;
 INSERT INTO bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested) VALUES(a2,0,v,h,party,true) RETURNING id INTO n2;
 INSERT INTO bito_portal_private.pilot_legal_evidence(nda_receipt,account_id,account_revision,terms_release,terms_hash,privacy_release,privacy_hash) VALUES(n,a,0,t,refs->'terms'->>'hash',pr,refs->'privacy'->>'hash') RETURNING id INTO p;
 INSERT INTO bito_portal_private.pilot_legal_evidence(nda_receipt,account_id,account_revision,terms_release,terms_hash,privacy_release,privacy_hash) VALUES(n2,a2,0,t,refs->'terms'->>'hash',pr,refs->'privacy'->>'hash') RETURNING id INTO p2;
 INSERT INTO bito_portal_private.onboarding_nda_bindings VALUES(n,a,1,r,c,party),(n2,a2,1,r2,c2,party);
 UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=1,relatie_id=r,contactpersoon_id=c WHERE id=a;
 UPDATE bito_portal_private.accounts SET status='goedgekeurd',revision=1,relatie_id=r2,contactpersoon_id=c2 WHERE id=a2;
 -- Closed external gate.
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof(iss,sub,'test@example.invalid',p);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Closed gate leak';END IF;
 UPDATE bito_portal_private.settings SET enabled=true,external_issuer=iss;
 out1:=bito_portal_private.runtime_pilot_own_registration_proof(iss,sub,'test@example.invalid',p);
 IF out1->'proof'->'legal'->>'bewijs' IS DISTINCT FROM p::text OR out1->'documents'->'terms'->>'text' IS DISTINCT FROM 'Fictieve voorwaarden' THEN RAISE EXCEPTION 'Own projection failed';END IF;
 IF bito_portal_private.runtime_pilot_relation_registration_proof(admin,r,p) IS DISTINCT FROM out1 THEN RAISE EXCEPTION 'CRM projection differs';END IF;
 listed:=bito_portal_private.runtime_pilot_own_registration_refs(iss,sub,'test@example.invalid',n);
 IF jsonb_array_length(listed)<>1 OR listed->0->>'bewijs' IS DISTINCT FROM p::text OR listed->0->>'ndaBewijs' IS DISTINCT FROM n::text OR listed->0->>'termsVersion' IS DISTINCT FROM '1' OR (SELECT count(*) FROM jsonb_object_keys(listed->0))<>5 THEN RAISE EXCEPTION 'Reference listing failed';END IF;
 IF bito_portal_private.runtime_pilot_relation_registration_refs(admin,r,n) IS DISTINCT FROM listed THEN RAISE EXCEPTION 'CRM reference mismatch';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_refs(iss,sub,'test@example.invalid',n2);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Cross-account listing leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_refs(admin,r2,n);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Cross-relation listing leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_refs(a,r,n);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Non-admin listing leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof(iss,sub,'test@example.invalid',p2);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Cross-account leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof(iss,sub,'other@example.invalid',p);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Wrong email leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_proof(admin,r2,p);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Cross-relation leak';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_proof(a,r,p);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Non-admin leak';END IF;
 UPDATE bito_portal_private.accounts SET status='opgeschort',revision=2 WHERE id=a;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof(iss,sub,'test@example.invalid',p);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Suspended account leak';END IF;
 INSERT INTO bito_portal_private.agreement_template_versions(id,template_key,kind,language,body,body_hash,title) VALUES ('20000000-0000-4000-8000-000000000103','terms_of_use_nl','terms_of_use','nl','Nieuwe voorwaarden',encode(sha256(convert_to('Nieuwe voorwaarden','UTF8')),'hex'),'Nieuwe versie');
 INSERT INTO bito_portal_private.agreement_document_releases(id,template_key,official_version,snapshot_id) VALUES ('20000000-0000-4000-8000-000000000203','terms_of_use_nl',2,'20000000-0000-4000-8000-000000000103');
 IF bito_portal_private.runtime_pilot_relation_registration_proof(admin,r,p) IS DISTINCT FROM out1 THEN RAISE EXCEPTION 'Historical snapshot changed';END IF;
 IF bito_portal_private.runtime_pilot_relation_registration_refs(admin,r,n) IS DISTINCT FROM listed THEN RAISE EXCEPTION 'Historical listing changed';END IF;
 denied:=false;BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_refs(iss,sub,'test@example.invalid',n);EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;IF NOT denied THEN RAISE EXCEPTION 'Suspended listing leak';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','bito_portal_receipt_reader','bito_portal_v2_history') AND has_function_privilege(oid,'bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE')) THEN RAISE EXCEPTION 'Private reference projection exposed';END IF;
 IF has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)','EXECUTE') OR has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Cross transport reference grants';END IF;
 -- Actual ACLs: transports can call their own function only, not projection or tables.
 IF NOT has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE') OR NOT has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE') OR has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE') OR has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Transport ACL mismatch';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','bito_portal_receipt_reader','bito_portal_v2_history') AND (has_function_privilege(oid,'bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE') OR has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT'))) THEN RAISE EXCEPTION 'Projection or table exposed';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_function_privilege(oid,'bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE') OR has_function_privilege(oid,'bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE'))) THEN RAISE EXCEPTION 'Browser function exposed';END IF;
 IF (SELECT prosecdef FROM pg_proc WHERE oid='bito_portal_private.runtime_live_access(text,text,text)'::regprocedure) THEN RAISE EXCEPTION 'Live access invoker changed';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader','bito_portal_receipt_reader','bito_portal_v2_history') AND (rolcanlogin OR rolsuper OR rolbypassrls OR has_schema_privilege(oid,'bito_portal_private','CREATE'))) THEN RAISE EXCEPTION 'Unexpected role escalation';END IF;
 RAISE NOTICE 'PILOT_PROOF_PRODUCTION_SHAPED_PASS';
END $test$;
