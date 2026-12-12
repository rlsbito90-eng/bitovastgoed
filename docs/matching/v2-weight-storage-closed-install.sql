-- PERMANENT CLOSED INSTALLATION CANDIDATE. Separate explicit execution approval required.
-- Based on passed rollback-only proof. No fixtures, policies, admin enrollment or API activation.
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
DO $empty$
BEGIN
 IF EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_revisions) OR EXISTS(SELECT 1 FROM bito_matching_private.v2_weight_head) THEN RAISE EXCEPTION 'Unexpected initial rows'; END IF;
END;
$empty$;
SELECT 'v2_weight_closed_install_assertions_passed' AS result;
COMMIT;
