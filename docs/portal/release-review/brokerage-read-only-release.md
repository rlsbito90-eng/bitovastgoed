# Commercial register — staged internal release review
Status: candidate only, no production changes authorized or executed. External investor access remains closed. Existing seven internal transports remain unchanged. The earlier permanent draft-only database installation must not be rerun.

## Stage 0 — owner practice acceptance, isolated fixture
Use the successful exact-commit GitHub Actions artifact brokerage-fictional-acceptance, served locally with network denied. No real records, credentials, or customer data. Record run ID, source SHA, and artifact digest before acceptance. Practice acceptance is a human decision, not inferred from passing automated tests.

Scenario: fictional bid EUR 2,500,000, brokerage 1.5% excluding VAT, partner 40%, Bito 60%. Expected gross EUR 37,500, partner EUR 15,000, Bito EUR 22,500. Create concept, load history, record actually simulated proposal as new version, review linked bid/deal/buyer/partner, check mobile width and reset. Confirm legal acceptance and withdrawal unavailable and no change in CRM fee forecast, realized revenue, or invoices. Record pass/fail and observations for every step. Do not mark accepted on behalf of owner.

## Stage 1 — separate reader-only production approval
- Require exact latest integrated candidate, successful full workflow, independent read-only production inventory (no secrets or individual dossier data in report), owner practice acceptance, and review of differences against the current production release.
- Verify installed private SQL facades, exact owners, ACLs, RLS, transport membership, current role/login role verification, two closed transport roles, current CRM data integrity, and closed external portal. Do not repeat installer.
- Reader-only mode must have exactly the reader credential, distinct from all existing seven credentials. Writer remains NOLOGIN; no writer password provisioned. Do not pass real passwords through chat, logs, repository, or browser.
- Both the transport reader source gate and the CRM UI reader gate require separately approved source changes. Keep both writer source gates false. Explicit mode read-only; exact candidate SHA and canonical production identity required. No preview or external authorization. The server composition has no writer port and rejects registration; UI has no editor or draft vault.
- Provision reader only after explicit production approval via secure secret-management channel. Verify exact deployment target, TLS CA, six existing edge identity/spoof checks, unauthenticated/foreign-origin/foreign-issuer/revoked-session/nonadmin denial, allowed read of an authorized dossier, and registration denial. Confirm normal CRM routes and external closed state independently.
- If any check fails, stop; use documented prior deployment and remove only the newly introduced reader configuration and disable the newly activated login after reviewing impact. Never reset existing seven transports or delete records.

## Stage 2 — separate draft-write authorization
Only after successful reader-only acceptance, owner approval, and refreshed exact database inventory: separately review draft-write mode and writer credential provisioning. The writer may handle concept/proposed statuses only. Both writer source gates must be explicitly approved. No legal acceptance, termination, accounting or external access. Prove revision conflicts, unknown write outcome (no automatic retry), role isolation, immutable history, and no effects on existing fee forecasts or financial accounting. No test writes to customer records without separate explicit authorization.

## Evidence still outstanding
Full current-candidate CI/build/browser results, actual isolated owner practice acceptance, exact production release merge/reconciliation, independent live inventory, separately approved provisioning and exact-deployment edge verification. This document does not approve any of those actions. The directory refresh and read-only mode are source changes only. Automatic refresh from another device is on returning to the visible app or on manual refresh, not a realtime subscription. 
