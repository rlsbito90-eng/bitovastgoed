# Closed prerequisite rollback candidate

Baseline: ae8bfe9a649159abf7da765fd7f4afa65f338adc. Review only. No production authorization.

This package prepares two append-only role-confirmation/mandate-binding relations and 15 private routines. It does not patch existing public/bid commands, add writer triggers to existing tables, create login roles, add grants, activate accounts, or permit publication. The existing document generator remains untouched.

Exact source blobs:
- review-brokerage-role-confirmation-gates.sql: 079dbc7e4d54caef3d714bda30ee24442a67e605
- review-render-released-template.sql: 06bc93a444a99c51a14c7424b9e2d413b7e555ab
- review-typed-publication-binding.sql: d0271dc10cb8e4277e6542348b53ecf1ab9699bf
- review-typed-runtime-hooks.sql: 7869ee073ad3f67e0a6d8ea1dc6c83f2beac17d4

Production inventory: 56 private tables, all RLS; 145 private routines; no direct anonymous/authenticated writes or execute rights; portal disabled; zero accounts, official versions and releases; 16 draft documents. Existing six command fingerprints matched. The actual owner is non-superuser postgres with BYPASSRLS. Confirmation/binding relations were absent.

Before any actual rollback: obtain separate authorization, repeat independent read-only baseline and verify the exact candidate CI. Execute only the full transaction, never substitute COMMIT for ROLLBACK. Independently re-read security, functions, table inventories and existing document/commercial counts afterward. No test customer records are inserted by this candidate.

Still required for runtime integration: enumerate all dependency writers (including public.objecten, public.relaties, public.relatie_contactpersonen, public.user_roles, auth sessions/users, settings, grants, seller permissions, mandates, evidence, media, activation, CRM and role changes); prove trigger ownership/RLS/ACL compatibility, ordering and concurrency with actual restricted executors; prevent stale acknowledgments and session invalidation races; validate full API paths, including status and idempotent retry; produce a separate full runtime rehearsal. Do not infer completion of those gates from this prerequisite package.
