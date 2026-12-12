-- Combined rollback-only candidate; explicit approval required before execution.
-- Existing V2 weight tables remain unchanged; corrections are actor/object/route scoped.
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF to_regclass('bito_matching_private.v2_score_corrections') IS NOT NULL OR to_regclass('bito_matching_private.v2_weight_revisions') IS NULL OR to_regclass('bito_matching_private.v2_weight_head') IS NULL THEN RAISE EXCEPTION 'Unexpected schema'; END IF;
END;
$pre$;
CREATE TABLE bito_matching_private.v2_score_corrections (
 id uuid PRIMARY KEY,
 previous_id uuid UNIQUE,
 object_id uuid NOT NULL,
 relation_id uuid NOT NULL,
 profile_id uuid CHECK(profile_id IS NULL OR profile_id<>'00000000-0000-0000-0000-000000000000'::uuid),
 profile_scope uuid GENERATED ALWAYS AS (coalesce(profile_id,'00000000-0000-0000-0000-000000000000'::uuid)) STORED,
 actor_id uuid NOT NULL,
 policy_revision uuid NOT NULL REFERENCES bito_matching_private.v2_weight_revisions(revision),
 source_revision text NOT NULL CHECK(source_revision ~ '^[a-f0-9]{64}$'),
 original_score smallint NOT NULL CHECK(original_score BETWEEN 0 AND 100),
 proposed_score smallint NOT NULL CHECK(proposed_score BETWEEN 0 AND 100 AND proposed_score<>original_score),
 coverage smallint NOT NULL CHECK(coverage BETWEEN 0 AND 100),
 qualification text NOT NULL CHECK(qualification IN ('passend','te_verifieren','afwijkend','onvoldoende')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 1000),
 recorded_at timestamptz NOT NULL,
 CHECK(previous_id IS NULL OR previous_id<>id),
 UNIQUE(id,actor_id,object_id,relation_id,profile_scope),
 FOREIGN KEY(previous_id,actor_id,object_id,relation_id,profile_scope) REFERENCES bito_matching_private.v2_score_corrections(id,actor_id,object_id,relation_id,profile_scope)
);
-- One first revision per scope, including general route (NULL profile).
CREATE UNIQUE INDEX v2_score_correction_first_profile ON bito_matching_private.v2_score_corrections(actor_id,object_id,relation_id,profile_id) WHERE previous_id IS NULL AND profile_id IS NOT NULL;
CREATE UNIQUE INDEX v2_score_correction_first_base ON bito_matching_private.v2_score_corrections(actor_id,object_id,relation_id) WHERE previous_id IS NULL AND profile_id IS NULL;
CREATE INDEX v2_score_correction_scope ON bito_matching_private.v2_score_corrections(actor_id,object_id);
ALTER TABLE bito_matching_private.v2_score_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bito_matching_private.v2_score_corrections FROM PUBLIC,anon,authenticated,service_role,bito_matching_runtime;
DO $check$
DECLARE t regclass:='bito_matching_private.v2_score_corrections'::regclass; role_name text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=t AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres') THEN RAISE EXCEPTION 'Invalid owner or RLS'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_matching_runtime'] LOOP
  IF has_table_privilege(role_name,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected privilege'; END IF;
 END LOOP;
END;
$check$;
-- Preflight pins the existing write RPC contracts, no change to function bodies.
DO $pre_roles$
DECLARE f record;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_matching_login') OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_matching_runtime' AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper AND NOT rolinherit)
 OR EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head)
 OR EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_revisions)
 OR EXISTS(SELECT 1 FROM bito_matching_private.ranking_admins)
 THEN RAISE EXCEPTION 'Unexpected login, settings or administrator'; END IF;
 FOR f IN SELECT * FROM (VALUES
 ('public.bito_matching_source_v1(uuid)','2dee0c98307a8c3ee828fb596c9b029a'),
 ('public.bito_matching_revision_v1(uuid)','7412dcd1c845af9589a5a9bbe5af7415'),
 ('public.bito_matching_link_v1(uuid,uuid,uuid,text,uuid[])','63cdf8ad5c4a4c014da93296a97ad8db')) AS x(signature,digest)
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(f.signature) AND NOT p.prosecdef AND p.proacl::text='{postgres=X/postgres}' AND md5(pg_get_functiondef(p.oid))=f.digest) THEN RAISE EXCEPTION 'Existing write function drift'; END IF;
 END LOOP;
