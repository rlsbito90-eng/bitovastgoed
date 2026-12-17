# Closed transaction web module
Source base: 45aad74c73d5f8239f1cb2e19daf17c3581ed3d2. No data or credentials in this branch.
Vercel auto-deployment is disabled for this exact branch. Feature is off unless VITE_TRANSACTION_MANAGEMENT_V1=true and offline preview is false. Do not enable until the verified server endpoint and release approval exist.

The UI expects authenticated same-origin JSON at /api/crm/transacties/v1/list and /api/crm/transacties/v1/:id. The list is an additional adapter contract, not yet deployed or implemented by the SQL read_transaction_v1 function. The server must derive actor identity from verified sessions, enforce transaction scope, disable caching, never expose service credentials, and return no document URLs by default. Write actions intentionally absent until the actual server command endpoint and request idempotency are verified. No legacy table fallback and no fabricated records.

Validation required: npm ci, npx tsc --noEmit, npm test -- src/lib/transacties/contract.test.ts, npm run build, protected browser acceptance (including auth switch, pagination and small viewport). No automatic deployment or production merge.
