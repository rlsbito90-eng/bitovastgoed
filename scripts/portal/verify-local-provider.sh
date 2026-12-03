#!/usr/bin/env bash
# Real local Supabase services, strictly separate from the repository's linked
# configuration and from existing CRM/BAG projects. No cloud API commands.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_HEAD_REF:-}" == feat/investeerdersportal-fundering ]] || { echo 'Refusing outside dedicated CI branch'; exit 1; }
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
command -v supabase >/dev/null
command -v docker >/dev/null
command -v node >/dev/null
[[ "$(supabase --version)" == 2.113.0 ]] || { echo 'Unexpected CLI version'; exit 1; }
stack="$(mktemp -d "${RUNNER_TEMP:?}/bito-connect-provider-XXXXXX")"
chmod 700 "$stack"
# Clean environment: no hosted project token, database URL or repository config.
cli(){ (cd "$stack" && env -i PATH="$PATH" HOME="$HOME" CI=true SUPABASE_EXPERIMENTAL_STACK=0 supabase "$@"); }
cleanup(){ cli stop --no-backup >/dev/null 2>&1 || true; rm -rf -- "$stack"; }
trap cleanup EXIT
cli init --help >/dev/null
cli start --help >/dev/null
cli stop --help >/dev/null
cli status --help >/dev/null
cli init >/dev/null
# Keep Auth, Postgres, private Storage and local mail sink. Do not ignore health checks.
# CLI output may contain local test secrets: never echo or upload it.
if ! cli start -x realtime,studio,edge-runtime,logflare,vector,supavisor >"$stack/start.log" 2>&1; then
 echo 'Local Supabase start failed; no hosted target accessed.'
 exit 1
fi
umask 077
cli status -o json >"$stack/status.json"
cd "$root"
BITO_PROVIDER_CI_STATUS="$stack/status.json" node scripts/portal/test-local-provider.mjs