END;
$pre_roles$;
-- NOLOGIN even during trial. Never set credentials here.
CREATE ROLE bito_matching_login NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT authenticated TO bito_matching_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
GRANT bito_matching_runtime TO bito_matching_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
-- Existing RPCs still reject all sessions other than the dedicated login.
GRANT EXECUTE ON FUNCTION public.bito_matching_source_v1(uuid),public.bito_matching_revision_v1(uuid),public.bito_matching_link_v1(uuid,uuid,uuid,text,uuid[]) TO authenticated;
-- Runtime-only policy predicates use the already installed private session
-- guard; that guard independently verifies actual session and internal role.
CREATE POLICY v2_read_weights ON bito_matching_private.v2_weight_revisions FOR SELECT TO bito_matching_runtime USING (bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal'));
CREATE POLICY v2_read_head ON bito_matching_private.v2_weight_head FOR SELECT TO bito_matching_runtime USING (bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal'));
CREATE POLICY v2_append_weights ON bito_matching_private.v2_weight_revisions FOR INSERT TO bito_matching_runtime WITH CHECK ((bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') AND EXISTS(SELECT 1 FROM bito_matching_private.ranking_admins a WHERE a.actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid)) AND actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid AND previous_revision IS NOT NULL AND EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head h WHERE h.singleton AND h.revision=previous_revision));
CREATE POLICY v2_move_head ON bito_matching_private.v2_weight_head FOR UPDATE TO bito_matching_runtime USING ((bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') AND EXISTS(SELECT 1 FROM bito_matching_private.ranking_admins a WHERE a.actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid))) WITH CHECK ((bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') AND EXISTS(SELECT 1 FROM bito_matching_private.ranking_admins a WHERE a.actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid)) AND singleton);
CREATE POLICY v2_read_corrections ON bito_matching_private.v2_score_corrections FOR SELECT TO bito_matching_runtime USING (bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') AND actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid);
CREATE POLICY v2_append_corrections ON bito_matching_private.v2_score_corrections FOR INSERT TO bito_matching_runtime WITH CHECK (bito_matching_private.session_is_current(nullif(current_setting('request.jwt.claim.sub',true),'')::uuid,(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid,nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal') AND actor_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid AND EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head h WHERE h.singleton AND h.revision=policy_revision));
GRANT SELECT,INSERT ON bito_matching_private.v2_weight_revisions,bito_matching_private.v2_score_corrections TO bito_matching_runtime;
GRANT SELECT ON bito_matching_private.v2_weight_head TO bito_matching_runtime;
GRANT UPDATE(revision) ON bito_matching_private.v2_weight_head TO bito_matching_runtime;
-- V2 immutable policy lineage. No new runtime privileges.
-- At most one root and one successor per revision; restore always appends.
CREATE UNIQUE INDEX v2_weight_one_root ON bito_matching_private.v2_weight_revisions ((true)) WHERE previous_revision IS NULL;
CREATE UNIQUE INDEX v2_weight_one_successor ON bito_matching_private.v2_weight_revisions(previous_revision) WHERE previous_revision IS NOT NULL;
CREATE FUNCTION bito_matching_private.v2_check_weight_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $guard$
DECLARE current_revision uuid; restored bito_matching_private.v2_weight_revisions%ROWTYPE; prior bito_matching_private.v2_weight_revisions%ROWTYPE;
BEGIN
 SELECT h.revision INTO current_revision FROM bito_matching_private.v2_weight_head h WHERE h.singleton;
 IF NEW.previous_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'V2 predecessor must be current' USING ERRCODE='23514'; END IF;
 IF NEW.previous_revision IS NOT NULL THEN
  SELECT * INTO prior FROM bito_matching_private.v2_weight_revisions WHERE revision=NEW.previous_revision;
  IF NOT FOUND OR ROW(NEW.locatie,NEW.vastgoed,NEW.strategie,NEW.budget,NEW.rendement,NEW.aanvullend,NEW.financiering,NEW.transactiesnelheid) IS NOT DISTINCT FROM ROW(prior.locatie,prior.vastgoed,prior.strategie,prior.budget,prior.rendement,prior.aanvullend,prior.financiering,prior.transactiesnelheid) THEN
   RAISE EXCEPTION 'V2 unchanged or missing predecessor' USING ERRCODE='23514';
  END IF;
 END IF;
 IF NEW.restored_from IS NOT NULL THEN
  SELECT * INTO restored FROM bito_matching_private.v2_weight_revisions WHERE revision=NEW.restored_from;
  IF NOT FOUND OR ROW(NEW.locatie,NEW.vastgoed,NEW.strategie,NEW.budget,NEW.rendement,NEW.aanvullend,NEW.financiering,NEW.transactiesnelheid) IS DISTINCT FROM ROW(restored.locatie,restored.vastgoed,restored.strategie,restored.budget,restored.rendement,restored.aanvullend,restored.financiering,restored.transactiesnelheid) THEN
   RAISE EXCEPTION 'V2 restore must preserve historical weights' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$guard$;
CREATE FUNCTION bito_matching_private.v2_check_head_move() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $guard$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_revisions r WHERE r.revision=NEW.revision AND r.previous_revision IS NULL) THEN
   RAISE EXCEPTION 'V2 head must start at root' USING ERRCODE='23514';
  END IF;
 ELSE
  IF NEW.revision=OLD.revision OR NOT EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_revisions r WHERE r.revision=NEW.revision AND r.previous_revision=OLD.revision) THEN
   RAISE EXCEPTION 'V2 head must advance to direct successor' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$guard$;
-- Deferred consistency check: an inserted revision must become the head in
-- its own transaction. Application writes exactly one revision per transaction.
CREATE FUNCTION bito_matching_private.v2_check_weight_activated() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head h WHERE h.singleton AND h.revision=NEW.revision) THEN
  RAISE EXCEPTION 'V2 revision not activated atomically' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END;
$guard$;
REVOKE ALL ON FUNCTION bito_matching_private.v2_check_weight_insert(),bito_matching_private.v2_check_head_move(),bito_matching_private.v2_check_weight_activated() FROM PUBLIC,anon,authenticated,service_role,bito_matching_runtime;
CREATE TRIGGER v2_weight_check_insert BEFORE INSERT ON bito_matching_private.v2_weight_revisions FOR EACH ROW EXECUTE FUNCTION bito_matching_private.v2_check_weight_insert();
CREATE TRIGGER v2_weight_head_check BEFORE INSERT OR UPDATE ON bito_matching_private.v2_weight_head FOR EACH ROW EXECUTE FUNCTION bito_matching_private.v2_check_head_move();
CREATE CONSTRAINT TRIGGER v2_weight_activation_atomic AFTER INSERT ON bito_matching_private.v2_weight_revisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bito_matching_private.v2_check_weight_activated();
-- Owner-only synthetic bootstrap and history fixture. No real actor is enrolled.
DO $fixture$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; c uuid:='00000000-0000-4000-8000-000000000003'; d uuid:='00000000-0000-4000-8000-000000000004'; e uuid:='00000000-0000-4000-8000-000000000005'; f uuid:='00000000-0000-4000-8000-000000000006'; u uuid:='00000000-0000-4000-8000-000000000099'; w uuid:='00000000-0000-4000-8000-000000000098'; o uuid:='00000000-0000-4000-8000-000000000097'; r uuid:='00000000-0000-4000-8000-000000000096'; p uuid:='00000000-0000-4000-8000-000000000095'; n integer;
BEGIN
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid) VALUES(a,u,'synthetic bootstrap',30,20,20,15,10,5,0,0);
 INSERT INTO bito_matching_private.v2_weight_head(singleton,revision) VALUES(true,a);
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic IMMEDIATE;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic DEFERRED;
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid) VALUES(b,a,u,'synthetic change',10,20,20,15,10,25,0,0);
 UPDATE bito_matching_private.v2_weight_head SET revision=b WHERE singleton AND revision=a;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'CAS failed'; END IF;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic IMMEDIATE;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic DEFERRED;
 -- Direct policy rewind (even owner) is rejected.
 BEGIN
  UPDATE bito_matching_private.v2_weight_head SET revision=a WHERE singleton;
  RAISE EXCEPTION 'Direct rewind accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 -- Insert a wrong restoration payload.
 BEGIN
  INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,restored_from,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
  VALUES('00000000-0000-4000-8000-000000000011',b,a,u,'wrong restore',20,20,20,15,10,15,0,0);
  RAISE EXCEPTION 'Incorrect restore accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 -- Insertion without a matching head update must fail at constraint check.
 BEGIN
  INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
  VALUES('00000000-0000-4000-8000-000000000012',b,u,'orphan revision',20,20,20,15,10,15,0,0);
  SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic IMMEDIATE;
  RAISE EXCEPTION 'Orphan revision accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic DEFERRED;
 -- An old policy is restored only as a new immutable successor.
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,restored_from,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 VALUES('00000000-0000-4000-8000-000000000013',b,a,u,'correct restore',30,20,20,15,10,5,0,0);
 UPDATE bito_matching_private.v2_weight_head SET revision='00000000-0000-4000-8000-000000000013' WHERE singleton AND revision=b;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Restore failed'; END IF;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic IMMEDIATE;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic DEFERRED;
 -- Restore previous active weights using another successor, never move backwards.
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,restored_from,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 VALUES('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000013',b,u,'restore changed weights',10,20,20,15,10,25,0,0);
 UPDATE bito_matching_private.v2_weight_head SET revision='00000000-0000-4000-8000-000000000014' WHERE singleton AND revision='00000000-0000-4000-8000-000000000013';
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Second restore failed'; END IF;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic IMMEDIATE;
 SET CONSTRAINTS bito_matching_private.v2_weight_activation_atomic DEFERRED;

 UPDATE bito_matching_private.v2_weight_head SET revision=a WHERE singleton AND revision=a;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Stale CAS accepted'; END IF;
 INSERT INTO bito_matching_private.v2_score_corrections(id,object_id,relation_id,profile_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at)
 VALUES(c,o,r,NULL,u,b,repeat('a',64),90,80,95,'passend','synthetic correction',clock_timestamp());
 INSERT INTO bito_matching_private.v2_score_corrections(id,previous_id,object_id,relation_id,profile_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at)
 VALUES(d,c,o,r,NULL,u,b,repeat('a',64),90,75,95,'passend','synthetic successor',clock_timestamp());
 BEGIN
 INSERT INTO bito_matching_private.v2_score_corrections(id,previous_id,object_id,relation_id,profile_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at)
 VALUES(e,d,o,r,NULL,w,b,repeat('a',64),90,75,95,'passend','foreign actor',clock_timestamp());
 RAISE EXCEPTION 'Cross-actor predecessor accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
 INSERT INTO bito_matching_private.v2_score_corrections(id,previous_id,object_id,relation_id,profile_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at)
 VALUES(e,d,o,r,p,u,b,repeat('a',64),90,75,95,'passend','foreign profile',clock_timestamp());
 RAISE EXCEPTION 'Cross-profile predecessor accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
 INSERT INTO bito_matching_private.v2_score_corrections(id,object_id,relation_id,actor_id,policy_revision,source_revision,original_score,proposed_score,coverage,qualification,reason,recorded_at)
 VALUES(f,o,r,u,b,repeat('a',64),90,75,95,'passend','duplicate root',clock_timestamp());
 RAISE EXCEPTION 'Duplicate root accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF (SELECT count(*) FROM bito_matching_private.v2_score_corrections)<>2 THEN RAISE EXCEPTION 'Unexpected history'; END IF;
END;
$fixture$;
-- TEST ONLY: PostgreSQL 17 membership ADMIN does not imply SET.
-- The existing supabase_admin grant to postgres has ADMIN TRUE, SET FALSE,
-- INHERIT FALSE. Keep it unchanged; create an additional grant by postgres
-- for this single transaction, revoke it by the same grantor, then ROLLBACK.
-- Never copy this temporary test grant into the permanent package.
DO $test_role_pre$
BEGIN
 IF session_user::text<>'postgres' OR current_user::text<>'postgres'
 OR pg_has_role(session_user,'bito_matching_runtime','SET')
 OR NOT EXISTS(SELECT 1 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor
 WHERE r.rolname='bito_matching_runtime' AND m.rolname='postgres' AND g.rolname='supabase_admin' AND a.admin_option AND NOT a.set_option AND NOT a.inherit_option)
 OR EXISTS(SELECT 1 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname='bito_matching_runtime' AND m.rolname='postgres' AND g.rolname='postgres')
 THEN RAISE EXCEPTION 'Unexpected test executor membership'; END IF;
END;
$test_role_pre$;
GRANT bito_matching_runtime TO postgres WITH SET TRUE, INHERIT FALSE, ADMIN FALSE GRANTED BY postgres;
DO $test_role_grant$
BEGIN
 IF NOT pg_has_role(session_user,'bito_matching_runtime','SET') THEN RAISE EXCEPTION 'Temporary test SET not available'; END IF;
END;
$test_role_grant$;
-- No login or forged JWT: owner-side role simulation must see zero rows.
SET LOCAL ROLE bito_matching_runtime;
DO $denied$
BEGIN
 IF EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_revisions) OR EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head) OR EXISTS(SELECT 1 FROM bito_matching_private.v2_score_corrections) THEN RAISE EXCEPTION 'No-session read unexpectedly allowed'; END IF;
 BEGIN
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 VALUES('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000099','denied fixture',30,20,20,15,10,5,0,0);
 RAISE EXCEPTION 'No-session write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$denied$;
