-- DISPOSABLE REVIEW ONLY. No production installer or runtime grants.
-- Caller must open a transaction; the rehearsal rolls it back.
DO $guard$
BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regclass('bito_portal_private.brokerage_role_drafts') IS NOT NULL
 OR NOT EXISTS (
   SELECT 1 FROM pg_constraint
   WHERE conrelid='bito_portal_private.agreement_template_drafts'::regclass
   AND conname='agreement_template_drafts_kind_check' AND contype='c' AND convalidated
   AND pg_get_constraintdef(oid) = 'CHECK ((kind = ANY (ARRAY[''platform_nda''::text, ''object_nda_clause''::text, ''buyer_fee''::text, ''seller_mandate''::text, ''terms_of_use''::text, ''privacy_notice''::text, ''intermediary_agreement''::text])))'
 ) THEN RAISE EXCEPTION 'Unexpected disposable schema or original kind constraint'; END IF;
END $guard$;
ALTER TABLE bito_portal_private.agreement_template_drafts
 DROP CONSTRAINT agreement_template_drafts_kind_check,
 ADD CONSTRAINT agreement_template_drafts_kind_check CHECK (
  kind = ANY (ARRAY['platform_nda'::text,'object_nda_clause'::text,'buyer_fee'::text,'seller_mandate'::text,'terms_of_use'::text,'privacy_notice'::text,'intermediary_agreement'::text,'seller_engagement'::text,'seller_fee'::text])
 );
-- Store only an internal proposal for the brokerage side. Never legal approval.
-- No backfill or default inference from old fee records, no updates to objects.
CREATE TABLE bito_portal_private.brokerage_role_drafts (
 object_id uuid NOT NULL REFERENCES public.objecten(id),
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 2147483646),
 proposed_side text NOT NULL CHECK (proposed_side IN ('onbekend','koper','verkoper')),
 seller_id uuid REFERENCES public.relaties(id),
 change_reason text NOT NULL CHECK (length(trim(change_reason)) BETWEEN 1 AND 1000 AND change_reason=trim(change_reason)),
 created_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(object_id,revision),
 CHECK ((proposed_side='onbekend')=(seller_id IS NULL))
);
ALTER TABLE bito_portal_private.brokerage_role_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON bito_portal_private.brokerage_role_drafts FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION bito_portal_private.review_brokerage_role_draft_read(p_actor uuid,p_object uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE r bito_portal_private.brokerage_role_drafts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL OR NOT EXISTS(SELECT 1 FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object ORDER BY revision DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('objectId',p_object,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld'); END IF;
 RETURN jsonb_build_object('objectId',p_object,'revision',r.revision,'proposedSide',r.proposed_side,'sellerId',r.seller_id,'changeReason',r.change_reason,'status','concept');
END $fn$;

CREATE FUNCTION bito_portal_private.review_brokerage_role_draft_append(p_actor uuid,p_object uuid,p_expected integer,p_side text,p_seller uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE actual integer; o public.objecten%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 OR p_object IS NULL THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR p_expected NOT BETWEEN 0 AND 2147483645
 OR p_side IS NULL OR p_side NOT IN ('onbekend','koper','verkoper')
 OR ((p_side='onbekend') IS DISTINCT FROM (p_seller IS NULL))
 OR p_reason IS NULL OR p_reason<>trim(p_reason) OR length(p_reason) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid role draft' USING ERRCODE='22023'; END IF;
 -- Serializes revision creation; recheck current object relationship under row lock.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_object::text,78220));
 SELECT * INTO o FROM public.objecten WHERE id=p_object AND soft_deleted_at IS NULL AND NOT is_archived FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Role draft access denied' USING ERRCODE='42501'; END IF;
 IF p_seller IS NOT NULL AND (
   (p_seller IS DISTINCT FROM o.verkoper_relatie_id AND p_seller IS DISTINCT FROM o.eigenaar_relatie_id)
   OR NOT EXISTS(SELECT 1 FROM public.relaties WHERE id=p_seller AND soft_deleted_at IS NULL)
 ) THEN RAISE EXCEPTION 'Seller relationship not current' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.brokerage_role_drafts WHERE object_id=p_object;
 IF actual<>p_expected THEN RAISE EXCEPTION 'Role draft revision conflict' USING ERRCODE='40001'; END IF;
 INSERT INTO bito_portal_private.brokerage_role_drafts(object_id,revision,proposed_side,seller_id,change_reason,created_by)
 VALUES(p_object,actual+1,p_side,p_seller,p_reason,p_actor);
 RETURN bito_portal_private.review_brokerage_role_draft_read(p_actor,p_object);
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_brokerage_role_draft_read(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.oid='bito_portal_private.brokerage_role_drafts'::regclass AND a.grantee<>c.relowner)
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid IN ('bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)'::regprocedure,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)'::regprocedure) AND a.grantee<>p.proowner)
 THEN RAISE EXCEPTION 'Unexpected role-draft privilege'; END IF;
END $check$;
