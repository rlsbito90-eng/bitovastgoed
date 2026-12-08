# Production CRM integration boundary — 8 December 2026

Production external connection proof is complete (see production-vercel-runtime-proof-evidence.md). This review is not an installation or activation instruction.

## Independent production catalog inventory
On 8 December the production CRM catalog returned all 22 CRM transport roles with NOLOGIN, NOINHERIT, NOBYPASSRLS. No customer data read. Eleven are the previously tested external CRM transports (the external session transport resides in the other auth project). The remaining eleven are:

| Scope | Port | Role | Existing private EXECUTE functions |
| --- | --- | --- | ---: |
| Interactive CRM | account | bito_portal_account_admin | 13 |
| Interactive CRM | legal | bito_portal_legal_admin | 6 |
| Interactive CRM | mandate | bito_portal_mandate_admin | 1 |
| Interactive CRM | publication | bito_portal_internal_publication | 1 |
| Interactive CRM | history | bito_portal_internal_history | 2 |
| Interactive CRM | followup | bito_portal_internal_followup | 1 |
| Separate worker | brochure | bito_portal_brochure_generator | 5 |
| Separate worker | media | bito_portal_media_worker | 2 |
| Separate worker | mandateTasks | bito_portal_mandate_task_worker | 1 |
| Separate worker | accountNotifications | bito_portal_account_notification_worker | 1 |
| Separate worker | mailPreview | bito_portal_mail_preview | 1 |

24 interactive function grants, 10 worker grants. Existing role names are not authorization to open or prepare credentials. Workers remain closed unless required in a later approved functional block. Mail preview is not permission to send e-mail.

## Internal-only composition
Use existing CRM UI and same-origin internal endpoints; do not create a second CRM. Split the reusable fresh admin and history adapters so internal composition does not require the seller or external receipt database credential. The account role already has the narrow CRM session facade; bind the verified current internal provider session and issuer to every authenticated request. Preserve SQL-level CRM actor checks. Separate provider directory lookup from external database credentials. Do not copy the full staging composition to production; it combines internal/external transports. Do not enable the existing UI flag or merge a parallel CRM implementation before acceptance.

Rate limiting currently uses the shared budget transport in staging. Production internal credentials must not reuse the external portal password bundle. Review a narrowly scoped internal budget facade/role (fixed CRM surface) as a separate additive migration, or a separately reviewed equivalent with isolated credentials. It is not part of the currently installed role inventory. Production ingress needs its own pseudonymization secret and verification of trusted Vercel edge headers against spoof attempts. No unverified forwarded headers or in-memory fallback. Separate permission to activate the legal platform document from platform access; do not set runtime enable flags merely to exercise internal operations.

## Release path
The normal closed portal build is under CI in feat/connect-investor-ux-v1 (commit bf2eb7806ba25d03a1bb57384653a4922cd41e1e). It uses the actual browser application with null auth config, the reviewed external production entry, 15 existing external route wrappers and no test proof route. Source approval record remains null, the trusted client-key adapter deliberately returns null, and platform enable remains false. Even after build acceptance this is not an active investor portal. Do not merge or deploy to the CRM until internal transport/route contract, least privilege and negative tests pass. Staged Vercel deployment only after complete CI and independent target confirmation. A production activation decision remains separate.
