# Commercial register production-shaped source review — 10 December 2026

Linked SQL and app workflows 48554842331 and 48554842431 succeeded on 052ee29e45ed3ad10119baa2d67542cf71bf3e5f.

Read-only catalogue checks on the active CRM project vyjocdlwfxrblusfngfq (two separate BEGIN READ ONLY transactions) confirmed:
- All five public source tables exist, with RLS enabled, FORCE false. All four dossier primary keys plus auth.users(id) are UUID.
- public.biedingen.bedrag is bigint, currency text; public.user_roles.role is public.app_role enum admin/medewerker. Object, relation, deal soft_deleted_at and object/deal is_archived exist. Object eigenaar_relatie_id exists.
- 48 private ordinary tables; no brokerage table/index or function found. Private schema owned by postgres. anon/authenticated/service_role have no private schema usage or create.
- Seven existing bito_portal_v2_* logins, no extra commercial role. Existing logins non-superuser/noinherit/non-BYPASSRLS. postgres installer is non-superuser CREATEROLE BYPASSRLS. Existing source policies cannot substitute for explicit permissions of new executors (especially deals and user_roles).
- No production writes, permission changes or deployment performed.

Updated guarded disposable fixture to use actual column types and source RLS; added explicit executor-only SELECT policies with restricted columns, admin-only source role policy, nondeleted object/relation/deal and EUR bids. Existing unrelated policies remain unchanged. Bid arithmetic casts bigint to numeric before multiplying. Linked bid reader gets only the additional currency column. Added checks for no broad table SELECT or mutations, no transport column access, unrelated columns denied, existing policy retention, live revocation of admin role. No new production roles or passwords. Test installer still superuser on disposable DB, not a proof of real non-superuser installation privileges. Synthetic role names remain test-only.

Before permanent installation: settle production transport topology (prefer two dedicated internal roles, no new project, no LOGIN during closed installation; do not silently reuse credentials or widen existing executor access), validate actual production-shaped installation under non-superuser, check current source ACL/default ACL and table policy fingerprints, build pinned rollback-only package, test installer and independent rollback, separately authorize permanent installation. Source permissions and real RLS shape now represented, but actual source constraints/payer authority and proof integrity, amendments/withdrawal, and contract/forecast mapping remain open. No external pilot activation or production UI.
