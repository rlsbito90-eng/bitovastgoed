# Internal production transport connection proof — accepted

Evidence: owner-reported terminal acceptance of V4 (account, legal, mandate) and V5 (publication, history, followup, internalBudget), 9 December 2026. All seven hosted read-only TLS and SQL role-identity probes used exact commit 7fc2901f720dd034c52a8b8531130ca276965232, protected Vercel Preview project prj_QMx7ArR38iYAz1WApdqKYqWBOzkn, CRM database vyjocdlwfxrblusfngfq. V5 also confirmed local TLS identity for the last four roles. V4's initial publication HTTP 503 did not establish a root cause; V5 passed that connection. No claim that the cause was identified.

Independent postflight: zero Preview variables, 15 existing Production variables retained, temporary proof deployments absent from recent deployment list, closed baseline and previous Production deployment retained. CRM: zero portal login roles, zero portal sessions, zero enabled external settings, zero internal budget rows, seven internal roles NOLOGIN with expired validity.

Scope: this confirms hosted transport connectivity and role identity on the tested commit, not application operation, actual CRM ingress behavior, production credential provisioning, or activation. The protected preview project is not the eventual CRM host. The CRM production deployment and external investor gate remain unchanged. Preserve these results; no repeat of the seven connection probes unless material transport or target changes invalidate the evidence.

Next gate: review and validate the actual CRM host/runtime (including enabled-path composition, canonical origin and trustworthy edge ingress), then controlled internal-only release. No external activation or permanent role openings authorized by this evidence.
