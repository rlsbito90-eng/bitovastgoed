-- Additional fixture columns and legacy prerequisites required by captured commands.
ALTER TABLE bito_portal_private.object_terms_configs ADD COLUMN edited_by uuid,ADD COLUMN edited_at timestamptz;
ALTER TABLE bito_portal_private.object_terms_config_reviews ADD COLUMN recorded_by uuid;
ALTER TABLE bito_portal_private.object_terms_config_reviews ALTER COLUMN id SET DEFAULT gen_random_uuid(),ALTER COLUMN recorded_at SET DEFAULT clock_timestamp(),ADD UNIQUE(publication_id,config_revision);
ALTER TABLE bito_portal_private.terms_evidence ALTER COLUMN id SET DEFAULT gen_random_uuid(),ALTER COLUMN accepted_at SET DEFAULT clock_timestamp(),ADD COLUMN receipt_title text,ADD COLUMN receipt_region text;
CREATE FUNCTION bito_portal_private.eligible_offers_internal(iss text,sub text,cursor_id uuid,p_id uuid,max_rows integer)
RETURNS TABLE(titel text,regio text,id uuid,revision integer) LANGUAGE sql STABLE AS $fixture$
 SELECT pv.titel,pv.regio,p.id,p.released_revision FROM bito_portal_private.publications p JOIN bito_portal_private.publication_versions pv ON pv.publication_id=p.id AND pv.revision=p.released_revision
 WHERE p.id=p_id AND p.status='gepubliceerd' AND EXISTS(SELECT 1 FROM bito_portal_private.accounts a WHERE a.identity_issuer=iss AND a.identity_subject=sub AND a.status='goedgekeurd') LIMIT max_rows
$fixture$;
CREATE FUNCTION bito_portal_private.runtime_platform_nda(iss text,sub text,cmd jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $fixture$
 SELECT jsonb_build_object('status','geaccepteerd','versie',terms_id) FROM bito_portal_private.platform_document_activations LIMIT 1
$fixture$;
CREATE FUNCTION bito_portal_private.current_object_terms(ver uuid,acct uuid,rel uuid,contact uuid) RETURNS uuid LANGUAGE sql STABLE AS $fixture$
 SELECT e.id FROM bito_portal_private.terms_evidence e WHERE e.version_id=ver AND e.account_id=acct AND e.relation_id=rel AND e.contact_id=contact AND NOT EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence_withdrawals w WHERE w.evidence_id=e.id) LIMIT 1
$fixture$;
CREATE FUNCTION bito_portal_private.runtime_live_access(iss text,sub text,mail text) RETURNS boolean LANGUAGE sql STABLE AS $fixture$
 SELECT mail='fixture@example.invalid' AND EXISTS(SELECT 1 FROM bito_portal_private.accounts a WHERE a.identity_issuer=iss AND a.identity_subject=sub AND a.status='goedgekeurd')
$fixture$;
\ir review-typed-runtime-config-receipts.sql
