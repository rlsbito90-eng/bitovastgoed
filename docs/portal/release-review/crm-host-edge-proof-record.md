# CRM host edge proof — accepted for reviewed Preview

Vercel project prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh (bitovastgoed), non-production deployment dpl_DvMPrsR6ki81EnorRSyWYBQyqYsL, commit 9d1c8d864a973256ca920e05d6437deafda20934. Hosted proof run 48199709316, job 147948585525, passed 9 December 2026.

All six cases (baseline, forged x-vercel-forwarded-for, forged x-forwarded-for, conflicting forwarding headers, IPv6 sample and forged address chain) returned validSingle=true, forwardedMatches=true, sampleReflected=false, sampleContained=false. No raw address or derived persistent identifier returned. The diagnostic only contains a static placeholder and boolean-only function, no CRM frontend, database adapters or credentials. Production alias independently remained on dpl_4VF29vF5CQUdVNk5hvgvb28rRT6h.

Scope: actual CRM Vercel project, Preview edge. This is not a production route activation, proof of every possible edge configuration, or evidence that application authorization works. Recheck on final closed production deployment before enabling internal access. The production release record stays null. No database or production alias changes. Remove the isolated diagnostic preview after release review; never include its endpoint in the CRM build.
