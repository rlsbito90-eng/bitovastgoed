-- After all previous typed command tests, still in disposable transaction.
-- Role fixtures stand in for the actual role data (tested separately).
CREATE TABLE public.relaties(id uuid PRIMARY KEY,soft_deleted_at timestamptz);
INSERT INTO public.relaties VALUES('20000000-0000-4000-8000-000000000710',NULL);
CREATE TABLE bito_portal_private.brokerage_role_confirmations(id uuid PRIMARY KEY,object_id uuid,role_revision integer,side text,buyer_release_id uuid,conflict_review_id uuid,permission_id uuid,confirmed_by uuid,confirmed_at timestamptz);
UPDATE bito_portal_private.fixture_role_refs SET refs=refs||jsonb_build_object('object_id',object_id);
INSERT INTO bito_portal_private.brokerage_role_confirmations SELECT gen_random_uuid(),object_id,(refs->>'role_revision')::integer,refs->>'side',(refs->>'buyer_release_id')::uuid,(refs->>'conflict_review_id')::uuid,(refs->>'permission_id')::uuid,NULL,now()-interval '1 minute' FROM bito_portal_private.fixture_role_refs;
-- All real read-only role helpers must be stable as well. The real role proof
-- fixture exercises the same read-role source with the real helpers.
ALTER FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamptz) STABLE;
ALTER FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) STABLE;
\ir review-typed-read-role.sql
\ir review-typed-runtime-read-status.sql
ALTER TABLE bito_portal_private.brokerage_role_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_confirmations FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.brokerage_role_confirmations FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_confirmations TO typed_review_validator;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_read_role(uuid,timestamptz) TO typed_review_validator;
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_validator;
ALTER FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) OWNER TO typed_review_validator;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text) FROM PUBLIC;
CREATE ROLE typed_review_status_reader NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO typed_review_status_reader;
ALTER TABLE public.relaties ENABLE ROW LEVEL SECURITY;
CREATE POLICY status_relation_read ON public.relaties FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.accounts FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.accounts TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.publications FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.publication_versions FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.terms_release_pins FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.terms_versions FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.terms_evidence FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence TO typed_review_status_reader;
CREATE POLICY status_read ON bito_portal_private.terms_evidence_withdrawals FOR SELECT TO typed_review_status_reader USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence_withdrawals TO typed_review_status_reader;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid) TO typed_review_status_reader;
DO $acl$ BEGIN
 IF has_table_privilege('typed_review_status_reader','bito_portal_private.brokerage_role_confirmations','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('typed_review_status_reader','bito_portal_private.review_typed_read_role(uuid,timestamptz)','EXECUTE') OR has_function_privilege('typed_review_status_reader','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE') OR has_table_privilege('typed_review_status_reader','public.relaties','SELECT') OR pg_has_role('typed_review_status_reader','typed_review_validator','MEMBER') THEN RAISE EXCEPTION 'Read validator boundary breached';END IF;
END $acl$;
SAVEPOINT typed_read_status_cases;
INSERT INTO bito_portal_private.terms_evidence(id,version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at)
SELECT gen_random_uuid(),id,terms_hash,'20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000711',true,now()-interval '1 hour' FROM bito_portal_private.terms_versions WHERE id='20000000-0000-4000-8000-000000000755';
-- Keep existing release-five NDA and fee evidence inserted by evaluator.
SET LOCAL ROLE typed_review_status_reader;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'detail'); IF got IS DISTINCT FROM 'toegestaan' THEN RAISE EXCEPTION 'Status detail: expected toegestaan, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'media'); IF got IS DISTINCT FROM 'toegestaan' THEN RAISE EXCEPTION 'Status media: expected toegestaan, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'brochure'); IF got IS DISTINCT FROM 'toegestaan' THEN RAISE EXCEPTION 'Status brochure: expected toegestaan, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'bod'); IF got IS DISTINCT FROM 'toegestaan' THEN RAISE EXCEPTION 'Status bod: expected toegestaan, got %',got;END IF;END $assert$;
RESET ROLE;
UPDATE bito_portal_private.terms_evidence SET receipt_publication_revision=3 WHERE receipt_publication_id='20000000-0000-4000-8000-000000000701' AND receipt_publication_revision=5 AND version_id IN(SELECT id FROM bito_portal_private.terms_versions WHERE kind='buyer_fee');
SET LOCAL ROLE typed_review_status_reader;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'detail'); IF got IS DISTINCT FROM 'toegestaan' THEN RAISE EXCEPTION 'Status detail: expected toegestaan, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'bod'); IF got IS DISTINCT FROM 'fee_verplicht' THEN RAISE EXCEPTION 'Status bod: expected fee_verplicht, got %',got;END IF;END $assert$;
RESET ROLE;
UPDATE bito_portal_private.terms_evidence SET receipt_publication_revision=3 WHERE receipt_publication_id='20000000-0000-4000-8000-000000000701' AND receipt_publication_revision=5 AND version_id IN(SELECT id FROM bito_portal_private.terms_versions WHERE kind='object_nda');
SET LOCAL ROLE typed_review_status_reader;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'detail'); IF got IS DISTINCT FROM 'object_nda_verplicht' THEN RAISE EXCEPTION 'Status detail: expected object_nda_verplicht, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'media'); IF got IS DISTINCT FROM 'object_nda_verplicht' THEN RAISE EXCEPTION 'Status media: expected object_nda_verplicht, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'brochure'); IF got IS DISTINCT FROM 'object_nda_verplicht' THEN RAISE EXCEPTION 'Status brochure: expected object_nda_verplicht, got %',got;END IF;END $assert$;
RESET ROLE;
UPDATE bito_portal_private.fixture_role_refs SET permitted=false WHERE object_id='20000000-0000-4000-8000-000000000702';
SET LOCAL ROLE typed_review_status_reader;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'detail'); IF got IS DISTINCT FROM 'niet_ingesteld' THEN RAISE EXCEPTION 'Status detail: expected niet_ingesteld, got %',got;END IF;END $assert$;
DO $assert$ DECLARE got text;BEGIN got:=bito_portal_private.versioned_agreement_status('fixture-issuer','fixture-subject','20000000-0000-4000-8000-000000000701',5,'bod'); IF got IS DISTINCT FROM 'niet_ingesteld' THEN RAISE EXCEPTION 'Status bod: expected niet_ingesteld, got %',got;END IF;END $assert$;
RESET ROLE;
ROLLBACK TO SAVEPOINT typed_read_status_cases;
RELEASE SAVEPOINT typed_read_status_cases;
\echo 'PASS: exact read-status command, restricted evaluator, stale NDA/fee receipt denial across media, brochure, detail and bid status'
