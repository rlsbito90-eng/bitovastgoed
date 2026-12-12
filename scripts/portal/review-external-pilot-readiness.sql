-- Read-only pilot readiness inventory; no approval, activation or write.
-- Counts and boolean checks only; no document text, identities or secrets.
BEGIN READ ONLY;
SET LOCAL statement_timeout='10s';
WITH required(template_key) AS (
 VALUES ('platform_nda_nl'),('terms_of_use_nl'),('privacy_notice_nl')
), latest AS (
 SELECT DISTINCT ON (r.template_key) r.template_key,r.id,r.snapshot_id,r.official_version
 FROM bito_portal_private.agreement_document_releases r
 JOIN required k USING (template_key)
 ORDER BY r.template_key,r.official_version DESC
), inspected AS (
 SELECT k.template_key,
 EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_drafts d WHERE d.template_key=k.template_key) AS draft_present,
 EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews q WHERE q.template_key=k.template_key) AS review_present,
 l.official_version,
 COALESCE(v.language='nl' AND v.kind||'_nl'=k.template_key AND v.body_hash=encode(sha256(convert_to(v.body,'UTF8')),'hex'),false) AS exact_snapshot_hash_valid,
 CASE WHEN k.template_key='platform_nda_nl' THEN EXISTS(SELECT 1 FROM bito_portal_private.platform_document_activations a WHERE a.release_id=l.id) END AS nda_activation_recorded,
 v.body_hash
 FROM required k LEFT JOIN latest l USING(template_key)
 LEFT JOIN bito_portal_private.agreement_template_versions v ON v.id=l.snapshot_id AND v.template_key=k.template_key
)
SELECT jsonb_build_object(
 'documents',(SELECT jsonb_agg(to_jsonb(i)-'body_hash' ORDER BY i.template_key) FROM inspected i),
 'distinct_terms_privacy_hashes',(SELECT count(DISTINCT body_hash)=2 FROM inspected WHERE template_key IN ('terms_of_use_nl','privacy_notice_nl') AND exact_snapshot_hash_valid),
 'external_gate_closed',(SELECT count(*)=1 AND COALESCE(bool_and(NOT enabled AND external_issuer IS NULL),false) FROM bito_portal_private.settings),
 'external_accounts',(SELECT count(*) FROM bito_portal_private.accounts),
 'external_legal_evidence',(SELECT count(*) FROM bito_portal_private.pilot_legal_evidence),
 'publication_count',(SELECT count(*) FROM bito_portal_private.publications),
 'publication_versions',(SELECT count(*) FROM bito_portal_private.publication_versions),
 'mandate_count',(SELECT count(*) FROM bito_portal_private.exclusive_mandates),
 'commercial_streams',(SELECT count(*) FROM bito_portal_private.brokerage_streams),
 'commercial_revisions',(SELECT count(*) FROM bito_portal_private.brokerage_revisions)
) AS pilot_readiness;
COMMIT;
