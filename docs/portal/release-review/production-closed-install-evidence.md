# Closed production install — execution evidence
Date: 7 December 2026. Owner explicitly approved permanent closed installation only.

## Execution
- Target: existing CRM project vyjocdlwfxrblusfngfq, ACTIVE_HEALTHY, eu-north-1.
- Validated candidate blob df663df7bf275b5b579f853cb4fc1582e908df5a, immutable review commit c717fe11ec536fffd11debff4c8835ca5bc78a43. Compared against the previously rollback-tested blob 079a17c3bbf7448e2883094d8b9ecfbe30da09d4. No changes to candidate body beyond the approved final COMMIT and psql-only directives omitted for API execution.
- Supabase apply_migration returned success; migration version 20261207124325, name bito_connect_v1_closed_install independently found in migration history.
- Fresh structural, role, managed Auth and lock preflight passed. No open other client transactions or waiting locks at execution check.

## Independent acceptance
- 46 private tables; existing 116 public tables; 22 NOLOGIN transport roles; 23 NOLOGIN executor roles; exact 48 transport execute grants. No missing or extra grants, direct table access for transport roles, unsafe roles, client execute privileges, missing RLS, fixture roles or sessions.
- 56 CRM policies scoped to designated Connect executor roles. Original CRM metadata fingerprints match 11/11 after excluding authorized Connect-only additions. The one raw schema fingerprint difference was explained by 19 USAGE grants (no grant option) on public for Connect executors. Removing those entries from the comparison matched the original schema fingerprint exactly. No unexpected Connect role memberships.
- All 45 non-settings private tables independently checked empty; one settings row disabled and issuer unconfigured. No external authentication or storage changes.
- Security advisors returned 5 notices (4 WARN, 1 INFO), none identified as Connect-specific. No claim that unrelated warnings were remediated.
- CRM provider status ACTIVE_HEALTHY; production Vercel project live=false, deployment SSO enabled for all, production-enabled flag false, production transport credentials absent.

## Limits and next gate
Existing records were not independently fingerprinted during permanent installation. Provider health and structural acceptance do not substitute for actual CRM user-interface acceptance or full provider backup restore. No credential preparation, deployment or platform activation occurred. Keep all transport roles closed. Next: separately scoped credential and verified TLS connection preparation, then closed runtime acceptance and owner-approved pilot. Preserve existing evidence and do not replay this install.
