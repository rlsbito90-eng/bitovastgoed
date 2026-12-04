# Bito Connect V1 — media processing release gate

Status: candidate only; no production deployment authorized.

## Separation of responsibilities

- Trusted intake records original identity, source permission, size and digest independently at ingestion. Existing CRM files without this evidence stay unpublished; do not infer historical digests from mutable storage.
- The broker checks authorization and obtains a bounded immutable snapshot. The broker owns the narrowly scoped database and storage credentials. Never forward them to a parser.
- The disposable decoder receives only one bounded byte stream and an allowlisted format. No host files, secrets, network, Docker socket or provider identity. It returns a visual derivative and exits. No original PDF is published automatically.
- The broker independently verifies returned size, format and digest, rechecks permission and revision, records provenance and makes only approved derivatives eligible for publication.
- A manual review of visible confidential details, document purpose and legal/scale fidelity is separate from technical normalization. Visual PDF derivatives are not searchable, signed originals or certified scale drawings.

## Cost and deployment decision

Use existing CI for synthetic isolation evidence; this is not a production queue or processor. No additional paid service is provisioned. Do not send customer documents into CI or CI artifacts. CI minutes may count toward the account allowance.

A production execution host must be explicitly selected and proven to support the runtime boundary. An existing controlled host is a candidate; availability, operational ownership, update process, backup, monitoring and cost are not yet established. If no suitable host is available without added costs, retain fail-closed manual publication of approved documents (after a separately verified workflow) or omit media publication; do not silently downgrade isolation.

## Release requirements (not accepted yet)

1. Immutable, reviewed runtime image digest and package provenance; security update and vulnerability review. CI currently builds a mutable Ubuntu tag.
2. Dedicated restricted production identity, approved secret handling, no untrusted shell arguments, no parser access to CRM/provider credentials.
3. Hard input/output streaming limits, aggregate concurrency and queue limits, deadlines, cancellation and removal of the entire worker on timeout. No sensitive data in logs.
4. Production-equivalent proof of non-root, read-only filesystem, offline network, limited capabilities, memory/CPU/PIDs and isolated temporary storage. Assess stronger isolation and parser vulnerabilities; a container is not a complete malware scanner.
5. Trusted CRM intake integration and atomic publication revision/permission checks; real production-equivalent end-to-end negative tests using synthetic data.
6. Separate orphan inventory/GC authority, trusted age, permanent fencing against all current/historical references, failure reconciliation and cost monitoring. No deletion of CRM originals or legal evidence.
7. Explicit operational ownership, incident/rollback procedure, approved cost envelope, final acceptance and release authorization.

## Evidence

- `scripts/portal/test-media-isolation-ci.py`: disposable offline container, inspect configuration and verify inside the container, decode synthetic image/PDF and reject malformed input.
- `scripts/portal/test-local-provider.mjs`: isolated provider and registry rehearsal; not a hosted acceptance.
- `portal-server/snapshot-gc.mjs`: dry-run planner and CI-only deletion candidate.

No credentials, hosted project settings, live data or production release are part of this document.

## Restricted pilot alternative — review only

The existing publication command supports an explicitly reviewed empty media selection. No automatic parser, snapshot collection, or media worker needs to be activated for a text-only offer. The same seller permission, mandate, legal review, revision, recipient, account and session checks remain mandatory. Never introduce an original-file upload bypass or silently remove selected media. Keep all media-worker production grants and credentials disabled. Brochure generation is a distinct capability; only a separately verified server-generated brochure using approved publication fields is eligible, and never an automatically imported CRM original.

This is an optional release scope for explicit owner approval, not a change to the agreed V1 scope. Full photo, floor plan, IM and document availability remains an open production acceptance item. Do not mark the media production gate passed merely because a text-only pilot works. No real data, real email, external rollout or production promotion authorized.

Additional evidence: the fresh SQL tests exercise explicit empty reviewed selection, reject stale revision or missing review, and verify a release without media rows. These tests are isolated, not hosted acceptance.
