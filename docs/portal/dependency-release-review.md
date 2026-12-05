# Bito Connect V1 — dependency release review

## Verified candidate evidence

CI run 47335080350 on PR 656 head 75ebbf6752948ad17b7521d8ada5069d76e64d56:
all five executed workflows green. Artifact 15840562840 contains the
non-forced candidate and its verification. All eight compatibility checks
passed. Baseline root runtime: 20 findings (3 critical, 10 high, 6 moderate,
1 low); candidate: 4 (0 critical, 3 high, 1 moderate). Portal-server runtime:
0 findings in that audit. These are advisory counts, not a penetration test.

Exact reviewed candidate artifact SHA-256:
- package.json: 945ab84808e1bcf6cda166cb2c8db11157836c81170c6e97aa201da2e1e80f22
- package-lock.json: 454ca8ac5efa4fc0940339bf341ed9ef2224ce57b5dd9e442338a861c0ff4c39

The candidate has 90 version changes, including nested esbuild downgrades
from 0.27.7 to 0.27.2; review those before promotion. It was never applied.
A later candidate adds the exact Vite 7.3.8 patch in the disposable checkout.
Do not equate the old passed tests with the later candidate.

## Remaining dependency findings and scope

- Vite: patch candidate 7.3.8, no major upgrade.
- @lovable.dev/mcp-js and @modelcontextprotocol/sdk: the suggested MCP major
  upgrade is not assumed compatible. @hono/node-server is also reported.
- Existing docs/migratie/CRM-EDGE-FUNCTION-MIGRATIEKAART.md already excludes
  the legacy MCP function from first CRM cutover.
- Normal CRM release builds and default dev serving must not load that plugin.
  Explicit BITO_LEGACY_MCP_DEV_ENABLED=true is accepted only for development
  serving; this is not an authorization to expose a development server publicly.
- Legacy MCP source and existing generated function remain unchanged.
  No claim that an existing hosted MCP endpoint is safe or retired. Review
  its actual deployment and authentication separately before relying on it.

## Promotion conditions

1. Obtain the exact next successful candidate artifact and verify the manifest
   digests against the checkout-bound report. Review downgrades and remaining
   advisories; distinguish build tooling from deployed runtime paths.
2. Apply reviewed package manifests/lockfile together, not just version
   strings. Do not silently regenerate or use --force.
3. Re-run all applicable CI checks on the actual resulting commit, including
   normal CRM task/object regressions and full CRM/Connect browser acceptance.
4. Production remains NO-GO pending the broader release gates, actual hosted
   acceptance, legal approval, migration/rollback and explicit owner release.

No main merge, live deployment, production configuration or paid service change.
