# V2 matching settings — storage review

Status: candidate only; not executed. Base: 7abd57b7b1975614edefc76151db0b97af17c3a8. Vercel simulation passed its focused tests; no database write path.

## Decision
The existing private matching schema has a separate 13-family policy contract and legacy ranking adapter (five editable fields). Live catalog inspection in the preceding step found zero policies, heads, administrators and assessments, and the matching runtime role is non-login. Do not interpret that as authorization to change or reuse the legacy head. The V2 8-group policy has its own two tables in the same private schema. Existing ranking_admins may later provide the administrator allowlist after separately authorized enrollment and verification.

## Closed package
The SQL creates only the V2 revision history and singleton head, enables RLS, removes all non-owner grants, and exercises synthetic records inside one transaction ending ROLLBACK. No live policy, admin or permanent settings seed is authorized. The future permanent package must remove the synthetic fixture and have its own approval. Data constraints enforce exact 100%, three positive groups and locked financing/speed. They are defense in depth, not a substitute for validating JSON integer types before SQL binding.

## Future write contract (not implemented)
- Verify real internal actor and current session with existing V2 access guard; require explicit ranking-admin membership. Never trust actor from request.
- Compare on one authorized source; bind confirmation to actor/session, object, source revision, policy head, weights, reason and expiry. Shared durable or cryptographic confirmation infrastructure must be assessed; current per-instance ephemeral key is not a reliable cross-instance write authorization. Global effect must be separately acknowledged.
- Atomic transaction locks/compares head, validates membership/current session, appends immutable revision and updates singleton with expected head CAS; rollback on any mismatch. Initial head requires separate approved bootstrap. No direct update/delete of historical rows by app roles. Restore copies a prior version into a NEW revision; verify its lineage and exact weights server-side.
- Independent readback, not a retry on ambiguous failure. Include active revision in cache/source ticket. Existing exceptions require explicit review on policy change. No automatic candidate writes or outreach. No old policy reader, public route or DB grant may be silently repurposed.
- Before any trial: independently fingerprint existing CRM + all six legacy private matching tables and their grants/policies, check absence of both new tables. After rollback require exact same fingerprints and absence of new tables. A synthetic owner-side fixture is NOT evidence of authenticated write authorization.

## Outstanding
Positive session and denied non-admin/anonymous tests, concurrency and replay protection, cross-account isolation, audit/readback, native integration and dependency vulnerability review are all required before release.
