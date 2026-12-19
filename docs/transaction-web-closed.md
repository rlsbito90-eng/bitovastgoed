# Closed transaction web module

Source base: 45aad74c73d5f8239f1cb2e19daf17c3581ed3d2. Branch deployment remains disabled in vercel.json. Frontend feature off unless VITE_TRANSACTION_MANAGEMENT_V1=true and offline preview is false. No data or credentials in this branch.

Backend closed wire SQL commit: 4f891098b31e29514230eb67c2a0127d14cd7196, in rlsbito90-eng/bito-crm-ios. Apply the first six transaction packages before the seventh in rollback staging only. The SQL regression passed, including cursor scope, redaction, role revocation, all three operator actions, cross-dossier subject rejection and identical request replay. Staging post-check: no transaction schema, test objects or relations.

The web source expects GET /api/crm/transacties/v1/list (object_id, deal_id, phase, q, cursor, limit), GET /api/crm/transacties/v1/:id and POST /api/crm/transacties/v1/:id/command. The list sorts newest agreement first, with stable UUID tie-break and cursor; changing filters restarts the page. Three operator actions only: verify_party, confirm_condition (satisfied), resolve_issue. An action requires direct user confirmation and evidence reference, uses the current event time, revision and unique request UUID. Unconfirmed delivery of a response retains the exact request for manual retry. No optimistic state change. Re-fetch on confirmed success/conflict. Evidence is not sent in read projections.

server/transactions/handler.mjs implements the transport core and repository.mjs implements parameter-bound calls to the private wire SQL functions. Neither file is registered as a deployed route. Default server setting is disabled. Local node --test server/transactions/handler.test.mjs: 13/13 passed. Tests use injected verifier/repository; they are not an actual identity-provider or SQL-driver network test. Frontend Vitest and full build are not yet run.

## Release blockers

- Wire the actual verified session provider for the correct CRM project, check current CRM role and exact existing CRM object/deal/relationship access; do not trust user_metadata, client claims, user IDs in request bodies, or unverified tokens. Confirm revocation semantics; role and explicit grant checks in SQL are not a substitute for live identity verification and existing CRM scope. Verify atomicity when scope changes concurrently.
- Introduce and independently review least-privilege server-only DB permissions. The private functions are currently granted to no runtime role. No generic SQL endpoint, public RPC, or broad service credential. Ensure raw internal functions are not callable via runtime and storage/document ACLs stay unchanged.
- Complete operation allowlists and approval flows separately for adding parties/agreements, signature, notary, finances, start transaction, and closing. Verify corrections, idempotency, task edge cases and legacy write conflicts.
- Check privacy-safe platform logs (including search query strings), strict request rate/size limits, and production/staging isolation.
- npm ci, npx tsc --noEmit, npm test -- src/lib/transacties/contract.test.ts, npm run build, protected browser acceptance (auth switch, role removal, pagination, smaller screens, network loss and uncertain writes). No automatic deployment or production merge. 
