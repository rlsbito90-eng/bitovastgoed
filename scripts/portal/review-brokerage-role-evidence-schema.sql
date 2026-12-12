-- DISPOSABLE REVIEW ONLY; no production installation authorized.
-- Closed append-only evidence storage. No runtime grants or confirmation API.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer' OR session_user<>current_user
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls))
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NULL
 OR to_regclass('bito_portal_private.agreement_document_releases') IS NULL
 OR to_regclass('bito_portal_private.agreement_template_versions') IS NULL
 OR EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='bito_portal_private'::regnamespace AND relname IN ('brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'))
 THEN RAISE EXCEPTION 'Disposable evidence schema fixture required'; END IF;
END $guard$;

CREATE TABLE bito_portal_private.brokerage_role_evidence (
 id uuid PRIMARY KEY,
 object_id uuid NOT NULL,
 role_revision integer NOT NULL,
 party_id uuid NOT NULL REFERENCES public.relaties(id),
 kind text NOT NULL CHECK(kind IN ('seller_choice','publication_permission','seller_engagement','seller_fee','buyer_engagement','buyer_fee')),
 release_id uuid NOT NULL REFERENCES bito_portal_private.agreement_document_releases(id),
 snapshot_id uuid NOT NULL REFERENCES bito_portal_private.agreement_template_versions(id),
 body_hash text NOT NULL CHECK(body_hash ~ '^[0-9a-f]{64}$'),
 artifact_id uuid NOT NULL,
 artifact_hash text NOT NULL CHECK(artifact_hash ~ '^[0-9a-f]{64}$'),
 agreed_at timestamptz NOT NULL,
 expires_at timestamptz,
 registered_by uuid NOT NULL REFERENCES auth.users(id),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(object_id,role_revision) REFERENCES bito_portal_private.brokerage_role_drafts(object_id,revision),
 CHECK(expires_at IS NULL OR expires_at>agreed_at),
 CHECK(agreed_at<=registered_at)
);
CREATE INDEX brokerage_role_evidence_scope_idx ON bito_portal_private.brokerage_role_evidence(object_id,role_revision,party_id,kind);

