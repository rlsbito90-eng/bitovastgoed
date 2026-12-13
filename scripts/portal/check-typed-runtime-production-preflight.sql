-- READ ONLY. Production preflight for typed publication and bid binding.
-- Baseline: cf62080bc9e61c82653051c1dc859f9ba7077528.
-- No customer rows, DDL, grants, or activation. Not an installation script.
-- A passing baseline does NOT authorize installation: the production writer
-- coverage, real executor ACLs, source dependency ordering, full command
-- rehearsal and independent before/after comparison are separate gates.
WITH expected(name, hash) AS (VALUES
 ('assert_reviewed_config_revision','8834de90d28baa9c291973465410624c'),
 ('issue_object_terms','3cba6df334c6ee118699d2234fe1d568'),
 ('pin_reviewed_object_config','e557638c3087c22d15a42a450bdf669d'),
 ('runtime_bid_api','46f4e4cc8f701419011316699439e95c'),
 ('runtime_publication_command','8f61adb2bac79074112b2cdb0c04d684'),
 ('runtime_v1_internal_publication_command','0ab8112893c4a10588290ae6b93dc7c7')
), routines AS (
 SELECT p.*, n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='bito_portal_private'
), relations AS (
 SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='bito_portal_private' AND c.relkind IN ('r','p')
), source_checks AS (
 SELECT e.name, count(r.oid)=1 AND coalesce(bool_and(md5(r.prosrc)=e.hash),false) AS exact
 FROM expected e LEFT JOIN routines r ON r.proname=e.name GROUP BY e.name
), summary AS (
 SELECT
 (SELECT count(*) FROM relations) AS tables,
 (SELECT count(*) FROM routines) AS functions,
 (SELECT count(*) FROM relations WHERE NOT relrowsecurity) AS missing_rls,
 (SELECT count(*) FROM relations WHERE has_table_privilege('anon',oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE')) AS direct_writer_tables,
 (SELECT count(*) FROM routines WHERE has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')) AS directly_callable_functions,
 (SELECT count(*) FROM source_checks WHERE exact) AS exact_sources,
 (SELECT count(*) FROM bito_portal_private.settings WHERE singleton AND enabled IS FALSE) = 1 AS portal_closed,
 (SELECT count(*) FROM bito_portal_private.accounts) AS account_count,
 (SELECT count(*) FROM bito_portal_private.agreement_template_drafts) AS document_drafts,
 (SELECT count(*) FROM bito_portal_private.agreement_template_versions) AS official_versions,
 (SELECT count(*) FROM bito_portal_private.agreement_document_releases) AS official_releases,
 (SELECT count(*) FROM bito_portal_private.brokerage_streams) AS commercial_streams,
 (SELECT count(*) FROM bito_portal_private.brokerage_revisions) AS commercial_revisions,
 (SELECT count(*) FROM routines WHERE proname IN ('review_render_released_template','review_compose_typed_terms','review_assert_typed_terms_binding','review_typed_runtime_publication','review_typed_runtime_bid','review_typed_source_gate')) AS candidate_functions_installed
)
SELECT *, (tables=56 AND functions=145 AND missing_rls=0 AND direct_writer_tables=0
 AND directly_callable_functions=0 AND exact_sources=6 AND portal_closed
 AND account_count=0 AND candidate_functions_installed=0) AS closed_baseline_matches,
 false AS installation_authorized
FROM summary;
