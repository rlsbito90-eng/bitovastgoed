-- Review candidate. Production build 8d85d2d52701eb37a0b9cff781ddbc6bc725fdae.
-- Exact auth project qjidjzhqftohhfuqlsbj. Run only via independently selected project.
-- Default is rehearsal: role and flag changes always rolled back.
-- Never use a persistent mode without explicit release authorization.
-- No passwords, grants, new accounts, signup settings, domain promotion or document activation.
DO $switch$
DECLARE
 mode text:=coalesce(nullif(current_setting('bito.connect_switch_mode',true),''),'rehearse');
 roles constant text[]:=ARRAY['bito_portal_external_session'];
 fp_sql constant text:=$fingerprint$SELECT md5(jsonb_build_array((SELECT jsonb_agg(jsonb_build_array(r.oid,r.rolname,r.rolinherit,r.rolsuper,r.rolcreaterole,r.rolcreatedb,r.rolreplication,r.rolbypassrls,r.rolconnlimit,CASE WHEN r.rolname IN ('bito_portal_external_session') THEN '2000-01-01 00:00:00+00'::timestamptz ELSE r.rolvaliduntil END,r.rolconfig) ORDER BY r.rolname) FROM pg_roles r WHERE r.rolname IN ('bito_portal_external_session')),(SELECT jsonb_agg(jsonb_build_array(m.roleid,m.member,m.grantor,m.admin_option,m.inherit_option,m.set_option) ORDER BY m.roleid,m.member,m.grantor) FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('bito_portal_external_session')),(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),p.proowner,p.proacl) ORDER BY n.nspname,p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('bito_connect_auth') AND p.prokind='f' AND EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('bito_portal_external_session') AND has_function_privilege(r.oid,p.oid,'EXECUTE'))))::text)$fingerprint$;
 expected constant text:='41af9b9fad5f25d9845889af78030d20';
 -- The fingerprint normalizes only the authorized LOGIN roles' expiry, which is independently asserted per phase.
 closed_expiry constant timestamptz:='2000-01-01 00:00:00+00'::timestamptz;
 trial_expiry timestamptz;
 observed text; phase text; phases text[]; r text; n int;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres'
 OR current_setting('bito.connect_target_project',true) IS DISTINCT FROM 'qjidjzhqftohhfuqlsbj' OR mode NOT IN ('rehearse','prepare-connections','close')
 THEN RAISE EXCEPTION 'Wrong review target, operator or mode'; END IF;
 PERFORM set_config('search_path','pg_catalog',true);
 PERFORM set_config('lock_timeout','2s',true);
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='bito_connect_auth.session_exists(uuid,uuid)'::regprocedure AND prosecdef) THEN RAISE EXCEPTION 'Auth identity mismatch'; END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname=ANY(roles))<>cardinality(roles) THEN RAISE EXCEPTION 'Role inventory mismatch';END IF;
 IF mode<>'close' THEN
  EXECUTE fp_sql INTO observed;
  IF observed IS DISTINCT FROM expected OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY(roles) AND (rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
  OR EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE r.rolname=ANY(roles) AND ns.nspname IN ('public','auth','storage','bito_portal_private') AND c.relkind IN ('r','p','v','m','f') AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  
  THEN RAISE EXCEPTION 'Role privilege or catalog drift'; END IF;
 END IF;
 phases:=CASE WHEN mode='rehearse' THEN ARRAY['prepare-connections','close'] ELSE ARRAY[mode] END;
 BEGIN
  FOREACH phase IN ARRAY phases LOOP
   IF phase='prepare-connections' THEN
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY(roles) AND (rolcanlogin OR rolvaliduntil IS DISTINCT FROM closed_expiry))
    OR EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename=ANY(roles))
    OR (false) THEN RAISE EXCEPTION 'Expected sealed baseline before connecting';END IF;
    trial_expiry:=clock_timestamp()+interval '15 minutes';
    FOREACH r IN ARRAY roles LOOP EXECUTE format('ALTER ROLE %I LOGIN VALID UNTIL %L',r,trial_expiry);END LOOP;
    IF (SELECT count(*) FROM pg_roles WHERE rolname=ANY(roles) AND rolcanlogin AND rolvaliduntil=trial_expiry)<>cardinality(roles)
     OR (false) THEN RAISE EXCEPTION 'Connection phase did not remain sealed';END IF;
   
   ELSIF phase='close' THEN
    
    FOREACH r IN ARRAY roles LOOP EXECUTE format('ALTER ROLE %I NOLOGIN VALID UNTIL %L',r,closed_expiry);END LOOP;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY(roles) AND (rolcanlogin OR rolvaliduntil IS DISTINCT FROM closed_expiry)) OR (false) THEN RAISE EXCEPTION 'Closure check failed';END IF;
   END IF;
   IF mode<>'close' THEN
    EXECUTE fp_sql INTO observed;
    IF observed IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Unexpected permission change';END IF;
   END IF;
  END LOOP;
  IF mode='rehearse' THEN RAISE EXCEPTION USING ERRCODE='PZ085',MESSAGE='Mandatory runtime rehearsal rollback'; END IF;
 EXCEPTION WHEN SQLSTATE 'PZ085' THEN
  IF mode<>'rehearse' THEN RAISE;END IF;
 END;
 IF mode='rehearse' THEN
  EXECUTE fp_sql INTO observed;
  IF observed IS DISTINCT FROM expected OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=ANY(roles) AND (rolcanlogin OR rolvaliduntil IS DISTINCT FROM closed_expiry)) OR (false)
  THEN RAISE EXCEPTION 'Rehearsal restoration failed';END IF;
 END IF;
 -- NOLOGIN does not terminate existing sessions. In close mode verify and,
 -- if needed, separately terminate only these exact authorized roles.
 PERFORM set_config('bito.connect_switch_result','PASS_AUTH_'||mode,true);
END $switch$;
SELECT current_setting('bito.connect_switch_result',true) AS result;
