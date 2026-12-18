#!/usr/bin/env bash
set -euo pipefail
if [[ "${PGHOST:-}" != "127.0.0.1" || "${PGDATABASE:-}" != "bito_ai_budget_ci" || "${PGUSER:-}" != "postgres" ]]; then
  echo 'Refusing: requires isolated local Bito AI CI database' >&2; exit 1
fi
psqlq() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
[[ "$(psqlq -c "select current_database()='bito_ai_budget_ci' and to_regnamespace('auth') is null and to_regnamespace('bito_ai_auth_private') is null and to_regclass('public.user_roles') is null")" == t ]]
{
  printf 'BEGIN;\n'
  cat tests/bito-ai/session-authority.fixture.sql
  cat supabase/migration-drafts/bito_ai_session_authority_v1.sql
  cat tests/bito-ai/session-authority.assert.sql
  printf '\nROLLBACK;\n'
} | psqlq
[[ "$(psqlq -c "select to_regnamespace('auth') is null and to_regnamespace('bito_ai_auth_private') is null and to_regclass('public.user_roles') is null")" == t ]]
echo 'PASS: isolated auth proof rolled back, no fixture schema remains'
