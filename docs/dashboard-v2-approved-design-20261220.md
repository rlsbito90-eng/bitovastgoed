# Dashboard V2 — approved design, implementation phase 1
Design approved 20 December 2026. **No production release or permission change.**
Base integration/connect-crm-20261208 d0a4835a852b0046b1ea63c098fd6b35ed96e628.
Previous Cockpit V2 web branch is 20 commits ahead / 75 behind; do not merge wholesale.
Native counterpart review/dashboard-v2-ios-20261220, base 8a6d2307f2133cc1a98b5ae554450aec8f71b4ce.
 
This slice: balanced daily-work grid, external activity/AI separate, full-width legacy candidate trajectories with truthful label, AI preview collapsed but accessible, minute-based recomputation. Existing task actions, source statuses, feature flags, exact deal link and AI confirmation preserved. Existing KPI behavior intentionally retained until fee-source proof. Pure object pipeline and signal ownership projectors with a shared synthetic fixture; no runtime binding to unproven source completeness or guessed task links.
 
## Next gates
1. Prove complete authorized object/pipeline reads (exact counts, deterministic paging or consistent snapshot); current useDataStore readiness excludes pipeline metadata and count completeness. Wire object pipeline once proven. No candidate stage fallback. Unknown stage is unassigned. Same object-stage selection as reporting.
2. Prove unique canonical fee rows, full authorized fee coverage and Amsterdam reporting dates; current useUnifiedFeeReporting uses a single select and cannot prove completeness. Then replace overdue KPI with realized YTD and monthly graph, keep overdue in work.
3. Reconcile cockpitSelection/aandachtReview and existing signal generation with current schema; carry verified source task/bid identity, not free-text or object-only heuristics. The new owner projector is intentionally not called from runtime yet. Preserve distinct actions and hard deadline precedence; actual wait/defer needs validated shared review authorization/revision. Do not remove legacy reminders.
4. Native: use same validated server projection via separately approved facade version; Swift decoder and fixture are added on native branch, not yet in production build generator or app transport. Preserve own/visible scope. Full native/Apple and real device acceptance remain mandatory.
5. Formal transaction view only once authoritative transactiebeheer source is proven. Legacy candidate rows are not proof of signing, delivery or payment.
6. Web visual acceptance light/dark/mobile, regression suite and parity; release explicitly separate. No migration, grant, deployment or device installation authorized by design approval.

## Phase 2 — source-proof-backed web dashboard
Minimal authenticated reads only (existing objecten, pipelines, pipeline_stages and object_fee_reporting). Each single-response exact count must match returned unique IDs; a cap/truncation, missing count or error fails closed. No pagination yet: larger datasets fail safely until a consistent bounded server projection is available. The four reads are not an atomic cross-table snapshot; the complete object/fee ID sets must agree, but concurrent updates to the same IDs remain a known limitation. No production query tests, migration, extra grants or deployments performed.
 
The dedicated dashboard source hook replaces the prior dashboard-only fee subscription; reports remain unchanged. Auth scope and request sequence guard stale results; refresh on demand and throttled foreground. All active-object KPIs derive from the same complete minimal object selection; portfolio volume reuses berekenAanbodvolume. Configured default object pipeline only; missing/obsolete stages explicitly unassigned; ambiguous default fails closed. Fee amounts from canonical view, integer cents, exact nondeleted ID coverage incl archived, Europe/Amsterdam calendar year and month, no future dates. Realized is not received, and missing realized fee reference in the current year withholds realized total and monthly graph. Existing attention/work sources are not rewired by this slice; overdue stays in task list.
 
Next: prove actual RLS/source completeness and consistent snapshot behavior in authorized preview; connect verified task/bid link identity and review states; integrate the canonical projection into native server/build. No production release without separate acceptance.
