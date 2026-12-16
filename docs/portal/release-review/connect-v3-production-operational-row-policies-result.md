# Production V3 row-policy installation

Source: a796a81842eb7749f19099977061755816a55b9a, connect-v3-production-operational-row-policies.sql. Target: CRM production vyjocdlwfxrblusfngfq.

Rollback: PASS_ROLLED_BACK, 50 policy checks and 19 closed read probes. Independent readback: zero new operational policies, 50 existing sealed policies, runtime false. Permanent install of the same source with explicit install mode: success (connect_v3_production_sealed_operational_row_policies).

Independent postflight: 50 new operational policies, 50 original sealed policies, 14 existing Storage policies, runtime false, zero active V3 logins, zero accounts, intakes and transfers. Existing ACL/policy fingerprint, excluding only the new operational policies: 279eb341a9b5c27c120a50822cb50dd7 before and after. No existing privileges or Storage policies changed. No user accounts created.

The new role- and row-scoped policies are installed but remain blocked by the original literal-false policies and immutable runtime seal. The closed read probes do not demonstrate positive authorization under an open runtime. A reviewed activation package, effective positive-path verification, private Storage gateway isolation and worker hosting remain necessary. No external activation performed.