RESET ROLE;
REVOKE bito_matching_runtime FROM postgres GRANTED BY postgres;
DO $test_role_restored$
BEGIN
 IF pg_has_role(session_user,'bito_matching_runtime','SET')
 OR NOT EXISTS(SELECT 1 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname='bito_matching_runtime' AND m.rolname='postgres' AND g.rolname='supabase_admin' AND a.admin_option AND NOT a.set_option AND NOT a.inherit_option)
 OR EXISTS(SELECT 1 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname='bito_matching_runtime' AND m.rolname='postgres' AND g.rolname='postgres')
 THEN RAISE EXCEPTION 'Test membership not restored'; END IF;
END;
$test_role_restored$;
-- The existing RPCs must reject the ordinary authenticated role in an
-- administrative session, before accessing candidate data.
SET LOCAL ROLE authenticated;
DO $rpc_denied$
BEGIN
 BEGIN
  PERFORM public.bito_matching_source_v1(NULL::uuid);
  RAISE EXCEPTION 'Ordinary session read accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.bito_matching_revision_v1(NULL::uuid);
  RAISE EXCEPTION 'Ordinary session revision accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.bito_matching_link_v1(NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,ARRAY[]::uuid[]);
  RAISE EXCEPTION 'Ordinary session link accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$rpc_denied$;
