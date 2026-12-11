-- Independent committed-state verification. No writes or role activation.
BEGIN READ ONLY;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $verify$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.settings)<>1 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts) OR EXISTS(SELECT 1 FROM bito_portal_private.pilot_legal_evidence)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass) AND relrowsecurity AND relforcerowsecurity)<>2
 OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_streams) OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_revisions)
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>4
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write') AND (pg_get_userbyid(m.member)<>'postgres' OR NOT m.admin_option OR m.set_option OR m.inherit_option))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write'))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'brokerage_review_%_source')<>5
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename IN ('brokerage_streams','brokerage_revisions'))<>4
 OR (SELECT md5(string_agg(to_jsonb(p)::text,E'\n' ORDER BY tablename,policyname)) FROM pg_policies p WHERE schemaname='public' AND tablename IN ('objecten','relaties','deals','biedingen','user_roles') AND policyname NOT LIKE 'brokerage_review_%_source') IS DISTINCT FROM 'a7e470ab5a3ef0d05c86ed06363ad9a0'
 THEN RAISE EXCEPTION 'Brokerage closed-state verification failed';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('bito_portal_private.brokerage_streams'),('bito_portal_private.brokerage_revisions')) t(tbl)
 WHERE (r.rolname IN ('anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write') OR (left(r.rolname::text,12)='bito_portal_' AND r.rolcanlogin))
 AND (has_table_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,REFERENCES')))
 THEN RAISE EXCEPTION 'Unexpected register data rights'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('public.objecten'),('public.relaties'),('public.deals'),('public.biedingen'),('public.user_roles')) t(tbl)
 WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer','bito_portal_brokerage_read','bito_portal_brokerage_write')
 AND (has_table_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR (r.rolname IN ('bito_portal_brokerage_read','bito_portal_brokerage_write') AND has_any_column_privilege(r.oid,t.tbl,'SELECT,INSERT,UPDATE,REFERENCES'))))
 THEN RAISE EXCEPTION 'Unexpected source rights';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('bito_portal_private.brokerage_streams'),('bito_portal_private.brokerage_revisions')) t(tbl)
 WHERE r.rolname IN ('bito_connect_exec_brokerage_reader','bito_connect_exec_brokerage_writer') AND has_table_privilege(r.oid,t.tbl,'UPDATE,DELETE,TRUNCATE'))
 THEN RAISE EXCEPTION 'History mutation rights';END IF;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname IN ('review_brokerage_list','review_brokerage_history','review_brokerage_linked','review_brokerage_append') AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog'] AND pg_get_userbyid(p.proowner)=CASE WHEN p.proname='review_brokerage_append' THEN 'bito_connect_exec_brokerage_writer' ELSE 'bito_connect_exec_brokerage_reader' END)<>4
 THEN RAISE EXCEPTION 'Unexpected facade owner';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='bito_portal_private' AND p.proname IN ('review_brokerage_list','review_brokerage_history','review_brokerage_linked','review_brokerage_append') AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner AND a.grantee<>(SELECT oid FROM pg_roles WHERE rolname=CASE WHEN p.proname='review_brokerage_append' THEN 'bito_portal_brokerage_write' ELSE 'bito_portal_brokerage_read' END))
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_list(uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_history(uuid,uuid,uuid,integer)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_read','bito_portal_private.review_brokerage_linked(uuid,text,uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_brokerage_write','bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected facade execute rights';END IF;
END $verify$;
DO $inventory$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='bito_portal_private' AND c.relkind='r')<>50
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='bito_portal_private' AND p.proname LIKE '%brokerage%')<>6
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass))<>3
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_schema_privilege(oid,'bito_portal_private','USAGE') OR has_schema_privilege(oid,'bito_portal_private','CREATE')))
 THEN RAISE EXCEPTION 'Installed register inventory mismatch';END IF;
END $inventory$;
SELECT 'BROKERAGE_CLOSED_INSTALL_VERIFIED' AS result;
COMMIT;
