# Closed internal budget installation – production record

- Target: existing CRM database, project ref vyjocdlwfxrblusfngfq.
- Migration: 20261208114319_bito_connect_internal_budget_closed_install.
- SQL blob: 6f637142183bdfdff9097d009bc6e10e92d11574.
- Production rollback rehearsal: run 48051921280; independent postflight: original 46 private tables, no new roles, no portal logins.
- Permanent package validation: run 48052298747, job 147428892882.
- Production installation: Supabase migration returned success; migration history confirms recorded version.
- Independent production postflight: 47 private tables; both added roles closed; zero portal login roles; zero internal request budget rows; forced RLS enabled; transport has execute only; transport table access, existing external budget role and authenticated access denied.
- No application deployment or external activation performed.

Next release gate: closed, protected hosted route and ingress proof with a separate expiring proof entry. Verify the actual CRM host independently. No production transport passwords or directory credentials in any browser or proof build. Database roles remain NOLOGIN until the exact seven-role connection rehearsal is prepared, scoped and authorized. No change to production domain assignment during proof.
