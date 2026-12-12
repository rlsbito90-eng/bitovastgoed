-- CANDIDATE ONLY. No execution or role changes authorized.
-- Existing V2 weight tables remain unchanged; corrections are actor/object/route scoped.
BEGIN;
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
-- Future installation requires separate approval; this candidate is rollback-only.
ROLLBACK;
