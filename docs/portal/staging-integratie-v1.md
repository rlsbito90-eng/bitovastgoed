# Bito Connect v1 — stagingintegratie en vrijgavegrenzen

## Gevalideerde uitgangsstand

Commit `6e8f3e2b58ef44d7501b7b5bfc31af9fc41cc43b`: Verify 5.311 tests geslaagd (21 overgeslagen), aparte Portal database verify en CRM kandidaten UX releasecontrole geslaagd. De afzonderlijke CRM prioriteit/ondernemingencontrole is overgeslagen. De volledige persoonlijke bewijsvervangingsketen is geslaagd, inclusief HTTP en beide historische PDFs.

- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045809
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045790
- https://github.com/rlsbito90-eng/bitovastgoed/actions/runs/46455045826

## Inventarisatie 30-11-2026 (uitsluitend read-only)

- Vercel-team: één zichtbaar project, `bitovastgoed` (Vite). Geen afzonderlijk Connect-project zichtbaar. Git-deploymenttarget en backendkoppeling niet bewezen door projectmetadata alleen.
- Supabase: één actief project en één inactief BAG-shadowproject. Geen afzonderlijk Connect-auth- of stagingproject aangetroffen in deze inventarisatie. Het bestaande actieve project niet als staging gebruiken. BAG-shadow niet hergebruiken.
- Geen secrets of productiegegevens opgehaald. Geen project, database, domein, featureflag of deploymentinstelling gewijzigd.

## Integratie in de ontwikkelbranch

1. CRM-bronmapping: hergebruik `relaties.bedrijfsnaam`, `kvk_nummer`, `vestigingsadres`, `vestigingspostcode`, `vestigingsplaats`, `vestigingsland`, `soft_deleted_at` en `relatie_contactpersonen.naam`, `email`, `relatie_id`. Exacte onafhankelijke juridische vergelijking in `crmPartyMatch.ts`, nog niet aan de echte transactielaag verbonden. Geen inferentie van vertegenwoordigingsbevoegdheid uit commerciële velden. Controleer expliciet model voor meerdere juridische entiteiten per relatie; geen impliciete primaire bedrijfsnaam bij een andere onderneming.
2. Admin-accountlijst: maximaal 20 per pagina, UUID-keyset, alleen CRM-admin via interne token en SQL-rolcontrole. Providerissuer/subject blijft server-intern; externe contactmatch op geverifieerde e-mail. Bij meer dan tien matches geen selectie. Aantallen in UI zijn per pagina.
3. Statusbeheer: afwijzen, opschorten, intrekken en herbeoordelen via aparte, beperkte opdracht met verwachte accountrevisie. Goedkeuren via deze route verboden; bestaande gecontroleerde onboardingroute behouden.
4. UI: Beheer > Bito Connect – investeerdersaccounts, afzonderlijk van CRM-gebruikersbeheer. Alleen opt-in `VITE_CONNECT_ACCOUNT_ADMIN_ENABLED=true` en actuele CRM-admin. Laden op verzoek; per-account contactopties; vernieuwen na mutatie. Standaard uit. Geen operationele API-router aangesloten.
5. Externe identiteitsdirectory: opt-in serveradapter voor `auth.admin.getUserById` op exact afzonderlijke externe issuer, zonder CRM-secret en zonder metadata-autorisatie. Alleen huidige geverifieerde email; ban/verwijdering/anoniem/afwijkende subject geweigerd. Geen echte provider aangeroepen. Referentie: https://supabase.com/docs/reference/javascript/auth-admin-getuserbyid en https://supabase.com/docs/guides/auth/users.
6. SQL/HTTP/contract/UI-regressies voor accountlijst, accountgebonden matchopties, statustransities, paginering, geen issuer/subject in browserrespons, admin- en externe identiteitsscheiding. De databaseadapter is uitsluitend de wegwerpfixture `portal_ci`; niet omzetten door alleen de database-URL te wijzigen.

## Vereiste aparte stagingomgeving — nog niet ingericht

| Onderdeel | Vereiste |
|---|---|
| Staging CRM | Eigen testdatabase, eigen interne auth, alleen synthetische relaties en objecten; geen kopie van echte klantgegevens |
| Externe Auth | Afzonderlijk staging Auth-project, nooit dezelfde issuer als CRM of productie |
| Frontends | Afgeschermde CRM-preview en afzonderlijke Connect-build (`npm run build:portal`), geen interne CRM-assets of sourcemaps in Connect |
| Backend | Werkelijke router voor interne/externe API's, afzonderlijke beperkte DB-credentials, vaste issuers en origins, distributed rate limiter; geen browser direct op private schema |
| Media | Afzonderlijke private stagingbucket; geen echte CRM-documenten of herbruikbare openbare URLs |
| Secrets | Uitsluitend geconfigureerd door bevoegde operator in serveromgeving; nooit in Git, chat of VITE-variabelen |
| Beveiliging | Default-off flags, geen echte e-maillevering, geen gedeelde productie-auth of database, beperkte logs zonder PII |

## Blokkerende controles vóór het aanzetten van de stagingflags

- Exacte omgeving/projectidentiteit en toegang vaststellen; cloudinrichting en kosten eerst expliciet goedkeuren. Geen automatische productie-deployment.
- Formele migraties genereren uit onafhankelijk geteste staging-schemawijzigingen; de CI-fixtures blijven testbestanden. Herbeoordeling CRM RLS/RPC/storage, bestaande gebruikersbootstrap en alle interne consumers.
- Real-world approval/reactivation must compare the verified provider email, selected CRM contact and actual legal source fields in the authorized transaction, with current contact/relation locking or equivalent revision validation. Current isolated proof bridge checks synthetic labels and explicit manual review; the new comparison helper and inbox matches alone do not satisfy this release gate. Prevent direct API bypass.
- Changed legal party or representative: block any automatic reuse of object NDA, fee evidence or permissions, including previously linked scope. Build or keep a fail-closed review path; do not activate for unreviewed changes.
- Provider revocation/session validity, short JWT lifetime and identity/email changes must invalidate access consistently on all external endpoints; verify actual provider behavior, not only mocked user lookup.
- Verify actual admin role on every call; non-admin, stale revision, missing provider, wrong issuer, duplicate matches, stale contact and changed party fail closed.
- Only after CI and these checks: first isolated end-to-end acceptance through actual browser and backend. Keep all legal concept texts inactive until explicit content/legal approval.

## Practical acceptance (synthetic only)

1. Register and verify email; accept official synthetic NDA; no offer access.
2. Admin account appears in the CRM account list; verify exact contact match, review legal entity, approve once; original proof date survives.
3. Request correction, resubmit, then approve. Suspend and reactivate with unchanged valid proof; reject/reopen/revoke with audit.
4. Replace invalid personal proof without changing legal document version; historical PDF and no old-proof fallback.
5. Publish approved synthetic object only with verified seller mandate. Check separate object NDA and buyer fee gating and proof history.
6. Verify account and object isolation, direct API access, no private paths, expired/revoked links, concurrent changes, false identities and roles.
7. Record explicit acceptance per scenario, build/commit/migration IDs, test environment identities, and rollback/kill switch. No live customers, no production release.