CREATE TABLE bito_portal_private.brokerage_role_evidence_reviews (
 evidence_id uuid PRIMARY KEY REFERENCES bito_portal_private.brokerage_role_evidence(id),
 decision text NOT NULL CHECK(decision IN ('verified','rejected')),
 review_note text NOT NULL CHECK(review_note=trim(review_note) AND length(review_note) BETWEEN 1 AND 2000),
 reviewed_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE bito_portal_private.brokerage_role_evidence_withdrawals (
 evidence_id uuid PRIMARY KEY REFERENCES bito_portal_private.brokerage_role_evidence(id),
 reason text NOT NULL CHECK(reason=trim(reason) AND length(reason) BETWEEN 1 AND 2000),
 withdrawn_by uuid NOT NULL REFERENCES auth.users(id),
 withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE bito_portal_private.brokerage_role_conflict_reviews (
 id uuid PRIMARY KEY,
 object_id uuid NOT NULL,
 role_revision integer NOT NULL,
 seller_id uuid NOT NULL REFERENCES public.relaties(id),
 side text NOT NULL CHECK(side IN ('koper','verkoper')),
 -- Canonical inventory snapshot only. Complete authoritative collection is a future gate.
 obligation_inventory jsonb NOT NULL CHECK(jsonb_typeof(obligation_inventory)='array' AND octet_length(obligation_inventory::text)<=262144),
 obligation_fingerprint text NOT NULL CHECK(obligation_fingerprint=encode(sha256(convert_to(obligation_inventory::text,'UTF8')),'hex')),
 review_note text NOT NULL CHECK(review_note=trim(review_note) AND length(review_note) BETWEEN 1 AND 2000),
 reviewed_by uuid NOT NULL REFERENCES auth.users(id),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(object_id,role_revision) REFERENCES bito_portal_private.brokerage_role_drafts(object_id,revision)
);
CREATE INDEX brokerage_role_conflict_scope_idx ON bito_portal_private.brokerage_role_conflict_reviews(object_id,role_revision,reviewed_at DESC);

CREATE FUNCTION bito_portal_private.review_role_evidence_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE d record; actor uuid; source_evidence record; expected_kind text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Evidence history is append-only' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='brokerage_role_evidence' THEN
  actor:=NEW.registered_by;
  NEW.registered_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side NOT IN ('koper','verkoper')
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=NEW.party_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Current object, revision or party unavailable' USING ERRCODE='42501'; END IF;
  IF (NEW.kind IN ('seller_choice','publication_permission','seller_engagement','seller_fee') AND NEW.party_id<>d.seller_id)
   OR (NEW.kind IN ('seller_engagement','seller_fee') AND d.proposed_side<>'verkoper')
   OR (NEW.kind IN ('buyer_engagement','buyer_fee') AND (d.proposed_side<>'koper' OR NEW.party_id=d.seller_id))
  THEN RAISE EXCEPTION 'Evidence role or party mismatch' USING ERRCODE='42501'; END IF;
  expected_kind:=CASE NEW.kind WHEN 'seller_choice' THEN 'seller_mandate' WHEN 'publication_permission' THEN 'seller_mandate' WHEN 'buyer_engagement' THEN 'buyer_fee' ELSE NEW.kind END;
  IF NOT EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases r JOIN bito_portal_private.agreement_template_versions v ON v.id=r.snapshot_id
   WHERE r.id=NEW.release_id AND r.snapshot_id=NEW.snapshot_id AND r.template_key=v.template_key AND v.kind=expected_kind
   AND v.body_hash=NEW.body_hash AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex') AND r.released_at<=NEW.agreed_at)
  THEN RAISE EXCEPTION 'Evidence document version mismatch' USING ERRCODE='42501'; END IF;
 ELSIF TG_TABLE_NAME IN ('brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals') THEN
  SELECT e.* INTO source_evidence FROM bito_portal_private.brokerage_role_evidence e WHERE e.id=NEW.evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence unavailable' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(source_evidence.object_id::text,78220));
  IF TG_TABLE_NAME='brokerage_role_evidence_reviews' THEN
   actor:=NEW.reviewed_by;
   NEW.reviewed_at:=clock_timestamp();
   IF EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_withdrawals w WHERE w.evidence_id=NEW.evidence_id)
   OR NEW.reviewed_at<source_evidence.registered_at
   THEN RAISE EXCEPTION 'Evidence withdrawn or review chronology invalid' USING ERRCODE='42501'; END IF;
   IF NEW.decision='verified' AND source_evidence.expires_at IS NOT NULL AND source_evidence.expires_at<=NEW.reviewed_at
   THEN RAISE EXCEPTION 'Expired evidence' USING ERRCODE='42501'; END IF;
  ELSE
   actor:=NEW.withdrawn_by;
   NEW.withdrawn_at:=clock_timestamp();
   IF NEW.withdrawn_at<source_evidence.registered_at OR EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_evidence_reviews r WHERE r.evidence_id=NEW.evidence_id AND r.reviewed_at>NEW.withdrawn_at)
   THEN RAISE EXCEPTION 'Withdrawal chronology invalid' USING ERRCODE='42501'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='brokerage_role_conflict_reviews' THEN
  actor:=NEW.reviewed_by;
  NEW.reviewed_at:=clock_timestamp();
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.object_id::text,78220));
  SELECT r.* INTO d FROM bito_portal_private.brokerage_role_drafts r WHERE r.object_id=NEW.object_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR d.revision<>NEW.role_revision OR d.proposed_side<>NEW.side OR d.seller_id IS DISTINCT FROM NEW.seller_id
   OR NOT EXISTS(SELECT 1 FROM public.objecten o WHERE o.id=NEW.object_id AND o.soft_deleted_at IS NULL AND NOT o.is_archived AND (d.seller_id=o.verkoper_relatie_id OR d.seller_id=o.eigenaar_relatie_id))
   OR NOT EXISTS(SELECT 1 FROM public.relaties p WHERE p.id=d.seller_id AND p.soft_deleted_at IS NULL)
  THEN RAISE EXCEPTION 'Conflict review scope mismatch' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unexpected evidence relation' USING ERRCODE='42501';
 END IF;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=actor AND u.role::text='admin')
 THEN RAISE EXCEPTION 'Evidence reviewer not authorized' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $fn$;

-- Revoke all explicit/default rights on NEW objects only, including PUBLIC.
-- No role memberships, existing tables or functions are changed.
DO $close$
DECLARE t text; a record;
BEGIN
 FOREACH t IN ARRAY ARRAY['brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'] LOOP
  EXECUTE format('ALTER TABLE bito_portal_private.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE bito_portal_private.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE bito_portal_private.%I FROM PUBLIC',t);
  FOR a IN SELECT DISTINCT x.grantee FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE c.oid=to_regclass('bito_portal_private.'||t) AND x.grantee<>c.relowner AND x.grantee<>0 LOOP
   EXECUTE format('REVOKE ALL ON TABLE bito_portal_private.%I FROM %I',t,pg_get_userbyid(a.grantee));
  END LOOP;
  EXECUTE format('CREATE TRIGGER evidence_insert_history_guard BEFORE INSERT OR UPDATE OR DELETE ON bito_portal_private.%I FOR EACH ROW EXECUTE FUNCTION bito_portal_private.review_role_evidence_guard()',t);
  EXECUTE format('CREATE TRIGGER evidence_truncate_history_guard BEFORE TRUNCATE ON bito_portal_private.%I FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_role_evidence_guard()',t);
 END LOOP;
 REVOKE ALL ON FUNCTION bito_portal_private.review_role_evidence_guard() FROM PUBLIC;
 FOR a IN SELECT DISTINCT x.grantee FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x WHERE p.oid='bito_portal_private.review_role_evidence_guard()'::regprocedure AND x.grantee<>p.proowner AND x.grantee<>0 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION bito_portal_private.review_role_evidence_guard() FROM %I',pg_get_userbyid(a.grantee));
 END LOOP;
END $close$;
-- No role confirmation table or callable write endpoint in this closed increment.
