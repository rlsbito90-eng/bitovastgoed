# Initial external activation — database release design

Status: REVIEW ONLY. No deployment, database mutation, account creation or activation is authorized by this file.
Validated application baseline: 3480e832ef5d86114e07adc5cd60d9bad9abd267 (workflow 49948517841).
CRM project: vyjocdlwfxrblusfngfq. External auth project: qjidjzhqftohhfuqlsbj.
External hosting: prj_QMx7ArR38iYAz1WApdqKYqWBOzkn; canonical origin https://connect.bitovastgoed.nl.
Never target the CRM hosting project with this release.

## Observed production baseline (read-only, 17 December 2026)

- bito_portal_private.settings.enabled = false.
- seller_v3_review.pilot_control.runtime_enabled = false; internal_admin_enabled = true.
- Validated seller_v3_sealed_runtime constraint enforces NOT runtime_enabled.
- 25 restrictive sealed guards, 25 sealed permissive policies and 50 operational policies.
- All 25 sealed restrictive guards are owned/scoped to bito_connect_v3_closed_owner and currently use internal_admin_open().
- Of those, 17 restrictive guards have a corresponding operational guard referencing the seller role; verify exact inventory again before any SQL change. Preserve all operational conditions.
- Seller, scan and transfer login roles are NOLOGIN, non-superuser, non-BYPASSRLS, with zero observed sessions.
- Seller executor has EXECUTE on own_intake_files(text,uuid,text,uuid) and upload_intake_file(text,uuid,text,uuid,uuid,text,text,text,bytea), despite the transport denial. Neither is to be available in the initial release.
- Five legal document releases exist, all official version 1. Before deployment verify exact active release IDs, canonical hashes and text equality against the browser projection. Do not copy document text into logs.

## Proposed separation; not executable SQL

Keep the original runtime seal and its constraint intact. Introduce a dedicated seller-only switch, default false, in the existing singleton control. Bind authority to BOTH the exact session_user bito_v3_seller_login and effective role bito_v3_seller_exec, the exact CRM ref, external issuer, and explicit seller switch. Do not use a client-supplied setting or a general runtime switch to establish authority.

Review and minimally extend pilot_open() and runtime_connection_check(text,text) so internal administration retains its exact existing behavior. A seller request can qualify only through the dedicated seller gate; scan and transfer must remain denied. Preserve owner, SECURITY DEFINER/INVOKER, empty search_path, and existing ACLs. If a separate helper is introduced, restrict its EXECUTE to the existing closed owner and strictly necessary roles; never grant PUBLIC, anon, authenticated or service_role access.

Only consider the 17 existing restrictive guards that pair with seller-specific operational policies. For those, extend the restrictive guard from the current internal-admin predicate to internal-admin OR the dedicated seller predicate, preserving every existing operational allow and restrictive condition and the original sealed permissive false policies. No changes to the eight admin/worker-only guards. Do not add any direct CRM table grants.

Revoke effective EXECUTE of the two intake-file functions from the seller executor before enabling the seller role; inspect direct, inherited and PUBLIC ACLs. Preserve internal administrator rights and all storage boundaries. Confirm scan and transfer login/worker privileges remain closed, including storage gateway. A browser or transport denial alone is insufficient.

## Exact connection inventory

CRM roles (12): bito_portal_production_gate, bito_portal_registration, bito_portal_live_access, bito_portal_budget_worker, bito_portal_offer_reader, bito_portal_action_worker, bito_portal_terms_worker, bito_portal_onboarding_worker, bito_portal_receipt_reader, bito_portal_seller_worker, bito_portal_preferences_worker, bito_v3_seller_login.
External auth role (1): bito_portal_external_session.
Review the existing role attributes, memberships, EXECUTE inventory and absence of direct table access in both projects before enabling any login. Never rotate or display existing credentials. No grant to generic roles. Do not change internal active logins.

## Release sequence and stop conditions

1. Produce exact rollback-only SQL with pre/post assertions and versioned inverse SQL. Verify database identity using trusted target selection, exact singleton issuer/ref and a current reviewed schema fingerprint. No account data changes. Test in isolation; a role spoof in a single postgres session is not a substitute for real TLS/role connection validation.
2. Run rollback rehearsal and confirm all catalog changes reverted, external switches false, internal admin still true, login roles closed, sessions zero and existing policy/ACL fingerprints unchanged. Validate allowed and denied seller identity, cross-account isolation and document denial in isolated session-level tests. No fictitious accounts in production.
3. Obtain explicit owner approval for the exact reviewed release SHA and SQL package before persistent changes. Keep both database external switches false while installing the dormant package.
4. Configure only the external hosting project with exact reviewed commit pin, correct public auth projection and protected production build. Production mode and registration must not be externally reachable while database gates are closed; retain Vercel protection and do not assign/replace live domain until approved. Verify direct URLs, canonical origin restrictions and auth signup controls separately (Supabase Auth is an independent ingress). No secret values in chat, logs or GitHub.
5. After release approval and successful protected build, validate actual role credentials and gates within the approved controlled window. Require separate confirmation of any public registration or deployment protection change. Enable only the 13 approved connection roles and the explicitly reviewed external switches, with compensating close on partial failure across the two independent databases.
6. Controlled acceptance with owner-authorized real accounts: registration, approval, investor and seller journeys, access revocation, unauthenticated/wrong-account denial, document endpoint denial, internal CRM regression. No public promotion or invitations until accepted.

## Emergency closure

Close the CRM external portal switch and dedicated seller switch, set the exact approved login roles back to NOLOGIN on their respective projects, and terminate remaining sessions for those roles only if approved and necessary. Keep internal admin enabled. Confirm closure independently, including direct authentication signup and hosting ingress; a database switch alone does not close independent Auth endpoints. Roll back hosting to the preceding closed build as needed. Do not delete business records or accounts. Full inverse SQL must be tested separately before any permanent installation.

## Open items

Exact dormant SQL and inverse SQL, isolation/ACL tests, real role/TLS evidence, exact legal snapshot parity, external Auth signup gate, protected staged production deployment, final release authorization and practical acceptance. Audit exclusions are a point-in-time build check, not a guarantee of no vulnerabilities. No activation has taken place.
