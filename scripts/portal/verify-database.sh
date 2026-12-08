#!/usr/bin/env bash
# Only for a fresh disposable PostgreSQL 17 service. No production DB or URLs.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
if [[ "${PGHOST:-}" != 127.0.0.1 || "${PGDATABASE:-}" != portal_ci || "${PGUSER:-}" != postgres || "${PGPASSWORD:-}" != disposable_ci_only || ! "${PGPORT:-}" =~ ^[0-9]+$ ]]; then
  echo "Refusing: requires explicit disposable localhost fixture configuration." >&2
  exit 1
fi
if [[ -n "${PGSERVICE:-}" || -n "${PGSERVICEFILE:-}" || -n "${PGHOSTADDR:-}" || -n "${PGOPTIONS:-}" ]]; then
  echo "Refusing connection overrides." >&2
  exit 1
fi
command -v psql >/dev/null || { echo 'psql is required.' >&2; exit 1; }
pg() { psql -X -v ON_ERROR_STOP=1 "$@"; }
version=$(pg -Atc 'show server_version_num')
[[ "$version" =~ ^17[0-9]{4}$ ]] || { echo "PostgreSQL 17 required." >&2; exit 1; }
fresh=$(pg -Atc "select current_database()='portal_ci' and not exists(select 1 from pg_namespace where nspname in ('auth','bito_portal_private')) and not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m','f'))")
[[ "$fresh" == t ]] || { echo "Refusing nonempty or wrong database." >&2; exit 1; }
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
[[ "$(tail -n 1 docs/portal/crm-beveiliging.staging.sql)" == 'rollback;' ]]
sed '$s/^rollback;$/commit;/' docs/portal/crm-beveiliging.staging.sql > "$tmp"
pg -f docs/portal/tests/synthetic-crm.sql
pg -f "$tmp"
mkdir -p portal-ci-artifacts/v1-release
node scripts/portal/consolidate-fresh-candidates.mjs
pg -f docs/portal/tests/assert-migration-candidates.sql
# Closed installation and rollback run independently against the synthetic CRM.
if [[ "${BITO_CONNECT_CLOSED_INSTALL_REVIEW:-}" == 1 ]]; then
  node scripts/portal/rehearse-closed-install.mjs
fi
pg -f docs/portal/databasefundering.concept.sql
pg -f docs/portal/tests/assert-security.sql
pg -f docs/portal/accounttransacties.concept.sql
pg -f docs/portal/tests/assert-accounttransacties.sql
pg -f docs/portal/tests/runtime-boundaries.sql
pg -f docs/portal/tests/assert-runtime-boundaries.sql
pg -f docs/portal/tests/runtime-account-status.sql
pg -f docs/portal/tests/assert-runtime-account-status.sql
pg -f docs/portal/tests/transport-fixture.sql
npm ci --prefix portal-server --ignore-scripts --no-audit --no-fund
node --test portal-server/test-fresh-staging-db.mjs
node --test portal-server/test-hosted-preview.mjs
node --test connect-crm-hosting/test-protected-fetch.mjs
node --test portal-server/test-fresh-media-worker.mjs
node --test portal-server/test-fresh-worker-ports.mjs
node portal-server/test-registration-db.mjs
pg -f docs/portal/tests/assert-transport.sql
pg -f docs/portal/tests/http-fixture.sql
node --experimental-strip-types portal-server/test-status-http.mjs
pg -f docs/portal/tests/assert-http.sql
pg -f docs/portal/tests/publication-storage.sql
pg -f docs/portal/tests/assert-publication-storage.sql
pg -f docs/portal/tests/publication-commands.sql
pg -f docs/portal/tests/assert-publication-commands.sql
pg -f docs/portal/tests/publication-media.sql
pg -f docs/portal/tests/assert-publication-media.sql
pg -f docs/portal/tests/publication-brochure.sql
pg -f docs/portal/tests/assert-publication-brochure.sql
pg -f docs/portal/tests/brochure-http-fixture.sql
node --experimental-strip-types portal-server/test-brochure-http.mjs
pg -f docs/portal/tests/brochure-generation.sql
pg -f docs/portal/tests/assert-brochure-generation.sql
pg -f docs/portal/tests/brochure-generation-http-fixture.sql
# Real PDF generation needs the existing root PDF engine and TSX transformer.
npm ci --ignore-scripts --no-audit --no-fund
node connect-hosting/bundle-server.mjs
node connect-crm-hosting/bundle-server.mjs
npm exec -- vite build --config connect-crm-hosting/vite.config.mjs
node scripts/portal/verify-external-acceptance-build.mjs
# Only the explicit browser acceptance mode in the existing CI job installs
# the already locked Playwright browser. No extra runner or hosted service.
if [[ "${BITO_PORTAL_BROWSER_CI:-}" == 1 && "${GITHUB_ACTIONS:-}" == true ]]; then
  npx --no-install playwright install chromium
