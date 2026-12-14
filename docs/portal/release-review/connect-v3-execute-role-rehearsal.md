# Connect V3 execute-only role rehearsal — 2026-12-14

Status: PASS_ROLLED_BACK. Exact tested SQL commit 5324ed746e1b18684154232cacea3b677ae251f3, derived from the transport and worker contracts at e4cf65abcdfdf545ad41f7777020b01b4eba789e. Target: non-default Connect staging branch omdxaxicsolspjzbsjfb, previously verified against branch inventory. No production query or change.

| Temporary role | Explicit function rights |
|---|---:|
| Seller transport | 9 |
| Internal admin transport | 19 |
| Scan worker | 2 |
| Transfer worker | 2 |

248 role/function combinations checked: 32 permitted, 216 denied. All four roles were non-login, non-inheriting, non-superuser, non-BYPASSRLS, without direct data privileges (including column-level checks) in the checked CRM, portal, auth, storage and candidate schemas, and without candidate sequence privileges. All permitted functions are existing SECURITY DEFINER functions owned by the sealed owner. The first attempt failed safely because SQL evaluation called the sequence privilege diagnostic on a non-sequence; corrected in the tested commit. No permanent roles created.

Independent post-query: four roles absent, 13 tables, 62 functions, zero unexpected execute permissions, runtime false, zero accounts, applications, files and transfers. This is a structural and privilege rehearsal, not a fresh full CRM data fingerprint or an end-to-end live authentication test.

Remaining blockers: exact least-privilege owner dependencies and RLS for existing CRM reads/writes; review of all effective permissions outside the candidate schema and function security context; verified staging-only issuer/session and identity allowlist; isolated server login credentials, routes and database adapters; private storage and actual scanner validation; end-to-end synthetic negative and positive journeys; separately reviewed activation package. No login, runtime flag, owner privileges, live storage, user access, or production activation authorized or implemented by this record. Do not copy fixture roles or use broad service-role grants.
