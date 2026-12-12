\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regnamespace('bito_portal_private') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable empty test database required'; END IF;
END $guard$;
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE bito_portal_brokerage_read NOLOGIN;
CREATE ROLE bito_portal_brokerage_write NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA bito_portal_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id),role text NOT NULL);
CREATE TABLE public.relaties(id uuid PRIMARY KEY,soft_deleted_at timestamptz);
CREATE TABLE public.objecten(id uuid PRIMARY KEY,soft_deleted_at timestamptz,is_archived boolean NOT NULL DEFAULT false,verkoper_relatie_id uuid REFERENCES public.relaties(id),eigenaar_relatie_id uuid REFERENCES public.relaties(id));
CREATE TABLE bito_portal_private.agreement_template_drafts(
 template_key text PRIMARY KEY,kind text NOT NULL,
 CONSTRAINT agreement_template_drafts_kind_check CHECK ((kind = ANY (ARRAY['platform_nda'::text, 'object_nda_clause'::text, 'buyer_fee'::text, 'seller_mandate'::text, 'terms_of_use'::text, 'privacy_notice'::text, 'intermediary_agreement'::text])))
);
INSERT INTO auth.users VALUES ('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles VALUES ('20000000-0000-4000-8000-000000000001','admin'),('20000000-0000-4000-8000-000000000002','medewerker');
INSERT INTO public.relaties(id) VALUES ('20000000-0000-4000-8000-000000000003'),('20000000-0000-4000-8000-000000000004'),('20000000-0000-4000-8000-000000000005');
INSERT INTO public.objecten(id,verkoper_relatie_id,eigenaar_relatie_id) VALUES
 ('20000000-0000-4000-8000-000000000006','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004'),
 ('20000000-0000-4000-8000-000000000007','20000000-0000-4000-8000-000000000005',NULL);
INSERT INTO bito_portal_private.agreement_template_drafts VALUES
 ('platform_nda_nl','platform_nda'),('object_nda_c01_nl','object_nda_clause'),('buyer_fee_nl','buyer_fee'),('seller_mandate_nl','seller_mandate'),('terms_of_use_nl','terms_of_use'),('privacy_notice_nl','privacy_notice'),('intermediary_agreement_nl','intermediary_agreement');
\ir review-brokerage-role-draft-schema.sql
DO $tests$
DECLARE
 actor uuid:='20000000-0000-4000-8000-000000000001';
 staff uuid:='20000000-0000-4000-8000-000000000002';
 seller uuid:='20000000-0000-4000-8000-000000000003';
 ownerid uuid:='20000000-0000-4000-8000-000000000004';
 other uuid:='20000000-0000-4000-8000-000000000005';
 obj uuid:='20000000-0000-4000-8000-000000000006';
 obj2 uuid:='20000000-0000-4000-8000-000000000007';
 result jsonb;
 grantee text;
BEGIN
 IF (SELECT count(*) FROM bito_portal_private.agreement_template_drafts)<>7 OR (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>0 THEN RAISE EXCEPTION 'Existing rows changed or role backfilled'; END IF;
 INSERT INTO bito_portal_private.agreement_template_drafts VALUES ('seller_engagement_nl','seller_engagement'),('seller_fee_nl','seller_fee');
 BEGIN INSERT INTO bito_portal_private.agreement_template_drafts VALUES ('invalid_nl','unknown_kind'); RAISE EXCEPTION 'Unknown document kind accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 result:=bito_portal_private.review_brokerage_role_draft_read(actor,obj);
 IF result IS DISTINCT FROM jsonb_build_object('objectId',obj,'revision',0,'proposedSide','onbekend','sellerId',NULL,'changeReason',NULL,'status','niet_ingesteld') THEN RAISE EXCEPTION 'Existing object incorrectly assigned'; END IF;
 result:=bito_portal_private.review_brokerage_role_draft_append(actor,obj,0,'koper',seller,'Fictieve voorkeur');
 IF result->>'status'<>'concept' OR (result->>'revision')::int<>1 OR result->>'proposedSide'<>'koper' THEN RAISE EXCEPTION 'Draft readback incorrect'; END IF;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,0,'verkoper',seller,'Stale'); RAISE EXCEPTION 'Stale revision accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(staff,obj,1,'verkoper',seller,'Wrong actor'); RAISE EXCEPTION 'Staff write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_read(staff,obj); RAISE EXCEPTION 'Staff read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,1,'verkoper',other,'Wrong seller'); RAISE EXCEPTION 'Other seller accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,1,'beide',seller,'Both'); RAISE EXCEPTION 'Both sides accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,1,'onbekend',seller,'Invalid'); RAISE EXCEPTION 'Unknown with party accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,1,'koper',NULL,'Invalid'); RAISE EXCEPTION 'Chosen side without party accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 result:=bito_portal_private.review_brokerage_role_draft_append(actor,obj,1,'verkoper',ownerid,'Nieuwe voorkeur');
 IF result->>'status'<>'concept' OR (result->>'revision')::int<>2 OR result->>'proposedSide'<>'verkoper' THEN RAISE EXCEPTION 'Role change incorrect'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_drafts WHERE object_id=obj AND revision=1 AND proposed_side='koper') THEN RAISE EXCEPTION 'Prior revision lost'; END IF;
 result:=bito_portal_private.review_brokerage_role_draft_read(actor,obj2);
 IF (result->>'revision')::int<>0 THEN RAISE EXCEPTION 'Cross-object revision leak'; END IF;
 UPDATE public.relaties SET soft_deleted_at=now() WHERE id=ownerid;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,2,'verkoper',ownerid,'Deleted'); RAISE EXCEPTION 'Deleted party accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.objecten SET is_archived=true WHERE id=obj;
 BEGIN PERFORM bito_portal_private.review_brokerage_role_draft_append(actor,obj,2,'onbekend',NULL,'Archived'); RAISE EXCEPTION 'Archived write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>2 THEN RAISE EXCEPTION 'Denied command mutated rows'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='bito_portal_private.brokerage_role_drafts'::regclass AND relrowsecurity AND relforcerowsecurity) THEN RAISE EXCEPTION 'RLS missing'; END IF;
 FOREACH grantee IN ARRAY ARRAY['anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write'] LOOP
  IF has_table_privilege(grantee,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,DELETE')
  OR has_function_privilege(grantee,'bito_portal_private.review_brokerage_role_draft_read(uuid,uuid)','EXECUTE')
  OR has_function_privilege(grantee,'bito_portal_private.review_brokerage_role_draft_append(uuid,uuid,integer,text,uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Runtime privilege unexpectedly available'; END IF;
 END LOOP;
END $tests$;
ROLLBACK;
DO $post$
BEGIN
 IF to_regnamespace('bito_portal_private') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write')) THEN RAISE EXCEPTION 'Rehearsal rollback incomplete'; END IF;
END $post$;
SELECT 'BROKERAGE_ROLE_DRAFT_SCHEMA_REHEARSAL_PASS' AS result;