fi
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/brochureGeneration.integration.test.tsx
bash scripts/portal/verify-brochure-content.sh
pg -f docs/portal/tests/publication-detail.sql
pg -f docs/portal/tests/publication-standard.sql
pg -f docs/portal/tests/assert-publication-standard.sql
pg -f docs/portal/tests/publication-bundle.sql
pg -f docs/portal/tests/assert-publication-bundle.sql
pg -f docs/portal/tests/assert-publication-detail.sql
pg -f docs/portal/tests/brochure-jobs.sql
pg -f docs/portal/tests/publication-internal-api.sql
pg -f docs/portal/tests/internal-publication-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/internalPublication.integration.test.ts
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/brochureJobWorker.integration.test.tsx
pg -f docs/portal/tests/assert-media-preselection.sql
pg -f docs/portal/tests/crm-source-fixture.sql
pg -f docs/portal/crm-broncontract.concept.sql
pg -f docs/portal/tests/assert-crm-source.sql
pg -f docs/portal/publicatiemandaat.concept.sql
pg -f docs/portal/tests/assert-seller-permission.sql
pg -f docs/portal/tests/agreement-policy.sql
pg -f docs/portal/tests/assert-agreement-policy.sql
pg -f docs/portal/tests/agreement-draft-release.sql
pg -f docs/portal/tests/assert-agreement-draft-release.sql
pg -f docs/portal/tests/agreement-access-gates.sql
pg -f docs/portal/tests/assert-agreement-access-gates.sql
pg -f docs/portal/tests/agreement-api.sql
pg -f docs/portal/tests/agreement-history.sql
pg -f docs/portal/tests/agreement-http-fixture.sql
pg -f docs/portal/tests/interest-pipeline.sql
pg -f docs/portal/tests/interest-followup.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/agreementHttp.integration.test.ts
pg -f docs/portal/tests/assert-interest-pipeline.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/agreementHistory.integration.test.ts
pg -f docs/portal/tests/assert-interest-followup.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/interestFollowup.integration.test.ts
pg -f docs/portal/tests/viewing-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/viewingHttp.integration.test.ts
pg -f docs/portal/tests/assert-viewing.sql
pg -f docs/portal/tests/bid-runtime.sql
pg -f supabase/migrations/20261116083421_biedboek_append_only_audit_events.sql
pg -f docs/portal/tests/assert-bid-runtime.sql
pg -f docs/portal/tests/bid-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/bidHttp.integration.test.ts
pg -f docs/portal/tests/assert-bid-http.sql
pg -f docs/portal/tests/activities.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/activities.integration.test.ts
pg -f docs/portal/tests/assert-activities.sql
pg -f docs/portal/tests/exclusive-mandate.sql
pg -f docs/portal/tests/assert-exclusive-mandate.sql
pg -f docs/portal/tests/mandate-registration.sql
pg -f docs/portal/tests/mandate-registration-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/mandateRegistration.integration.test.ts
pg -f docs/portal/tests/terms-register.sql
pg -f docs/portal/tests/assert-terms-register.sql
pg -f docs/portal/tests/platform-nda-runtime.sql
pg -f docs/portal/tests/assert-platform-nda-runtime.sql
pg -f docs/portal/tests/object-terms-runtime.sql
pg -f docs/portal/tests/versioned-agreement-gate.sql
pg -f docs/portal/tests/versioned-agreement-cutover.sql
pg -f docs/portal/tests/versioned-receipt-history.sql
pg -f docs/portal/tests/assert-object-terms-runtime.sql
pg -f docs/portal/tests/agreement-template-storage.sql
pg -f docs/portal/tests/assert-agreement-template-storage.sql
pg -f docs/portal/tests/template-http-fixture.sql
pg -f docs/portal/tests/agreement-document-release.sql
pg -f docs/portal/tests/assert-agreement-document-release.sql
pg -f docs/portal/tests/agreement-template-history.sql
pg -f docs/portal/tests/platform-document-activation.sql
pg -f docs/portal/tests/assert-platform-document-activation.sql
pg -f docs/portal/tests/versioned-terms-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/versionedTermsHttp.integration.test.ts
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/templateAdmin.integration.test.ts
pg -f docs/portal/tests/object-terms-configuration.sql
pg -f docs/portal/tests/assert-object-terms-configuration.sql
pg -f docs/portal/tests/object-config-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/objectConfig.integration.test.ts
node --test portal-server/test-mandate-sweep-runner.mjs
pg -f docs/portal/tests/mandate-renewal-tasks.sql
pg -f docs/portal/tests/assert-mandate-renewal-tasks.sql
pg -f docs/portal/tests/mandate-preparation-tasks.sql
pg -f docs/portal/tests/mandate-renewal-sweep.sql
pg -f docs/portal/tests/assert-mandate-renewal-sweep.sql
pg -f docs/portal/tests/assert-mandate-preparation-tasks.sql
pg -f docs/portal/tests/mandate-invites.sql
pg -f docs/portal/tests/mandate-renewal-proposals.sql
pg -f docs/portal/tests/assert-mandate-renewal-proposals.sql
pg -f docs/portal/tests/initial-mandate-timing.sql
pg -f docs/portal/tests/assert-initial-mandate-timing.sql
pg -f docs/portal/tests/assert-mandate-invites.sql
pg -f docs/portal/tests/onboarding-nda-evidence.sql
pg -f docs/portal/tests/assert-onboarding-nda-evidence.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/onboardingNda.integration.test.ts
pg -f docs/portal/tests/onboarding-nda-binding.sql
pg -f docs/portal/tests/assert-onboarding-nda-binding.sql
pg -f docs/portal/tests/onboarding-corrections.sql
pg -f docs/portal/tests/assert-onboarding-corrections.sql
pg -f docs/portal/tests/onboarding-receipt-snapshot.sql
pg -f docs/portal/tests/onboarding-review-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/onboardingReview.integration.test.ts
pg -f docs/portal/tests/onboarding-reactivation.sql
pg -f docs/portal/tests/assert-onboarding-reactivation.sql
pg -f docs/portal/tests/onboarding-reactivation-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/onboardingReactivation.integration.test.ts
pg -f docs/portal/tests/onboarding-evidence-replacement.sql
pg -f docs/portal/tests/assert-onboarding-evidence-replacement.sql
pg -f docs/portal/tests/onboarding-replacement-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/onboardingReplacement.integration.test.ts
pg -f docs/portal/tests/account-inbox-runtime.sql
pg -f docs/portal/tests/assert-account-inbox-runtime.sql
pg -f docs/portal/tests/account-inbox-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/accountInbox.integration.test.ts
pg -f docs/portal/tests/onboarding-verified-crm-source.sql
pg -f docs/portal/tests/assert-onboarding-verified-crm-source.sql
pg -f docs/portal/tests/onboarding-verified-source-http-fixture.sql
BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/onboardingVerifiedSource.integration.test.ts
pg -f docs/portal/tests/versioned-offer-read.sql
pg -f docs/portal/tests/versioned-action-runtime.sql
pg -f docs/portal/tests/contact-access-control.sql
pg -f docs/portal/tests/assert-contact-access-control.sql
pg -f docs/portal/tests/account-source-cutover.sql
pg -f docs/portal/tests/assert-account-source-cutover.sql
pg -f docs/portal/tests/offer-contact-source-cutover.sql
pg -f docs/portal/tests/assert-offer-contact-source-cutover.sql
pg -f docs/portal/tests/publication-permission-cutover.sql
pg -f docs/portal/tests/assert-publication-permission-cutover.sql
pg -f docs/portal/tests/media-source-cutover.sql
pg -f docs/portal/tests/assert-media-source-cutover.sql
pg -f docs/portal/tests/action-transaction-cutover.sql
node portal-server/test-action-concurrency.mjs
pg -f docs/portal/tests/request-budget.sql
pg -f docs/portal/tests/assert-request-budget.sql
pg -f docs/portal/release-review/internal-budget-rollback-review.sql
pg -f docs/portal/tests/assert-v1-release-recovery.sql
pg -f docs/portal/tests/offer-email-preferences.sql
pg -f docs/portal/tests/assert-offer-email-preferences.sql
pg -f docs/portal/tests/offer-mail-preview.sql
pg -f docs/portal/tests/assert-offer-mail-preview.sql
pg -f docs/portal/tests/assert-versioned-gate-candidate.sql
# Historical receipt candidate requires the approved fixture before the final
# V1 transport test deliberately suspends it. All candidate changes roll back.
if [[ "${BITO_CONNECT_RECEIPT_REVIEW:-}" == 1 ]]; then
  pg -f docs/portal/tests/receipt-proposition-context.sql
fi

# Real connections to the already-created disposable database, with a separate
# generated login for each restricted worker. No cloud environment or secrets.
(
  for name in OFFER ACTION CONTACT SESSION; do
    export "PORTAL_CI_${name}_PASSWORD=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
  done
  pg -f docs/portal/tests/v1-http-transport-fixture.sql
  BITO_PORTAL_GENERATION_CI=1 npx vitest run src/lib/portal/server/v1Http.integration.test.ts
)
# Catalog inventory is metadata-only and describes the final disposable schema.
mkdir -p portal-ci-artifacts/v1-release
pg -qAt -f docs/portal/tests/v1-catalog-inventory.sql > portal-ci-artifacts/v1-release/catalog.json
node -e 'const c=JSON.parse(require("node:fs").readFileSync("portal-ci-artifacts/v1-release/catalog.json","utf8"));if(!c.tables.length||!c.functions.length||!c.policies.length)throw Error("Incomplete rehearsal catalog");console.log("Rehearsal catalog:",c.tables.length,"tables,",c.functions.length,"functions,",c.policies.length,"policies");'
node scripts/portal/compare-migration-catalogs.mjs
echo 'PORTAL_DATABASE_VERIFY_PASS'
