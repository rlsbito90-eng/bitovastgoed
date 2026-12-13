-- DISPOSABLE review only. Actual production mandate and agreement trigger
-- bodies, narrow publication executor, and session-bound publish/pause.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user OR to_regclass('bito_portal_private.fixture_role_refs') IS NULL THEN RAISE EXCEPTION 'Disposable restricted publication fixture required';END IF;
END $guard$;
ALTER TABLE public.objecten ADD COLUMN status text,ADD COLUMN is_archived boolean DEFAULT false,ADD COLUMN soft_deleted_at timestamptz,ADD COLUMN verkoper_relatie_id uuid,ADD COLUMN eigenaar_relatie_id uuid,ADD COLUMN aanbieder_relatie_id uuid;
INSERT INTO public.relaties(id,bedrijfsnaam) VALUES('20000000-0000-4000-8000-000000000779','Fictieve verkoper');
UPDATE public.objecten SET status='beschikbaar',verkoper_relatie_id='20000000-0000-4000-8000-000000000779' WHERE id='20000000-0000-4000-8000-000000000702';
CREATE TABLE bito_portal_private.exclusive_mandates(id uuid PRIMARY KEY,object_id uuid,permission_id uuid,party_id uuid,duration_days integer,agreed_at timestamptz,publish_by timestamptz,start_mode text,contract_start_at timestamptz,first_release_at timestamptz,ends_at timestamptz,revoked_at timestamptz);
CREATE TABLE bito_portal_private.seller_permissions(id uuid PRIMARY KEY,object_id uuid,party_id uuid,channel text,confirmed_at timestamptz,audience text,location_scope text,allow_images boolean,allow_documents boolean,expires_at timestamptz,revoked_at timestamptz);
INSERT INTO bito_portal_private.exclusive_mandates VALUES('20000000-0000-4000-8000-000000000752','20000000-0000-4000-8000-000000000702','20000000-0000-4000-8000-000000000751','20000000-0000-4000-8000-000000000779',45,now()-interval '2 days',now()+interval '1 day','publicatie',NULL,now()-interval '1 day',now()+interval '44 days',NULL);
INSERT INTO bito_portal_private.seller_permissions VALUES('20000000-0000-4000-8000-000000000751','20000000-0000-4000-8000-000000000702','20000000-0000-4000-8000-000000000779','email',now()-interval '2 days','besloten','regio',false,false,NULL,NULL);
-- Fingerprints from independent read-only production catalog:
-- crm_object_available 01654bbcf2d4f91d955b2eec8ffb2d3c
CREATE OR REPLACE FUNCTION bito_portal_private.crm_object_available(p_object uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.objecten o where o.id=p_object and o.status::text='beschikbaar' and not o.is_archived and o.soft_deleted_at is null)
$function$;
-- current_publication_permission c37514411cc80974d41adc936b272b95
CREATE OR REPLACE FUNCTION bito_portal_private.current_publication_permission(p_object uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select s.id from bito_portal_private.exclusive_mandates m
 join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id
 join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null
 join public.objecten o on o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)
 where m.object_id=p_object and m.revoked_at is null and m.agreed_at<=now()
 and (m.first_release_at is not null or m.publish_by is null or m.publish_by>now())
 and (coalesce(m.contract_start_at,m.first_release_at) is null or coalesce(m.contract_start_at,m.first_release_at)<=now()) and (m.ends_at is null or m.ends_at>now())
 and s.channel in ('email','whatsapp','overeenkomst') and s.confirmed_at<=now() and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and bito_portal_private.crm_object_available(p_object)
