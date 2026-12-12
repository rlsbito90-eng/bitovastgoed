-- REVIEW CANDIDATE ONLY. Separate execution approval required.
-- Transactional rollback proof of closed V2 policy storage. No live API.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
DO $pre$
BEGIN
 IF to_regnamespace('bito_matching_private') IS NULL
 OR to_regclass('bito_matching_private.ranking_admins') IS NULL
 OR to_regclass('bito_matching_private.policies') IS NULL
 OR to_regclass('bito_matching_private.policy_head') IS NULL
 OR to_regclass('bito_matching_private.v2_weight_revisions') IS NOT NULL
 OR to_regclass('bito_matching_private.v2_weight_head') IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected existing schema'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.bito_matching_https_source_v2(uuid)') AND NOT p.prosecdef AND p.provolatile='s' AND md5(pg_get_functiondef(p.oid))='a73a8cb261c92acc7e890a7072bfb6b0' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 THEN RAISE EXCEPTION 'V2 source drift'; END IF;
END;
$pre$;
-- Separate version chain: the older 13-family policy document is incompatible
-- with the approved 8-group V2 engine. Keep its tables and head unchanged.
CREATE TABLE bito_matching_private.v2_weight_revisions (
 revision uuid PRIMARY KEY,
 previous_revision uuid REFERENCES bito_matching_private.v2_weight_revisions(revision),
 restored_from uuid REFERENCES bito_matching_private.v2_weight_revisions(revision),
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
 engine text NOT NULL DEFAULT 'bito-v2-weight-v1' CHECK(engine='bito-v2-weight-v1'),
 locatie smallint NOT NULL CHECK(locatie BETWEEN 0 AND 100),
 vastgoed smallint NOT NULL CHECK(vastgoed BETWEEN 0 AND 100),
 strategie smallint NOT NULL CHECK(strategie BETWEEN 0 AND 100),
 budget smallint NOT NULL CHECK(budget BETWEEN 0 AND 100),
 rendement smallint NOT NULL CHECK(rendement BETWEEN 0 AND 100),
 aanvullend smallint NOT NULL CHECK(aanvullend BETWEEN 0 AND 100),
 financiering smallint NOT NULL CHECK(financiering=0),
 transactiesnelheid smallint NOT NULL CHECK(transactiesnelheid=0),
 CHECK(locatie+vastgoed+strategie+budget+rendement+aanvullend+financiering+transactiesnelheid=100),
 CHECK((locatie>0)::int+(vastgoed>0)::int+(strategie>0)::int+(budget>0)::int+(rendement>0)::int+(aanvullend>0)::int>=3),
 CHECK(previous_revision IS NULL OR previous_revision<>revision),
 CHECK(restored_from IS NULL OR (previous_revision IS NOT NULL AND restored_from<>revision))
);
CREATE TABLE bito_matching_private.v2_weight_head (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 revision uuid NOT NULL REFERENCES bito_matching_private.v2_weight_revisions(revision)
);
ALTER TABLE bito_matching_private.v2_weight_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_matching_private.v2_weight_head ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bito_matching_private.v2_weight_revisions,bito_matching_private.v2_weight_head FROM PUBLIC,anon,authenticated,service_role,bito_matching_runtime;
DO $security$
DECLARE t regclass; role_name text;
BEGIN
 FOREACH t IN ARRAY ARRAY['bito_matching_private.v2_weight_revisions'::regclass,'bito_matching_private.v2_weight_head'::regclass] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=t AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres') THEN RAISE EXCEPTION 'RLS or owner mismatch'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_matching_runtime'] LOOP
   IF has_table_privilege(role_name,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected table privilege'; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.oid=t AND a.grantee<>c.relowner) THEN RAISE EXCEPTION 'Unexpected direct ACL'; END IF;
 END LOOP;
END;
$security$;
-- Synthetic fixture; never part of a future permanent installation.
DO $fixture$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; c uuid:='00000000-0000-4000-8000-000000000003'; fixture_actor uuid:='00000000-0000-4000-8000-000000000099'; n integer;
BEGIN
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 VALUES(a,fixture_actor,'rollback fixture',30,20,20,15,10,5,0,0);
 INSERT INTO bito_matching_private.v2_weight_head(singleton,revision) VALUES(true,a);
 BEGIN
  INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
  VALUES(c,fixture_actor,'invalid total',31,20,20,15,10,5,0,0);
  RAISE EXCEPTION 'Invalid total accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
  VALUES(c,fixture_actor,'unsupported weight',29,20,20,15,10,5,1,0);
  RAISE EXCEPTION 'Unsupported weight accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO bito_matching_private.v2_weight_revisions(revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
  VALUES(c,fixture_actor,'too few groups',50,50,0,0,0,0,0,0);
  RAISE EXCEPTION 'Too few groups accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 VALUES(b,a,fixture_actor,'changed weight',10,20,20,15,10,25,0,0);
 UPDATE bito_matching_private.v2_weight_head SET revision=b WHERE singleton AND revision=a;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'CAS failed'; END IF;
 UPDATE bito_matching_private.v2_weight_head SET revision=a WHERE singleton AND revision=a;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Stale head accepted'; END IF;
 INSERT INTO bito_matching_private.v2_weight_revisions(revision,previous_revision,restored_from,actor_id,reason,locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid)
 SELECT c,b,a,fixture_actor,'restore fixture',locatie,vastgoed,strategie,budget,rendement,aanvullend,financiering,transactiesnelheid FROM bito_matching_private.v2_weight_revisions WHERE revision=a;
 UPDATE bito_matching_private.v2_weight_head SET revision=c WHERE singleton AND revision=b;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Restore CAS failed'; END IF;
 IF (SELECT count(*) FROM bito_matching_private.v2_weight_revisions)<>3 OR NOT EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head h JOIN bito_matching_private.v2_weight_revisions r ON r.revision=h.revision WHERE h.singleton AND r.revision=c AND r.previous_revision=b AND r.restored_from=a AND r.locatie=30 AND r.aanvullend=5) THEN RAISE EXCEPTION 'History verification failed'; END IF;
END;
$fixture$;
SELECT 'v2_weight_closed_storage_fixture_assertions_passed' AS result;
ROLLBACK;
