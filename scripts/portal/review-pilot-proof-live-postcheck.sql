-- Read-only verification after rollback. A true result is required.
SELECT (
 NOT (to_regprocedure('bito_portal_private.review_pilot_proof_projection(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.review_pilot_proof_refs(uuid,uuid,jsonb)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_own_registration_proof(text,text,text,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_own_registration_refs(text,text,text,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_relation_registration_proof(uuid,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_pilot_relation_registration_refs(uuid,uuid,uuid)') IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND policyname='review_proof_nda_versions')
 AND NOT has_table_privilege('bito_connect_exec_pilot_legal_reader','bito_portal_private.terms_versions','SELECT')
 AND (SELECT count(*)=1 AND bool_and(enabled IS FALSE AND external_issuer IS NULL) FROM bito_portal_private.settings)
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 AND NOT EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 AND (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)=7
 AND NOT (md5(pg_get_functiondef('bito_portal_private.pilot_legal_valid(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b15388f57b8e103d74de9ff269400b1f'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_live_access(text,text,text)'::regprocedure)) IS DISTINCT FROM '4810f606d4afa2b66a243c7851405235'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'c1c1da8dbaae6575b4971ff134009964'
 OR md5(pg_get_functiondef('bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'b962de6f79799301029e082f08ff62e0')
 AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_connect_exec_receipt_executor','bito_connect_exec_internal_history_executor','bito_connect_exec_pilot_legal_reader') AND has_schema_privilege(oid,'bito_portal_private','CREATE'))
) AS rollback_verified;
