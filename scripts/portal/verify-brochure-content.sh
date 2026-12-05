#!/usr/bin/env bash
set -euo pipefail
# Only the synthetic fixture artifact generated in the current CI run.
command -v pdftotext >/dev/null
pdf=portal-ci-artifacts/voorbeeld-brochure.pdf
[[ -s "$pdf" ]]
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
pdftotext -layout "$pdf" "$tmp"
for term in 'BITO CONNECT' 'Testobject' '500.000' '35.000' '300 m²' 'Objectomschrijving' 'Objectkenmerken' 'Synthetische illustratie' 'VERTROUWELIJK'; do
 grep -Fq "$term" "$tmp" || { echo "Missing expected brochure content: $term" >&2; exit 1; }
done
if grep -Eiq 'internal-only-canary|INFORMATIEMEMORANDUM|INTERN - NIET VOOR VERSPREIDING' "$tmp"; then
 echo 'Unexpected internal content' >&2; exit 1
fi
pdftotext -f 2 -l 2 -layout "$pdf" "$tmp"
grep -Fq 'Versie 1' "$tmp" || { echo 'Missing visible version on page 2' >&2; exit 1; }
grep -Eq '2[[:space:]]*/[[:space:]]*[0-9]+' "$tmp" || { echo 'Missing visible page number on page 2' >&2; exit 1; }
echo 'PASS: generated brochure text, no internal canary, visible footer and pagination'