$function$;
-- pin_exclusive_mandate a712e5f8b07138cc6f45b34414147b50
CREATE OR REPLACE FUNCTION bito_portal_private.pin_exclusive_mandate()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare obj uuid; m bito_portal_private.exclusive_mandates%rowtype; images boolean; docs boolean;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=obj and revoked_at is null for update;
 if not found or (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then raise exception 'exclusive_mandate_required';end if;
 if new.toestemming_versie is distinct from m.permission_id or new.toestemming_versie is distinct from bito_portal_private.current_publication_permission(obj) then raise exception 'current_seller_consent_required';end if;
 select coalesce(bool_or(media_type='foto'),false),coalesce(bool_or(media_type<>'foto'),false) into images,docs from bito_portal_private.media_drafts where publication_id=new.publication_id;
 if not exists(select 1 from public.objecten o where o.id=obj and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) or not bito_portal_private.seller_permission_allows(obj,m.permission_id,new.niveau,case when new.kenmerken->>'adres' is not null then 'adres' else 'regio' end,images,docs) then raise exception 'current_seller_consent_required';end if;
 if m.first_release_at is null then
  update bito_portal_private.exclusive_mandates set first_release_at=now(),ends_at=case when m.start_mode='publicatie' then ((now() at time zone 'Europe/Amsterdam')+make_interval(days=>m.duration_days)) at time zone 'Europe/Amsterdam' else m.ends_at end where id=m.id;
 end if;
 insert into bito_portal_private.exclusive_release_pins(publication_id,revision,mandate_id) values(new.publication_id,new.revision,m.id);
 return new;
end $function$;
-- pin_release_agreements 350fbe53aa9ca053f5674f0bd94e1628
CREATE OR REPLACE FUNCTION bito_portal_private.pin_release_agreements()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if bito_portal_private.pin_reviewed_object_config(new.publication_id,new.revision,new.released_by) then return new;end if;
 raise exception 'reviewed_object_config_required';
end $function$;
-- seller_permission_allows 220d4dee3daa00cd18d7ff793eeffdf5
CREATE OR REPLACE FUNCTION bito_portal_private.seller_permission_allows(p_object uuid, p_version uuid, p_audience text, p_location text, p_images boolean, p_documents boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(bito_portal_private.crm_object_available(p_object) and exists(
 select 1 from bito_portal_private.seller_permissions s join public.relaties r on r.id=s.party_id and r.soft_deleted_at is null
 where s.object_id=p_object and s.id=p_version and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and s.audience=p_audience and array_position(array['verborgen','regio','plaats','adres'],p_location)<=array_position(array['verborgen','regio','plaats','adres'],s.location_scope)
 and (p_images is false or (p_images is true and s.allow_images)) and (p_documents is false or (p_documents is true and s.allow_documents))),false)
$function$;
DROP TRIGGER fixture_pin_typed ON bito_portal_private.publication_versions;
CREATE TRIGGER pin_exclusive_mandate AFTER INSERT ON bito_portal_private.publication_versions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.pin_exclusive_mandate();
CREATE TRIGGER pin_release_agreements AFTER INSERT ON bito_portal_private.publication_versions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.pin_release_agreements();
REVOKE ALL ON FUNCTION bito_portal_private.pin_exclusive_mandate(),bito_portal_private.pin_release_agreements() FROM PUBLIC;
CREATE FUNCTION bito_portal_private.review_typed_publication_session(p_actor uuid,p_session uuid,p_object uuid,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE result jsonb;
BEGIN
 PERFORM bito_portal_private.review_typed_source_gate();
 IF p_cmd->>'actie' IS NULL OR p_cmd->>'actie' NOT IN ('lezen','publiceren','pauzeren','archiveren') OR p_actor IS NULL OR p_session IS NULL OR bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin')
 THEN RAISE EXCEPTION 'typed_publication_session_denied' USING ERRCODE='42501';END IF;
 result:=bito_portal_private.runtime_internal_publication(p_actor,p_object,p_cmd);
 IF bito_portal_private.runtime_internal_session_exists(p_actor,p_session) IS DISTINCT FROM true OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text='admin') THEN RAISE EXCEPTION 'typed_publication_session_denied' USING ERRCODE='42501';END IF;
 RETURN result;
END $fn$;
CREATE ROLE typed_review_publication_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE typed_review_publication_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO typed_review_publication_executor;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_publication_caller;
ALTER TABLE bito_portal_private.publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.publications FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.publication_drafts FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.publication_drafts TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.publication_versions FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.exclusive_mandates ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.exclusive_mandates FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.exclusive_mandates TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.seller_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.seller_permissions FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.seller_permissions TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_terms_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.object_terms_configs FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.object_terms_configs TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_terms_config_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.object_terms_config_reviews FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_reviews TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_terms_config_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.object_terms_config_pins FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_pins TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.platform_document_activations ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.platform_document_activations FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.platform_document_activations TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.terms_versions FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.terms_version_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.terms_release_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.terms_release_pins FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_fee_metadata ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.object_fee_metadata FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.object_fee_metadata TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.media_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.media_drafts FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.media_drafts TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.prepared_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.prepared_media FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.prepared_media TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.brochure_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON bito_portal_private.brochure_jobs FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT ON bito_portal_private.brochure_jobs TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.publication_versions FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.publication_versions TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.exclusive_release_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.exclusive_release_pins FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.exclusive_release_pins TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_relation_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.publication_relation_grants FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.publication_relation_grants TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_account_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.publication_account_grants FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.publication_account_grants TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.terms_release_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.terms_release_pins FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.terms_release_pins TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_terms_config_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.object_terms_config_pins FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.object_terms_config_pins TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.publication_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.publication_events FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.publication_events TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.terms_versions FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT(kind,object_id,version_no,terms,terms_hash,issued_by) ON bito_portal_private.terms_versions TO typed_review_publication_executor;
ALTER TABLE bito_portal_private.object_fee_metadata ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_insert ON bito_portal_private.object_fee_metadata FOR INSERT TO typed_review_publication_executor WITH CHECK(true);
GRANT INSERT(terms_id,basis_points) ON bito_portal_private.object_fee_metadata TO typed_review_publication_executor;
GRANT UPDATE(status,revision,released_revision) ON bito_portal_private.publications TO typed_review_publication_executor;
GRANT UPDATE(first_release_at,ends_at) ON bito_portal_private.exclusive_mandates TO typed_review_publication_executor;
CREATE POLICY restricted_publish_update ON bito_portal_private.publications FOR UPDATE TO typed_review_publication_executor USING(true) WITH CHECK(true);
CREATE POLICY restricted_publish_update ON bito_portal_private.exclusive_mandates FOR UPDATE TO typed_review_publication_executor USING(true) WITH CHECK(true);
GRANT SELECT(id,identity_issuer,identity_subject,status,relatie_id,contactpersoon_id) ON bito_portal_private.accounts TO typed_review_publication_executor;
CREATE POLICY restricted_publish_account ON bito_portal_private.accounts FOR SELECT TO typed_review_publication_executor USING(true);
ALTER TABLE public.objecten ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON public.objecten FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT(id,eigenaar_relatie_id,status,soft_deleted_at,is_archived,verkoper_relatie_id,aanbieder_relatie_id) ON public.objecten TO typed_review_publication_executor;
ALTER TABLE public.relaties ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON public.relaties FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT(id,bedrijfsnaam,soft_deleted_at) ON public.relaties TO typed_review_publication_executor;
ALTER TABLE public.relatie_contactpersonen ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON public.relatie_contactpersonen FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT(id,relatie_id,email) ON public.relatie_contactpersonen TO typed_review_publication_executor;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY restricted_publish_read ON public.user_roles FOR SELECT TO typed_review_publication_executor USING(true);
GRANT SELECT(user_id,role) ON public.user_roles TO typed_review_publication_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_source_gate(),bito_portal_private.runtime_internal_session_exists(uuid,uuid),bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]),bito_portal_private.assert_reviewed_config_revision(uuid,integer),bito_portal_private.pin_reviewed_object_config(uuid,integer,uuid),bito_portal_private.issue_object_terms(uuid,uuid,text,text,uuid,integer),bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb),bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean),bito_portal_private.current_publication_permission(uuid),bito_portal_private.crm_object_available(uuid),bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.runtime_mandate_renewal_list(uuid,uuid),bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_v1_live_access(text,text,text),bito_portal_private.runtime_live_access(text,text,text) TO typed_review_publication_executor;
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_publication_executor;
ALTER FUNCTION bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) OWNER TO typed_review_publication_executor;
ALTER FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) OWNER TO typed_review_publication_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_publication_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb),bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb) TO typed_review_publication_caller;
DO $acl$ BEGIN
 IF has_table_privilege('typed_review_publication_executor','public.objecten','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege('typed_review_publication_executor','public.objecten','INSERT,UPDATE')
 OR has_table_privilege('typed_review_publication_executor','bito_portal_private.agreement_template_versions','SELECT')
 OR has_table_privilege('typed_review_publication_executor','bito_portal_private.fixture_role_refs','SELECT')
 OR has_table_privilege('typed_review_publication_executor','auth.sessions','SELECT')
 OR has_table_privilege('typed_review_publication_caller','bito_portal_private.publications','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege('typed_review_publication_caller','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_publication_caller','bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','EXECUTE')
 OR has_function_privilege('typed_review_publication_executor','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE')
 OR pg_has_role('typed_review_publication_caller','typed_review_publication_executor','MEMBER') OR pg_has_role('typed_review_publication_executor','typed_review_validator','MEMBER')
 THEN RAISE EXCEPTION 'Restricted publication boundary breached';END IF;
END $acl$;
-- The pre-existing synthetic actor has a current session from session fixture.
SET LOCAL ROLE typed_review_publication_caller;
DO $denied$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_publication_session('20000000-0000-4000-8000-000000000750',NULL,'20000000-0000-4000-8000-000000000702',jsonb_build_object('actie','pauzeren','objectId','20000000-0000-4000-8000-000000000702','id','20000000-0000-4000-8000-000000000701','expectedRevision',5));
 RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_publication_session_denied' THEN RAISE;END IF;END;
END $denied$;
RESET ROLE;
