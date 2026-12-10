-- Read-only post-install verification. Same ACL, closed-state and negative-call assertions as accepted rehearsal.
BEGIN READ ONLY;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%' AND rolcanlogin)<>7
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.pilot_legal_evidence'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.terms_versions'::regclass AND relrowsecurity)
 OR md5(pg_get_functiondef('bito_portal_private.pilot_legal_valid(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b15388f57b8e103d74de9ff269400b1f'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_live_access(text,text,text)'::regprocedure)) IS DISTINCT FROM '4810f606d4afa2b66a243c7851405235'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'c1c1da8dbaae6575b4971ff134009964'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b962de6f79799301029e082f08ff62e0'
 THEN RAISE EXCEPTION 'Closed production invariants changed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_pilot_legal_reader')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor') AND has_function_privilege(oid,'bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_pilot_legal_reader','bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor')))
 OR NOT has_function_privilege('bito_connect_exec_receipt_executor','bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_connect_exec_internal_history_executor','bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: review_pilot_proof_projection(uuid,uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_pilot_legal_reader')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor') AND has_function_privilege(oid,'bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_pilot_legal_reader','bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor')))
 OR NOT has_function_privilege('bito_connect_exec_receipt_executor','bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('bito_connect_exec_internal_history_executor','bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: review_pilot_proof_refs(uuid,uuid,jsonb)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_receipt_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_receipt_reader') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_portal_receipt_reader')))
 OR NOT has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_own_registration_proof(text,text,text,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_receipt_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_receipt_reader') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_portal_receipt_reader')))
 OR NOT has_function_privilege('bito_portal_receipt_reader','bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_own_registration_refs(text,text,text,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_internal_history_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_v2_history') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_internal_history_executor','bito_portal_v2_history')))
 OR NOT has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_relation_registration_proof(uuid,uuid,uuid)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'::regprocedure AND prosecdef AND provolatile='s' AND pg_get_userbyid(proowner)='bito_connect_exec_internal_history_executor')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND rolname NOT IN ('bito_portal_v2_history') AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)','EXECUTE'))
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid='bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('bito_connect_exec_internal_history_executor','bito_portal_v2_history')))
 OR NOT has_function_privilege('bito_portal_v2_history','bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected function rights: runtime_pilot_relation_registration_refs(uuid,uuid,uuid)'; END IF;
 IF NOT has_table_privilege('bito_connect_exec_pilot_legal_reader','bito_portal_private.terms_versions','SELECT')
 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename='terms_versions' AND policyname='review_proof_nda_versions' AND cmd='SELECT' AND roles=ARRAY['bito_connect_exec_pilot_legal_reader']::name[])
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname IN ('anon','authenticated','service_role') OR left(rolname::text,12)='bito_portal_') AND has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader') AND has_schema_privilege(oid,'bito_portal_private','CREATE'))
 THEN RAISE EXCEPTION 'Unexpected post-install privileges'; END IF;
 -- Closed external and absent CRM identity must both deny (not return empty data).
 BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_refs('invalid','invalid','invalid',gen_random_uuid()); RAISE EXCEPTION 'External listing accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_own_registration_proof('invalid','invalid','invalid',gen_random_uuid()); RAISE EXCEPTION 'External proof accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_refs(gen_random_uuid(),gen_random_uuid(),gen_random_uuid()); RAISE EXCEPTION 'Unbound CRM listing accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.runtime_pilot_relation_registration_proof(gen_random_uuid(),gen_random_uuid(),gen_random_uuid()); RAISE EXCEPTION 'Unbound CRM proof accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $verify$;
SELECT 'PILOT_PROOF_CLOSED_INSTALL_VERIFIED' AS result;
COMMIT;
