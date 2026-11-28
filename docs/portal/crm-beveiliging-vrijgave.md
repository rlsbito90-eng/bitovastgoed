# CRM-hardening – release gate

Internal CRM security is a separate workstream, not replaced by portal identity isolation.

1. Confirm actual deployment, project reference and environment before any database write. Current connector project inventory alone does not prove which backend production uses. Do not extract secret credentials.
2. Review internal-only scope and existing browser, WordPress, Edge Function, scheduled worker and service-role consumers. Run read-only inventory; keep operational audit output private.
3. Staging: apply the rollback-only restrictive guard proposal to the reviewed internal tables. It narrows existing permissions, grants no new ones. Generate formal migration only after testing. Include remaining internal tables after classification.
4. Review sign-up/bootstrap code: account creation must not assign internal privilege automatically. Provision first administrator explicitly through a trusted operator workflow. Confirm existing administrator and recovery path first; preserve profile creation where required. Do not enable external registration in CRM Auth.
5. For all exposed RPCs: classify intended callers, remove unnecessary PUBLIC/anon/authenticated execution, add explicit authorization and actor-binding where appropriate. Review trigger functions, fixed search paths, security-invoker views and private storage. Do not bulk revoke functions used by existing CRM without dependency checks.
6. Test with synthetic identities: anonymous, authenticated without internal role, employee, admin, suspended/deleted identity, separate portal identity. Each must have expected SELECT/INSERT/UPDATE/DELETE, RPC and Storage behavior. Verify both direct API and UI. No unauthorized reads/writes, no admin lockout, no broken CRM workflows.
7. Run Supabase security advisors; classify findings (including intentional no-policy tables) rather than blindly changing every warning. Record test evidence, rollback, and migration identifiers before any production approval.
8. Portal live release remains blocked until both CRM hardening and separate identity/server authorization have been verified. Keep the portal kill switch off until then.

Artifacts in this directory are proposals and diagnostic scripts, not applied production migrations. Existing CI unit tests do not validate database authorization.
