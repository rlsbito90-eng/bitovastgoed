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
