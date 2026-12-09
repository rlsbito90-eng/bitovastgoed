-- Disposable fixture only, not a production schema.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres' OR session_user<>'postgres' OR to_regnamespace('bito_portal_private') IS NOT NULL THEN RAISE EXCEPTION 'Wrong disposable target'; END IF;
END $guard$;
SET createrole_self_grant='set,inherit';
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE bito_portal_onboarding_worker NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_registration_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_account_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_action_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_read_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_terms_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_preferences_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_receipt_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_connect_exec_live_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA bito_portal_private;
REVOKE ALL ON SCHEMA bito_portal_private FROM PUBLIC;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_onboarding_worker,bito_connect_exec_registration_executor,bito_connect_exec_account_executor,bito_connect_exec_action_executor,bito_connect_exec_read_executor,bito_connect_exec_terms_executor,bito_connect_exec_preferences_executor,bito_connect_exec_receipt_executor,bito_connect_exec_live_executor;
CREATE TABLE bito_portal_private.settings(singleton boolean PRIMARY KEY DEFAULT true,enabled boolean NOT NULL,external_issuer text);
INSERT INTO bito_portal_private.settings VALUES(true,false,NULL);
CREATE TABLE public.relaties(id uuid PRIMARY KEY,soft_deleted_at timestamptz,bedrijfsnaam text,kvk_nummer text,vestigingsadres text,vestigingspostcode text,vestigingsplaats text,vestigingsland text);
CREATE TABLE public.relatie_contactpersonen(id uuid PRIMARY KEY,relatie_id uuid NOT NULL,email text,naam text);
CREATE TABLE bito_portal_private.accounts(id uuid PRIMARY KEY,identity_issuer text NOT NULL,identity_subject text NOT NULL,revision integer NOT NULL,status text NOT NULL,relatie_id uuid,contactpersoon_id uuid,UNIQUE(identity_issuer,identity_subject));
CREATE TABLE bito_portal_private.onboarding_nda_evidence(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),account_id uuid NOT NULL REFERENCES bito_portal_private.accounts(id),account_revision integer NOT NULL,version_id uuid NOT NULL,terms_hash text NOT NULL,party jsonb NOT NULL,authority_attested boolean NOT NULL,accepted_at timestamptz NOT NULL DEFAULT now(),UNIQUE(account_id,account_revision,version_id));
CREATE TABLE bito_portal_private.onboarding_nda_bindings(registration_id uuid PRIMARY KEY REFERENCES bito_portal_private.onboarding_nda_evidence(id),account_id uuid NOT NULL,approved_revision integer NOT NULL,relation_id uuid NOT NULL,contact_id uuid NOT NULL,verified_party jsonb NOT NULL);
CREATE TABLE bito_portal_private.agreement_template_versions(id uuid PRIMARY KEY,template_key text NOT NULL,kind text NOT NULL,language text NOT NULL,body text NOT NULL,body_hash text NOT NULL);
CREATE TABLE bito_portal_private.agreement_document_releases(id uuid PRIMARY KEY,template_key text NOT NULL,official_version integer NOT NULL,snapshot_id uuid NOT NULL REFERENCES bito_portal_private.agreement_template_versions(id),UNIQUE(template_key,official_version));
ALTER TABLE bito_portal_private.agreement_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_document_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.onboarding_nda_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.onboarding_nda_bindings ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_registration ON bito_portal_private.onboarding_nda_evidence FOR ALL TO bito_connect_exec_registration_executor USING(true) WITH CHECK(true);
CREATE POLICY fixture_binding_read ON bito_portal_private.onboarding_nda_bindings FOR SELECT TO bito_connect_exec_account_executor,bito_connect_exec_live_executor USING(true);
GRANT SELECT,INSERT ON bito_portal_private.onboarding_nda_evidence TO bito_connect_exec_registration_executor;
GRANT SELECT ON bito_portal_private.accounts,bito_portal_private.settings TO bito_connect_exec_registration_executor;
GRANT SELECT,UPDATE ON bito_portal_private.accounts TO bito_connect_exec_account_executor;
GRANT SELECT ON bito_portal_private.onboarding_nda_bindings TO bito_connect_exec_account_executor,bito_connect_exec_live_executor;
GRANT SELECT ON bito_portal_private.accounts,bito_portal_private.settings,public.relaties,public.relatie_contactpersonen TO bito_connect_exec_live_executor;
CREATE FUNCTION bito_portal_private.contact_is_blocked(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS 'select false';
CREATE FUNCTION bito_portal_private.normalize_legal_source(text) RETURNS text LANGUAGE sql IMMUTABLE AS 'select lower(trim(coalesce($1,'''')))';
-- Only this existing NDA function is a synthetic substitute. It enforces
-- identity/revision/party and the closed gate, and writes a real FK receipt.
CREATE FUNCTION bito_portal_private.runtime_onboarding_nda(p_issuer text,p_subject text,p_cmd jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a bito_portal_private.accounts%rowtype; n bito_portal_private.onboarding_nda_evidence%rowtype; v uuid:='20000000-0000-4000-8000-000000000003'; h text:=repeat('c',64);
BEGIN
 SELECT ac.* INTO a FROM bito_portal_private.accounts ac JOIN bito_portal_private.settings s ON s.singleton AND s.enabled AND s.external_issuer=ac.identity_issuer WHERE ac.identity_issuer=p_issuer AND ac.identity_subject=p_subject AND ac.status='in_beoordeling';
 IF NOT FOUND THEN RAISE EXCEPTION 'account_not_available' USING ERRCODE='42501';END IF;
 IF p_cmd->>'actie'='bevestigen' THEN
  IF p_cmd->>'versie' IS DISTINCT FROM v::text OR p_cmd->>'hash' IS DISTINCT FROM h OR p_cmd->>'accountRevision' IS DISTINCT FROM a.revision::text OR p_cmd->'bevoegd' IS DISTINCT FROM 'true'::jsonb OR p_cmd->'akkoord' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'terms_revision_conflict'; END IF;
  INSERT INTO bito_portal_private.onboarding_nda_evidence(account_id,account_revision,version_id,terms_hash,party,authority_attested) VALUES(a.id,a.revision,v,h,p_cmd->'partij',true) ON CONFLICT(account_id,account_revision,version_id) DO NOTHING;
 ELSIF p_cmd->>'actie'<>'lezen' THEN RAISE EXCEPTION 'invalid_command'; END IF;
 SELECT * INTO n FROM bito_portal_private.onboarding_nda_evidence WHERE account_id=a.id AND account_revision=a.revision AND version_id=v;
 IF p_cmd->>'actie'='bevestigen' AND n.party IS DISTINCT FROM p_cmd->'partij' THEN RAISE EXCEPTION 'onboarding_party_conflict'; END IF;
 RETURN jsonb_build_object('status',CASE WHEN n.id IS NULL THEN 'akkoord_verplicht' ELSE 'registratieakkoord' END,'accountRevision',a.revision,'versie',v,'nummer',1,'hash',h,'tekst','Synthetic NDA','geldigTot',null,'bewijs',n.id,'datum',n.accepted_at,'partij',n.party,'toegang',false);
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_registration_executor;
ALTER FUNCTION bito_portal_private.runtime_onboarding_nda(text,text,jsonb) OWNER TO bito_connect_exec_registration_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_registration_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_onboarding_nda(text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_onboarding_nda(text,text,jsonb) TO bito_portal_onboarding_worker;
CREATE OR REPLACE FUNCTION bito_portal_private.runtime_live_access(p_issuer text, p_subject text, p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(
 select 1 from bito_portal_private.accounts a
 join bito_portal_private.settings s on s.singleton and s.enabled and s.external_issuer=a.identity_issuer
 join public.relaties r on r.id=a.relatie_id and r.soft_deleted_at is null
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 join lateral(select b.relation_id,b.contact_id,b.verified_party from bito_portal_private.onboarding_nda_bindings b where b.account_id=a.id order by b.approved_revision desc limit 1) b on b.relation_id=r.id and b.contact_id=c.id
 where a.identity_issuer=p_issuer and a.identity_subject=p_subject and a.status='goedgekeurd'
 and p_email is not null and length(p_email) between 1 and 254 and p_email=lower(btrim(p_email)) and p_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 and lower(btrim(c.email))=p_email
 and bito_portal_private.normalize_legal_source(r.vestigingsadres)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingspostcode)<>''
 and bito_portal_private.normalize_legal_source(r.vestigingsplaats)<>''
 and not exists(select 1 from (values
 ('naam',r.bedrijfsnaam),('registratienummer',r.kvk_nummer),('adres',r.vestigingsadres||' '||r.vestigingspostcode||' '||r.vestigingsplaats),('land',r.vestigingsland),('vertegenwoordiger',c.naam)
 ) x(k,v) where bito_portal_private.normalize_legal_source(x.v)='' or bito_portal_private.normalize_legal_source(x.v) is distinct from bito_portal_private.normalize_legal_source(b.verified_party->>x.k))
 )
$function$;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_live_access(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_live_access(text,text,text) TO bito_connect_exec_live_executor;