RESET ROLE;
DO $acl$
DECLARE t regclass; role_name text;
BEGIN
 FOREACH t IN ARRAY ARRAY['bito_matching_private.v2_weight_revisions'::regclass,'bito_matching_private.v2_weight_head'::regclass,'bito_matching_private.v2_score_corrections'::regclass] LOOP
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_table_privilege(role_name,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(role_name,t,'SELECT,INSERT,UPDATE,REFERENCES') THEN RAISE EXCEPTION 'Unexpected app access'; END IF;
  END LOOP;
  IF has_table_privilege('bito_matching_runtime',t,'DELETE,TRUNCATE,TRIGGER') THEN RAISE EXCEPTION 'Unexpected destructive access'; END IF;
 END LOOP;
 IF has_table_privilege('bito_matching_runtime','bito_matching_private.v2_score_corrections','UPDATE') OR has_any_column_privilege('bito_matching_runtime','bito_matching_private.v2_score_corrections','UPDATE') OR has_table_privilege('bito_matching_runtime','bito_matching_private.v2_weight_revisions','UPDATE') OR has_any_column_privilege('bito_matching_runtime','bito_matching_private.v2_weight_revisions','UPDATE') THEN RAISE EXCEPTION 'History must be append-only'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_matching_login' AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolinherit)) THEN RAISE EXCEPTION 'Login not closed'; END IF;
END;
$acl$;
SELECT 'combined_v2_hardened_rollback_assertions_passed_no_live_session' AS result;
ROLLBACK;
