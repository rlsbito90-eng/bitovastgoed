# Permanent closed installation — approval record
Status: prepared, not executed or authorized. No release activation.
Date: 7 December 2026.

## Proven source and candidate
- CI 47808678602 passed. SQL artifact SHA-256 a72b112f3b8bcb9e17f063034acbccc90407efe479b13958b144c3c67f07d2f0; source blob 079a17c3bbf7448e2883094d8b9ecfbe30da09d4.
- Explicit owner approval covered the production rollback rehearsal only. The exact SQL (psql-only directive omitted) passed on CRM project vyjocdlwfxrblusfngfq, including all assertions and rollback.
- Independent pre/post metadata digests matched in 9/9 categories; 116 existing public tables, zero remaining Connect roles or schema. This is not a full provider restore or comparison of individual live CRM rows.
- Permanent review candidate: docs/portal/release-review/production-closed-install.sql.review, commit c717fe11ec536fffd11debff4c8835ca5bc78a43, blob df663df7bf275b5b579f853cb4fc1582e908df5a. Verified against proven source: protective review header/psql quit added; SQL body identical except last PASS message and transaction terminator. Do not execute review file directly. Do not merge into automatic deployment.
- Independent postinstall audit: docs/portal/release-review/production-closed-postinstall.sql, commit 8da11a67635700e9859cbee87e806b58aaa6b6ab. New audit has not yet been executed against an installed production schema.

## Scope of requested separate approval
One atomic permanent CRM install only. 46 private tables; 22 NOLOGIN transport roles; 23 NOLOGIN executor roles; exact 48 transport execute grants. Adds scoped policies and table/column grants on existing CRM tables for the designated executor roles, necessary for later CRM integration. No existing records updated, deleted, or imported. No users, publications, agreements or external issuer seeded. No portal activation, login credentials, notifications, emails, deployments, or external database changes. Existing CRM authentication policies remain untouched. Existing protected Vercel production project remains disabled, all-deployment SSO protection enabled.

## Before execution
Require explicit approval for COMMIT, independently identify target, verify exact immutable blob and fresh structural, ownership, auth and lock preflight. Use one transaction, ON_ERROR_STOP equivalent, lock timeout 3 seconds, statement timeout 30 seconds; fail if existing state differs. Use an execution method that preserves transaction atomicity and cannot partially apply SQL. No splitting or automatic retries. Permanent role and policy additions are real production changes, unlike the rollback rehearsal. Existing backup limitations acknowledged; no provider restore performed.

## After execution
Independently verify expected schema/roles, exact grants, RLS, no logins or sessions, disabled settings, absence of seed records and unchanged existing CRM structure except the approved additions. Verify CRM availability. If execution is ambiguous, inspect state before retrying. If failure precedes commit, rollback; if an unexpected state follows commit, keep external access closed, diagnose and correct with separate approval. Do not drop schema or restore the live database automatically. Actual platform activation is a separate decision.
