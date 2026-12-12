# Matching V2 — fixed release scope (2026-12-12)

No expansion of product scope until release. Technical subtasks are not new product milestones.

## Remaining delivery blocks
1. Complete storage and admin operations together: closed installation of two tested tables; prepare secure authorized read/activate/restore path with version history and audit, and explicit admin membership. Preserve default weights, existing policies, internal session checks and exclusions. No new grant or live write without specific approval. Test stale version, concurrent writes, replay, invalid weights, non-admin denial, session and account isolation.
2. Complete user workflow: settings + simulation/confirmation, manual score correction with original score and reason/history, candidate linking and bulk rejection using existing CRM data with explicit confirmation; same calculation in web and native iOS. Use existing candidate implementations where verified. No automatic outreach, bid or contact. Unsupported financing/speed weights remain 0; unknown area/WALT remain unknown. Do not add more criteria or unrelated features.
3. Combined acceptance and production release: integrated authorized tests, review dependency vulnerabilities, production integration on current baseline (never simply promote review-only branch), regression of deadlines/tasks/other CRM features, rollback plan and final approval. Native app integrated and tested against same authorized API, without making web release dependent on unrelated native app work. Any early read-only web release is a separate explicitly accepted reduced scope, not final complete release.

## Reporting
Track completed functionality, blockers and next gate, not expanding percentage denominators. Batch code changes and tests where practical. Separate approval only where necessary for production changes, permission changes or deployment. Do not promise a fixed round count: test failures may require fixes. Do not mark a feature complete merely because its SQL or preview build exists.

## Current status
52 focused tests reported built successfully for simulation preview. Initial V2 live read acceptance 10/10; newer simulation and supplemental weighting still need user acceptance. Closed storage rollback proof passed: 14 existing tables, 1,889 records, 19 identical fingerprint sections. Permanent installation candidate only; no storage or authorization changed by this commit.
