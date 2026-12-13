# Fixed technical release criteria — Bito Connect typed pilot

Baseline: 7e93d2925546a47443009967f7e92f7b3c6d9f37; GitHub workflow 49126197045, 3/3 jobs passed. This is a closed development branch, not production release approval.

| Gate | Evidence / remaining work |
| --- | --- |
| Typed documents, receipts, read gates, concurrent source writes, scoped config and action executor | Disposable tests passed on baseline |
| Actual publication executor and mandate/receipt triggers | Restricted publication rehearsal in this revision; await CI result |
| Real legal role evidence and account eligibility together with full runtime | Existing separate proof fixtures pass; integrated production-shaped dependency rehearsal still required |
| Real transport | Session-bound config and publication facades require restricted server wiring, verified sessions and explicitly approved release target; legacy bypass must be denied without breaking unrelated CRM routes. No real credentials or flags enabled. |
| Closed installation/rollback | Assemble exact source and ACL manifest, preserve existing owner/grant/policy/trigger definitions, independent catalog and data verification. No package authorized yet. |
| Legal review | Actual operator details, official NDA/courtage texts, seller authority and payment terms approved separately. No fictional legal release or account. |
| Pilot | Internal practical acceptance, then separately approved limited invite-only access. |

**Scope freeze:** no additional feature modules; only defects and the concrete acceptance gates above. The session-bound publication rehearsal intentionally restricts publish/pause/archive/read to administrators; other existing CRM commands are not replaced or activated. Full managed-auth and storage invalidation boundaries are not guaranteed by the disposable session test. No production modification.

## Closed server transport candidate

The existing durable-v2 legal and publication ports now have explicit parameterized session-bound query contracts, result validation, HTTP composition and a production host branch. Source gate `TYPED_RUNTIME_PRODUCTION_APPROVED=false` is intentional. No environment setting or credential can enable it. Default existing routes are unchanged. Before changing the source gate, the final database package must install the session facades with the actual restricted owner grants, deny sessionless sensitive publication/configuration access at the SQL boundary (while preserving other CRM writes), reconcile real role proof and actual external identity/eligibility, and validate the frontend on the approved origin. The test-origin UI gate remains unchanged. This is not an authorized installer. No separate functionality or new credentials added.

## Coordinated cutover candidate — 13 December 2026

The exact combined rights rollback source 1f39b058c8e35e73bccc3d5e52745fdb118df0fa passed all three CI groups and its real production rollback (26/26 matched). Live Vercel deployment dpl_4ctG3vdu7q4dQnKCMHXyaaXDCm5S is based on 900ab560952348ac97da393e825cb559c417c02d, which is an ancestor of the review branch (34 ahead, 0 behind). Production read-only readiness: 16 drafts, 1 complete operator revision, 0 official releases, 0 role concepts/confirmations, 0 publicized propositions, 0 investor accounts; external disabled.

This revision prepares the internal-only source gate, without deploying or enabling it. An explicit exact-production-commit flag and durable-v2 slot are mandatory independently in host and query transport. The server checks two fixed read-only catalog queries for both session entry points, direct legacy config revocation, and non-callable publication implementation. It advertises preparation/typed/blocked state to the actual browser. Before installation concept editing is preserved and publication blocked. After complete installation the typed editor and session-bound path are selected automatically; an incomplete or failed check never falls back to legacy terms. Old inline terms in typed mode are rejected rather than silently discarded. Ordinary dossier editing remains on the existing route. No external runtime approval, platform activation, credentials, database data or deployment aliases are changed.

Cutover order: (1) verify all candidate CI, actual live baseline, rollback source and legal prerequisites; (2) stage production build on the approved integration ref, with exact commit pin and typed flag, without mapping live domains; (3) verify production-origin authentication, before-install capability and normal concept editing; (4) coordinate controlled promotion and separately approved permanent database migration, verify typed capability, all catalog/data invariants and real internal workflow; (5) owner approves actual document versions and evidence for one legitimate proposition before publishing; external access remains disabled and no official proof may be fabricated. Current combined rollback SQL is not a permanent installer; legal evidence registration and positive real workflow remain prerequisites. If staging/migration fails, do not bypass closure: keep or restore previous deployment, retain existing database state. No production modification in this revision.
