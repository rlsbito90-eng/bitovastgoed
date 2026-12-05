#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Synthetic identifiers only: exercise ENABLED build without leaking CRM env.
VITE_PORTAL_ENABLED=true \
VITE_PORTAL_AUTH_URL=https://abcdefghijklmnopqrst.supabase.co \
VITE_PORTAL_AUTH_PUBLISHABLE_KEY=sb_publishable_connect_canary \
PORTAL_INTERNAL_AUTH_URL=https://zyxwvutsrqponmlkjihg.supabase.co \
VITE_PORTAL_CRM_AUTH_URL=https://internal-crm-canary.invalid \
VITE_SUPABASE_URL=https://internal-service-canary.invalid \
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_internal_canary \
PORTAL_DATABASE_PASSWORD=internal-password-canary \
npm run build:portal -- --outDir "$tmp"
node scripts/portal/assert-connect-bundle.mjs "$tmp"
